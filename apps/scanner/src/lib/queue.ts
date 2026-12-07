import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import Constants from "expo-constants";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  MIN_SCANNER_VERSION_STORAGE_KEY,
  QUEUE_FLUSH_INTERVAL_MS,
} from "./constants";
import {
  countUnsyncedCheckIns,
  deleteUnsyncedCheckIn,
  getGymDb,
  listUnsyncedCheckIns,
} from "./db";
import { supabase } from "./supabase";
import {
  flushQueueCore,
  isVersionOutdated,
  type CheckInRpcClient,
  type FlushQueueOutcome,
  type RecordCheckInRpcResponse,
} from "./sync-core";

const pkg = require("../../package.json") as { version?: string };

export function getAppVersion(): string {
  return pkg.version ?? Constants.expoConfig?.version ?? "1.0.0";
}

export async function checkMinScannerVersion(): Promise<{
  outdated: boolean;
  currentVersion: string;
  minVersion: string | null;
}> {
  const currentVersion = getAppVersion();
  let minVersion = await AsyncStorage.getItem(MIN_SCANNER_VERSION_STORAGE_KEY);

  try {
    const net = await NetInfo.fetch();
    if (net.isConnected !== false) {
      const { data, error } = await supabase
        .from("app_config")
        .select("min_scanner_version")
        .eq("id", true)
        .maybeSingle();

      if (!error && data?.min_scanner_version) {
        minVersion = data.min_scanner_version as string;
        await AsyncStorage.setItem(MIN_SCANNER_VERSION_STORAGE_KEY, minVersion);
      }
    }
  } catch {
    // Fall back to cached min_scanner_version when offline
  }

  return {
    outdated: isVersionOutdated(currentVersion, minVersion),
    currentVersion,
    minVersion,
  };
}

let inFlightFlush: Promise<FlushQueueOutcome> | null = null;

export async function flushCheckInQueue(
  gymId: string,
): Promise<FlushQueueOutcome> {
  if (inFlightFlush) {
    return inFlightFlush;
  }

  inFlightFlush = (async () => {
    const db = await getGymDb(gymId);
    const rpcClient: CheckInRpcClient = {
      async recordCheckIn(targetGymId, row) {
        const { data, error } = await supabase.rpc("record_check_in", {
          p_gym_id: targetGymId,
          p_client_id: row.client_id,
          p_member_code: row.member_code,
          p_checked_in_at: row.checked_in_at,
          p_device_now: row.device_now,
          p_source: row.source,
          p_section: null,
          p_outcome: row.outcome,
          p_override_reason: row.override_reason,
          p_client_status: row.client_status,
          p_device_id: row.device_id,
        });
        return {
          data: (data ?? null) as RecordCheckInRpcResponse | null,
          error: error ? { message: error.message } : null,
        };
      },
    };

    return flushQueueCore(
      {
        listUnsynced: () => listUnsyncedCheckIns(db),
        deleteUnsynced: (clientId) => deleteUnsyncedCheckIn(db, clientId),
      },
      rpcClient,
      gymId,
    );
  })().finally(() => {
    inFlightFlush = null;
  });

  return inFlightFlush;
}

export function useQueueSyncWorker(gymId: string | null) {
  const [pendingCount, setPendingCount] = useState(0);
  const [flushing, setFlushing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const pendingRef = useRef(0);

  const refreshPendingCount = useCallback(async () => {
    if (!gymId) return 0;
    const db = await getGymDb(gymId);
    const count = await countUnsyncedCheckIns(db);
    pendingRef.current = count;
    setPendingCount(count);
    return count;
  }, [gymId]);

  const flushNow = useCallback(async () => {
    if (!gymId) return null;
    const net = await NetInfo.fetch();
    if (net.isConnected === false) {
      await refreshPendingCount();
      return null;
    }

    setFlushing(true);
    try {
      const outcome = await flushCheckInQueue(gymId);
      pendingRef.current = outcome.remainingCount;
      setPendingCount(outcome.remainingCount);
      if (outcome.errorMessage) {
        setLastSyncError(outcome.errorMessage);
      } else if (outcome.rejectedCount > 0) {
        setLastSyncError(
          `${outcome.rejectedCount} queued scan(s) rejected by server (expired). Refresh cache.`,
        );
      } else if (outcome.flushed > 0) {
        setLastSyncError(null);
      }
      return outcome;
    } finally {
      setFlushing(false);
    }
  }, [gymId, refreshPendingCount]);

  useEffect(() => {
    if (!gymId) return;

    void refreshPendingCount().then((count) => {
      if (count > 0) {
        void flushNow();
      }
    });

    const netUnsub = NetInfo.addEventListener((state) => {
      if (state.isConnected !== false && pendingRef.current > 0) {
        void flushNow();
      }
    });

    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && pendingRef.current > 0) {
        void flushNow();
      }
    });

    const interval = setInterval(() => {
      if (pendingRef.current > 0) {
        void flushNow();
      }
    }, QUEUE_FLUSH_INTERVAL_MS);

    return () => {
      netUnsub();
      appSub.remove();
      clearInterval(interval);
    };
  }, [flushNow, gymId, refreshPendingCount]);

  return {
    pendingCount,
    setPendingCount: (n: number) => {
      pendingRef.current = n;
      setPendingCount(n);
    },
    flushing,
    lastSyncError,
    setLastSyncError,
    refreshPendingCount,
    flushNow,
  };
}
