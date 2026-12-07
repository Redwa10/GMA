import NetInfo from "@react-native-community/netinfo";
import { useAudioPlayer } from "expo-audio";
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { useKeepAwake } from "expo-keep-awake";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScanResultOverlay } from "@/components/ScanResultOverlay";
import { UndoCheckInModal } from "@/components/UndoCheckInModal";
import {
  evaluateMemberScan,
  recordLocalAndTrySyncCheckIn,
  undoScannerCheckIn,
  type EvaluatedScanResult,
} from "@/lib/checkin";
import {
  AUTO_RESET_RESULT_MS,
  STALE_SYNC_WARNING_HOURS,
  UNDO_WINDOW_MINUTES,
} from "@/lib/constants";
import {
  countCachedMembers,
  getGymDb,
  getLastLocalCheckIn,
  type LocalCheckInRecord,
} from "@/lib/db";
import { checkMinScannerVersion, useQueueSyncWorker } from "@/lib/queue";
import { isCheckInWithinUndoWindow } from "@/lib/sync-core";
import { useSession } from "@/lib/session";
import { getLastSyncAt, runScannerSync } from "@/lib/sync";
import { colors, ui } from "@/lib/theme";

const admittedSound = require("../assets/sounds/admitted.wav");
const warningSound = require("../assets/sounds/warning.wav");
const alertSound = require("../assets/sounds/alert.wav");

