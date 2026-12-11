"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  calculateBmi,
  calculateProgressStats,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  summarizeWeightChange,
  type BmiCategory,
  type BmiTone,
  type MilestoneBadgeId,
  type WeightLogEntry,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import {
  formatEthiopianDateLocalized,
  MEMBER_STRINGS,
  type MemberLocale,
} from "@/lib/member-i18n";

interface MemberProgressTabProps {
  gymSlug: string;
  memberId: string;
  timezone: string;
  todayIso: string;
  validCheckInTimestamps: string[];
  initialHeightCm: number | null;
  initialWeightLogs: WeightLogEntry[];
  locale: MemberLocale;
  isOnline: boolean;
}

const BMI_TONE_CLASSES: Record<BmiTone, string> = {
  amber: "bg-[#FEF3C7] border-[#FCD34D] text-[#B45309]",
  green: "bg-[#DCFCE7] border-[#86EFAC] text-[#16A34A]",
  orange: "bg-[#FFEDD5] border-[#FDBA74] text-[#C2410C]",
  red: "bg-[#FEE2E2] border-[#FCA5A5] text-[#DC2626]",
};

const BMI_DOT_CLASSES: Record<BmiTone, string> = {
  amber: "bg-[#D97706]",
  green: "bg-[#16A34A]",
  orange: "bg-[#EA580C]",
  red: "bg-[#DC2626]",
};

const MILESTONE_ICONS: Record<MilestoneBadgeId, string> = {
  first_visit: "flag",
  visits_10: "looks_one",
  visits_25: "workspace_premium",
  visits_50: "military_tech",
  visits_100: "emoji_events",
  streak_4w: "local_fire_department",
  streak_12w: "bolt",
};

