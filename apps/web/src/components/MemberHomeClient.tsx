"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeCanvas } from "qrcode.react";
import {
  calculateMembershipStatus,
  EXERCISE_GUIDE_CATALOG,
  findQuietestWindow,
  formatBusynessHourLabel,
  formatTime,
  getExerciseImageSrc,
  todayInGymTz,
  type ClockStyle,
  type GymBusynessSnapshot,
  type MemberAccessStatus,
  type WeightLogEntry,
} from "@gympass/shared";
import {
  daysInEthiopianMonth,
  fromEthiopian,
  toEthiopian,
} from "@gympass/shared/calendar";
import { createClient } from "@/lib/supabase/client";
import { compressToSquareJpeg } from "@/lib/compress-photo";
import { getInitials } from "@/lib/ethiopian-format";
import { buildGymThemePalette, buildGymThemeStyle } from "@/lib/gym-theme";
import {
  formatEthiopianDateLocalized,
  getEthiopianMonthName,
  MEMBER_LOCALE_STORAGE_KEY,
  MEMBER_STRINGS,
  type MemberLocale,
} from "@/lib/member-i18n";
import type { WeeklyStreakSummary } from "@/lib/member-streak";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";
import { MemberWorkoutTab } from "@/components/MemberWorkoutTab";
import { MemberProgressTab } from "@/components/MemberProgressTab";

export interface MemberCheckInItem {
  id: string;
  checked_in_at: string;
  outcome: "admitted" | "override" | "denied";
  status_at_scan?: MemberAccessStatus | null;
  override_reason?: string | null;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface MemberHomeClientProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
    opening_hours: string | null;
    support_phone: string | null;
    timezone: string;
    clock_style: ClockStyle;
    expiring_threshold_days: number;
    theme_preset: string;
    primary_color: string;
  };
  member: {
    id: string;
    full_name: string;
    member_code: string;
    phone: string;
    photo_path: string | null;
    photo_url: string | null;
    weekly_goal: number;
  };
  membership: {
    plan_name: string | null;
    effective_end_date: string | null;
    status: MemberAccessStatus;
    days_left: number | null;
    is_last_day: boolean;
  };
  streak: WeeklyStreakSummary;
  busyness?: GymBusynessSnapshot | null;
  initialHeightCm?: number | null;
  initialWeightLogs?: WeightLogEntry[];
  checkIns: MemberCheckInItem[];
  todayIso: string;
  totalGyms: number;
}

type TabKey = "home" | "workout" | "progress" | "activity" | "account";

