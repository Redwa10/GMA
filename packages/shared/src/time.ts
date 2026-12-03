import type { IsoDate } from "./date.js";

export const DEFAULT_GYM_TIMEZONE = "Africa/Addis_Ababa" as const;

export type ClockStyle = "standard" | "ethiopian";
export type TimeLocale = "en" | "am";

export interface FormatTimeOptions {
  timezone?: string;
  locale?: TimeLocale;
}

/**
 * ASSUMPTION A7: Ethiopian 6-hour time-of-day period boundaries:
 * - 06:00..11:59 -> morning / ጠዋት
 * - 12:00..17:59 -> afternoon / ቀን
 * - 18:00..23:59 -> evening / ማታ
 * - 00:00..05:59 -> night / ሌሊት
 */
export const ETHIOPIAN_CLOCK_PERIODS = {
  morning: { en: "morning", am: "ጠዋት" },
  afternoon: { en: "afternoon", am: "ቀን" },
  evening: { en: "evening", am: "ማታ" },
  night: { en: "night", am: "ሌሊት" },
} as const;

function getZonedDateTimeParts(
  instant: Date,
  timezone: string,
): { year: string; month: string; day: string; hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(instant);
  const lookup = new Map<string, string>();
  for (const part of parts) {
    if (part.type !== "literal") {
      lookup.set(part.type, part.value);
    }
  }

  const year = lookup.get("year");
  const month = lookup.get("month");
  const day = lookup.get("day");
  const hourStr = lookup.get("hour");
  const minuteStr = lookup.get("minute");

  if (!year || !month || !day || !hourStr || !minuteStr) {
    throw new Error(`Unable to format instant in timezone "${timezone}"`);
  }

  return {
    year,
    month,
    day,
    hour: Number(hourStr) % 24,
    minute: Number(minuteStr),
  };
}

function getEthiopianPeriod(hour24: number): keyof typeof ETHIOPIAN_CLOCK_PERIODS {
  if (hour24 >= 6 && hour24 < 12) return "morning";
  if (hour24 >= 12 && hour24 < 18) return "afternoon";
  if (hour24 >= 18) return "evening";
  return "night";
}

/**
 * Return today's Gregorian YYYY-MM-DD date in the gym's configured IANA timezone.
 */
export function todayInGymTz(
  timezone: string = DEFAULT_GYM_TIMEZONE,
  now: Date = new Date(),
): IsoDate {
  const { year, month, day } = getZonedDateTimeParts(now, timezone);
  return `${year}-${month}-${day}`;
}

/**
 * Format an instant in the gym's timezone using either 'standard' (12h AM/PM)
 * or 'ethiopian' (12h clock shifted by -6 hours with English/Amharic period label).
 */
export function formatTime(
  input: Date | string,
  clockStyle: ClockStyle = "standard",
  options: FormatTimeOptions = {},
): string {
  const instant = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid timestamp passed to formatTime`);
  }

  const timezone = options.timezone ?? DEFAULT_GYM_TIMEZONE;
  const locale = options.locale ?? "en";
  const { hour, minute } = getZonedDateTimeParts(instant, timezone);
  const mm = String(minute).padStart(2, "0");

  if (clockStyle === "standard") {
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    const meridiem = hour < 12 ? "AM" : "PM";
    return `${hour12}:${mm} ${meridiem}`;
  }

  const shifted = (((hour - 6) % 12) + 12) % 12;
  const ethHour = shifted === 0 ? 12 : shifted;
  const periodKey = getEthiopianPeriod(hour);
  const periodLabel = ETHIOPIAN_CLOCK_PERIODS[periodKey][locale];

  return `${ethHour}:${mm} ${periodLabel}`;
}