function formatDeltaKg(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "0.0 kg";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)} kg`;
}

export function MemberProgressTab({
  gymSlug,
  memberId,
  timezone,
  todayIso,
  validCheckInTimestamps,
  initialHeightCm,
  initialWeightLogs,
  locale,
  isOnline,
}: MemberProgressTabProps) {
  const t = MEMBER_STRINGS[locale];
  const cacheKey = `gymlink_member_progress_${gymSlug}_${memberId}`;

  const [weightLogs, setWeightLogs] =
    useState<WeightLogEntry[]>(initialWeightLogs);
  const [savedHeightCm, setSavedHeightCm] = useState<number | null>(
    initialHeightCm,
  );

  // Hydrate from localStorage if offline and server props were empty
  useEffect(() => {
    if (initialWeightLogs.length > 0 || initialHeightCm !== null) {
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            heightCm: initialHeightCm,
            logs: initialWeightLogs.slice(0, 60),
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
      return;
    }

    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        heightCm?: number | null;
        logs?: WeightLogEntry[];
      };
      if (typeof parsed.heightCm === "number") {
        setSavedHeightCm(parsed.heightCm);
      }
      if (Array.isArray(parsed.logs) && parsed.logs.length > 0) {
        setWeightLogs(parsed.logs);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, [cacheKey, initialHeightCm, initialWeightLogs]);

  // Persist updates to localStorage whenever logs or height change
  function persistProgressCache(
    nextHeight: number | null,
    nextLogs: WeightLogEntry[],
  ) {
    try {
      localStorage.setItem(
        cacheKey,
        JSON.stringify({
          heightCm: nextHeight,
          logs: nextLogs.slice(0, 60),
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  const progressStats = useMemo(
    () =>
      calculateProgressStats({
        checkInTimestamps: validCheckInTimestamps,
        todayIso,
        timezone,
      }),
    [timezone, todayIso, validCheckInTimestamps],
  );

  const weightSummary = useMemo(
    () => summarizeWeightChange(weightLogs),
    [weightLogs],
  );

  // BMI calculator inputs (pre-filled from saved height & latest logged weight)
  const [heightInput, setHeightInput] = useState<string>(() =>
    savedHeightCm !== null ? String(savedHeightCm) : "",
  );
  const [bmiWeightInput, setBmiWeightInput] = useState<string>(() =>
    weightSummary.latestWeightKg !== null
      ? String(weightSummary.latestWeightKg)
      : "",
  );

  // Sync height/weight calculator fields if cache hydrates on mount
  useEffect(() => {
    if (heightInput === "" && savedHeightCm !== null) {
      setHeightInput(String(savedHeightCm));
    }
  }, [heightInput, savedHeightCm]);

  useEffect(() => {
    if (bmiWeightInput === "" && weightSummary.latestWeightKg !== null) {
      setBmiWeightInput(String(weightSummary.latestWeightKg));
    }
  }, [bmiWeightInput, weightSummary.latestWeightKg]);

  const liveBmi = useMemo(() => {
    const w = Number.parseFloat(bmiWeightInput);
    const h = Number.parseFloat(heightInput);
    return calculateBmi(w, h);
  }, [bmiWeightInput, heightInput]);

  // Quick weight log form state
  const [logWeightInput, setLogWeightInput] = useState<string>("");
  const [logSaving, setLogSaving] = useState(false);
  const [logMessage, setLogMessage] = useState<string | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function getMilestoneLabel(id: MilestoneBadgeId): string {
    switch (id) {
      case "first_visit":
        return t.milestoneFirstVisit;
      case "visits_10":
        return t.milestoneVisits10;
      case "visits_25":
        return t.milestoneVisits25;
      case "visits_50":
        return t.milestoneVisits50;
      case "visits_100":
        return t.milestoneVisits100;
      case "streak_4w":
        return t.milestoneStreak4w;
      case "streak_12w":
        return t.milestoneStreak12w;
    }
  }

  function getBmiCategoryLabel(category: BmiCategory): string {
    switch (category) {
      case "underweight":
        return t.bmiUnderweight;
      case "normal":
        return t.bmiNormal;
      case "overweight":
        return t.bmiOverweight;
      case "obese":
        return t.bmiObese;
    }
  }

  async function handleLogWeight(e: FormEvent) {
    e.preventDefault();
    setLogError(null);
    setLogMessage(null);

    if (!isOnline) {
      setLogError(t.weightLogOfflineNote);
      return;
    }

    const parsedWeight = Number.parseFloat(logWeightInput);
    if (
      !Number.isFinite(parsedWeight) ||
      parsedWeight < MIN_WEIGHT_KG ||
      parsedWeight > MAX_WEIGHT_KG
    ) {
      setLogError(t.weightLogInvalid);
      return;
    }

    const parsedHeight = Number.parseFloat(heightInput);
    const validHeight =
      Number.isFinite(parsedHeight) &&
      parsedHeight >= MIN_HEIGHT_CM &&
      parsedHeight <= MAX_HEIGHT_CM
        ? Math.round(parsedHeight * 10) / 10
        : null;

    setLogSaving(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("log_member_weight", {
        p_member_id: memberId,
        p_weight_kg: Math.round(parsedWeight * 100) / 100,
        p_height_cm: validHeight,
        p_recorded_on: todayIso,
      });

      if (error) {
        setLogError(error.message);
        return;
      }

      const row = data as {
        id: string;
        weight_kg: number;
        height_cm: number | null;
        recorded_on: string;
        created_at?: string;
      } | null;

      if (row) {
        const normalized: WeightLogEntry = {
          id: row.id,
          weight_kg: Number(row.weight_kg),
          height_cm: row.height_cm !== null ? Number(row.height_cm) : null,
          recorded_on: row.recorded_on,
          created_at: row.created_at,
        };
        const nextLogs = [
          normalized,
          ...weightLogs.filter(
            (item) =>
              item.id !== normalized.id &&
              item.recorded_on !== normalized.recorded_on,
          ),
        ].sort((a, b) => b.recorded_on.localeCompare(a.recorded_on));

        const nextHeight = validHeight ?? savedHeightCm;
        setWeightLogs(nextLogs);
        setSavedHeightCm(nextHeight);
        setBmiWeightInput(String(normalized.weight_kg));
        setLogWeightInput("");
        setLogMessage(t.weightLogSaved);
        persistProgressCache(nextHeight, nextLogs);
      }
    } catch (err) {
      setLogError(err instanceof Error ? err.message : "Failed to save weight");
    } finally {
      setLogSaving(false);
    }
  }

  async function handleDeleteWeight(logId: string) {
    if (!isOnline) {
      setLogError(t.weightLogOfflineNote);
      return;
    }
    setLogError(null);
    setLogMessage(null);
    setDeletingId(logId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("delete_member_weight_log", {
        p_log_id: logId,
      });
      if (error) {
        setLogError(error.message);
        return;
      }
      const nextLogs = weightLogs.filter((item) => item.id !== logId);
      setWeightLogs(nextLogs);
      persistProgressCache(savedHeightCm, nextLogs);
    } catch (err) {
      setLogError(
        err instanceof Error ? err.message : "Failed to delete entry",
      );
    } finally {
      setDeletingId(null);
    }
  }

  // Chronological logs for SVG sparkline (up to latest 14 points)
  const sparklineLogs = useMemo(() => {
    return [...weightLogs]
      .sort((a, b) => a.recorded_on.localeCompare(b.recorded_on))
      .slice(-14);
  }, [weightLogs]);

  const sparklineGeometry = useMemo(() => {
    if (sparklineLogs.length < 2) return null;
    const width = 280;
    const height = 84;
    const padX = 10;
    const padY = 12;
    const values = sparklineLogs.map((l) => l.weight_kg);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(maxVal - minVal, 1);

    const points = sparklineLogs.map((entry, idx) => {
      const x =
        padX +
        (idx / (sparklineLogs.length - 1)) * (width - padX * 2);
      const y =
        height -
        padY -
        ((entry.weight_kg - minVal) / span) * (height - padY * 2);
      return { x, y, entry };
    });

    const linePath = points
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const firstPt = points[0]!;
    const lastPt = points[points.length - 1]!;
    const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return { width, height, minVal, maxVal, points, linePath, areaPath };
  }, [sparklineLogs]);

  // Map BMI value onto [15..35] -> [0%..100%] for the 4-zone traffic-light bar
  const bmiMarkerPct = useMemo(() => {
    if (!liveBmi) return null;
    const clamped = Math.max(15, Math.min(35, liveBmi.bmi));
    return ((clamped - 15) / 20) * 100;
  }, [liveBmi]);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-0.5 px-0.5">
        <h1 className="text-[20px] font-extrabold text-[#161d1c] leading-tight">
          {t.progressTitle}
        </h1>
        <p className="text-[12px] text-[#6c7a77]">{t.progressSubtitle}</p>
      </div>

      {/* 1. Attendance Streaks & Milestones Card */}
      <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-[var(--gym-primary)]">
              local_fire_department
            </span>
            <h2 className="text-[16px] font-extrabold text-[#161d1c]">
              {t.progressStreakTitle}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--gym-tint)] text-[var(--gym-primary)] text-[11px] font-extrabold">
            {t.visitsOf(
              progressStats.currentWeekVisits,
              progressStats.minVisitsPerWeek,
            )}
          </span>
        </div>

        {/* 3 KPI tiles */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
              {t.progressCurrentStreak}
            </p>
            <p className="text-[20px] font-extrabold text-[var(--gym-primary)] mt-0.5">
              {t.progressWeeksShort(progressStats.currentWeeklyStreak)}
            </p>
          </div>
          <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
              {t.totalVisits}
            </p>
            <p className="text-[20px] font-extrabold text-[#161d1c] mt-0.5">
              {progressStats.totalAdmittedVisits}
            </p>
          </div>
          <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
              {t.thisMonth}
            </p>
            <p className="text-[20px] font-extrabold text-[#161d1c] mt-0.5">
              {progressStats.visitsThisMonth}
            </p>
          </div>
        </div>

        <p className="text-[11px] text-[#6c7a77]">
          {t.progressStreakRule(progressStats.minVisitsPerWeek)}
        </p>

        {/* Milestones badge strip */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
              {t.progressMilestonesLabel}
            </span>
            <span className="text-[11px] font-bold text-[#6c7a77]">
              {progressStats.milestones.filter((m) => m.unlocked).length} /{" "}
              {progressStats.milestones.length}
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {progressStats.milestones.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-center transition-colors ${
                  m.unlocked
                    ? "bg-[var(--gym-tint)] border-[var(--gym-border)] text-[var(--gym-primary)]"
                    : "bg-[#f8faf9] border-[#e3eae7] text-[#9aa7a4] opacity-70"
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  {MILESTONE_ICONS[m.id]}
                </span>
                <span className="text-[10px] font-extrabold leading-tight">
                  {getMilestoneLabel(m.id)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Traffic-Light BMI Calculator Card */}
      <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-[var(--gym-primary)]">
              monitor_weight
            </span>
            <h2 className="text-[16px] font-extrabold text-[#161d1c]">
              {t.bmiTitle}
            </h2>
          </div>
          {liveBmi ? (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-extrabold uppercase tracking-wider ${BMI_TONE_CLASSES[liveBmi.tone]}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${BMI_DOT_CLASSES[liveBmi.tone]}`}
              />
              {getBmiCategoryLabel(liveBmi.category)}
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[#6c7a77]">
              {t.bmiHeightLabel}
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={MIN_HEIGHT_CM}
              max={MAX_HEIGHT_CM}
              step="0.5"
              value={heightInput}
              onChange={(e) => setHeightInput(e.target.value)}
              placeholder={t.bmiPlaceholderHeight}
              className="h-11 px-3 rounded-xl bg-[#f4f8f7] border border-[#d6e0dd] text-[15px] font-bold text-[#161d1c] focus:outline-none focus:border-[var(--gym-primary)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold text-[#6c7a77]">
              {t.bmiWeightLabel}
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={MIN_WEIGHT_KG}
              max={MAX_WEIGHT_KG}
              step="0.1"
              value={bmiWeightInput}
              onChange={(e) => setBmiWeightInput(e.target.value)}
              placeholder={t.bmiPlaceholderWeight}
              className="h-11 px-3 rounded-xl bg-[#f4f8f7] border border-[#d6e0dd] text-[15px] font-bold text-[#161d1c] focus:outline-none focus:border-[var(--gym-primary)]"
            />
          </label>
        </div>

        {liveBmi ? (
          <div className="flex flex-col gap-2.5 pt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-[32px] font-extrabold text-[#161d1c] leading-none">
                {liveBmi.bmi.toFixed(1)}
              </span>
              <span className="text-[12px] font-semibold text-[#6c7a77]">
                kg/m²
              </span>
            </div>

            {/* 4-Zone Traffic-Light Range Bar (15..35) */}
            <div className="relative pt-2 pb-1">
              <div className="h-2.5 w-full rounded-full overflow-hidden flex">
                {/* 15 -> 18.5 = 17.5% */}
                <div
                  className="bg-[#F59E0B] h-full"
                  style={{ width: "17.5%" }}
                />
                {/* 18.5 -> 25.0 = 32.5% */}
                <div
                  className="bg-[#16A34A] h-full"
                  style={{ width: "32.5%" }}
                />
                {/* 25.0 -> 30.0 = 25% */}
                <div
                  className="bg-[#EA580C] h-full"
                  style={{ width: "25%" }}
                />
                {/* 30.0 -> 35.0 = 25% */}
                <div
                  className="bg-[#DC2626] h-full"
                  style={{ width: "25%" }}
                />
              </div>
              {bmiMarkerPct !== null ? (
                <div
                  className="absolute top-0.5 -translate-x-1/2 w-3.5 h-5 rounded-full bg-[#161d1c] border-2 border-white shadow-sm"
                  style={{ left: `${bmiMarkerPct}%` }}
                />
              ) : null}
              <div className="flex justify-between text-[10px] font-bold text-[#6c7a77] mt-1.5">
                <span>18.5</span>
                <span>25.0</span>
                <span>30.0</span>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-[#6c7a77] bg-[#f7faf9] rounded-xl px-3.5 py-3">
            {t.bmiEnterValues}
          </p>
        )}

        <p className="text-[11px] text-[#6c7a77]">{t.bmiDisclaimer}</p>
      </section>

      {/* 3. Body Weight Log & Trend Card */}
      <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-[var(--gym-primary)]">
            monitoring
          </span>
          <h2 className="text-[16px] font-extrabold text-[#161d1c]">
            {t.weightLogTitle}
          </h2>
        </div>

        {/* Log Today's Weight form */}
        <form onSubmit={handleLogWeight} className="flex flex-col gap-2.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
            {t.weightLogTodayLabel}
          </label>
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="decimal"
              min={MIN_WEIGHT_KG}
              max={MAX_WEIGHT_KG}
              step="0.1"
              value={logWeightInput}
              onChange={(e) => setLogWeightInput(e.target.value)}
              placeholder={t.bmiPlaceholderWeight}
              disabled={!isOnline || logSaving}
              className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-[#f4f8f7] border border-[#d6e0dd] text-[15px] font-bold text-[#161d1c] focus:outline-none focus:border-[var(--gym-primary)] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!isOnline || logSaving}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] text-[var(--gym-on-primary)] font-bold text-[13px] shrink-0 transition-colors disabled:opacity-50"
            >
              {logSaving ? t.weightLogSaving : t.weightLogSaveBtn}
            </button>
          </div>
          {!isOnline ? (
            <p className="text-[12px] text-[#B45309] font-medium">
              {t.weightLogOfflineNote}
            </p>
          ) : null}
          {logError ? (
            <p className="text-[12px] font-bold text-[#ba1a1a]">{logError}</p>
          ) : null}
          {logMessage ? (
            <p className="text-[12px] font-bold text-[#16A34A]">{logMessage}</p>
          ) : null}
        </form>

        {/* Summary pills */}
        {weightSummary.count > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-2.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
                {t.weightLatest}
              </p>
              <p className="text-[15px] font-extrabold text-[#161d1c] mt-0.5">
                {weightSummary.latestWeightKg?.toFixed(1)} kg
              </p>
            </div>
            <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-2.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
                {t.weightVsPrev}
              </p>
              <p className="text-[15px] font-extrabold text-[var(--gym-primary)] mt-0.5">
                {formatDeltaKg(weightSummary.deltaFromPreviousKg)}
              </p>
            </div>
            <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-2.5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#6c7a77]">
                {t.weightVsStart}
              </p>
              <p className="text-[15px] font-extrabold text-[#161d1c] mt-0.5">
                {formatDeltaKg(weightSummary.deltaFromStartKg)}
              </p>
            </div>
          </div>
        ) : null}

        {/* Inline SVG Sparkline when >= 2 logs */}
        {sparklineGeometry ? (
          <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6c7a77]">
              <span>{t.weightTrendLabel}</span>
              <span>
                {sparklineGeometry.minVal.toFixed(1)} –{" "}
                {sparklineGeometry.maxVal.toFixed(1)} kg
              </span>
            </div>
            <svg
              viewBox={`0 0 ${sparklineGeometry.width} ${sparklineGeometry.height}`}
              className="w-full h-20 overflow-visible"
              role="img"
              aria-label={t.weightTrendLabel}
            >
              <path
                d={sparklineGeometry.areaPath}
                fill="var(--gym-tint)"
                opacity={0.75}
              />
              <path
                d={sparklineGeometry.linePath}
                fill="none"
                stroke="var(--gym-primary)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {sparklineGeometry.points.map((pt) => (
                <circle
                  key={pt.entry.id}
                  cx={pt.x}
                  cy={pt.y}
                  r={3.5}
                  fill="var(--gym-primary)"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              ))}
            </svg>
          </div>
        ) : null}

        {/* Recent weight entries */}
        <div className="flex flex-col gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
            {t.weightRecentEntries}
          </h3>
          {weightLogs.length === 0 ? (
            <p className="text-[13px] text-[#6c7a77] bg-[#f7faf9] rounded-xl px-3.5 py-3">
              {t.weightNoEntries}
            </p>
          ) : (
            <ul className="divide-y divide-[#eef3f1]">
              {weightLogs.slice(0, 15).map((entry) => (
                <li
                  key={entry.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-extrabold text-[#161d1c]">
                      {Number(entry.weight_kg).toFixed(1)} kg
                    </p>
                    <p className="text-[11px] text-[#6c7a77] truncate">
                      {formatEthiopianDateLocalized(entry.recorded_on, locale)}{" "}
                      · {entry.recorded_on}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteWeight(entry.id)}
                    disabled={!isOnline || deletingId === entry.id}
                    aria-label={t.weightDeleteAria}
                    className="w-9 h-9 rounded-xl bg-[#f4f8f7] hover:bg-[#FEE2E2] text-[#6c7a77] hover:text-[#DC2626] flex items-center justify-center transition-colors disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      delete
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