export function MemberHomeClient({
  gym,
  member,
  membership,
  streak,
  busyness = null,
  initialHeightCm = null,
  initialWeightLogs = [],
  checkIns,
  todayIso,
  totalGyms,
}: MemberHomeClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [locale, setLocale] = useState<MemberLocale>("en");
  const [qrOpen, setQrOpen] = useState(false);
  const [busynessSheetOpen, setBusynessSheetOpen] = useState(false);
  const [selectedDow, setSelectedDow] = useState<number>(
    () => busyness?.current_dow ?? 1,
  );
  const qrWrapRef = useRef<HTMLDivElement | null>(null);

  // Offline status, graceful photo fallback & PWA install state (F20)
  const [isOnline, setIsOnline] = useState(true);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(true);
  const [showIosGuide, setShowIosGuide] = useState(false);

  // Activity Ethiopian month navigator
  const todayEth = useMemo(() => toEthiopian(todayIso), [todayIso]);
  const [calYear, setCalYear] = useState(todayEth.year);
  const [calMonth, setCalMonth] = useState(todayEth.month);

  // Account: Photo update
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);

  // Account: Weekly goal
  const [goalDraft, setGoalDraft] = useState(member.weekly_goal);
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalMsg, setGoalMsg] = useState<string | null>(null);
  const [goalErr, setGoalErr] = useState<string | null>(null);

  // Account: Delete account modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MEMBER_LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "am") {
        setLocale(saved);
      }
      const dismissedKey = `gymlink_install_dismissed_${gym.slug}`;
      setInstallDismissed(localStorage.getItem(dismissedKey) === "1");
    } catch {
      // Ignore storage errors
    }

    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const ua = navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    setIsIosSafari(isIos && isSafari);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, [gym.slug]);

  // Reset photo load fallback whenever a refreshed signed URL arrives
  useEffect(() => {
    setPhotoLoadFailed(false);
  }, [member.photo_url]);

  // Warm browser + SW cache for all 21 exercise .webp diagrams (~281 KB total) during idle time
  useEffect(() => {
    if (!isOnline || typeof window === "undefined") return;
    let cancelled = false;
    const warmImages = () => {
      if (cancelled) return;
      for (const ex of EXERCISE_GUIDE_CATALOG) {
        const img = new window.Image();
        img.decoding = "async";
        img.src = getExerciseImageSrc(ex.id);
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(warmImages, { timeout: 2500 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timerId = window.setTimeout(warmImages, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isOnline]);

  // Persist lightweight member pass snapshot to localStorage when online
  useEffect(() => {
    if (!isOnline) return;
    try {
      localStorage.setItem(
        `gymlink_member_offline_pass_${gym.slug}`,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          gym: {
            id: gym.id,
            name: gym.name,
            slug: gym.slug,
            opening_hours: gym.opening_hours,
            support_phone: gym.support_phone,
            theme_preset: gym.theme_preset,
            primary_color: gym.primary_color,
          },
          member: {
            id: member.id,
            full_name: member.full_name,
            member_code: member.member_code,
            phone: member.phone,
            weekly_goal: member.weekly_goal,
          },
          membership: {
            plan_name: membership.plan_name,
            effective_end_date: membership.effective_end_date,
          },
          checkIns: checkIns.slice(0, 60),
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [checkIns, gym, isOnline, member, membership]);

  function handleDismissInstallBanner() {
    setInstallDismissed(true);
    try {
      localStorage.setItem(`gymlink_install_dismissed_${gym.slug}`, "1");
    } catch {
      // Ignore storage errors
    }
  }

  async function handleTriggerInstall() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") {
        handleDismissInstallBanner();
      }
      return;
    }
    if (isIosSafari) {
      setShowIosGuide(true);
    }
  }

  // Re-evaluate membership status locally when offline so days_left stays accurate
  const liveMembership = useMemo(() => {
    if (isOnline) return membership;
    const localToday = todayInGymTz(gym.timezone);
    const evaluated = calculateMembershipStatus({
      effectiveEndDate: membership.effective_end_date,
      today: localToday,
      expiringThresholdDays: gym.expiring_threshold_days,
    });
    return {
      plan_name: membership.plan_name,
      effective_end_date: membership.effective_end_date,
      status: evaluated.status,
      days_left: evaluated.daysLeft,
      is_last_day: evaluated.isLastDay,
    };
  }, [gym.expiring_threshold_days, gym.timezone, isOnline, membership]);

  function handleLocaleChange(next: MemberLocale) {
    setLocale(next);
    try {
      localStorage.setItem(MEMBER_LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  const t = MEMBER_STRINGS[locale];

  const badge =
    liveMembership.status === "active"
      ? {
          bg: "bg-[#DCFCE7] border-[#86EFAC]",
          dot: "bg-[#16A34A]",
          text: "text-[#16A34A]",
          label:
            liveMembership.days_left !== null
              ? `${t.statusActive} · ${t.statusDaysLeft(liveMembership.days_left)}`
              : t.statusActive,
        }
      : liveMembership.status === "expiring"
        ? {
            bg: "bg-[#FEF3C7] border-[#FCD34D]",
            dot: "bg-[#D97706]",
            text: "text-[#B45309]",
            label: liveMembership.is_last_day
              ? t.statusLastDay
              : t.statusDaysLeft(liveMembership.days_left ?? 0),
          }
        : {
            bg: "bg-[#FEE2E2] border-[#FCA5A5]",
            dot: "bg-[#DC2626]",
            text: "text-[#DC2626]",
            label:
              liveMembership.days_left !== null
                ? t.statusExpiredAgo(Math.abs(liveMembership.days_left))
                : t.statusExpired,
          };

  const showRenewPrompt =
    liveMembership.status === "expiring" ||
    liveMembership.status === "expired";

  const progressPct = Math.min(
    100,
    Math.round((streak.visitsThisWeek / streak.weeklyGoal) * 100),
  );

  const validCheckIns = useMemo(
    () =>
      checkIns.filter(
        (ci) => ci.outcome === "admitted" || ci.outcome === "override",
      ),
    [checkIns],
  );

  // Attended dates (admitted/override) & denied-only dates mapped to Ethiopian YYYY-M-D keys
  const { attendedEthKeys, deniedOnlyEthKeys } = useMemo(() => {
    const attended = new Set<string>();
    const denied = new Set<string>();
    for (const ci of checkIns) {
      const localIso = todayInGymTz(gym.timezone, new Date(ci.checked_in_at));
      const eth = toEthiopian(localIso);
      const key = `${eth.year}-${eth.month}-${eth.day}`;
      if (ci.outcome === "admitted" || ci.outcome === "override") {
        attended.add(key);
      } else if (ci.outcome === "denied") {
        denied.add(key);
      }
    }
    for (const key of attended) {
      denied.delete(key);
    }
    return { attendedEthKeys: attended, deniedOnlyEthKeys: denied };
  }, [checkIns, gym.timezone]);

  const monthDaysCount = useMemo(
    () => daysInEthiopianMonth(calYear, calMonth),
    [calMonth, calYear],
  );

  // Leading blank cells so day 1 aligns with its true weekday column (Mon=0 .. Sun=6)
  const leadingBlankDays = useMemo(() => {
    const firstDayIso = fromEthiopian(calYear, calMonth, 1);
    const [y, m, d] = firstDayIso.split("-").map(Number);
    const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
    return (jsDay + 6) % 7; // 0=Mon..6=Sun
  }, [calMonth, calYear]);

  const visitsThisEthMonth = useMemo(() => {
    let count = 0;
    for (const ci of validCheckIns) {
      const localIso = todayInGymTz(gym.timezone, new Date(ci.checked_in_at));
      const eth = toEthiopian(localIso);
      if (eth.year === todayEth.year && eth.month === todayEth.month) {
        count += 1;
      }
    }
    return count;
  }, [gym.timezone, todayEth.month, todayEth.year, validCheckIns]);

  function handlePrevMonth() {
    if (calMonth === 1) {
      setCalYear((y) => y - 1);
      setCalMonth(13);
    } else {
      setCalMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (calMonth === 13) {
      setCalYear((y) => y + 1);
      setCalMonth(1);
    } else {
      setCalMonth((m) => m + 1);
    }
  }

  const themePalette = useMemo(
    () => buildGymThemePalette(gym.primary_color),
    [gym.primary_color],
  );
  const themeStyle = useMemo(
    () => buildGymThemeStyle(gym.primary_color),
    [gym.primary_color],
  );

  function handleSaveQrToPhotos() {
    const sourceCanvas = qrWrapRef.current?.querySelector("canvas");
    if (!sourceCanvas) return;

    const out = document.createElement("canvas");
    out.width = 720;
    out.height = 900;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.fillStyle = themePalette.primary;
    ctx.fillRect(0, 0, out.width, 128);

    ctx.fillStyle = themePalette.onPrimary;
    ctx.font = "bold 34px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(gym.name, out.width / 2, 76);

    ctx.drawImage(sourceCanvas, 160, 190, 400, 400);

    ctx.fillStyle = "#161d1c";
    ctx.font = "bold 36px Inter, system-ui, sans-serif";
    ctx.fillText(member.full_name, out.width / 2, 665);

    ctx.fillStyle = themePalette.primary;
    ctx.font = "bold 42px monospace";
    ctx.fillText(member.member_code, out.width / 2, 730);

    ctx.fillStyle = "#6c7a77";
    ctx.font = "22px Inter, system-ui, sans-serif";
    ctx.fillText("Show this QR pass at the gym front desk", out.width / 2, 815);

    const link = document.createElement("a");
    link.download = `gymlink-pass-${member.member_code}.png`;
    link.href = out.toDataURL("image/png");
    link.click();
  }

  async function handlePhotoReplace(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoErr(null);
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      const { blob, previewUrl } = await compressToSquareJpeg(file);
      URL.revokeObjectURL(previewUrl);

      const supabase = createClient();
      const newPath = `${gym.id}/${member.id}/avatar-${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from("member-photos")
        .upload(newPath, blob, { contentType: "image/jpeg", upsert: true });
      if (upErr) {
        setPhotoErr(upErr.message);
        return;
      }

      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "set_own_member_photo",
        {
          p_member_id: member.id,
          p_photo_path: newPath,
        },
      );
      const savedPath = (rpcData as { photo_path?: string | null } | null)
        ?.photo_path;
      if (rpcErr || !savedPath) {
        await supabase.storage
          .from("member-photos")
          .remove([newPath])
          .catch(() => {});
        setPhotoErr(
          rpcErr
            ? rpcErr.message
            : "Could not confirm photo was saved. Please try again.",
        );
        return;
      }

      if (member.photo_path && member.photo_path !== newPath) {
        await supabase.storage
          .from("member-photos")
          .remove([member.photo_path])
          .catch(() => {});
      }

      setPhotoLoadFailed(false);
      setPhotoMsg(t.photoUpdated);
      router.refresh();
    } catch (err) {
      setPhotoErr(
        err instanceof Error ? err.message : "Could not update photo.",
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleSaveWeeklyGoal() {
    setGoalErr(null);
    setGoalMsg(null);
    setGoalSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_own_weekly_goal", {
        p_member_id: member.id,
        p_weekly_goal: goalDraft,
      });
      if (error) {
        setGoalErr(error.message);
        return;
      }
      setGoalMsg(t.goalSaved);
      router.refresh();
    } finally {
      setGoalSaving(false);
    }
  }

  async function handleConfirmDeleteAccount() {
    setDeleteErr(null);
    setDeleting(true);
    try {
      const supabase = createClient();
      // If no active membership remains, best-effort remove own photo object
      // via Storage API before request_account_deletion unlinks user_id.
      if (membership.status === "expired" && member.photo_path) {
        await supabase.storage
          .from("member-photos")
          .remove([member.photo_path])
          .catch(() => {});
      }

      const { error } = await supabase.rpc("request_account_deletion", {
        p_reason: deleteReason.trim() || null,
      });
      if (error) {
        setDeleteErr(error.message);
        return;
      }

      await supabase.auth.signOut();
      router.replace("/m");
      router.refresh();
    } catch {
      setDeleteErr("Unable to delete account. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main
      style={themeStyle}
      className="min-h-screen bg-[var(--gym-bg)] px-4 py-6 pb-28"
    >
      <div className="w-full max-w-md mx-auto flex flex-col gap-5">
        {/* Top Gym Header */}
        <header className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {gym.logo_url ? (
              <img
                src={gym.logo_url}
                alt={gym.name}
                className="w-11 h-11 rounded-xl object-cover bg-[var(--gym-tint)] shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  fitness_center
                </span>
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-[18px] font-extrabold text-[#161d1c] truncate leading-tight">
                {gym.name}
              </h1>
              {gym.opening_hours ? (
                <p className="text-[12px] text-[#6c7a77] truncate mt-0.5">
                  {gym.opening_hours}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalGyms > 1 ? (
              <Link
                href="/m"
                prefetch={true}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--gym-tint)] hover:opacity-90 active:scale-[0.98] touch-manipulation text-[var(--gym-primary)] text-[12px] font-bold inline-flex items-center gap-1 transition-transform"
              >
                <span className="material-symbols-outlined text-[16px]">
                  swap_horiz
                </span>
                <span>{t.switchGym}</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => handleLocaleChange(locale === "en" ? "am" : "en")}
              className="min-h-[40px] px-2.5 rounded-xl bg-[var(--gym-tint)] hover:opacity-90 text-[#161d1c] text-[12px] font-bold"
              title="Switch language"
            >
              {locale === "en" ? "አማ" : "EN"}
            </button>
          </div>
        </header>

        {!isOnline ? (
          <div
            role="status"
            className="rounded-xl bg-[#FEF3C7] border border-[#FCD34D] px-3.5 py-2.5 text-[12px] font-bold text-[#92400E] flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[18px]">
              wifi_off
            </span>
            <span>{t.offlineSavedPass}</span>
          </div>
        ) : null}

        {/* HOME TAB */}
        {activeTab === "home" ? (
          <>
            {!isStandalone &&
            !installDismissed &&
            (deferredPrompt || isIosSafari) ? (
              <section className="bg-[var(--gym-tint)] rounded-2xl border border-[var(--gym-border)] p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]">
                        install_mobile
                      </span>
                    </div>
                    <div>
                      <p className="text-[14px] font-extrabold text-[#161d1c]">
                        {t.installAppTitle(gym.name)}
                      </p>
                      <p className="text-[12px] text-[#3c4947] mt-0.5 leading-snug">
                        {isIosSafari && !deferredPrompt
                          ? t.iosInstallHint
                          : t.installAppDesc}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissInstallBanner}
                    aria-label={t.dismiss}
                    className="w-8 h-8 rounded-lg hover:bg-black/5 text-[#3c4947] flex items-center justify-center shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      close
                    </span>
                  </button>
                </div>

                {deferredPrompt ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleTriggerInstall()}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] text-[13px] font-bold flex-1"
                    >
                      {t.installBtn}
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissInstallBanner}
                      className="min-h-[42px] px-3 rounded-xl bg-white border border-[var(--gym-border)] text-[#3c4947] text-[13px] font-bold"
                    >
                      {t.dismiss}
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}

            <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_2px_8px_rgba(15,23,42,0.06)] p-5 flex flex-col gap-4">
              <div className="flex items-center gap-3.5">
                {member.photo_url && !photoLoadFailed ? (
                  <img
                    src={member.photo_url}
                    alt={member.full_name}
                    onError={() => setPhotoLoadFailed(true)}
                    className="w-16 h-16 rounded-2xl object-cover border border-[var(--gym-border)] shrink-0 bg-[var(--gym-tint)]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[var(--gym-primary-fixed)] text-[var(--gym-on-primary-fixed)] font-extrabold text-[20px] flex items-center justify-center shrink-0">
                    {getInitials(member.full_name)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-[20px] font-extrabold text-[#161d1c] truncate">
                    {member.full_name}
                  </h2>
                  <p className="text-[13px] font-mono font-bold text-[#3c4947]">
                    {member.member_code}
                  </p>
                  <div
                    className={`mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${badge.bg} ${badge.text}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                    <span>{badge.label}</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-dashed border-[var(--gym-border)] pt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[var(--gym-tint)] p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                    {t.currentPlan}
                  </p>
                  <p className="text-[15px] font-bold text-[#161d1c] mt-0.5 truncate">
                    {liveMembership.plan_name ?? t.noActivePlan}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--gym-tint)] p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                    {t.validUntil}
                  </p>
                  <p className="text-[14px] font-bold text-[#161d1c] mt-0.5">
                    {liveMembership.effective_end_date
                      ? formatEthiopianDateLocalized(
                          liveMembership.effective_end_date,
                          locale,
                        )
                      : "—"}
                  </p>
                  {liveMembership.effective_end_date ? (
                    <p className="text-[11px] text-[#6c7a77]">
                      {liveMembership.effective_end_date}
                    </p>
                  ) : null}
                </div>
              </div>

              {showRenewPrompt ? (
                <div className="rounded-xl bg-[#FEF3C7] border border-[#FCD34D] px-4 py-3 text-[13px] font-semibold text-[#B45309] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">
                    info
                  </span>
                  <span>{t.renewAtFrontDesk}</span>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="min-h-[52px] w-full rounded-2xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[16px] shadow-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span className="material-symbols-outlined text-[22px]">
                  qr_code_2
                </span>
                <span>{t.showCheckInCode}</span>
              </button>
            </section>

            {/* Live Gym Busyness Card — Tappable to open Crowd & Peak Hours View (F24) */}
            {busyness || !isOnline ? (
              <button
                type="button"
                onClick={() => {
                  if (busyness) {
                    setSelectedDow(busyness.current_dow ?? 1);
                  }
                  setBusynessSheetOpen(true);
                }}
                className="w-full text-left bg-white rounded-2xl border border-[#e3eae7] hover:border-[var(--gym-border)] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                      {t.busynessTitle}
                    </p>
                    {!isOnline ? (
                      <p className="text-[12px] text-[#6c7a77] mt-1">
                        {t.busynessOfflineNote}
                      </p>
                    ) : busyness ? (
                      <p className="text-[14px] font-bold text-[#161d1c] mt-0.5">
                        {t.busynessFloorCount(busyness.active_count)}
                      </p>
                    ) : null}
                  </div>

                  {isOnline && busyness ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                        busyness.level === "busy"
                          ? "bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]"
                          : busyness.level === "moderate"
                            ? "bg-[#FEF3C7] border-[#FCD34D] text-[#B45309]"
                            : "bg-[#DCFCE7] border-[#86EFAC] text-[#16A34A]"
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          busyness.level === "busy"
                            ? "bg-[#DC2626]"
                            : busyness.level === "moderate"
                              ? "bg-[#D97706]"
                              : "bg-[#16A34A]"
                        }`}
                      />
                      <span>
                        {busyness.level === "busy"
                          ? t.busynessBusy
                          : busyness.level === "moderate"
                            ? t.busynessModerate
                            : t.busynessQuiet}
                      </span>
                    </span>
                  ) : null}
                </div>

                <div className="w-full pt-2 border-t border-[#e3eae7] flex items-center justify-between text-[12px] font-bold text-[var(--gym-primary)]">
                  <span>{t.busynessViewPeakHours}</span>
                  <span className="material-symbols-outlined text-[18px]">
                    chevron_right
                  </span>
                </div>
              </button>
            ) : null}

            {/* Weekly Streak Card */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                    {t.weeklyGoalTitle}
                  </p>
                  <p className="text-[20px] font-extrabold text-[#161d1c]">
                    {t.visitsOf(streak.visitsThisWeek, streak.weeklyGoal)}
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-full bg-[var(--gym-tint)] text-[var(--gym-primary)] text-[12px] font-extrabold inline-flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">
                    local_fire_department
                  </span>
                  <span>{t.weekStreak(streak.consecutiveWeeks)}</span>
                </div>
              </div>

              <div className="h-3 rounded-full bg-[var(--gym-tint)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--gym-primary)] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <p className="text-[12px] text-[#6c7a77]">
                {streak.goalMetThisWeek
                  ? t.weeklyGoalReached
                  : t.visitsRemaining(
                      streak.weeklyGoal - streak.visitsThisWeek,
                    )}
              </p>
            </section>
          </>
        ) : null}

        {/* WORKOUT TAB (F25) */}
        {activeTab === "workout" ? <MemberWorkoutTab locale={locale} /> : null}

        {/* PROGRESS TAB (F26) */}
        {activeTab === "progress" ? (
          <MemberProgressTab
            gymSlug={gym.slug}
            memberId={member.id}
            timezone={gym.timezone}
            todayIso={todayIso}
            validCheckInTimestamps={validCheckIns.map((c) => c.checked_in_at)}
            initialHeightCm={initialHeightCm}
            initialWeightLogs={initialWeightLogs}
            locale={locale}
            isOnline={isOnline}
          />
        ) : null}

        {/* ACTIVITY TAB */}
        {activeTab === "activity" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white rounded-2xl border border-[#e3eae7] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                  {t.totalVisits}
                </p>
                <p className="text-[28px] font-extrabold text-[#161d1c] mt-1">
                  {validCheckIns.length}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#e3eae7] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                  {t.thisMonth}
                </p>
                <p className="text-[28px] font-extrabold text-[var(--gym-primary)] mt-1">
                  {visitsThisEthMonth}
                </p>
              </div>
            </div>

            {/* Ethiopian-Calendar Attendance Grid (7-column Mon–Sun aligned) */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                  {t.attendanceCalendar}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="h-9 px-2.5 rounded-xl bg-[var(--gym-tint)] hover:opacity-90 text-[#161d1c] text-[12px] font-bold"
                  >
                    ‹
                  </button>
                  <span className="text-[13px] font-bold text-[var(--gym-primary)] min-w-[110px] text-center">
                    {getEthiopianMonthName(calMonth, locale)} {calYear}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="h-9 px-2.5 rounded-xl bg-[var(--gym-tint)] hover:opacity-90 text-[#161d1c] text-[12px] font-bold"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center">
                {t.weekdays.map((dayLabel) => (
                  <div
                    key={dayLabel}
                    className="text-[11px] font-bold text-[#6c7a77] py-1"
                  >
                    {dayLabel}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: leadingBlankDays }, (_, idx) => (
                  <div
                    key={`blank-${idx}`}
                    aria-hidden="true"
                    className="h-10"
                  />
                ))}
                {Array.from({ length: monthDaysCount }, (_, idx) => {
                  const dayNum = idx + 1;
                  const key = `${calYear}-${calMonth}-${dayNum}`;
                  const attended = attendedEthKeys.has(key);
                  const deniedOnly = !attended && deniedOnlyEthKeys.has(key);
                  const isToday =
                    calYear === todayEth.year &&
                    calMonth === todayEth.month &&
                    dayNum === todayEth.day;

                  return (
                    <div
                      key={dayNum}
                      className={`h-10 rounded-xl flex items-center justify-center text-[13px] font-bold ${
                        attended
                          ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)] shadow-xs"
                          : deniedOnly
                            ? "bg-[#FEE2E2] text-[#DC2626] border border-[#FCA5A5]"
                            : "bg-[var(--gym-tint)] text-[#3c4947]"
                      } ${isToday ? "ring-2 ring-[var(--gym-primary)] ring-offset-1" : ""}`}
                    >
                      {dayNum}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-4 pt-1 text-[11px] font-semibold text-[#6c7a77]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--gym-primary)]" />
                  {t.calendarLegendVisited}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FEE2E2] border border-[#FCA5A5]" />
                  {t.calendarLegendDenied}
                </span>
              </div>
            </section>

            {/* Recent Check-In History */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-3">
              <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                {t.recentHistory}
              </h2>
              {checkIns.length === 0 ? (
                <p className="text-[14px] text-[#6c7a77] py-4 text-center">
                  {t.noCheckInsYet}
                </p>
              ) : (
                <div className="divide-y divide-[#e3eae7]">
                  {checkIns.slice(0, 30).map((ci) => {
                    const localIso = todayInGymTz(
                      gym.timezone,
                      new Date(ci.checked_in_at),
                    );
                    const denialDetail =
                      ci.outcome === "denied"
                        ? ci.override_reason?.trim() ||
                          (ci.status_at_scan === "expired"
                            ? t.deniedReasonExpired
                            : t.deniedReasonGeneric)
                        : null;
                    return (
                      <div
                        key={ci.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-[#161d1c]">
                            {formatEthiopianDateLocalized(localIso, locale)}
                          </p>
                          <p className="text-[12px] text-[#6c7a77]">
                            {formatTime(ci.checked_in_at, gym.clock_style, {
                              timezone: gym.timezone,
                              locale,
                            })}
                          </p>
                          {denialDetail ? (
                            <p className="text-[11px] font-semibold text-[#DC2626] mt-0.5 truncate">
                              {denialDetail}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                            ci.outcome === "denied"
                              ? "bg-[#FEE2E2] text-[#DC2626]"
                              : ci.outcome === "override"
                                ? "bg-[#FEF3C7] text-[#B45309]"
                                : "bg-[#DCFCE7] text-[#15803D]"
                          }`}
                        >
                          {ci.outcome === "denied"
                            ? t.outcomeDenied
                            : ci.outcome === "override"
                              ? t.outcomeOverride
                              : t.outcomeAdmitted}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : null}

        {/* ACCOUNT TAB */}
        {activeTab === "account" ? (
          <>
            {/* Profile Photo Update */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-4">
              <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                {t.profilePhoto}
              </h2>
              <div className="flex items-center gap-4">
                {member.photo_url && !photoLoadFailed ? (
                  <img
                    src={member.photo_url}
                    alt={member.full_name}
                    onError={() => setPhotoLoadFailed(true)}
                    className="w-16 h-16 rounded-2xl object-cover border border-[var(--gym-border)] bg-[var(--gym-tint)]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[var(--gym-primary-fixed)] text-[var(--gym-on-primary-fixed)] font-extrabold text-[20px] flex items-center justify-center">
                    {getInitials(member.full_name)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[16px] font-extrabold text-[#161d1c] truncate">
                    {member.full_name}
                  </p>
                  <p className="text-[13px] font-mono text-[#3c4947]">
                    {member.phone}
                  </p>
                  <p className="text-[12px] font-mono text-[#6c7a77]">
                    {member.member_code}
                  </p>
                </div>
              </div>

              <input
                ref={selfieInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handlePhotoReplace}
                className="hidden"
              />
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoReplace}
                className="hidden"
              />

              {photoErr ? (
                <div className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-[12px] font-semibold">
                  {photoErr}
                </div>
              ) : null}
              {photoMsg ? (
                <div className="rounded-xl bg-[#DCFCE7] text-[#15803D] px-3 py-2 text-[12px] font-semibold">
                  {photoMsg}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => selfieInputRef.current?.click()}
                  disabled={photoBusy}
                  className="min-h-[48px] px-3 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] text-[13px] font-bold disabled:opacity-50"
                >
                  {photoBusy ? t.savingPhoto : t.retakeSelfie}
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={photoBusy}
                  className="min-h-[48px] px-3 rounded-xl border border-[var(--gym-border)] bg-white text-[#161d1c] text-[13px] font-bold disabled:opacity-50"
                >
                  {t.uploadPhoto}
                </button>
              </div>
            </section>

            {/* Weekly Goal Editor */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-3">
              <div>
                <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                  {t.weeklyGoalLabel}
                </h2>
                <p className="text-[12px] text-[#6c7a77]">{t.weeklyGoalHint}</p>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setGoalDraft(n)}
                    className={`h-11 rounded-xl font-extrabold text-[14px] transition-colors ${
                      goalDraft === n
                        ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)]"
                        : "bg-[var(--gym-tint)] text-[#161d1c]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>

              {goalErr ? (
                <p className="text-[12px] font-semibold text-[#ba1a1a]">
                  {goalErr}
                </p>
              ) : null}
              {goalMsg ? (
                <p className="text-[12px] font-semibold text-[#15803D]">
                  {goalMsg}
                </p>
              ) : null}

              <button
                type="button"
                onClick={() => void handleSaveWeeklyGoal()}
                disabled={goalSaving || goalDraft === member.weekly_goal}
                className="min-h-[48px] rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[14px] disabled:opacity-50"
              >
                {goalSaving ? t.saving : t.saveGoal}
              </button>
            </section>

            {/* Language Toggle */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex items-center justify-between gap-3">
              <span className="text-[15px] font-bold text-[#161d1c]">
                {t.languageLabel}
              </span>
              <div className="inline-flex rounded-xl bg-[var(--gym-tint)] p-1 gap-1">
                <button
                  type="button"
                  onClick={() => handleLocaleChange("en")}
                  className={`h-9 px-3 rounded-lg text-[13px] font-bold ${
                    locale === "en"
                      ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)]"
                      : "text-[#3c4947]"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => handleLocaleChange("am")}
                  className={`h-9 px-3 rounded-lg text-[13px] font-bold ${
                    locale === "am"
                      ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)]"
                      : "text-[#3c4947]"
                  }`}
                >
                  አማርኛ
                </button>
              </div>
            </section>

            {/* Install App (hidden when already in standalone mode) */}
            {!isStandalone && (deferredPrompt || isIosSafari) ? (
              <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[22px] text-[var(--gym-primary)]">
                    install_mobile
                  </span>
                  <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                    {t.installSectionTitle}
                  </h2>
                </div>
                <p className="text-[13px] text-[#3c4947] leading-relaxed">
                  {t.installAppDesc}
                </p>
                <button
                  type="button"
                  onClick={() => void handleTriggerInstall()}
                  className="min-h-[48px] rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[14px] inline-flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    download
                  </span>
                  <span>{t.installBtn}</span>
                </button>
                {showIosGuide ? (
                  <p className="text-[12px] font-semibold text-[var(--gym-primary)] bg-[var(--gym-tint)] rounded-xl px-3 py-2.5">
                    {t.iosInstallHint}
                  </p>
                ) : null}
              </section>
            ) : null}

            {/* Gym Support & Sign Out */}
            <section className="bg-white rounded-2xl border border-[#e3eae7] p-5 flex flex-col gap-3">
              <h2 className="text-[16px] font-extrabold text-[#161d1c]">
                {t.supportTitle}
              </h2>
              {gym.opening_hours ? (
                <div className="text-[13px] text-[#3c4947]">
                  <span className="font-bold text-[#161d1c]">
                    {t.hoursLabel}:
                  </span>{" "}
                  {gym.opening_hours}
                </div>
              ) : null}
              {gym.support_phone ? (
                <div className="text-[13px] text-[#3c4947]">
                  <span className="font-bold text-[#161d1c]">
                    {t.phoneLabel}:
                  </span>{" "}
                  <span className="font-mono">{gym.support_phone}</span>
                </div>
              ) : null}

              <div className="flex items-center gap-4 pt-1 text-[13px]">
                <Link
                  href="/privacy"
                  className="text-[var(--gym-primary)] font-semibold underline"
                >
                  {t.privacyPolicy}
                </Link>
                <Link
                  href="/terms"
                  className="text-[var(--gym-primary)] font-semibold underline"
                >
                  {t.terms}
                </Link>
              </div>

              <div className="pt-2">
                <MemberSignOutButton className="min-h-[48px] w-full rounded-xl bg-[#e9efed] hover:bg-[#dde4e2] text-[#161d1c] text-[14px] font-bold" />
              </div>
            </section>

            {/* Danger Zone: Delete Account */}
            <section className="bg-white rounded-2xl border border-[#FCA5A5] p-5 flex flex-col gap-3">
              <h2 className="text-[16px] font-extrabold text-[#ba1a1a]">
                {t.dangerZone}
              </h2>
              <p className="text-[13px] text-[#3c4947] leading-relaxed">
                {t.deleteAccountHint}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteErr(null);
                  setDeleteReason("");
                  setDeleteOpen(true);
                }}
                className="min-h-[48px] rounded-xl bg-[#ffdad6] hover:bg-[#ffc8c2] text-[#93000a] font-bold text-[14px]"
              >
                {t.deleteAccountBtn}
              </button>
            </section>
          </>
        ) : null}
      </div>

      {/* Bottom Tab Navigation */}
      <nav
        aria-label="Member navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#e3eae7] px-2 py-2"
      >
        <div className="max-w-md mx-auto grid grid-cols-5 gap-1">
          {(
            [
              { key: "home", icon: "home", label: t.tabHome },
              { key: "workout", icon: "fitness_center", label: t.tabWorkout },
              { key: "progress", icon: "monitoring", label: t.tabProgress },
              { key: "activity", icon: "calendar_month", label: t.tabActivity },
              { key: "account", icon: "person", label: t.tabAccount },
            ] as const
          ).map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onPointerDown={() => setActiveTab(item.key)}
                onClick={() => setActiveTab(item.key)}
                className={`min-h-[48px] px-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98] touch-manipulation ${
                  active
                    ? "bg-[var(--gym-tint)] text-[var(--gym-primary)]"
                    : "text-[#6c7a77] hover:text-[#161d1c]"
                }`}
              >
                <span className="material-symbols-outlined text-[21px]">
                  {item.icon}
                </span>
                <span className="text-[10px] font-bold leading-none truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Full-Screen Crowd & Peak Hours Detail View (F24) */}
      {busynessSheetOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[var(--gym-bg)] overflow-y-auto px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-label={t.busynessDetailTitle}
        >
          <div className="w-full max-w-md mx-auto flex flex-col gap-5 pb-10">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setBusynessSheetOpen(false)}
                className="min-h-[42px] px-3 rounded-xl bg-white border border-[#e3eae7] text-[#161d1c] text-[13px] font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  arrow_back
                </span>
                <span>{t.back}</span>
              </button>
              <div className="text-right min-w-0">
                <h2 className="text-[16px] font-extrabold text-[#161d1c] truncate">
                  {t.busynessDetailTitle}
                </h2>
                <p className="text-[11px] font-semibold text-[#6c7a77] truncate">
                  {gym.name}
                </p>
              </div>
            </div>

            {!isOnline ? (
              <section className="bg-white rounded-2xl border border-[#e3eae7] p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-[32px] text-[#B45309]">
                  wifi_off
                </span>
                <p className="text-[14px] font-bold text-[#161d1c]">
                  {t.busynessOfflineNote}
                </p>
              </section>
            ) : busyness ? (
              (() => {
                const isViewingToday = selectedDow === busyness.current_dow;
                const activeProfile =
                  busyness.weekly_profiles?.[String(selectedDow)] ??
                  (isViewingToday ? busyness.hourly_profile : []);
                const quietest = findQuietestWindow(activeProfile);
                const maxAvg = Math.max(
                  ...activeProfile.map((h) => h.avg_count),
                  0,
                );
                const capacityPct = Math.min(
                  100,
                  Math.round(
                    (busyness.active_count /
                      Math.max(1, busyness.busy_threshold)) *
                      100,
                  ),
                );
                const weekdayButtons = [
                  { dow: 1, label: t.weekdays[0] },
                  { dow: 2, label: t.weekdays[1] },
                  { dow: 3, label: t.weekdays[2] },
                  { dow: 4, label: t.weekdays[3] },
                  { dow: 5, label: t.weekdays[4] },
                  { dow: 6, label: t.weekdays[5] },
                  { dow: 0, label: t.weekdays[6] },
                ];

                return (
                  <>
                    {/* Live Floor Capacity Gauge */}
                    <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-xs p-5 flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                            {t.busynessCapacityGauge}
                          </p>
                          <p className="text-[26px] font-extrabold text-[#161d1c] mt-0.5 leading-tight">
                            {t.busynessCapacityOf(
                              busyness.active_count,
                              busyness.busy_threshold,
                            )}
                          </p>
                          <p className="text-[12px] text-[#6c7a77] mt-0.5">
                            {t.busynessFloorCount(busyness.active_count)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                            busyness.level === "busy"
                              ? "bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]"
                              : busyness.level === "moderate"
                                ? "bg-[#FEF3C7] border-[#FCD34D] text-[#B45309]"
                                : "bg-[#DCFCE7] border-[#86EFAC] text-[#16A34A]"
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              busyness.level === "busy"
                                ? "bg-[#DC2626]"
                                : busyness.level === "moderate"
                                  ? "bg-[#D97706]"
                                  : "bg-[#16A34A]"
                            }`}
                          />
                          <span>
                            {busyness.level === "busy"
                              ? t.busynessBusy
                              : busyness.level === "moderate"
                                ? t.busynessModerate
                                : t.busynessQuiet}
                          </span>
                        </span>
                      </div>

                      {/* Capacity Progress Bar */}
                      <div className="flex flex-col gap-1.5">
                        <div className="h-3.5 rounded-full bg-[var(--gym-tint)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              busyness.level === "busy"
                                ? "bg-[#DC2626]"
                                : busyness.level === "moderate"
                                  ? "bg-[#D97706]"
                                  : "bg-[#16A34A]"
                            }`}
                            style={{ width: `${Math.max(4, capacityPct)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-bold text-[#6c7a77]">
                          <span>0%</span>
                          <span>40%</span>
                          <span>80%</span>
                          <span>100%</span>
                        </div>
                      </div>

                      {quietest ? (
                        <div className="rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <span className="text-[12px] font-bold text-[#3c4947] inline-flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[18px] text-[var(--gym-primary)]">
                              schedule
                            </span>
                            <span>{t.busynessBestTime}</span>
                          </span>
                          <span className="text-[13px] font-extrabold text-[var(--gym-primary)]">
                            {formatBusynessHourLabel(
                              quietest.startHour,
                              gym.clock_style,
                              locale,
                            )}{" "}
                            –{" "}
                            {formatBusynessHourLabel(
                              quietest.endHour,
                              gym.clock_style,
                              locale,
                            )}
                          </span>
                        </div>
                      ) : null}
                    </section>

                    {/* 7-Day Weekday Selector & Hourly Bar Chart */}
                    <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-xs p-5 flex flex-col gap-4">
                      <div>
                        <h3 className="text-[16px] font-extrabold text-[#161d1c]">
                          {t.busynessWeeklySchedule}
                        </h3>
                        <p className="text-[12px] text-[#6c7a77]">
                          {t.busynessPeakHoursHint}
                        </p>
                      </div>

                      <div className="grid grid-cols-7 gap-1">
                        {weekdayButtons.map((day) => {
                          const isSelected = selectedDow === day.dow;
                          const isTodayBtn = day.dow === busyness.current_dow;
                          return (
                            <button
                              key={day.dow}
                              type="button"
                              onClick={() => setSelectedDow(day.dow)}
                              className={`min-h-[44px] rounded-xl text-[11px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)] shadow-xs"
                                  : "bg-[var(--gym-tint)] text-[#3c4947]"
                              }`}
                            >
                              <span>{day.label}</span>
                              {isTodayBtn ? (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isSelected
                                      ? "bg-[var(--gym-on-primary)]"
                                      : "bg-[var(--gym-primary)]"
                                  }`}
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {maxAvg <= 0 ? (
                        <p className="text-[13px] text-[#6c7a77] bg-[var(--gym-tint)] rounded-xl px-4 py-6 text-center">
                          {t.busynessNoHistory}
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2 pt-2">
                          <div className="h-36 flex items-end gap-1 px-1">
                            {activeProfile.map((bucket) => {
                              const isNow =
                                isViewingToday &&
                                bucket.hour === busyness.current_hour;
                              const heightPct = Math.max(
                                8,
                                Math.round((bucket.avg_count / maxAvg) * 100),
                              );
                              return (
                                <div
                                  key={bucket.hour}
                                  title={`${formatBusynessHourLabel(bucket.hour, gym.clock_style, locale)}: ${bucket.avg_count}`}
                                  className="flex-1 h-full flex flex-col justify-end items-center gap-1"
                                >
                                  <div
                                    className={`w-full rounded-t-md transition-all ${
                                      isNow
                                        ? "bg-[var(--gym-primary)]"
                                        : "bg-[var(--gym-border)]"
                                    }`}
                                    style={{ height: `${heightPct}%` }}
                                  />
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-bold text-[#6c7a77] px-0.5">
                            {[6, 10, 14, 18, 22].map((hr) => (
                              <span
                                key={hr}
                                className={
                                  isViewingToday && hr === busyness.current_hour
                                    ? "text-[var(--gym-primary)]"
                                    : undefined
                                }
                              >
                                {formatBusynessHourLabel(
                                  hr,
                                  gym.clock_style,
                                  locale,
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  </>
                );
              })()
            ) : null}
          </div>
        </div>
      ) : null}

      {/* High-Contrast QR Pass Overlay */}
      {qrOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[#161d1c]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Check-in QR Code"
        >
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 flex flex-col items-center gap-4 shadow-2xl">
            <div className="w-full flex items-center justify-between">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--gym-primary)]">
                {gym.name}
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="w-10 h-10 rounded-full bg-[var(--gym-tint)] hover:opacity-90 flex items-center justify-center text-[#161d1c]"
                aria-label="Close QR code"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <div
              ref={qrWrapRef}
              className="p-5 rounded-3xl bg-[var(--gym-bg)] border border-[var(--gym-border)]"
            >
              <div className="p-4 rounded-2xl bg-white">
                <QRCodeCanvas
                  value={member.member_code}
                  size={220}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  level="H"
                />
              </div>
            </div>

            <div className="text-center">
              <p className="text-[20px] font-extrabold text-[#161d1c]">
                {member.full_name}
              </p>
              <p className="text-[18px] font-mono font-extrabold text-[var(--gym-primary)] tracking-wider">
                {member.member_code}
              </p>
            </div>

            <button
              type="button"
              onClick={handleSaveQrToPhotos}
              className="min-h-[48px] w-full rounded-2xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[15px] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">
                download
              </span>
              <span>{t.saveToPhotos}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Delete Account Confirmation Modal */}
      {deleteOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[#161d1c]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Delete account confirmation"
        >
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 flex flex-col gap-4 shadow-2xl">
            <h3 className="text-[20px] font-extrabold text-[#ba1a1a]">
              {t.deleteModalTitle}
            </h3>
            <p className="text-[13px] text-[#3c4947] leading-relaxed">
              {t.deleteModalBody}
            </p>
            <input
              type="text"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder={t.deleteReasonPlaceholder}
              className="h-11 px-3 rounded-xl bg-[#eff5f3] border border-[#bbcac7] text-[14px] text-[#161d1c]"
            />
            {deleteErr ? (
              <p className="text-[12px] font-bold text-[#ba1a1a]">{deleteErr}</p>
            ) : null}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                disabled={deleting}
                className="flex-1 min-h-[48px] rounded-xl bg-[#e9efed] text-[#161d1c] font-bold text-[14px]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteAccount()}
                disabled={deleting}
                className="flex-1 min-h-[48px] rounded-xl bg-[#ba1a1a] text-white font-bold text-[14px] disabled:opacity-50"
              >
                {deleting ? t.deleting : t.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
