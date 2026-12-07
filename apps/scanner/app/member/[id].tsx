import NetInfo from "@react-native-community/netinfo";
import {
  calculateMembershipStatus,
  formatTime,
  todayInGymTz,
} from "@gympass/shared";
import { useAudioPlayer } from "expo-audio";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScanResultOverlay } from "@/components/ScanResultOverlay";
import { UndoCheckInModal } from "@/components/UndoCheckInModal";
import {
  evaluateCachedMember,
  formatEthiopianDate,
  getInitials,
  recordLocalAndTrySyncCheckIn,
  undoScannerCheckIn,
  type EvaluatedScanResult,
} from "@/lib/checkin";
import { AUTO_RESET_RESULT_MS, UNDO_WINDOW_MINUTES } from "@/lib/constants";
import {
  findCachedMemberById,
  getCachedGymSettings,
  getGymDb,
  getTodayMemberCheckInSummary,
  type CachedGymSettings,
  type CachedMember,
  type LocalCheckInRecord,
} from "@/lib/db";
import { useSession } from "@/lib/session";
import { runScannerSync } from "@/lib/sync";
import { isCheckInWithinUndoWindow } from "@/lib/sync-core";
import { colors, ui } from "@/lib/theme";

const admittedSound = require("../../assets/sounds/admitted.wav");
const warningSound = require("../../assets/sounds/warning.wav");
const alertSound = require("../../assets/sounds/alert.wav");

