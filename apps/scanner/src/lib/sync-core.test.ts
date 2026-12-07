import { describe, expect, it } from "vitest";
import { calculateMembershipStatus } from "@gympass/shared";
import {
  compareSemver,
  flushQueueCore,
  isCheckInWithinUndoWindow,
  isVersionOutdated,
  undoCheckInCore,
  type CheckInRpcClient,
  type QueueRow,
  type QueueStore,
} from "./sync-core";

function createInMemoryStore(initial: QueueRow[]): QueueStore & { rows: QueueRow[] } {
  const rows = [...initial];
  return {
    rows,
    async listUnsynced() {
      return [...rows];
    },
    async deleteUnsynced(clientId: string) {
      const idx = rows.findIndex((r) => r.client_id === clientId);
      if (idx >= 0) {
        rows.splice(idx, 1);
      }
    },
  };
}

function makeRow(overrides: Partial<QueueRow> = {}): QueueRow {
  return {
    client_id: "11111111-1111-4111-8111-111111111001",
    member_code: "M-ABC2345",
    checked_in_at: "2026-12-07T08:00:00.000Z",
    device_now: "2026-12-07T08:00:00.000Z",
    source: "scanner_app",
    outcome: "admitted",
    override_reason: null,
    client_status: "active",
    device_id: "device-a",
    ...overrides,
  };
}

