import { toEthiopian } from "./calendar.js";
import {
  type IsoDate,
  addDays,
  diffDays,
  isoDateToJdn,
  jdnToIsoDate,
} from "./date.js";
import { DEFAULT_GYM_TIMEZONE, todayInGymTz } from "./time.js";

/**
 * ASSUMPTION A22: Default minimum valid check-ins per ISO week (Mon–Sun)
 * required to earn a week toward the Progress attendance streak.
 */
export const PROGRESS_STREAK_MIN_VISITS_PER_WEEK = 2;

export const MIN_WEIGHT_KG = 25;
export const MAX_WEIGHT_KG = 350;
export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 250;

export type BmiCategory = "underweight" | "normal" | "overweight" | "obese";
export type BmiTone = "amber" | "green" | "orange" | "red";

export interface BmiResult {
  bmi: number;
  category: BmiCategory;
  tone: BmiTone;
}

export type MilestoneBadgeId =
  | "first_visit"
  | "visits_10"
  | "visits_25"
  | "visits_50"
  | "visits_100"
  | "streak_4w"
  | "streak_12w";

export interface MilestoneProgress {
  id: MilestoneBadgeId;
  kind: "visits" | "streak";
  target: number;
  current: number;
  unlocked: boolean;
}

export interface ProgressStats {
  currentWeeklyStreak: number;
  longestWeeklyStreak: number;
  currentWeekVisits: number;
  minVisitsPerWeek: number;
  totalAdmittedVisits: number;
  visitsThisMonth: number;
  milestones: MilestoneProgress[];
}

export interface WeightLogEntry {
  id: string;
  weight_kg: number;
  height_cm: number | null;
  recorded_on: IsoDate;
  created_at?: string;
}

export interface WeightChangeSummary {
  latestWeightKg: number | null;
  latestRecordedOn: IsoDate | null;
  deltaFromPreviousKg: number | null;
  deltaFromStartKg: number | null;
  count: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Return the Monday (YYYY-MM-DD) of the ISO week containing `isoDate`.
 * In Julian Day Numbers, jdn % 7 === 0 is Monday.
 */
export function mondayOfIsoWeek(isoDate: IsoDate): IsoDate {
  const jdn = isoDateToJdn(isoDate);
  const offsetFromMonday = ((jdn % 7) + 7) % 7;
  return jdnToIsoDate(jdn - offsetFromMonday);
}

/**
 * Compute traffic-light BMI classification from weight (kg) and height (cm).
 * Returns null if either input is missing or outside physiological bounds.
 */
export function calculateBmi(
  weightKg: number,
  heightCm: number,
): BmiResult | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm)) {
    return null;
  }
  if (
    weightKg < MIN_WEIGHT_KG ||
    weightKg > MAX_WEIGHT_KG ||
    heightCm < MIN_HEIGHT_CM ||
    heightCm > MAX_HEIGHT_CM
  ) {
    return null;
  }

  const heightM = heightCm / 100;
  const bmi = round1(weightKg / (heightM * heightM));

  if (bmi < 18.5) {
    return { bmi, category: "underweight", tone: "amber" };
  }
  if (bmi < 25.0) {
    return { bmi, category: "normal", tone: "green" };
  }
  if (bmi < 30.0) {
    return { bmi, category: "overweight", tone: "orange" };
  }
  return { bmi, category: "obese", tone: "red" };
}

export interface CalculateProgressStatsInput {
  /** ISO timestamps of valid non-voided (admitted or override) check-ins. */
  checkInTimestamps: readonly string[];
  /** Reference today date (YYYY-MM-DD in gym timezone). Defaults to todayInGymTz(timezone). */
  todayIso?: IsoDate;
  /** Gym IANA timezone. Defaults to Africa/Addis_Ababa. */
  timezone?: string;
  /** Minimum visits per Mon–Sun ISO week to count toward a streak. Defaults to 2. */
  minVisitsPerWeek?: number;
}

/**
 * Compute attendance streaks, monthly/total visit counts, and unlocked milestones.
 * Forgives the current in-progress ISO week if it has fewer than `minVisitsPerWeek` visits.
 */