export default function ScanScreen() {
  useKeepAwake();

  const router = useRouter();
  const { selectedGym } = useSession();
  const [permission, requestPermission] = useCameraPermissions();

  const admittedPlayer = useAudioPlayer(admittedSound);
  const warningPlayer = useAudioPlayer(warningSound);
  const alertPlayer = useAudioPlayer(alertSound);

  const [torchOn, setTorchOn] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [memberCount, setMemberCount] = useState<number>(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const {
    pendingCount,
    setPendingCount,
    flushing,
    lastSyncError,
    setLastSyncError,
    refreshPendingCount,
    flushNow,
  } = useQueueSyncWorker(selectedGym?.gymId ?? null);

  const [activeResult, setActiveResult] = useState<EvaluatedScanResult | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [lastCheckIn, setLastCheckIn] = useState<LocalCheckInRecord | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoSubmitting, setUndoSubmitting] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const scanLockRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadStatus = useCallback(async () => {
    if (!selectedGym) return;
    const db = await getGymDb(selectedGym.gymId);
    const [members, syncAt, , latest] = await Promise.all([
      countCachedMembers(db),
      getLastSyncAt(selectedGym.gymId),
      refreshPendingCount(),
      getLastLocalCheckIn(db),
    ]);
    setMemberCount(members);
    setLastSyncAt(syncAt);
    setLastCheckIn(latest);
  }, [refreshPendingCount, selectedGym]);

  useFocusEffect(
    useCallback(() => {
      void loadStatus();
      void checkMinScannerVersion().then((v) => {
        if (v.outdated) {
          router.replace("/update-required");
        }
      });
    }, [loadStatus, router]),
  );

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setIsOnline(state.isConnected !== false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const clearResult = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setActiveResult(null);
    setSubmitting(false);
    scanLockRef.current = false;
  }, []);

  const playChime = useCallback(
    (kind: EvaluatedScanResult["kind"]) => {
      try {
        const player =
          kind === "green"
            ? admittedPlayer
            : kind === "orange"
              ? warningPlayer
              : alertPlayer;
        void player.seekTo(0).then(() => {
          player.play();
        });
      } catch {
        // Audio feedback is best-effort
      }
    },
    [admittedPlayer, alertPlayer, warningPlayer],
  );

  const handleBarcodeScanned = useCallback(
    async ({ data }: BarcodeScanningResult) => {
      if (!selectedGym || scanLockRef.current || activeResult !== null) {
        return;
      }
      scanLockRef.current = true;

      try {
        const evaluated = await evaluateMemberScan(selectedGym.gymId, data);
        setActiveResult(evaluated);
        playChime(evaluated.kind);

        if (evaluated.kind === "green") {
          const rec = await recordLocalAndTrySyncCheckIn({
            gymId: selectedGym.gymId,
            member: evaluated.member,
            outcome: "admitted",
            source: "scanner_app",
            clientStatus: evaluated.statusResult.status,
          });
          setPendingCount(rec.pendingCount);
          if (rec.errorMessage) {
            setLastSyncError(rec.errorMessage);
          } else if (rec.synced) {
            setLastSyncError(null);
          }
          void loadStatus();
          resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
        } else if (evaluated.kind === "blue") {
          resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
        }
      } catch {
        scanLockRef.current = false;
      }
    },
    [activeResult, clearResult, playChime, selectedGym, setLastSyncError, setPendingCount],
  );

  async function handleOrangeContinue() {
    if (!selectedGym || !activeResult || activeResult.kind !== "orange") return;
    setSubmitting(true);
    try {
      const rec = await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "admitted",
        source: "scanner_app",
        clientStatus: activeResult.statusResult.status,
      });
      setPendingCount(rec.pendingCount);
      if (rec.errorMessage) {
        setLastSyncError(rec.errorMessage);
      } else if (rec.synced) {
        setLastSyncError(null);
      }
      await loadStatus();
    } finally {
      clearResult();
    }
  }

  async function handleConfirmUndo(reason: string) {
    if (!selectedGym || !lastCheckIn) return;
    setUndoSubmitting(true);
    setUndoError(null);
    try {
      const res = await undoScannerCheckIn({
        gymId: selectedGym.gymId,
        clientId: lastCheckIn.client_id,
        memberCode: lastCheckIn.member_code,
        reason,
      });
      if (!res.ok) {
        setUndoError(res.errorMessage ?? "Unable to undo check-in.");
        return;
      }
      setUndoOpen(false);
      await loadStatus();
    } finally {
      setUndoSubmitting(false);
    }
  }

  async function handleRedCancel() {
    if (!selectedGym || !activeResult || activeResult.kind !== "red") return;
    setSubmitting(true);
    try {
      const rec = await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "denied",
        source: "scanner_app",
        clientStatus: activeResult.statusResult.status,
      });
      setPendingCount(rec.pendingCount);
      if (rec.errorMessage) {
        setLastSyncError(rec.errorMessage);
      } else if (rec.synced) {
        setLastSyncError(null);
      }
      await loadStatus();
    } finally {
      clearResult();
    }
  }

  async function handleRedAllowOnce(reason: string) {
    if (!selectedGym || !activeResult || activeResult.kind !== "red") return;
    setSubmitting(true);
    try {
      const rec = await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "override",
        overrideReason: reason,
        source: "scanner_app",
        clientStatus: activeResult.statusResult.status,
      });
      setPendingCount(rec.pendingCount);
      if (rec.errorMessage) {
        setLastSyncError(rec.errorMessage);
      } else if (rec.synced) {
        setLastSyncError(null);
      }
      await loadStatus();
    } finally {
      clearResult();
    }
  }

  async function handleRefreshSync() {
    if (!selectedGym || syncing) return;
    setSyncing(true);
    try {
      await flushNow();
      await runScannerSync(selectedGym.gymId);
      await loadStatus();
    } catch (err) {
      setLastSyncError(
        err instanceof Error ? err.message : "Sync failed. Check connection.",
      );
    } finally {
      setSyncing(false);
    }
  }

  if (!selectedGym) {
    return null;
  }

  const lastSyncDate = lastSyncAt ? new Date(lastSyncAt) : null;
  const isStale =
    lastSyncDate !== null &&
    Date.now() - lastSyncDate.getTime() >
      STALE_SYNC_WARNING_HOURS * 60 * 60 * 1000;

  return (
    <SafeAreaView style={styles.root}>
      {/* Top Status Bar */}
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.gymName} numberOfLines={1}>
            {selectedGym.gymName}
          </Text>
          <Text style={styles.subText} numberOfLines={1}>
            {memberCount} members cached ·{" "}
            {pendingCount > 0 ? `${pendingCount} queued` : "All synced"}
          </Text>
        </View>

        <View
          style={[
            styles.netPill,
            { backgroundColor: isOnline ? "#dcfce7" : "#fef3c7" },
          ]}
        >
          <View
            style={[
              styles.netDot,
              { backgroundColor: isOnline ? "#16a34a" : "#d97706" },
            ]}
          />
          <Text
            style={[
              styles.netText,
              { color: isOnline ? "#15803d" : "#b45309" },
            ]}
          >
            {isOnline ? "Online" : "Offline"}
          </Text>
        </View>
      </View>

      {isStale ? (
        <View style={styles.staleBanner}>
          <Text style={styles.staleText}>
            Sync is over {STALE_SYNC_WARNING_HOURS}h old. Tap Refresh when online.
          </Text>
        </View>
      ) : null}

      {lastSyncError ? (
        <Pressable
          style={styles.syncErrorBanner}
          onPress={() => setLastSyncError(null)}
        >
          <Text style={styles.syncErrorText} numberOfLines={2}>
            Sync error: {lastSyncError} (tap to dismiss)
          </Text>
        </Pressable>
      ) : null}

      {/* Camera Viewfinder */}
      <View style={styles.cameraContainer}>
        {!permission ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.primaryContainer} />
          </View>
        ) : !permission.granted ? (
          <View style={[styles.centered, { padding: 24, gap: 12 }]}>
            <Text style={styles.permTitle}>Camera access required</Text>
            <Text style={styles.permBody}>
              Allow camera access to scan member QR codes at the gate.
            </Text>
            <Pressable
              style={[ui.primaryButton, { width: "100%" }]}
              onPress={() => void requestPermission()}
            >
              <Text style={ui.primaryButtonText}>Allow Camera</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={
                activeResult === null ? (e) => void handleBarcodeScanned(e) : undefined
              }
            />
            <View style={styles.reticleWrapper} pointerEvents="none">
              <View style={styles.reticle} />
              <Text style={styles.reticleHint}>
                Point camera at member QR code
              </Text>
            </View>
          </>
        )}
      </View>

      {/* Bottom Controls */}
      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Pressable
            style={styles.lookupBtn}
            onPress={() => router.push("/lookup")}
          >
            <Text style={styles.lookupBtnText}>Search / Manual Check-In</Text>
          </Pressable>

          <Pressable
            style={[styles.iconBtn, torchOn && styles.iconBtnActive]}
            onPress={() => setTorchOn((v) => !v)}
          >
            <Text
              style={[
                styles.iconBtnText,
                torchOn && { color: colors.onPrimary },
              ]}
            >
              {torchOn ? "Flash On" : "Flash"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.secondaryRow}>
          <Pressable
            style={styles.smallAction}
            onPress={() => void handleRefreshSync()}
            disabled={syncing || flushing}
          >
            <Text style={styles.smallActionText}>
              {syncing || flushing
                ? "Syncing..."
                : pendingCount > 0
                  ? `Sync Now (${pendingCount})`
                  : "Refresh Cache"}
            </Text>
          </Pressable>

          {lastCheckIn &&
          isCheckInWithinUndoWindow(
            lastCheckIn.checked_in_at,
            Date.now(),
            UNDO_WINDOW_MINUTES,
          ) ? (
            <Pressable
              style={[styles.smallAction, { backgroundColor: "#5b2121" }]}
              onPress={() => {
                setUndoError(null);
                setUndoOpen(true);
              }}
            >
              <Text style={[styles.smallActionText, { color: "#ffdad6" }]}>
                Undo Last
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={styles.smallAction}
            onPress={() => router.push("/register")}
          >
            <Text style={styles.smallActionText}>+ Register</Text>
          </Pressable>

          <Pressable
            style={styles.smallAction}
            onPress={() => router.push("/settings")}
          >
            <Text style={styles.smallActionText}>Settings</Text>
          </Pressable>
        </View>
      </View>

      {lastCheckIn ? (
        <UndoCheckInModal
          visible={undoOpen}
          memberName={lastCheckIn.full_name}
          memberCode={lastCheckIn.member_code}
          submitting={undoSubmitting}
          errorMsg={undoError}
          onClose={() => setUndoOpen(false)}
          onConfirm={(reason) => void handleConfirmUndo(reason)}
        />
      ) : null}

      {activeResult ? (
        <ScanResultOverlay
          result={activeResult}
          submitting={submitting}
          onReset={clearResult}
          onOrangeContinue={() => void handleOrangeContinue()}
          onRedCancel={() => void handleRedCancel()}
          onRedAllowOnce={(reason) => void handleRedAllowOnce(reason)}
          onRenew={(memberId) => {
            clearResult();
            router.push(`/renew/${memberId}`);
          }}
          onOpenLookup={() => {
            clearResult();
            router.push("/lookup");
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0f1716",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: "#161d1c",
  },
  gymName: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "800",
  },
  subText: {
    color: "#bbcac7",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  netPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  netDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  netText: {
    fontSize: 12,
    fontWeight: "800",
  },
  staleBanner: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  staleText: {
    color: "#b45309",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  syncErrorBanner: {
    backgroundColor: "#ffdad6",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  syncErrorText: {
    color: "#93000a",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  cameraContainer: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  permTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  permBody: {
    color: "#bbcac7",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  reticleWrapper: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  reticle: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "#50dbce",
    backgroundColor: "transparent",
  },
  reticleHint: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
  footer: {
    backgroundColor: "#161d1c",
    padding: 16,
    gap: 10,
  },
  footerRow: {
    flexDirection: "row",
    gap: 10,
  },
  lookupBtn: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  lookupBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  iconBtn: {
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "#2b3231",
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnActive: {
    backgroundColor: colors.primaryContainer,
  },
  iconBtnText: {
    color: "#ecf2f0",
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  smallAction: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#232a29",
    alignItems: "center",
    justifyContent: "center",
  },
  smallActionText: {
    color: "#bbcac7",
    fontSize: 12,
    fontWeight: "700",
  },
});
