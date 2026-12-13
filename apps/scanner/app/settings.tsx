import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { skin } from "@/constants/skin";
import { getWebBaseUrl } from "@/lib/constants";
import { countCachedMembers, countUnsyncedCheckIns, getGymDb } from "@/lib/db";
import { flushCheckInQueue, getAppVersion } from "@/lib/queue";
import { useSession } from "@/lib/session";
import { getLastSyncAt, runScannerSync } from "@/lib/sync";
import { colors, ui } from "@/lib/theme";

export default function SettingsScreen() {
  const router = useRouter();
  const { selectedGym, gyms, clearSelectedGym, signOut } = useSession();

  const [memberCount, setMemberCount] = useState<number>(0);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    if (!selectedGym) return;
    const db = await getGymDb(selectedGym.gymId);
    const [members, pending, syncAt] = await Promise.all([
      countCachedMembers(db),
      countUnsyncedCheckIns(db),
      getLastSyncAt(selectedGym.gymId),
    ]);
    setMemberCount(members);
    setPendingCount(pending);
    setLastSyncAt(syncAt);
  }, [selectedGym]);

  useFocusEffect(
    useCallback(() => {
      void loadInfo();
    }, [loadInfo]),
  );

  async function handleRefreshAndFlush() {
    if (!selectedGym || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const flushRes = await flushCheckInQueue(selectedGym.gymId);
      if (flushRes.errorMessage) {
        setErrorMsg(flushRes.errorMessage);
      }
      const syncRes = await runScannerSync(selectedGym.gymId);
      await loadInfo();
      setStatusMsg(skin.syncedSummary(syncRes.totalMembers, flushRes.flushed));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Refresh failed. Check internet.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!selectedGym) return null;

  return (
    <SafeAreaView style={ui.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={ui.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back to Scanner</Text>
        </Pressable>

        <View style={{ gap: 4 }}>
          <Text style={ui.eyebrow}>Scanner Settings</Text>
          <Text style={ui.title}>{selectedGym.gymName}</Text>
          <Text style={ui.body}>
            Signed in as {selectedGym.fullName} ({selectedGym.role})
          </Text>
        </View>

        <View style={ui.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>App version</Text>
            <Text style={styles.rowValue}>v{getAppVersion()}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{skin.cachedMembersLabel}</Text>
            <Text style={styles.rowValue}>{memberCount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Pending offline scans</Text>
            <Text
              style={[
                styles.rowValue,
                pendingCount > 0 && { color: colors.warningText },
              ]}
            >
              {pendingCount}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Last sync</Text>
            <Text style={styles.rowValue}>
              {lastSyncAt ? new Date(lastSyncAt).toLocaleString() : "Never"}
            </Text>
          </View>
        </View>

        {errorMsg ? (
          <View style={ui.errorBox}>
            <Text style={ui.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {statusMsg ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{statusMsg}</Text>
          </View>
        ) : null}

        <Pressable
          style={[ui.primaryButton, busy && ui.disabled]}
          onPress={() => void handleRefreshAndFlush()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={ui.primaryButtonText}>
              Refresh Data &amp; Flush Queue
            </Text>
          )}
        </Pressable>

        {gyms.length > 1 ? (
          <Pressable
            style={ui.secondaryButton}
            onPress={async () => {
              await clearSelectedGym();
              router.replace("/gym-picker");
            }}
          >
            <Text style={ui.secondaryButtonText}>{skin.switchOrg}</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={styles.logoutBtn}
          onPress={async () => {
            await signOut();
            router.replace("/login");
          }}
        >
          <Text style={styles.logoutText}>Log Out</Text>
        </Pressable>

        <View style={ui.card}>
          <Text style={ui.label}>Legal</Text>
          <Pressable
            style={styles.row}
            onPress={() =>
              void Linking.openURL(`${getWebBaseUrl()}${skin.privacyPath}`)
            }
          >
            <Text style={styles.linkText}>{skin.privacyTitle}</Text>
            <Text style={styles.rowValue}>→</Text>
          </Pressable>
          <Pressable
            style={[styles.row, { borderBottomWidth: 0 }]}
            onPress={() =>
              void Linking.openURL(`${getWebBaseUrl()}${skin.termsPath}`)
            }
          >
            <Text style={styles.linkText}>{skin.termsTitle}</Text>
            <Text style={styles.rowValue}>→</Text>
          </Pressable>
        </View>
      </ScrollView>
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
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.outlineVariant,
  },
  rowLabel: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    fontWeight: "600",
  },
  rowValue: {
    fontSize: 14,
    color: colors.onSurface,
    fontWeight: "800",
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
  logoutBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.errorContainer,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutText: {
    color: colors.onErrorContainer,
    fontSize: 15,
    fontWeight: "700",
  },
  linkText: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: "700",
  },
});
