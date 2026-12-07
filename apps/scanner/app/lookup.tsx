import { calculateMembershipStatus, todayInGymTz } from "@gympass/shared";
import { useAudioPlayer } from "expo-audio";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScanResultOverlay } from "@/components/ScanResultOverlay";
import {
  evaluateCachedMember,
  formatEthiopianDate,
  getInitials,
  recordLocalAndTrySyncCheckIn,
  type EvaluatedScanResult,
} from "@/lib/checkin";
import { AUTO_RESET_RESULT_MS } from "@/lib/constants";
import {
  getCachedGymSettings,
  getGymDb,
  searchCachedMembers,
  type CachedGymSettings,
  type CachedMember,
} from "@/lib/db";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

const admittedSound = require("../assets/sounds/admitted.wav");
const warningSound = require("../assets/sounds/warning.wav");
const alertSound = require("../assets/sounds/alert.wav");

export default function LookupScreen() {
  const router = useRouter();
  const { selectedGym } = useSession();

  const admittedPlayer = useAudioPlayer(admittedSound);
  const warningPlayer = useAudioPlayer(warningSound);
  const alertPlayer = useAudioPlayer(alertSound);

  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<CachedMember[]>([]);
  const [gymSettings, setGymSettings] = useState<CachedGymSettings | null>(null);
  const [activeResult, setActiveResult] = useState<EvaluatedScanResult | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runSearch = useCallback(
    async (q: string) => {
      if (!selectedGym) return;
      const db = await getGymDb(selectedGym.gymId);
      const [rows, gym] = await Promise.all([
        searchCachedMembers(db, q, 40),
        gymSettings ? Promise.resolve(gymSettings) : getCachedGymSettings(db),
      ]);
      if (gym && !gymSettings) setGymSettings(gym);
      setMembers(rows);
    },
    [gymSettings, selectedGym],
  );

  useEffect(() => {
    void runSearch(query);
  }, [query, runSearch]);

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

  async function handleSelectMember(member: CachedMember) {
    if (!selectedGym) return;
    const evaluated = await evaluateCachedMember(
      selectedGym.gymId,
      member,
      gymSettings ?? undefined,
    );
    setActiveResult(evaluated);
    playChime(evaluated.kind);

    if (evaluated.kind === "green") {
      await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: evaluated.member,
        outcome: "admitted",
        source: "manual",
        clientStatus: evaluated.statusResult.status,
      });
      resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
    } else if (evaluated.kind === "blue") {
      resetTimerRef.current = setTimeout(clearResult, AUTO_RESET_RESULT_MS);
    }
  }

  async function handleOrangeContinue() {
    if (!selectedGym || !activeResult || activeResult.kind !== "orange") return;
    setSubmitting(true);
    try {
      await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "admitted",
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
    } finally {
      clearResult();
    }
  }

  async function handleRedCancel() {
    if (!selectedGym || !activeResult || activeResult.kind !== "red") return;
    setSubmitting(true);
    try {
      await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "denied",
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
    } finally {
      clearResult();
    }
  }

  async function handleRedAllowOnce(reason: string) {
    if (!selectedGym || !activeResult || activeResult.kind !== "red") return;
    setSubmitting(true);
    try {
      await recordLocalAndTrySyncCheckIn({
        gymId: selectedGym.gymId,
        member: activeResult.member,
        outcome: "override",
        overrideReason: reason,
        source: "manual",
        clientStatus: activeResult.statusResult.status,
      });
    } finally {
      clearResult();
    }
  }

  if (!selectedGym) return null;

  const timezone = gymSettings?.timezone || "Africa/Addis_Ababa";
  const today = todayInGymTz(timezone);

  return (
    <SafeAreaView style={ui.screen}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back to Scanner</Text>
        </Pressable>
        <Text style={styles.title}>Manual Member Lookup</Text>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          style={ui.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, +251 phone, or M-code..."
          placeholderTextColor={colors.outline}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <FlatList
        data={members}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No cached members match</Text>
            <Text style={ui.body}>
              Try another name, phone number, or M-code.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const st = calculateMembershipStatus({
            effectiveEndDate: item.effective_end_date,
            today,
            expiringThresholdDays: gymSettings?.expiring_threshold_days,
            graceDays: gymSettings?.grace_days,
          });

          const pill =
            st.status === "active"
              ? { bg: "#dcfce7", text: "#15803d", label: `${st.daysLeft}d left` }
              : st.status === "expiring" || st.status === "grace"
                ? {
                    bg: "#fef3c7",
                    text: "#b45309",
                    label: st.isLastDay ? "Last day" : `${st.daysLeft}d left`,
                  }
                : { bg: "#ffdad6", text: "#ba1a1a", label: "Expired" };

          return (
            <Pressable
              style={({ pressed }) => [
                styles.rowCard,
                pressed && { opacity: 0.85 },
              ]}
              onPress={() => void handleSelectMember(item)}
            >
              {item.photo_local_uri ? (
                <Image
                  source={{ uri: item.photo_local_uri }}
                  style={styles.avatar}
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarText}>
                    {getInitials(item.full_name)}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.memberName} numberOfLines={1}>
                  {item.full_name}
                </Text>
                <Text style={styles.memberMeta} numberOfLines={1}>
                  {item.member_code} · {item.phone}
                </Text>
                <Text style={styles.memberSub} numberOfLines={1}>
                  {item.plan_name ?? "No plan"} ·{" "}
                  {item.effective_end_date
                    ? formatEthiopianDate(item.effective_end_date)
                    : "—"}
                </Text>
              </View>

              <View style={[styles.pill, { backgroundColor: pill.bg }]}>
                <Text style={[styles.pillText, { color: pill.text }]}>
                  {pill.label}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />

      {activeResult ? (
        <ScanResultOverlay
          result={activeResult}
          submitting={submitting}
          onReset={clearResult}
          onOrangeContinue={() => void handleOrangeContinue()}
          onRedCancel={() => void handleRedCancel()}
          onRedAllowOnce={(reason) => void handleRedAllowOnce(reason)}
          onOpenLookup={clearResult}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 6,
  },
  backBtn: {
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  backText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.onSurface,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  emptyBox: {
    padding: 32,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.onSurface,
  },
  rowCard: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#72f7ea",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#00201d",
  },
  memberName: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
  },
  memberMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
  },
  memberSub: {
    fontSize: 12,
    color: colors.outline,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "800",
  },
});
