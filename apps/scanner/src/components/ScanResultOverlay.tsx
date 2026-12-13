import { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { skin } from "@/constants/skin";
import {
  formatEthiopianDate,
  getInitials,
  type EvaluatedScanResult,
} from "@/lib/checkin";
import {
  ALLOW_ONCE_PRESET_REASONS,
  CHECKIN_EXPIRED_TIMEOUT_SECONDS,
} from "@/lib/constants";
import { colors } from "@/lib/theme";

interface ScanResultOverlayProps {
  result: EvaluatedScanResult;
  submitting: boolean;
  onReset: () => void;
  onOrangeContinue: () => void;
  onRedCancel: () => void;
  onRedAllowOnce: (reason: string) => void;
  onRenew?: (memberId: string) => void;
  onOpenLookup: () => void;
}

const PALETTE = {
  green: { bg: "#0f5132", badgeBg: "#dcfce7", badgeText: "#15803d", label: skin.validBadge },
  orange: { bg: "#92400e", badgeBg: "#fef3c7", badgeText: "#b45309", label: "EXPIRING SOON" },
  red: { bg: "#991b1b", badgeBg: "#ffdad6", badgeText: "#ba1a1a", label: skin.expiredBadge },
  blue: { bg: "#1e40af", badgeBg: "#dbeafe", badgeText: "#1d4ed8", label: "ALREADY CHECKED IN" },
  unknown: { bg: "#2b3231", badgeBg: "#e3eae7", badgeText: "#3c4947", label: "UNKNOWN CODE" },
} as const;

export function ScanResultOverlay({
  result,
  submitting,
  onReset,
  onOrangeContinue,
  onRedCancel,
  onRedAllowOnce,
  onRenew,
  onOpenLookup,
}: ScanResultOverlayProps) {
  const [allowOnceOpen, setAllowOnceOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(CHECKIN_EXPIRED_TIMEOUT_SECONDS);

  useEffect(() => {
    setAllowOnceOpen(false);
    setReason("");
    setReasonError(null);
    setSecondsLeft(CHECKIN_EXPIRED_TIMEOUT_SECONDS);
  }, [result]);

  useEffect(() => {
    if (result.kind !== "red" || allowOnceOpen || submitting) {
      return;
    }

    if (secondsLeft <= 0) {
      onRedCancel();
      return;
    }

    const timer = setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [allowOnceOpen, onRedCancel, result.kind, secondsLeft, submitting]);

  const theme = PALETTE[result.kind];

  if (result.kind === "unknown") {
    return (
      <View style={[styles.backdrop, { backgroundColor: theme.bg }]}>
        <View style={styles.card}>
          <View style={[styles.badge, { backgroundColor: theme.badgeBg }]}>
            <Text style={[styles.badgeText, { color: theme.badgeText }]}>
              {theme.label}
            </Text>
          </View>
          <Text style={styles.name}>{skin.memberNotFound}</Text>
          <Text style={styles.meta}>
            Code <Text style={styles.mono}>{result.rawCode || "—"}</Text>{" "}
            {skin.notInOrgCache}
          </Text>
          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={onReset}>
              <Text style={styles.primaryBtnText}>Try again</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={onOpenLookup}>
              <Text style={styles.secondaryBtnText}>Search by name or phone</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const { member, statusResult } = result;
  const expiryLabel = member.effective_end_date
    ? formatEthiopianDate(member.effective_end_date)
    : "No active plan";

  let statusDetail = "";
  if (result.kind === "green") {
    statusDetail =
      statusResult.daysLeft !== null
        ? `${skin.validStatus} · ${statusResult.daysLeft} days left`
        : skin.validStatus;
  } else if (result.kind === "orange") {
    statusDetail = statusResult.isLastDay
      ? "Last day — Renew at the front desk"
      : `${statusResult.daysLeft ?? 0} days left — Renew at the front desk`;
  } else if (result.kind === "red") {
    statusDetail =
      statusResult.daysLeft !== null
        ? `${skin.expiredStatus} ${Math.abs(statusResult.daysLeft)}d ago — Renew at the front desk`
        : skin.noValidPlanPrompt;
  } else if (result.kind === "blue") {
    statusDetail = `Already checked in at ${result.duplicateTimeLabel}`;
  }

  function handleConfirmAllowOnce() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError("Please select or enter a reason for allowing entry.");
      return;
    }
    setAllowOnceOpen(false);
    onRedAllowOnce(trimmed);
  }

  return (
    <View style={[styles.backdrop, { backgroundColor: theme.bg }]}>
      <ScrollView
        style={styles.cardScroll}
        contentContainerStyle={styles.card}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.badgeRow}>
          <View style={[styles.badge, { backgroundColor: theme.badgeBg }]}>
            <Text style={[styles.badgeText, { color: theme.badgeText }]}>
              {theme.label}
            </Text>
          </View>
          {result.kind === "red" ? (
            <Text style={styles.countdownText}>
              Auto-deny in {secondsLeft}s
            </Text>
          ) : null}
        </View>

        <View style={styles.memberRow}>
          {member.photo_local_uri ? (
            <Image
              source={{ uri: member.photo_local_uri }}
              style={styles.avatar}
            />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarText}>{getInitials(member.full_name)}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{member.full_name}</Text>
            <Text style={styles.mono}>{member.member_code}</Text>
          </View>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>{statusDetail}</Text>
          <Text style={styles.meta}>
            Plan: {member.plan_name ?? "—"} · Valid until {expiryLabel}
          </Text>
        </View>

        <View style={styles.actions}>
          {result.kind === "green" || result.kind === "blue" ? (
            <Pressable style={styles.primaryBtn} onPress={onReset}>
              <Text style={styles.primaryBtnText}>
                {result.kind === "green" ? "Scan next" : "Done"}
              </Text>
            </Pressable>
          ) : null}

          {result.kind === "orange" ? (
            <>
              <Pressable
                style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
                onPress={onOrangeContinue}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>
                  {submitting ? "Recording..." : "Continue"}
                </Text>
              </Pressable>
              {onRenew ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => onRenew(member.id)}
                  disabled={submitting}
                >
                  <Text style={styles.secondaryBtnText}>Record renewal</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {result.kind === "red" ? (
            <>
              {onRenew ? (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() => onRenew(member.id)}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>Renew now</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.secondaryBtn, submitting && { opacity: 0.6 }]}
                onPress={() => setAllowOnceOpen(true)}
                disabled={submitting}
              >
                <Text style={styles.secondaryBtnText}>Allow once (Override)</Text>
              </Pressable>
              <Pressable
                style={[styles.dangerBtn, submitting && { opacity: 0.6 }]}
                onPress={onRedCancel}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>
                  {submitting ? "Recording denial..." : "Cancel (Record denied)"}
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* Allow Once Modal */}
      <Modal
        visible={allowOnceOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAllowOnceOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={styles.cardScroll}
            contentContainerStyle={styles.modalCard}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>Allow once (Override)</Text>
            <Text style={styles.meta}>{skin.overrideAuditHint}</Text>

            <View style={styles.presetsWrap}>
              {ALLOW_ONCE_PRESET_REASONS.map((preset) => {
                const selected = reason === preset;
                return (
                  <Pressable
                    key={preset}
                    style={[
                      styles.presetChip,
                      selected && styles.presetChipActive,
                    ]}
                    onPress={() => {
                      setReason(preset);
                      setReasonError(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.presetText,
                        selected && styles.presetTextActive,
                      ]}
                    >
                      {preset}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={styles.reasonInput}
              value={reason}
              onChangeText={(t) => {
                setReason(t);
                setReasonError(null);
              }}
              placeholder="Or enter custom reason..."
              placeholderTextColor={colors.outline}
            />

            {reasonError ? (
              <Text style={styles.errorText}>{reasonError}</Text>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={() => setAllowOnceOpen(false)}
              >
                <Text style={styles.secondaryBtnText}>Back</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryBtn, { flex: 1 }]}
                onPress={handleConfirmAllowOnce}
              >
                <Text style={styles.primaryBtnText}>Admit Once</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "center",
    padding: 20,
    zIndex: 30,
  },
  cardScroll: {
    maxHeight: "90%",
    flexGrow: 0,
  },
  card: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: 20,
    padding: 22,
    gap: 16,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 6,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  countdownText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.error,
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
  name: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  mono: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurfaceVariant,
  },
  infoBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.onSurface,
  },
  meta: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    lineHeight: 19,
  },
  actions: {
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.error,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: 20,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.onSurface,
  },
  presetsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  presetChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  presetText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.onSurface,
  },
  presetTextActive: {
    color: colors.onPrimary,
  },
  reasonInput: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.onSurface,
  },
  errorText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: "700",
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
});
