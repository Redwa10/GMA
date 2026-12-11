import type { ClockStyle, TimeLocale } from "./time.js";

/** ASSUMPTION A21: Live gym busyness constants */
export const DEFAULT_BUSY_THRESHOLD = 25 as const;
export const MIN_BUSY_THRESHOLD = 5 as const;
export const BUSYNESS_WINDOW_MINS = 90 as const;
export const BUSYNESS_QUIET_MAX_RATIO = 0.4 as const;
export const BUSYNESS_MODERATE_MAX_RATIO = 0.8 as const;
export const BUSYNESS_PROFILE_START_HOUR = 6 as const;
export const BUSYNESS_PROFILE_END_HOUR = 22 as const;

export type GymBusynessLevel = "quiet" | "moderate" | "busy";

export interface HourlyBusynessPoint {
  hour: number;
  avg_count: number;
}

export interface GymBusynessSnapshot {
  active_count: number;
  busy_threshold: number;
  level: GymBusynessLevel;
  current_dow: number;
  current_hour: number;
  hourly_profile: HourlyBusynessPoint[];
  weekly_profiles?: Record<string, HourlyBusynessPoint[]>;
}

export interface QuietestWindow {
  startHour: number;
  endHour: number;
}

/**
 * Classify floor traffic level from trailing 90-minute active count and gym busy_threshold.
 * Matches SQL get_gym_busyness(): <40% quiet, 40%-79% moderate, >=80% busy.
 */
export function classifyBusynessLevel(
  activeCount: number,
  busyThreshold: number = DEFAULT_BUSY_THRESHOLD,
): GymBusynessLevel {
  const safeThreshold = Math.max(MIN_BUSY_THRESHOLD, Math.floor(busyThreshold));
  const safeCount = Math.max(0, activeCount);
  const ratio = safeCount / safeThreshold;

  if (ratio < BUSYNESS_QUIET_MAX_RATIO) return "quiet";
  if (ratio < BUSYNESS_MODERATE_MAX_RATIO) return "moderate";
  return "busy";
}

/**
 * Format a 24-hour bucket (0..23) into a compact axis label for the hourly busyness chart.
 */
export function formatBusynessHourLabel(
  hour24: number,
  clockStyle: ClockStyle = "standard",
  locale: TimeLocale = "en",
): string {
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  if (clockStyle === "ethiopian") {
    const shifted = (((h - 6) % 12) + 12) % 12;
    const ethHour = shifted === 0 ? 12 : shifted;
    if (locale === "am") return `${ethHour}ሰ`;
    return `${ethHour}`;
  }
  if (h === 0) return "12a";
  if (h < 12) return `${h}a`;
  if (h === 12) return "12p";
  return `${h - 12}p`;
}

/**
 * Find the lowest-traffic 2-hour window between 06:00 and 21:00 (pairs [h, h+1] where
 * h is in 6..20, representing [h:00, (h+2):00]). Returns null if no history exists.
 */
export function findQuietestWindow(
  profile: ReadonlyArray<HourlyBusynessPoint>,
): QuietestWindow | null {
  if (!profile || profile.length === 0) return null;

  const byHour = new Map<number, number>();
  let total = 0;
  for (const point of profile) {
    byHour.set(point.hour, point.avg_count);
    total += point.avg_count;
  }

  if (total <= 0) return null;

  let bestStart: number | null = null;
  let bestSum = Number.POSITIVE_INFINITY;

  // Evaluate 2-hour windows starting at hour h (06:00..19:00 -> ending 08:00..21:00)
  for (let h = BUSYNESS_PROFILE_START_HOUR; h <= 19; h++) {
    const a = byHour.get(h);
    const b = byHour.get(h + 1);
    if (a === undefined || b === undefined) continue;
    const sum = a + b;
    if (sum < bestSum) {
      bestSum = sum;
      bestStart = h;
    }
  }

  if (bestStart === null) return null;
  return { startHour: bestStart, endHour: bestStart + 2 };
}
