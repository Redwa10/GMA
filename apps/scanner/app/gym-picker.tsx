import { useRouter } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/lib/session";
import { colors, ui } from "@/lib/theme";

export default function GymPickerScreen() {
  const router = useRouter();
  const { gyms, selectGym, signOut } = useSession();

  return (
    <SafeAreaView style={ui.screen}>
      <View style={ui.container}>
        <View style={{ gap: 6 }}>
          <Text style={ui.eyebrow}>Choose gym</Text>
          <Text style={ui.title}>Which gym are you working at?</Text>
          <Text style={ui.body}>
            You are staff at {gyms.length} gyms. Each gym keeps its own member cache on this phone.
          </Text>
        </View>

        <FlatList
          data={gyms}
          keyExtractor={(item) => item.gymId}
          contentContainerStyle={{ gap: 12 }}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [ui.card, pressed && { opacity: 0.85 }]}
              onPress={async () => {
                await selectGym(item.gymId);
                router.replace("/");
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "700", color: colors.onSurface }}>
                {item.gymName}
              </Text>
              <Text style={ui.body}>
                {item.fullName} · {item.role === "owner" ? "Owner" : "Staff"}
              </Text>
            </Pressable>
          )}
        />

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
    </SafeAreaView>
  );
}
