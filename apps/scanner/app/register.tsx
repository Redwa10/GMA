import NetInfo from "@react-native-community/netinfo";
import { ETHIOPIAN_PHONE_REGEX } from "@gympass/shared";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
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
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  normalizeEthiopianPhone,
  PAYMENT_METHOD_OPTIONS,
  submitScannerRegistration,
  type PaymentMethod,
} from "@/lib/billing";
import { formatEthiopianDate } from "@/lib/checkin";
import { getGymDb, listCachedPlans, type CachedPlan } from "@/lib/db";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

interface CreatedSummary {
  memberId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  planName: string;
  startDate: string;
  endDate: string;
}

export default function RegisterMemberScreen() {
  const router = useRouter();
  const { selectedGym } = useSession();

  const [isOnline, setIsOnline] = useState(true);
  const [plans, setPlans] = useState<CachedPlan[]>([]);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+251");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedSummary | null>(null);

  const requestIdRef = useRef<string>(Crypto.randomUUID());

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOnline(state.isConnected !== false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!selectedGym) return;
    let cancelled = false;
    (async () => {
      const db = await getGymDb(selectedGym.gymId);
      const cachedPlans = await listCachedPlans(db);
      if (cancelled) return;
      setPlans(cachedPlans);
      if (cachedPlans[0]) {
        setSelectedPlanId(cachedPlans[0].id);
        setAmountInput(String(cachedPlans[0].price_birr));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedGym]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const parsedAmount = Number.parseFloat(amountInput);
  const amountMismatch =
    selectedPlan !== null &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    Math.abs(parsedAmount - selectedPlan.price_birr) > 0.009;

  async function handleSubmit() {
    if (!selectedGym || !selectedPlan) return;
    setErrorMsg(null);

    if (!isOnline) {
      setErrorMsg("Needs internet to register a new member.");
      return;
    }

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setErrorMsg("Member full name is required.");
      return;
    }

    const formattedPhone = normalizeEthiopianPhone(phone);
    setPhone(formattedPhone);
    if (!ETHIOPIAN_PHONE_REGEX.test(formattedPhone)) {
      setErrorMsg("Phone must match +2519XXXXXXXX or +2517XXXXXXXX.");
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg("Amount must be greater than 0 ETB.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitScannerRegistration({
        gymId: selectedGym.gymId,
        requestId: requestIdRef.current,
        fullName: trimmedName,
        phone: formattedPhone,
        plan: selectedPlan,
        amountBirr: parsedAmount,
        paymentMethod,
      });

      if (!res.ok) {
        setErrorMsg(res.errorMessage);
        return;
      }

      if (res.result === "exists") {
        router.replace(`/member/${res.memberId}`);
        return;
      }

      setCreated({
        memberId: res.memberId,
        memberCode: res.memberCode,
        fullName: trimmedName,
        phone: formattedPhone,
        planName: selectedPlan.name,
        startDate: res.startDate,
        endDate: res.endDate,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (!selectedGym) return null;

  if (created) {
    return (
      <SafeAreaView style={ui.screen}>
        <ScrollView
          contentContainerStyle={ui.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: 4 }}>
            <Text style={ui.eyebrow}>Registration Complete</Text>
            <Text style={ui.title}>Member Pass Ready</Text>
          </View>

          <View style={[ui.card, { alignItems: "center", gap: 14 }]}>
            <View style={styles.qrBox}>
              <QRCode value={created.memberCode} size={190} />
            </View>
            <Text style={styles.createdName}>{created.fullName}</Text>
            <Text style={styles.createdCode}>{created.memberCode}</Text>
            <Text style={ui.body}>
              {created.phone} · {created.planName}
            </Text>
            <Text style={styles.validityText}>
              {formatEthiopianDate(created.startDate)} →{" "}
              {formatEthiopianDate(created.endDate)}
            </Text>
            <View style={styles.infoNote}>
              <Text style={styles.infoNoteText}>
                Member sets their mandatory profile photo when opening the
                Member App.
              </Text>
            </View>
          </View>

          <Pressable
            style={ui.primaryButton}
            onPress={() => router.replace(`/member/${created.memberId}`)}
          >
            <Text style={ui.primaryButtonText}>Open Member Quick View</Text>
          </Pressable>

          <Pressable
            style={ui.secondaryButton}
            onPress={() => router.replace("/scan")}
          >
            <Text style={ui.secondaryButtonText}>Back to Scanner</Text>
          </Pressable>
        </ScrollView>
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
          <Text style={ui.eyebrow}>{selectedGym.gymName}</Text>
          <Text style={ui.title}>Register Member</Text>
          <Text style={ui.body}>
            Starts today. Members upload their mandatory profile photo in the
            Member App.
          </Text>
        </View>

        {!isOnline ? (
          <View style={ui.warningBox}>
            <Text style={ui.warningText}>
              Needs internet. Registration is online-only in v1 and cannot be
              queued offline.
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
            <Text style={ui.label}>Full Name</Text>
            <TextInput
              style={ui.input}
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g. Abebe Bikila"
              placeholderTextColor={colors.outline}
            />

            <Text style={ui.label}>Phone Number</Text>
            <TextInput
              style={ui.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="+251911223344"
              placeholderTextColor={colors.outline}
            />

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
          onPress={() => void handleSubmit()}
          disabled={!isOnline || submitting || !selectedPlan}
        >
          {submitting ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={ui.primaryButtonText}>Register Member</Text>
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
  qrBox: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  createdName: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  createdCode: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: 1,
  },
  validityText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.onSurface,
  },
  infoNote: {
    backgroundColor: colors.surfaceLow,
    borderRadius: 12,
    padding: 12,
    width: "100%",
  },
  infoNoteText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: "center",
    lineHeight: 18,
  },
});
