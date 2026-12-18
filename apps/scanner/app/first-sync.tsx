import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { runScannerSync, type SyncProgress } from "@/lib/sync";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

function describe(progress: SyncProgress | null): string {
  if (!progress) return "Preparing...";
  switch (progress.phase) {
    case "fetching":
      return "Downloading members, plans, and gym settings...";
    case "saving":
      return `Saving ${progress.membersReceived ?? 0} members on this phone...`;
    case "photos":
      return `Downloading photos ${progress.photosDone ?? 0} / ${progress.photosTotal ?? 0}...`;
    case "done":
      return "Sync complete.";
  }
}

export default function FirstSyncScreen() {
  const router = useRouter();
  const { selectedGym, gyms, clearSelectedGym, signOut } = useSession();
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const startedRef = useRef(false);

  const start = useCallback(async () => {
    if (!selectedGym) return;
    setErrorMsg(null);
    setRunning(true);
    try {
      await runScannerSync(selectedGym.gymId, setProgress);
      router.replace("/scan");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message}. First sync needs internet.`
          : "Sync failed. First sync needs internet.",
      );
    } finally {
      setRunning(false);
    }
  }, [router, selectedGym]);

  useEffect(() => {
    if (!startedRef.current && selectedGym) {
      startedRef.current = true;
      void start();
    }
  }, [selectedGym, start]);

  if (!selectedGym) {
    return null;
  }

  const photoRatio =
    progress?.phase === "photos" && progress.photosTotal
      ? (progress.photosDone ?? 0) / progress.photosTotal
      : null;

  return (
    <SafeAreaView style={ui.screen}>
      <View style={[ui.container, { justifyContent: "center" }]}>
        <View style={{ gap: 6 }}>
          <Text style={ui.eyebrow}>First sync · {selectedGym.gymName}</Text>
          <Text style={ui.title}>Setting up this phone</Text>
          <Text style={ui.body}>
            All members (including expired ones), active plans, and gym settings are saved on this
            phone so scanning keeps working offline.
          </Text>
        </View>

        <View style={ui.card}>
          {running ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[ui.body, { flex: 1 }]}>{describe(progress)}</Text>
            </View>
          ) : null}

          {photoRatio !== null ? (
            <View
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.surfaceContainer,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${Math.round(photoRatio * 100)}%`,
                  height: "100%",
                  backgroundColor: colors.primary,
                }}
              />
            </View>
          ) : null}

          {errorMsg ? (
            <>
              <View style={ui.errorBox}>
                <Text style={ui.errorText}>{errorMsg}</Text>
              </View>
              <Pressable style={ui.primaryButton} onPress={() => void start()}>
                <Text style={ui.primaryButtonText}>Try again</Text>
              </Pressable>
            </>
          ) : null}
        </View>

        {!running ? (
          <View style={{ gap: 10 }}>
            {gyms.length > 1 ? (
              <Pressable
                style={ui.secondaryButton}
                onPress={async () => {
                  await clearSelectedGym();
                  router.replace("/gym-picker");
                }}
              >
                <Text style={ui.secondaryButtonText}>Choose another gym</Text>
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
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
