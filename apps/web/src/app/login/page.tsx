"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const ETHIOPIAN_PHONE_REGEX = /^\+251[79]\d{8}$/;

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("+251");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  function normalizePhone(raw: string): string {
    const trimmed = raw.trim().replace(/\s+/g, "");
    if (trimmed.startsWith("+251")) return trimmed;
    if (trimmed.startsWith("09") || trimmed.startsWith("07")) {
      return `+251${trimmed.slice(1)}`;
    }
    if (/^[79]\d{8}$/.test(trimmed)) {
      return `+251${trimmed}`;
    }
    return trimmed;
  }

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
      const { data: verifyData, error } = await supabase.auth.verifyOtp({
        phone,
        token: code,
        type: "sms",
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      let nextPath: string | null = null;
      try {
        const param = new URLSearchParams(window.location.search).get("next");
        if (param && param.startsWith("/") && !param.startsWith("//")) {
          nextPath = param;
        }
      } catch {
        // Ignore URL parsing errors
      }

      if (!nextPath) {
        const userId =
          verifyData?.user?.id ?? (await supabase.auth.getUser()).data.user?.id;

        if (userId) {
          const [rpcAdminRes, staffRes] = await Promise.all([
            supabase.rpc("check_is_platform_admin"),
            supabase
              .from("gym_staff")
              .select("id", { count: "exact", head: true })
              .eq("user_id", userId)
              .eq("is_active", true),
          ]);

          let isPlatformAdmin =
            !rpcAdminRes.error && rpcAdminRes.data === true;
          if (!isPlatformAdmin) {
            const { data: directAdmin } = await supabase
              .from("platform_admins")
              .select("user_id")
              .eq("user_id", userId)
              .maybeSingle();
            isPlatformAdmin = directAdmin?.user_id === userId;
          }

          const hasActiveStaff = (staffRes.count ?? 0) > 0;
          if (isPlatformAdmin && !hasActiveStaff) {
            nextPath = "/admin";
          }
        }
      }

      router.replace(nextPath ?? "/");
      router.refresh();
    } catch {
      setErrorMsg("Verification failed. Check your code and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] p-6 sm:p-8 flex flex-col gap-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary-container flex items-center justify-center shadow-sm flex-shrink-0">
            <span className="material-symbols-outlined text-on-primary text-[24px]">
              fitness_center
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[18px] font-extrabold tracking-tight text-on-surface leading-tight">
              GymLink
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Owner &amp; Staff Sign-In
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-[24px] font-bold tracking-tight text-on-surface leading-8">
            {step === "phone"
              ? "Sign in with phone"
              : "Enter verification code"}
          </h1>
          <p className="text-[14px] text-on-surface-variant leading-5">
            {step === "phone"
              ? "Use the phone number registered on your gym staff account."
              : `Enter the 6-digit code sent to ${phone}.`}
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-start gap-2"
          >
            <span className="material-symbols-outlined text-[18px] flex-shrink-0 mt-0.5">
              error
            </span>
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && !errorMsg && (
          <div className="rounded-xl bg-surface-container-low text-primary px-4 py-3 text-[13px] font-semibold flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] flex-shrink-0 mt-0.5">
              sms
            </span>
            <span>{infoMsg}</span>
          </div>
        )}

        {step === "phone" ? (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="phone-input"
                className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
              >
                Phone Number
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined text-outline text-[20px] absolute left-3.5 pointer-events-none">
                  call
                </span>
                <input
                  id="phone-input"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251911000001"
                  className="w-full h-[50px] pl-11 pr-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-[50px] rounded-xl bg-primary-container text-on-primary font-bold text-[14px] hover:bg-primary transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? "Sending code..." : "Send OTP Code"}</span>
              <span className="material-symbols-outlined text-[18px]">
                arrow_forward
              </span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="otp-input"
                className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
              >
                6-Digit OTP
              </label>
              <input
                id="otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="123456"
                className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-mono font-bold text-center tracking-[0.35em] text-[18px] border border-outline-variant/50 focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-[50px] rounded-xl bg-primary-container text-on-primary font-bold text-[14px] hover:bg-primary transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? "Verifying..." : "Verify & Continue"}</span>
              <span className="material-symbols-outlined text-[18px]">
                check_circle
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setStep("phone");
                setOtp("");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="w-full py-2 text-[13px] font-semibold text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
            >
              Change phone number
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
