import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { skin } from "@/constants/skin";
import { colors } from "@/lib/theme";

const UNDO_PRESET_REASONS = [
  skin.undoPresetWrongMember,
  "Accidental double scan",
  skin.undoPresetLeftImmediately,
] as const;

interface UndoCheckInModalProps {
  visible: boolean;
  memberName: string;
  memberCode: string;
  submitting: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function UndoCheckInModal({
  visible,
  memberName,
  memberCode,
  submitting,
  errorMsg,
  onClose,
  onConfirm,
}: UndoCheckInModalProps) {
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason("");
      setLocalError(null);
    }
  }, [visible]);

  function handleConfirm() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError("Reason is required to undo a check-in.");
      return;
    }
    setLocalError(null);
    onConfirm(trimmed);
  }

  const displayError = localError || errorMsg;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <ScrollView
          style={{ maxHeight: "90%", flexGrow: 0 }}
          contentContainerStyle={styles.card}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>Undo Check-In</Text>
          <Text style={styles.sub}>
            {memberName} ({memberCode})
          </Text>

          <View style={styles.presets}>
            {UNDO_PRESET_REASONS.map((preset) => {
              const active = reason === preset;
              return (
                <Pressable
                  key={preset}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setReason(preset);
                    setLocalError(null);
                  }}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    {preset}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            style={styles.input}
            value={reason}
            onChangeText={(t) => {
              setReason(t);
              setLocalError(null);
            }}
            placeholder="Reason required..."
            placeholderTextColor={colors.outline}
            editable={!submitting}
          />

          {displayError ? (
            <Text style={styles.error}>{displayError}</Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={submitting}
            >
              <Text style={styles.cancelText}>Back</Text>
            </Pressable>
            <Pressable
              style={[styles.confirmBtn, submitting && { opacity: 0.6 }]}
              onPress={handleConfirm}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={styles.confirmText}>Confirm Undo</Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.onSurface,
  },
  sub: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.onSurfaceVariant,
  },
  presets: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.onSurface,
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.onSurface,
  },
  error: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.error,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurface,
  },
  confirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.error,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.onPrimary,
  },
});
