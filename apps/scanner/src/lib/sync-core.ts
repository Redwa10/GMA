export interface QueueRow {
  client_id: string;
  member_code: string;
  checked_in_at: string;
  device_now: string;
  source: "scanner_app" | "manual";
  outcome: "admitted" | "override" | "denied";
  override_reason: string | null;
  client_status: string | null;
  device_id: string | null;
}

export type ServerCheckInResultKind =
  | "recorded"
  | "duplicate"
  | "unknown"
  | "rejected";

export interface RecordCheckInRpcResponse {
  result?: ServerCheckInResultKind;
  reason?: string;
}

export interface CheckInRpcClient {
  recordCheckIn(
    gymId: string,
    row: QueueRow,
  ): Promise<{ data: RecordCheckInRpcResponse | null; error: { message: string } | null }>;
}

export interface QueueStore {
  listUnsynced(): Promise<QueueRow[]>;
  deleteUnsynced(clientId: string): Promise<void>;
}

export interface FlushQueueOutcome {
  attempted: number;
  flushed: number;
  rejectedCount: number;
  remainingCount: number;
  errorMessage: string | null;
}

/**
 * Compare dotted semver strings (e.g. "1.0.0" vs "1.2.0").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = a
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function isVersionOutdated(
  currentVersion: string,
  minScannerVersion: string | null | undefined,
): boolean {
  if (!minScannerVersion || !minScannerVersion.trim()) {
    return false;
  }
  return compareSemver(currentVersion, minScannerVersion) < 0;
}

export async function flushQueueCore(
  store: QueueStore,
  rpcClient: CheckInRpcClient,
  gymId: string,
): Promise<FlushQueueOutcome> {
  const rows = await store.listUnsynced();
  let flushed = 0;
  let rejectedCount = 0;
  let errorMessage: string | null = null;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;

    try {
      const { data, error } = await rpcClient.recordCheckIn(gymId, row);
      if (error) {
        errorMessage = error.message;
        return {
          attempted: i + 1,
          flushed,
          rejectedCount,
          remainingCount: rows.length - flushed,
          errorMessage,
        };
      }

      const kind = data?.result;
      if (kind === "rejected") {
        rejectedCount += 1;
      }

      // Remove handled rows (recorded, duplicate, unknown, rejected) so they don't block the queue.
      await store.deleteUnsynced(row.client_id);
      flushed += 1;
    } catch (err) {
      errorMessage =
        err instanceof Error ? err.message : "Network error while syncing check-ins";
      return {
        attempted: i + 1,
        flushed,
        rejectedCount,
        remainingCount: rows.length - flushed,
        errorMessage,
      };
    }
  }

  return {
    attempted: rows.length,
    flushed,
    rejectedCount,
    remainingCount: 0,
    errorMessage: null,
  };
}
