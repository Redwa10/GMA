import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { STALE_SYNC_WARNING_HOURS } from "@/lib/constants";
import { countCachedMembers, getGymDb } from "@/lib/db";
import { getLastSyncAt, runScannerSync } from "@/lib/sync";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

/**
 * F12 ready shell. The camera scan + result screens arrive in F13; this screen
 * shows cache status and lets staff refresh the member cache.
 */
export default function ScanScreen() {
  const router = useRouter();
  const { selectedGym, gyms, clearSelectedGym, signOut } = useSession();
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!selectedGym) return;
    const db = await getGymDb(selectedGym.gymId);
    setMemberCount(await countCachedMembers(db));
    setLastSyncAt(await getLastSyncAt(selectedGym.gymId));
  }, [selectedGym]);

  useFocusEffect(
    useCallback(() => {
      void loadStatus();
    }, [loadStatus]),
  );

  async function handleSync() {
    if (!selectedGym) return;
    setErrorMsg(null);
    setSyncing(true);
    try {
      await runScannerSync(selectedGym.gymId);
      await loadStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? `${err.message}. Refresh needs internet.` : "Refresh needs internet.",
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
    Date.now() - lastSyncDate.getTime() > STALE_SYNC_WARNING_HOURS * 60 * 60 * 1000;

  return (
    <SafeAreaView style={ui.screen}>
      <ScrollView contentContainerStyle={ui.container}>
        <View style={{ gap: 6 }}>
          <Text style={ui.eyebrow}>
            {selectedGym.gymName} · {selectedGym.fullName}
          </Text>
          <Text style={ui.title}>Scanner ready</Text>
          <Text style={ui.body}>Camera scanning will be enabled in the next update.</Text>
        </View>

        {isStale ? (
          <View style={ui.warningBox}>
            <Text style={ui.warningText}>
              Last sync was more than {STALE_SYNC_WARNING_HOURS} hours ago. Refresh data when
              online.
            </Text>
          </View>
        ) : null}

        <View style={ui.card}>
          <Text style={ui.label}>Members on this phone</Text>
          <Text style={{ fontSize: 34, fontWeight: "800", color: colors.onSurface }}>
            {memberCount ?? "—"}
          </Text>
          <Text style={ui.body}>
            Last sync: {lastSyncDate ? lastSyncDate.toLocaleString() : "never"}
          </Text>

          {errorMsg ? (
            <View style={ui.errorBox}>
              <Text style={ui.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Pressable
            style={[ui.primaryButton, syncing && ui.disabled]}
            onPress={() => void handleSync()}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={ui.primaryButtonText}>Refresh data</Text>
            )}
          </Pressable>
        </View>

        {gyms.length > 1 ? (
          <Pressable
            style={ui.secondaryButton}
            onPress={async () => {
              await clearSelectedGym();
              router.replace("/gym-picker");
            }}
          >
            <Text style={ui.secondaryButtonText}>Switch gym</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={ui.secondaryButton}
          onPress={async () => {
            await signOut();
            router.replace("/login");
          }}
        >
          <Text style={ui.secondaryButtonText}>Log out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
