import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getLastSyncAt } from "@/lib/sync";
import { checkMinScannerVersion } from "@/lib/queue";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

function Loading() {
  return (
    <View style={[ui.screen, { alignItems: "center", justifyContent: "center" }]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export default function Index() {
  const { initializing, session, gyms, gymsLoading, gymsError, selectedGym, reloadGyms, signOut } =
    useSession();
  const [syncedGymId, setSyncedGymId] = useState<string | null>(null);
  const [checkedGymId, setCheckedGymId] = useState<string | null>(null);
  const [versionChecked, setVersionChecked] = useState(false);
  const [isOutdated, setIsOutdated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    checkMinScannerVersion()
      .then((res) => {
        if (cancelled) return;
        setIsOutdated(res.outdated);
        setVersionChecked(true);
      })
      .catch(() => {
        if (cancelled) return;
        setVersionChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedGym) return;
    let cancelled = false;
    getLastSyncAt(selectedGym.gymId)
      .then((lastSync) => {
        if (cancelled) return;
        setSyncedGymId(lastSync ? selectedGym.gymId : null);
        setCheckedGymId(selectedGym.gymId);
      })
      .catch(() => {
        if (cancelled) return;
        setSyncedGymId(null);
        setCheckedGymId(selectedGym.gymId);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedGym]);

  if (initializing || !versionChecked) return <Loading />;
  if (isOutdated) return <Redirect href="/update-required" />;
  if (!session) return <Redirect href="/login" />;
  if (gymsLoading && gyms.length === 0) return <Loading />;

  if (gymsError || gyms.length === 0) {
    return (
      <SafeAreaView style={ui.screen}>
        <View style={[ui.container, { justifyContent: "center" }]}>
          <Text style={ui.title}>No gym access</Text>
          <Text style={ui.body}>
            {gymsError
              ? `Could not load your gym access: ${gymsError}`
              : "This phone number is not an active staff account at any gym. Ask the gym owner to add you."}
          </Text>
          <Pressable style={ui.primaryButton} onPress={() => void reloadGyms()}>
            <Text style={ui.primaryButtonText}>Try again</Text>
          </Pressable>
          <Pressable style={ui.secondaryButton} onPress={() => void signOut()}>
            <Text style={ui.secondaryButtonText}>Log out</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!selectedGym) return <Redirect href="/gym-picker" />;
  if (checkedGymId !== selectedGym.gymId) return <Loading />;
  if (syncedGymId !== selectedGym.gymId) return <Redirect href="/first-sync" />;
  return <Redirect href="/scan" />;
}
