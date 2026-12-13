import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { skin } from "@/constants/skin";
import { checkMinScannerVersion, getAppVersion } from "@/lib/queue";
import { colors, ui } from "@/lib/theme";

export default function UpdateRequiredScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [currentVersion, setCurrentVersion] = useState(getAppVersion());
  const [minVersion, setMinVersion] = useState<string | null>(null);

  useEffect(() => {
    void checkMinScannerVersion().then((res) => {
      setCurrentVersion(res.currentVersion);
      setMinVersion(res.minVersion);
      if (!res.outdated) {
        router.replace("/");
      }
    });
  }, [router]);

  async function handleRecheck() {
    setChecking(true);
    try {
      const res = await checkMinScannerVersion();
      setCurrentVersion(res.currentVersion);
      setMinVersion(res.minVersion);
      if (!res.outdated) {
        router.replace("/");
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <SafeAreaView style={ui.screen}>
      <View style={[ui.container, { justifyContent: "center" }]}>
        <View style={ui.card}>
          <Text style={ui.eyebrow}>Update Required</Text>
          <Text style={ui.title}>Please update {skin.appName}</Text>
          <Text style={ui.body}>
            This version (v{currentVersion}) is older than the minimum required
            version{minVersion ? ` (v${minVersion})` : ""}. Install the latest
            release from Google Play or EAS internal distribution to continue
            scanning.
          </Text>
          <Text style={[ui.body, { fontSize: 12 }]}>
            Detected: v{currentVersion} (expoConfig:{" "}
            {Constants.expoConfig?.version ?? "none"}) · Required: v
            {minVersion ?? "unknown"}
          </Text>

          <Pressable
            style={[ui.primaryButton, checking && ui.disabled]}
            onPress={() => void handleRecheck()}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={ui.primaryButtonText}>Check Again</Text>
            )}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
