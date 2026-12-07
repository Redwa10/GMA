import NetInfo from "@react-native-community/netinfo";
import { calculateRenewalDates, todayInGymTz } from "@gympass/shared";
import * as Crypto from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  PAYMENT_METHOD_OPTIONS,
  submitScannerRenewal,
  type PaymentMethod,
} from "@/lib/billing";
import { formatEthiopianDate } from "@/lib/checkin";
import {
  findCachedMemberById,
  getCachedGymSettings,
  getGymDb,
  listCachedPlans,
  type CachedGymSettings,
  type CachedMember,
  type CachedPlan,
} from "@/lib/db";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

export default function RenewMemberScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { selectedGym } = useSession();

  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [member, setMember] = useState<CachedMember | null>(null);
  const [gymSettings, setGymSettings] = useState<CachedGymSettings | null>(null);
  const [plans, setPlans] = useState<CachedPlan[]>([]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [amountInput, setAmountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const requestIdRef = useRef<string>(Crypto.randomUUID());

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOnline(state.isConnected !== false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!selectedGym || !id) return;
    let cancelled = false;
    (async () => {
      const db = await getGymDb(selectedGym.gymId);
      const [m, gym, cachedPlans] = await Promise.all([
        findCachedMemberById(db, id),
        getCachedGymSettings(db),
        listCachedPlans(db),
      ]);
      if (cancelled) return;
      setMember(m);
      setGymSettings(gym);
      setPlans(cachedPlans);
      if (cachedPlans[0]) {
        setSelectedPlanId(cachedPlans[0].id);
        setAmountInput(String(cachedPlans[0].price_birr));
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, selectedGym]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const timezone = gymSettings?.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);

  const previewDates = useMemo(() => {
    if (!member || !selectedPlan) return null;
    return calculateRenewalDates({
      effectiveEndDate: member.effective_end_date,
      today: todayIso,
      durationDays: selectedPlan.duration_days,
    });
  }, [member, selectedPlan, todayIso]);

  const parsedAmount = Number.parseFloat(amountInput);
  const amountMismatch =
    selectedPlan !== null &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Math.abs(parsedAmount - selectedPlan.price_birr) > 0.009;

  async function handleConfirmRenewal() {
    if (!selectedGym || !member || !selectedPlan) return;
    setErrorMsg(null);

    if (!isOnline) {
      setErrorMsg("Needs internet to record a renewal.");
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg("Amount must be greater than 0 ETB.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitScannerRenewal({
        gymId: selectedGym.gymId,
        requestId: requestIdRef.current,
        memberId: member.id,
        plan: selectedPlan,
        amountBirr: parsedAmount,
        paymentMethod,
      });

      if (!res.ok) {
        setErrorMsg(res.errorMessage ?? "Unable to record renewal.");
        return;
      }

      router.replace(`/member/${member.id}`);
    } finally {
      setSubmitting(false);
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
          <Pressable style={ui.primaryButton} onPress={() => router.back()}>
            <Text style={ui.primaryButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={ui.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Cancel</Text>
        </Pressable>

        <View style={{ gap: 4 }}>
          <Text style={ui.eyebrow}>Record Renewal</Text>
          <Text style={ui.title}>{member.full_name}</Text>
          <Text style={ui.body}>
            {member.member_code} · Current expiry:{" "}
            {member.effective_end_date
              ? formatEthiopianDate(member.effective_end_date)
              : "None"}
          </Text>
        </View>

        {!isOnline ? (
          <View style={ui.warningBox}>
            <Text style={ui.warningText}>
              Needs internet. Renewals are online-only in v1 and cannot be queued
              offline.
            </Text>
          </View>
        ) : null}

        {plans.length === 0 ? (
          <View style={ui.errorBox}>
            <Text style={ui.errorText}>
              No active plans cached. Refresh cache while online first.
            </Text>
          </View>
        ) : (
          <View style={ui.card}>
            <Text style={ui.label}>Select Plan</Text>
            <View style={styles.planList}>
              {plans.map((plan) => {
                const active = plan.id === selectedPlanId;
                return (
                  <Pressable
                    key={plan.id}
                    style={[styles.planItem, active && styles.planItemActive]}
                    onPress={() => {
                      setSelectedPlanId(plan.id);
                      setAmountInput(String(plan.price_birr));
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.planName,
                          active && { color: colors.onPrimary },
                        ]}
                      >
                        {plan.name}
                      </Text>
                      <Text
                        style={[
                          styles.planMeta,
                          active && { color: "#cce8e3" },
                        ]}
                      >
                        {plan.duration_days} days
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.planPrice,
                        active && { color: colors.onPrimary },
                      ]}
                    >
                      {plan.price_birr} ETB
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {previewDates ? (
              <View style={styles.previewBox}>
                <Text style={ui.label}>Membership Period</Text>
                <Text style={styles.previewText}>
                  {formatEthiopianDate(previewDates.startDate)} →{" "}
                  {formatEthiopianDate(previewDates.endDate)}
                </Text>
              </View>
            ) : null}

            <Text style={ui.label}>Amount Received (ETB)</Text>
            <TextInput
              style={ui.input}
              value={amountInput}
              onChangeText={setAmountInput}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={colors.outline}
            />

            {amountMismatch && selectedPlan ? (
              <View style={ui.warningBox}>
                <Text style={ui.warningText}>
                  Differs from plan price ({selectedPlan.price_birr} ETB).
                  Expected amount will be logged.
                </Text>
              </View>
            ) : null}

            <Text style={ui.label}>Payment Method</Text>
            <Text style={[ui.body, { fontSize: 12 }]}>
              Record how the gym received the payment
            </Text>
            <View style={styles.methodRow}>
              {PAYMENT_METHOD_OPTIONS.map((opt) => {
                const active = paymentMethod === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.methodChip, active && styles.methodChipActive]}
                    onPress={() => setPaymentMethod(opt.value)}
                  >
                    <Text
                      style={[
                        styles.methodText,
                        active && styles.methodTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {errorMsg ? (
          <View style={ui.errorBox}>
            <Text style={ui.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        <Pressable
          style={[
            ui.primaryButton,
            (!isOnline || submitting || !selectedPlan) && ui.disabled,
          ]}
          onPress={() => void handleConfirmRenewal()}
          disabled={!isOnline || submitting || !selectedPlan}
        >
          {submitting ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={ui.primaryButtonText}>Confirm Renewal</Text>
          )}
        </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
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
  planList: {
    gap: 8,
  },
  planItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  planItemActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  planName: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
  },
  planMeta: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  planPrice: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.onSurface,
  },
  previewBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  previewText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurface,
  },
  methodRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  methodChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  methodChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  methodText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.onSurface,
  },
  methodTextActive: {
    color: colors.onPrimary,
  },
});
