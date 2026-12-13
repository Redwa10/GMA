import { ETHIOPIAN_PHONE_REGEX } from "@gympass/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { skin } from "@/constants/skin";
import { getWebBaseUrl } from "@/lib/constants";
import { supabase, supabaseConfigError } from "@/lib/supabase";
import { colors, ui } from "@/lib/theme";

/** Accepts 09XXXXXXXX, 9XXXXXXXX, 2519XXXXXXXX, or +2519XXXXXXXX and returns +251 form. */
function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("251")) return `+${digits}`;
  if (digits.startsWith("0")) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits;
}

export default function LoginScreen() {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("+251");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSendOtp() {
    setErrorMsg(null);
    setInfoMsg(null);
    const formatted = normalizePhone(phone);
    setPhone(formatted);

    if (!ETHIOPIAN_PHONE_REGEX.test(formatted)) {
      setErrorMsg("Enter a valid Ethiopian mobile number (+2519XXXXXXXX or +2517XXXXXXXX).");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: formatted });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setStep("otp");
    setInfoMsg(`Verification code sent to ${formatted}.`);
  }

  async function handleVerifyOtp() {
    setErrorMsg(null);
    const code = otp.trim();
    if (!/^\d{6}$/.test(code)) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ phone, token: code, type: "sms" });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    router.replace("/");
  }

  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[ui.container, { justifyContent: "center" }]}>
          <View style={{ gap: 6 }}>
            <Text style={ui.eyebrow}>{skin.appName}</Text>
            <Text style={ui.title}>Staff sign in</Text>
            <Text style={ui.body}>
              {step === "phone"
                ? skin.loginSubtitlePhone
                : "Enter the 6-digit code we sent by SMS."}
            </Text>
          </View>

          <View style={ui.card}>
            {supabaseConfigError ? (
              <View style={ui.errorBox}>
                <Text style={ui.errorText}>{supabaseConfigError}</Text>
              </View>
            ) : null}
            {errorMsg ? (
              <View style={ui.errorBox}>
                <Text style={ui.errorText}>{errorMsg}</Text>
              </View>
            ) : null}
            {infoMsg && !errorMsg ? (
              <Text style={[ui.body, { color: colors.successText }]}>{infoMsg}</Text>
            ) : null}

            {step === "phone" ? (
              <>
                <Text style={ui.label}>Phone number</Text>
                <TextInput
                  style={ui.input}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  placeholder="+251911223344"
                  placeholderTextColor={colors.outline}
                  editable={!loading}
                />
                <Pressable
                  style={[ui.primaryButton, loading && ui.disabled]}
                  onPress={() => void handleSendOtp()}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <Text style={ui.primaryButtonText}>Send code</Text>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <Text style={ui.label}>Verification code</Text>
                <TextInput
                  style={[ui.input, { letterSpacing: 6, fontSize: 22, textAlign: "center" }]}
                  value={otp}
                  onChangeText={(t) => setOtp(t.replace(/\D/g, "").slice(0, 6))}
                  keyboardType="number-pad"
                  autoComplete="sms-otp"
                  textContentType="oneTimeCode"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={colors.outline}
                  editable={!loading}
                />
                <Pressable
                  style={[ui.primaryButton, loading && ui.disabled]}
                  onPress={() => void handleVerifyOtp()}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color={colors.onPrimary} />
                  ) : (
                    <Text style={ui.primaryButtonText}>Verify and continue</Text>
                  )}
                </Pressable>
                <Pressable
                  style={ui.secondaryButton}
                  onPress={() => {
                    setStep("phone");
                    setOtp("");
                    setInfoMsg(null);
                    setErrorMsg(null);
                  }}
                  disabled={loading}
                >
                  <Text style={ui.secondaryButtonText}>Change phone number</Text>
                </Pressable>
              </>
            )}
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              gap: 16,
              paddingTop: 8,
            }}
          >
            <Pressable
              onPress={() =>
                void Linking.openURL(`${getWebBaseUrl()}${skin.privacyPath}`)
              }
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: colors.primary,
                }}
              >
                {skin.privacyTitle}
              </Text>
            </Pressable>
            <Text style={{ fontSize: 13, color: colors.outline }}>·</Text>
            <Pressable
              onPress={() =>
                void Linking.openURL(`${getWebBaseUrl()}${skin.termsPath}`)
              }
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: colors.primary,
                }}
              >
                {skin.termsTitle}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