describe("F14 offline queue sync & version gate", () => {
  it("flushes queued check-ins in order and keeps remaining rows on transient failure (idempotent retry)", async () => {
    const r1 = makeRow({ client_id: "c1" });
    const r2 = makeRow({ client_id: "c2", outcome: "override", override_reason: "Forgot cash" });
    const store = createInMemoryStore([r1, r2]);

    const seenClientIds = new Set<string>();
    let failSecondOnce = true;

    const rpc: CheckInRpcClient = {
      async recordCheckIn(_gymId, row) {
        if (row.client_id === "c2" && failSecondOnce) {
          failSecondOnce = false;
          return { data: null, error: { message: "Network request failed" } };
        }
        seenClientIds.add(row.client_id);
        return { data: { result: "recorded" }, error: null };
      },
    };

    const firstPass = await flushQueueCore(store, rpc, "gym-1");
    expect(firstPass.flushed).toBe(1);
    expect(firstPass.remainingCount).toBe(1);
    expect(firstPass.errorMessage).toBe("Network request failed");
    expect(store.rows.map((r) => r.client_id)).toEqual(["c2"]);

    const secondPass = await flushQueueCore(store, rpc, "gym-1");
    expect(secondPass.flushed).toBe(1);
    expect(secondPass.remainingCount).toBe(0);
    expect(secondPass.errorMessage).toBeNull();
    expect(Array.from(seenClientIds)).toEqual(["c1", "c2"]);
  });

  it("handles two-device duplicate window responses cleanly without leaving rows stuck", async () => {
    const r1 = makeRow({ client_id: "dup-1", device_id: "device-a" });
    const store = createInMemoryStore([r1]);

    const rpc: CheckInRpcClient = {
      async recordCheckIn() {
        // Device B already synced this member within duplicate_scan_window_mins
        return { data: { result: "duplicate" }, error: null };
      },
    };

    const res = await flushQueueCore(store, rpc, "gym-1");
    expect(res.flushed).toBe(1);
    expect(res.remainingCount).toBe(0);
    expect(res.rejectedCount).toBe(0);
    expect(store.rows).toHaveLength(0);
  });

  it("tracks rejected rows when local cache was stale and member is expired on server", async () => {
    const r1 = makeRow({ client_id: "stale-1", client_status: "active" });
    const store = createInMemoryStore([r1]);

    const rpc: CheckInRpcClient = {
      async recordCheckIn() {
        return { data: { result: "rejected", reason: "expired" }, error: null };
      },
    };

    const res = await flushQueueCore(store, rpc, "gym-1");
    expect(res.flushed).toBe(1);
    expect(res.rejectedCount).toBe(1);
    expect(res.remainingCount).toBe(0);

    const expiredEval = calculateMembershipStatus({
      effectiveEndDate: "2026-12-06",
      today: "2026-12-07",
      expiringThresholdDays: 3,
      graceDays: 0,
    });
    expect(expiredEval.status).toBe("expired");
    expect(expiredEval.entryAllowed).toBe(false);
  });

  it("enforces min_scanner_version semver comparison", () => {
    expect(compareSemver("0.9.9", "1.0.0")).toBe(-1);
    expect(compareSemver("1.0.0", "1.0.0")).toBe(0);
    expect(compareSemver("1.2.0", "1.0.0")).toBe(1);
    expect(isVersionOutdated("0.1.0", "1.0.0")).toBe(true);
    expect(isVersionOutdated("1.0.0", "1.0.0")).toBe(false);
    expect(isVersionOutdated("1.0.1", "1.0.0")).toBe(false);
    expect(isVersionOutdated("1.0.0", null)).toBe(false);
  });

  it("validates 10-minute undo window boundaries", () => {
    const base = new Date("2026-12-07T10:00:00.000Z").getTime();
    expect(
      isCheckInWithinUndoWindow(
        "2026-12-07T09:50:00.000Z",
        base,
        10,
      ),
    ).toBe(true);
    expect(
      isCheckInWithinUndoWindow(
        "2026-12-07T09:49:59.000Z",
        base,
        10,
      ),
    ).toBe(false);
  });

  it("handles unsynced offline undo locally and requires internet for synced undo", async () => {
    let deletedUnsynced: string | null = null;
    let deletedHistory: string | null = null;
    let calledRemote = false;

    const emptyReason = await undoCheckInCore({
      gymId: "g1",
      clientId: "c1",
      memberCode: "M-ABC2345",
      reason: "   ",
      requestId: "r1",
      isUnsynced: true,
      isConnected: false,
      deleteUnsyncedLocal: async (id) => {
        deletedUnsynced = id;
      },
      deleteHistoryLocal: async (id) => {
        deletedHistory = id;
      },
      voidCheckInRemote: async () => ({ error: null }),
    });
    expect(emptyReason.ok).toBe(false);

    const offlineUnsynced = await undoCheckInCore({
      gymId: "g1",
      clientId: "c1",
      memberCode: "M-ABC2345",
      reason: "Accidental scan",
      requestId: "r2",
      isUnsynced: true,
      isConnected: false,
      deleteUnsyncedLocal: async (id) => {
        deletedUnsynced = id;
      },
      deleteHistoryLocal: async (id) => {
        deletedHistory = id;
      },
      voidCheckInRemote: async () => {
        calledRemote = true;
        return { error: null };
      },
    });
    expect(offlineUnsynced).toEqual({
      ok: true,
      mode: "local",
      needsInternet: false,
      errorMessage: null,
    });
    expect(deletedUnsynced).toBe("c1");
    expect(deletedHistory).toBe("c1");
    expect(calledRemote).toBe(false);

    const offlineSynced = await undoCheckInCore({
      gymId: "g1",
      clientId: "c2",
      memberCode: "M-ABC2345",
      reason: "Wrong member",
      requestId: "r3",
      isUnsynced: false,
      isConnected: false,
      deleteUnsyncedLocal: async () => {},
      deleteHistoryLocal: async () => {},
      voidCheckInRemote: async () => ({ error: null }),
    });
    expect(offlineSynced.ok).toBe(false);
    expect(offlineSynced.needsInternet).toBe(true);

    let voidedId: string | null = null;
    const onlineSynced = await undoCheckInCore({
      gymId: "g1",
      clientId: "c2",
      memberCode: "M-ABC2345",
      reason: "Wrong member",
      requestId: "r4",
      isUnsynced: false,
      isConnected: true,
      deleteUnsyncedLocal: async () => {},
      deleteHistoryLocal: async (id) => {
        deletedHistory = id;
      },
      voidCheckInRemote: async (args) => {
        voidedId = args.checkInId;
        return { error: null };
      },
    });
    expect(onlineSynced).toEqual({
      ok: true,
      mode: "server",
      needsInternet: false,
      errorMessage: null,
    });
    expect(voidedId).toBe("c2");
    expect(deletedHistory).toBe("c2");
  });
});
