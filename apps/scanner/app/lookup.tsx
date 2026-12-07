import {
  calculateMembershipStatus,
  todayInGymTz,
  type MemberAccessStatus,
} from "@gympass/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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
import { formatEthiopianDate, getInitials } from "@/lib/checkin";
import {
  getCachedGymSettings,
  getGymDb,
  searchCachedMembers,
  type CachedGymSettings,
  type CachedMember,
} from "@/lib/db";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

type FilterChip = "all" | "active" | "expiring" | "expired";

const CHIPS: Array<{ key: FilterChip; label: string }> = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "expiring", label: "Expiring" },
  { key: "expired", label: "Expired" },
];

export default function LookupScreen() {
  const router = useRouter();
  const { selectedGym } = useSession();

  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<FilterChip>("all");
  const [members, setMembers] = useState<CachedMember[]>([]);
  const [gymSettings, setGymSettings] = useState<CachedGymSettings | null>(null);

  const runSearch = useCallback(
    async (q: string) => {
      if (!selectedGym) return;
      const db = await getGymDb(selectedGym.gymId);
      const [rows, gym] = await Promise.all([
        searchCachedMembers(db, q, 80),
        gymSettings ? Promise.resolve(gymSettings) : getCachedGymSettings(db),
      ]);
      if (gym && !gymSettings) setGymSettings(gym);
      setMembers(rows);
    },
    [gymSettings, selectedGym],
  );

  useFocusEffect(
    useCallback(() => {
      void runSearch(query);
    }, [query, runSearch]),
  );

  const timezone = gymSettings?.timezone || "Africa/Addis_Ababa";
  const today = todayInGymTz(timezone);

  const enriched = useMemo(() => {
    return members
      .map((item) => {
        const st = calculateMembershipStatus({
          effectiveEndDate: item.effective_end_date,
          today,
          expiringThresholdDays: gymSettings?.expiring_threshold_days,
          graceDays: gymSettings?.grace_days,
        });
        return { item, st };
      })
      .filter(({ st }) => {
        if (chip === "all") return true;
        if (chip === "expiring") {
          return st.status === "expiring" || st.status === "grace";
        }
        return st.status === (chip as MemberAccessStatus);
      });
  }, [chip, gymSettings?.expiring_threshold_days, gymSettings?.grace_days, members, today]);

  if (!selectedGym) return null;

  return (
    <SafeAreaView style={ui.screen}>
      <View style={styles.topBar}>
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back to Scanner</Text>
          </Pressable>
          <Pressable
            style={styles.registerBtn}
            onPress={() => router.push("/register")}
          >
            <Text style={styles.registerBtnText}>+ Register</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>Member Search</Text>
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

        <View style={styles.chipsRow}>
          {CHIPS.map((c) => {
            const active = chip === c.key;
            return (
              <Pressable
                key={c.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setChip(c.key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={enriched}
        keyExtractor={({ item }) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No cached members match</Text>
            <Text style={ui.body}>
              Try another name, phone number, M-code, or status filter.
            </Text>
          </View>
        }
        renderItem={({ item: { item, st } }) => {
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
              onPress={() => router.push(`/member/${item.id}`)}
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
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  registerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  registerBtnText: {
    color: colors.onPrimary,
    fontSize: 12,
    fontWeight: "700",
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
    gap: 10,
  },
  chipsRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surfaceContainer,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
  },
  chipTextActive: {
    color: colors.onPrimary,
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
