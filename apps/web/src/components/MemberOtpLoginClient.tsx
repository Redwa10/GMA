"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ETHIOPIAN_PHONE_REGEX } from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { buildGymThemeStyle } from "@/lib/gym-theme";

export interface PublicGymBranding {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  opening_hours: string | null;
  support_phone: string | null;
  theme_preset?: string | null;
  primary_color?: string | null;
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("251")) return `+${digits}`;
  if (digits.startsWith("0")) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits;
}

export function MemberOtpLoginClient({
  gymBranding,
}: {
  gymBranding?: PublicGymBranding | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("+251");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const formattedPhone = normalizePhone(phone);
    setPhone(formattedPhone);

    if (!ETHIOPIAN_PHONE_REGEX.test(formattedPhone)) {
      setErrorMsg(
        "Enter a valid Ethiopian mobile number (+2519XXXXXXXX or +2517XXXXXXXX).",
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        phone: formattedPhone,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setStep("otp");
      setInfoMsg(`Verification code sent to ${formattedPhone}.`);
    } catch {
      setErrorMsg("Unable to send verification code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const code = otp.trim();
    if (!/^\d{6}$/.test(code)) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        phone,
        token: code,
        type: "sms",
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      router.refresh();
    } catch {
      setErrorMsg("Verification failed. Check your code and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={buildGymThemeStyle(gymBranding?.primary_color)}
      className="min-h-screen bg-[var(--gym-bg)] flex flex-col justify-center px-4 py-10"
    >
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl shadow-[0_1px_6px_rgba(15,23,42,0.08)] p-6 sm:p-8 flex flex-col gap-6">
        {/* Header / Branding */}
        <div className="flex items-center gap-3.5">
          {gymBranding?.logo_url ? (
            <img
              src={gymBranding.logo_url}
              alt={gymBranding.name}
              className="w-12 h-12 rounded-xl object-cover bg-[var(--gym-tint)] shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px]">
                fitness_center
              </span>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gym-primary)]">
              GymLink Member Portal
            </p>
            <h1 className="text-[22px] font-extrabold text-[#161d1c] tracking-tight truncate">
              {gymBranding ? gymBranding.name : "Member Sign In"}
            </h1>
          </div>
        </div>

        {gymBranding?.opening_hours || gymBranding?.support_phone ? (
          <div className="rounded-xl bg-[var(--gym-tint)] px-4 py-3 text-[13px] text-[#3c4947] flex flex-col gap-1">
            {gymBranding.opening_hours ? (
              <div>
                <span className="font-bold text-[#161d1c]">Hours:</span>{" "}
                {gymBranding.opening_hours}
              </div>
            ) : null}
            {gymBranding.support_phone ? (
              <div>
                <span className="font-bold text-[#161d1c]">Front desk:</span>{" "}
                <span className="font-mono">{gymBranding.support_phone}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {errorMsg ? (
          <div className="rounded-xl bg-[#ffdad6] text-[#93000a] px-4 py-3 text-[13px] font-semibold">
            {errorMsg}
          </div>
        ) : null}

        {infoMsg && !errorMsg ? (
          <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-3 text-[13px] font-semibold">
            {infoMsg}
          </div>
        ) : null}

        {step === "phone" ? (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="member-phone"
                className="text-[12px] font-bold uppercase tracking-wider text-[#3c4947]"
              >
                Registered Phone Number
              </label>
              <input
                id="member-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+251911223344"
                className="h-12 px-3.5 rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[15px] font-mono text-[#161d1c] focus:outline-none focus:ring-2 focus:ring-[var(--gym-primary)]/30"
              />
              <p className="text-[12px] text-[#6c7a77]">
                Use the Ethiopian mobile number registered at your gym&apos;s
                front desk.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-12 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] font-bold text-[15px] hover:bg-[var(--gym-primary-hover)] transition-colors disabled:opacity-50"
            >
              {loading ? "Sending code..." : "Send Verification Code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="member-otp"
                className="text-[12px] font-bold uppercase tracking-wider text-[#3c4947]"
              >
                6-Digit SMS Code
              </label>
              <input
                id="member-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="h-12 px-3.5 rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[20px] font-mono tracking-[0.35em] text-center text-[#161d1c] focus:outline-none focus:ring-2 focus:ring-[var(--gym-primary)]/30"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-12 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] font-bold text-[15px] hover:bg-[var(--gym-primary-hover)] transition-colors disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Verify & Sign In"}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setOtp("");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="h-10 rounded-xl bg-[var(--gym-tint)] text-[#161d1c] font-semibold text-[13px]"
            >
              Change Phone Number
            </button>
          </form>
        )}

        <footer className="border-t border-[#e3eae7] pt-4 flex items-center justify-between text-[12px] text-[#6c7a77]">
          <Link href="/privacy" className="hover:text-[var(--gym-primary)] underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-[var(--gym-primary)] underline">
            Terms
          </Link>
        </footer>
      </div>
    </main>
  );
}