export function calculateProgressStats(
  input: CalculateProgressStatsInput,
): ProgressStats {
  const timezone = input.timezone ?? DEFAULT_GYM_TIMEZONE;
  const todayIso = input.todayIso ?? todayInGymTz(timezone);
  const minVisitsPerWeek = Math.max(
    1,
    Math.floor(input.minVisitsPerWeek ?? PROGRESS_STREAK_MIN_VISITS_PER_WEEK),
  );

  const todayEth = toEthiopian(todayIso);
  const weekCounts = new Map<IsoDate, number>();
  let totalAdmittedVisits = 0;
  let visitsThisMonth = 0;

  for (const rawTs of input.checkInTimestamps) {
    const parsed = new Date(rawTs);
    if (Number.isNaN(parsed.getTime())) continue;

    const localIso = todayInGymTz(timezone, parsed);
    totalAdmittedVisits += 1;

    const eth = toEthiopian(localIso);
    if (eth.year === todayEth.year && eth.month === todayEth.month) {
      visitsThisMonth += 1;
    }

    const weekStart = mondayOfIsoWeek(localIso);
    weekCounts.set(weekStart, (weekCounts.get(weekStart) ?? 0) + 1);
  }

  const currentWeekStart = mondayOfIsoWeek(todayIso);
  const currentWeekVisits = weekCounts.get(currentWeekStart) ?? 0;

  // Walk backward week by week; forgive the current week if still below threshold.
  let cursor =
    currentWeekVisits >= minVisitsPerWeek
      ? currentWeekStart
      : addDays(currentWeekStart, -7);

  let currentWeeklyStreak = 0;
  while ((weekCounts.get(cursor) ?? 0) >= minVisitsPerWeek) {
    currentWeeklyStreak += 1;
    cursor = addDays(cursor, -7);
  }

  // Compute longest consecutive weekly streak across all history.
  const qualifyingWeeks = Array.from(weekCounts.entries())
    .filter(([, count]) => count >= minVisitsPerWeek)
    .map(([weekStart]) => weekStart)
    .sort();

  let longestWeeklyStreak = 0;
  let run = 0;
  let prevWeek: IsoDate | null = null;
  for (const week of qualifyingWeeks) {
    if (prevWeek !== null && diffDays(week, prevWeek) === 7) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestWeeklyStreak) {
      longestWeeklyStreak = run;
    }
    prevWeek = week;
  }

  const bestStreak = Math.max(currentWeeklyStreak, longestWeeklyStreak);

  const milestones: MilestoneProgress[] = [
    {
      id: "first_visit",
      kind: "visits",
      target: 1,
      current: totalAdmittedVisits,
      unlocked: totalAdmittedVisits >= 1,
    },
    {
      id: "visits_10",
      kind: "visits",
      target: 10,
      current: totalAdmittedVisits,
      unlocked: totalAdmittedVisits >= 10,
    },
    {
      id: "visits_25",
      kind: "visits",
      target: 25,
      current: totalAdmittedVisits,
      unlocked: totalAdmittedVisits >= 25,
    },
    {
      id: "visits_50",
      kind: "visits",
      target: 50,
      current: totalAdmittedVisits,
      unlocked: totalAdmittedVisits >= 50,
    },
    {
      id: "visits_100",
      kind: "visits",
      target: 100,
      current: totalAdmittedVisits,
      unlocked: totalAdmittedVisits >= 100,
    },
    {
      id: "streak_4w",
      kind: "streak",
      target: 4,
      current: bestStreak,
      unlocked: bestStreak >= 4,
    },
    {
      id: "streak_12w",
      kind: "streak",
      target: 12,
      current: bestStreak,
      unlocked: bestStreak >= 12,
    },
  ];

  return {
    currentWeeklyStreak,
    longestWeeklyStreak,
    currentWeekVisits,
    minVisitsPerWeek,
    totalAdmittedVisits,
    visitsThisMonth,
    milestones,
  };
}

/**
 * Summarize weight progression from oldest to newest log entry.
 */
export function summarizeWeightChange(
  logs: readonly WeightLogEntry[],
): WeightChangeSummary {
  if (logs.length === 0) {
    return {
      latestWeightKg: null,
      latestRecordedOn: null,
      deltaFromPreviousKg: null,
      deltaFromStartKg: null,
      count: 0,
    };
  }

  const sorted = [...logs].sort((a, b) => {
    const byDate = a.recorded_on.localeCompare(b.recorded_on);
    if (byDate !== 0) return byDate;
    return (a.created_at ?? "").localeCompare(b.created_at ?? "");
  });

  const first = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;
  const previous = sorted.length >= 2 ? sorted[sorted.length - 2]! : null;

  return {
    latestWeightKg: round2(latest.weight_kg),
    latestRecordedOn: latest.recorded_on,
    deltaFromPreviousKg: previous
      ? round2(latest.weight_kg - previous.weight_kg)
      : null,
    deltaFromStartKg:
      sorted.length >= 2 ? round2(latest.weight_kg - first.weight_kg) : null,
    count: sorted.length,
  };
}
