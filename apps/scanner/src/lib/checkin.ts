import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import {
  calculateMembershipStatus,
  formatTime,
  MEMBER_CODE_REGEX,
  todayInGymTz,
  type MemberAccessStatus,
  type MembershipStatusResult,
} from "@gympass/shared";
import { ETHIOPIAN_MONTH_NAMES_EN, toEthiopian } from "@gympass/shared/calendar";
import * as Crypto from "expo-crypto";
import { DEVICE_ID_STORAGE_KEY } from "./constants";
import {
  countUnsyncedCheckIns,
  deleteLocalCheckInHistory,
  deleteUnsyncedCheckIn,
  enqueueCheckIn,
  findCachedMemberByCode,
  getCachedGymSettings,
  getGymDb,
  getLocalRecentScanAt,
  isCheckInUnsynced,
  recordLocalCheckInHistory,
  upsertLocalRecentScan,
  type CachedGymSettings,
  type CachedMember,
} from "./db";
import { supabase } from "./supabase";
import {
  undoCheckInCore,
  type RecordCheckInRpcResponse,
  type ServerCheckInResultKind,
  type UndoCheckInResult,
} from "./sync-core";

let cachedDeviceId: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  const stored = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (stored) {
    cachedDeviceId = stored;
    return stored;
  }
  const generated = Crypto.randomUUID();
  await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
  cachedDeviceId = generated;
  return generated;
}