export default function MemberQuickViewScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { selectedGym } = useSession();

  const admittedPlayer = useAudioPlayer(admittedSound);
  const warningPlayer = useAudioPlayer(warningSound);
  const alertPlayer = useAudioPlayer(alertSound);

  const [loading, setLoading] = useState(true);
  const [member, setMember] = useState<CachedMember | null>(null);
  const [gymSettings, setGymSettings] = useState<CachedGymSettings | null>(null);
  const [countToday, setCountToday] = useState(0);
  const [lastTodayCheckIn, setLastTodayCheckIn] =
    useState<LocalCheckInRecord | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeResult, setActiveResult] = useState<EvaluatedScanResult | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  const [undoOpen, setUndoOpen] = useState(false);
  const [undoSubmitting, setUndoSubmitting] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);

  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadMember = useCallback(async () => {
    if (!selectedGym || !id) return;
    const db = await getGymDb(selectedGym.gymId);
    const [m, gym] = await Promise.all([
      findCachedMemberById(db, id),
      getCachedGymSettings(db),
    ]);
    setMember(m);
    setGymSettings(gym);

    if (m) {
      const tz = gym?.timezone || "Africa/Addis_Ababa";
      const todayIso = todayInGymTz(tz);
      const summary = await getTodayMemberCheckInSummary(db, m.id, todayIso);
      setCountToday(summary.countToday);
      setLastTodayCheckIn(summary.lastTodayCheckIn);
    }
    setLoading(false);
  }, [id, selectedGym]);

  useFocusEffect(
    useCallback(() => {
      void loadMember();
    }, [loadMember]),
  );

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const clearResult = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setActiveResult(null);
    setSubmitting(false);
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
        // Best-effort sound
      }
    },
    [admittedPlayer, alertPlayer, warningPlayer],
  );

  async function handleManualCheckIn() {
    if (!selectedGym || !member) return;
    setErrorMsg(null);
    setBannerMsg(null);

    const evaluated = await evaluateCachedMember(
      selectedGym.gymId,
      member,
      gymSettings ?? undefined,
    );
    setActiveResult(evaluated);
    playChime(evaluated.kind);

    if (evaluated.kind === "green") {
      const rec = await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: evaluated.member,
        outcome: "admitted",
        source: "manual",
        clientStatus: evaluated.statusResult.status,
      });
      await loadMember();
      if (rec.errorMessage) setErrorMsg(rec.errorMessage);
      resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
    } else if (evaluated.kind === "blue") {
      resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
    }
  }

  async function handleOrangeContinue() {
    if (!selectedGym || !activeResult || activeResult.kind !== "orange") return;
    setSubmitting(true);
    try {
      const rec = await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "admitted",
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
      await loadMember();
      if (rec.errorMessage) setErrorMsg(rec.errorMessage);
    } finally {
      clearResult();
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
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
      if (rec.errorMessage) setErrorMsg(rec.errorMessage);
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
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
      await loadMember();
      if (rec.errorMessage) setErrorMsg(rec.errorMessage);
    } finally {
      clearResult();
    }
  }

  async function handleRefreshMember() {
    if (!selectedGym || refreshing) return;
    setErrorMsg(null);
    setBannerMsg(null);

    const net = await NetInfo.fetch();
    if (net.isConnected === false) {
      setErrorMsg("Needs internet to refresh member data.");
      return;
    }

    setRefreshing(true);
    try {
      await runScannerSync(selectedGym.gymId);
      await loadMember();
      setBannerMsg("Member cache refreshed.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message}. Needs internet to refresh.`
          : "Needs internet to refresh member data.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function handleConfirmUndo(reason: string) {
    if (!selectedGym || !lastTodayCheckIn) return;
    setUndoSubmitting(true);
    setUndoError(null);
    try {
      const res = await undoScannerCheckIn({
        gymId: selectedGym.gymId,
        clientId: lastTodayCheckIn.client_id,
        memberCode: lastTodayCheckIn.member_code,
        reason,
      });
      if (!res.ok) {
        setUndoError(res.errorMessage ?? "Unable to undo check-in.");
        return;
      }
      setUndoOpen(false);
      setBannerMsg(
        res.mode === "local"
          ? "Removed unsynced check-in from local queue."
          : "Check-in voided on server.",
      );
      await loadMember();
    } finally {
      setUndoSubmitting(false);
    }
  }

  if (!selectedGym) return null;

  if (loading) {
    return (
      <SafeAreaView
        style={[ui.screen, { alignItems: "center", justifyContent: "center" }]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (!member) {
    return (
      <SafeAreaView style={ui.screen}>
        <View style={[ui.container, { justifyContent: "center" }]}>
          <Text style={ui.title}>Member not found</Text>
          <Text style={ui.body}>
            This member is not in the local cache on this phone.
          </Text>
          <Pressable style={ui.primaryButton} onPress={() => router.back()}>
            <Text style={ui.primaryButtonText}>Back to Search</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const timezone = gymSettings?.timezone || "Africa/Addis_Ababa";
  const clockStyle: "standard" | "ethiopian" =
    gymSettings?.clock_style === "ethiopian" ? "ethiopian" : "standard";
  const todayIso = todayInGymTz(timezone);

  const st = calculateMembershipStatus({
    effectiveEndDate: member.effective_end_date,
    today: todayIso,
    expiringThresholdDays: gymSettings?.expiring_threshold_days,
    graceDays: gymSettings?.grace_days,
  });

  const badge =
    st.status === "active"
      ? { bg: "#dcfce7", text: "#15803d", label: `Active · ${st.daysLeft}d left` }
      : st.status === "expiring" || st.status === "grace"
        ? {
            bg: "#fef3c7",
            text: "#b45309",
            label: st.isLastDay
              ? "Last day — Renew at the front desk"
              : `${st.daysLeft}d left — Renew at the front desk`,
          }
        : {
            bg: "#ffdad6",
            text: "#ba1a1a",
            label:
              st.daysLeft !== null
                ? `Expired ${Math.abs(st.daysLeft)}d ago — Renew at the front desk`
                : "Expired — Renew at the front desk",
          };

  const canUndoToday =
    lastTodayCheckIn !== null &&
    isCheckInWithinUndoWindow(
      lastTodayCheckIn.checked_in_at,
      Date.now(),
      UNDO_WINDOW_MINUTES,
    );

  return (
    <SafeAreaView style={ui.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={ui.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back to Search</Text>
        </Pressable>

        {/* Member Header Card */}
        <View style={ui.card}>
          <View style={styles.memberRow}>
            {member.photo_local_uri ? (
              <Image
                source={{ uri: member.photo_local_uri }}
                style={styles.avatar}
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarText}>
                  {getInitials(member.full_name)}
                </Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.memberName}>{member.full_name}</Text>
              <Text style={styles.mono}>{member.member_code}</Text>
              <Text style={styles.phone}>{member.phone}</Text>
            </View>
          </View>

          <View style={[styles.statusBanner, { backgroundColor: badge.bg }]}>
            <Text style={[styles.statusText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaCell}>
              <Text style={ui.label}>Plan</Text>
              <Text style={styles.metaVal}>{member.plan_name ?? "—"}</Text>
            </View>
            <View style={styles.metaCell}>
              <Text style={ui.label}>Valid Until</Text>
              <Text style={styles.metaVal}>
                {member.effective_end_date
                  ? formatEthiopianDate(member.effective_end_date)
                  : "—"}
              </Text>
            </View>
          </View>
        </View>

        {/* Today's Check-In State */}
        <View style={ui.card}>
          <Text style={ui.label}>Today&apos;s Check-In Status</Text>
          {lastTodayCheckIn ? (
            <View style={{ gap: 4 }}>
              <Text style={styles.checkedTodayTitle}>
                Checked in today at{" "}
                {formatTime(lastTodayCheckIn.checked_in_at, clockStyle, {
                  timezone,
                })}
              </Text>
              <Text style={ui.body}>
                {countToday} check-in{countToday === 1 ? "" : "s"} recorded on
                this phone today ({lastTodayCheckIn.outcome})
              </Text>
            </View>
          ) : (
            <Text style={ui.body}>Not checked in today on this phone.</Text>
          )}
        </View>

        {errorMsg ? (
          <View style={ui.errorBox}>
            <Text style={ui.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {bannerMsg ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{bannerMsg}</Text>
          </View>
        ) : null}

        {/* Actions */}
        <Pressable
          style={ui.primaryButton}
          onPress={() => void handleManualCheckIn()}
        >
          <Text style={ui.primaryButtonText}>Manual Check-In</Text>
        </Pressable>

        <Pressable
          style={ui.secondaryButton}
          onPress={() => router.push(`/renew/${member.id}`)}
        >
          <Text style={ui.secondaryButtonText}>Record renewal</Text>
        </Pressable>

        {canUndoToday ? (
          <Pressable
            style={styles.undoBtn}
            onPress={() => {
              setUndoError(null);
              setUndoOpen(true);
            }}
          >
            <Text style={styles.undoBtnText}>Undo Last Check-In</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={[ui.secondaryButton, refreshing && ui.disabled]}
          onPress={() => void handleRefreshMember()}
          disabled={refreshing}
        >
          {refreshing ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text style={ui.secondaryButtonText}>Refresh Member</Text>
          )}
        </Pressable>
      </ScrollView>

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
          onOpenLookup={clearResult}
        />
      ) : null}

      {lastTodayCheckIn ? (
        <UndoCheckInModal
          visible={undoOpen}
          memberName={member.full_name}
          memberCode={member.member_code}
          submitting={undoSubmitting}
          errorMsg={undoError}
          onClose={() => setUndoOpen(false)}
          onConfirm={(reason) => void handleConfirmUndo(reason)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainer,
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: "#72f7ea",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 22,
    fontWeight: "800",
    color: "#00201d",
  },
  memberName: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  mono: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
  },
  phone: {
    fontSize: 13,
    color: colors.outline,
  },
  statusBanner: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "800",
  },
  metaGrid: {
    flexDirection: "row",
    gap: 12,
  },
  metaCell: {
    flex: 1,
    backgroundColor: colors.surfaceLow,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  metaVal: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurface,
  },
  checkedTodayTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.successText,
  },
  successBox: {
    backgroundColor: colors.successBg,
    borderRadius: 12,
    padding: 12,
  },
  successText: {
    color: colors.successText,
    fontSize: 14,
    fontWeight: "600",
  },
  undoBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.errorContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  undoBtnText: {
    color: colors.onErrorContainer,
    fontSize: 15,
    fontWeight: "700",
  },
});