export function formatEthiopianDate(isoDate: string): string {
  const eth = toEthiopian(isoDate);
  const monthName = ETHIOPIAN_MONTH_NAMES_EN[eth.month - 1] ?? `Month ${eth.month}`;
  return `${monthName} ${eth.day}, ${eth.year} E.C.`;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

export type EvaluatedScanResult =
  | {
      kind: "green";
      member: CachedMember;
      statusResult: MembershipStatusResult;
      gym: CachedGymSettings;
    }
  | {
      kind: "orange";
      member: CachedMember;
      statusResult: MembershipStatusResult;
      gym: CachedGymSettings;
    }
  | {
      kind: "red";
      member: CachedMember;
      statusResult: MembershipStatusResult;
      gym: CachedGymSettings;
    }
  | {
      kind: "blue";
      member: CachedMember;
      duplicateTimeLabel: string;
      statusResult: MembershipStatusResult;
      gym: CachedGymSettings;
    }
  | {
      kind: "unknown";
      rawCode: string;
    };

export async function evaluateMemberScan(
  gymId: string,
  rawCode: string,
): Promise<EvaluatedScanResult> {
  const code = rawCode.trim().toUpperCase();
  if (!MEMBER_CODE_REGEX.test(code)) {
    return { kind: "unknown", rawCode: code };
  }

  const db = await getGymDb(gymId);
  const [member, gym] = await Promise.all([
    findCachedMemberByCode(db, code),
    getCachedGymSettings(db),
  ]);

  if (!member || !gym) {
    return { kind: "unknown", rawCode: code };
  }

  return evaluateCachedMember(gymId, member, gym);
}

export async function evaluateCachedMember(
  gymId: string,
  member: CachedMember,
  gym?: CachedGymSettings,
): Promise<Exclude<EvaluatedScanResult, { kind: "unknown" }>> {
  const db = await getGymDb(gymId);
  const resolvedGym = gym ?? (await getCachedGymSettings(db));
  if (!resolvedGym) {
    throw new Error("Gym settings are not cached on this device yet.");
  }

  const timezone = resolvedGym.timezone || "Africa/Addis_Ababa";
  const clockStyle: "standard" | "ethiopian" =
    resolvedGym.clock_style === "ethiopian" ? "ethiopian" : "standard";
  const today = todayInGymTz(timezone);

  const statusResult = calculateMembershipStatus({
    effectiveEndDate: member.effective_end_date,
    today,
    expiringThresholdDays: resolvedGym.expiring_threshold_days,
    graceDays: resolvedGym.grace_days,
  });

  const recentScanIso = await getLocalRecentScanAt(db, member.member_code);
  if (recentScanIso) {
    const diffMs = Date.now() - new Date(recentScanIso).getTime();
    const windowMs = resolvedGym.duplicate_scan_window_mins * 60 * 1000;
    if (diffMs >= 0 && diffMs < windowMs) {
      return {
        kind: "blue",
        member,
        duplicateTimeLabel: formatTime(new Date(recentScanIso), clockStyle, {
          timezone,
        }),
        statusResult,
        gym: resolvedGym,
      };
    }
  }

  if (statusResult.status === "active") {
    return { kind: "green", member, statusResult, gym: resolvedGym };
  }
  if (statusResult.status === "expiring" || statusResult.status === "grace") {
    return { kind: "orange", member, statusResult, gym: resolvedGym };
  }
  return { kind: "red", member, statusResult, gym: resolvedGym };
}

export interface RecordCheckInResult {
  synced: boolean;
  pendingCount: number;
  errorMessage: string | null;
  serverResult: ServerCheckInResultKind | null;
}

export async function recordLocalAndTrySyncCheckIn(params: {
  gymId: string;
  member: CachedMember;
  outcome: "admitted" | "override" | "denied";
  overrideReason?: string | null;
  source: "scanner_app" | "manual";
  clientStatus: MemberAccessStatus;
}): Promise<RecordCheckInResult> {
  const db = await getGymDb(params.gymId);
  const clientId = Crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const deviceId = await getDeviceId();
  const overrideReason = params.overrideReason?.trim() || null;

  await enqueueCheckIn(db, {
    client_id: clientId,
    member_code: params.member.member_code,
    checked_in_at: nowIso,
    device_now: nowIso,
    source: params.source,
    outcome: params.outcome,
    override_reason: overrideReason,
    client_status: params.clientStatus,
    device_id: deviceId,
    created_at: nowIso,
  });

  if (params.outcome === "admitted" || params.outcome === "override") {
    const gym = await getCachedGymSettings(db);
    const timezone = gym?.timezone || "Africa/Addis_Ababa";
    const checkedInDate = todayInGymTz(timezone, new Date(nowIso));
    await Promise.all([
      upsertLocalRecentScan(db, params.member.member_code, nowIso),
      recordLocalCheckInHistory(db, {
        client_id: clientId,
        member_id: params.member.id,
        member_code: params.member.member_code,
        full_name: params.member.full_name,
        outcome: params.outcome,
        source: params.source,
        checked_in_at: nowIso,
        checked_in_date: checkedInDate,
      }),
    ]);
  }

  let synced = false;
  let errorMessage: string | null = null;
  let serverResult: ServerCheckInResultKind | null = null;

  try {
    const net = await NetInfo.fetch();
    // Only skip if explicitly disconnected; do not gate on isInternetReachable
    // which can false-negative on Android Wi-Fi / cellular networks.
    if (net.isConnected !== false) {
      const { data, error } = await supabase.rpc("record_check_in", {
        p_gym_id: params.gymId,
        p_client_id: clientId,
        p_member_code: params.member.member_code,
        p_checked_in_at: nowIso,
        p_device_now: nowIso,
        p_source: params.source,
        p_section: null,
        p_outcome: params.outcome,
        p_override_reason: overrideReason,
        p_client_status: params.clientStatus,
        p_device_id: deviceId,
      });

      if (error) {
        errorMessage = error.message;
      } else {
        const parsed = (data ?? {}) as RecordCheckInRpcResponse;
        serverResult = parsed.result ?? "recorded";
        await deleteUnsyncedCheckIn(db, clientId);
        synced = true;
        if (serverResult === "rejected") {
          errorMessage = `Server rejected check-in (${parsed.reason ?? "expired"}). Refresh cache.`;
        }
      }
    }
  } catch (err) {
    errorMessage =
      err instanceof Error ? err.message : "Network error while syncing check-in";
  }

  const pendingCount = await countUnsyncedCheckIns(db);
  return { synced, pendingCount, errorMessage, serverResult };
}

export async function undoScannerCheckIn(params: {
  gymId: string;
  clientId: string;
  memberCode: string;
  reason: string;
}): Promise<UndoCheckInResult> {
  const db = await getGymDb(params.gymId);
  const [unsynced, net] = await Promise.all([
    isCheckInUnsynced(db, params.clientId),
    NetInfo.fetch(),
  ]);

  return undoCheckInCore({
    gymId: params.gymId,
    clientId: params.clientId,
    memberCode: params.memberCode,
    reason: params.reason,
    requestId: Crypto.randomUUID(),
    isUnsynced: unsynced,
    isConnected: net.isConnected !== false,
    deleteUnsyncedLocal: (cid) => deleteUnsyncedCheckIn(db, cid),
    deleteHistoryLocal: (cid, code) => deleteLocalCheckInHistory(db, cid, code),
    voidCheckInRemote: async (args) => {
      const { error } = await supabase.rpc("void_check_in", {
        p_gym_id: args.gymId,
        p_request_id: args.requestId,
        p_check_in_id: args.checkInId,
        p_reason: args.reason,
      });
      return { error: error ? { message: error.message } : null };
    },
  });
}
