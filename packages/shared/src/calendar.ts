import {
  type IsoDate,
  isoDateToJdn,
  jdnToIsoDate,
} from "./date.js";

/**
 * Julian Day Number of Meskerem 1, Year 1 in the Ethiopian calendar (0008-08-29 Julian).
 * Arithmetic conversion only — never uses Intl.
 */
const ETHIOPIC_EPOCH_JDN = 1724221;
const FOUR_YEAR_CYCLE_DAYS = 1461;

export const ETHIOPIAN_MONTH_NAMES_EN = [
  "Meskerem",
  "Tikimt",
  "Hidar",
  "Tahsas",
  "Tir",
  "Yekatit",
  "Megabit",
  "Miazia",
  "Ginbot",
  "Sene",
  "Hamle",
  "Nehase",
  "Pagume",
] as const;

export const ETHIOPIAN_MONTH_NAMES_AM = [
  "መስከረም",
  "ጥቅምት",
  "ኅዳር",
  "ታኅሣሥ",
  "ጥር",
  "የካቲት",
  "መጋቢት",
  "ሚያዝያ",
  "ግንቦት",
  "ሰኔ",
  "ሐምሌ",
  "ነሐሴ",
  "ጳጉሜ",
] as const;

export interface EthiopianDate {
  year: number;
  month: number;
  day: number;
  monthNameEn: string;
  monthNameAm: string;
}

export interface EthiopianMonthRange {
  startDate: IsoDate;
  endDate: IsoDate;
  days: number;
}

/**
 * Ethiopian leap year rule: year % 4 === 3 (handles negative years safely via modulo).
 */
export function isEthiopianLeapYear(ethYear: number): boolean {
  if (!Number.isInteger(ethYear)) {
    throw new Error(`Ethiopian year must be an integer, received ${ethYear}`);
  }
  return ((ethYear % 4) + 4) % 4 === 3;
}

/**
 * Number of days in a given Ethiopian month (1..13).
 */
export function daysInEthiopianMonth(ethYear: number, ethMonth: number): number {
  if (!Number.isInteger(ethYear) || !Number.isInteger(ethMonth)) {
    throw new Error(`Ethiopian year and month must be integers`);
  }
  if (ethMonth < 1 || ethMonth > 13) {
    throw new Error(`Ethiopian month must be between 1 and 13, received ${ethMonth}`);
  }
  if (ethMonth <= 12) {
    return 30;
  }
  return isEthiopianLeapYear(ethYear) ? 6 : 5;
}

function getMonthNames(ethMonth: number): { monthNameEn: string; monthNameAm: string } {
  const monthNameEn = ETHIOPIAN_MONTH_NAMES_EN[ethMonth - 1];
  const monthNameAm = ETHIOPIAN_MONTH_NAMES_AM[ethMonth - 1];
  if (!monthNameEn || !monthNameAm) {
    throw new Error(`Ethiopian month out of range: ${ethMonth}`);
  }
  return { monthNameEn, monthNameAm };
}

/**
 * Convert an ISO YYYY-MM-DD Gregorian date string to Ethiopian calendar date.
 */
export function toEthiopian(isoDate: IsoDate): EthiopianDate {
  const jdn = isoDateToJdn(isoDate);
  const daysSinceEpoch = jdn - ETHIOPIC_EPOCH_JDN;

  const cycleIndex = Math.floor(daysSinceEpoch / FOUR_YEAR_CYCLE_DAYS);
  const dayInCycle = daysSinceEpoch - cycleIndex * FOUR_YEAR_CYCLE_DAYS;

  let yearInCycle: number;
  let dayOfYear: number;
  if (dayInCycle < 365) {
    yearInCycle = 0;
    dayOfYear = dayInCycle;
  } else if (dayInCycle < 730) {
    yearInCycle = 1;
    dayOfYear = dayInCycle - 365;
  } else if (dayInCycle < 1096) {
    yearInCycle = 2;
    dayOfYear = dayInCycle - 730;
  } else {
    yearInCycle = 3;
    dayOfYear = dayInCycle - 1096;
  }

  const year = cycleIndex * 4 + yearInCycle + 1;
  const month = Math.floor(dayOfYear / 30) + 1;
  const day = (dayOfYear % 30) + 1;
  const { monthNameEn, monthNameAm } = getMonthNames(month);

  return { year, month, day, monthNameEn, monthNameAm };
}

/**
 * Convert an Ethiopian calendar date (year, month 1..13, day) to an ISO YYYY-MM-DD Gregorian string.
 */
export function fromEthiopian(ethYear: number, ethMonth: number, ethDay: number): IsoDate {
  const maxDays = daysInEthiopianMonth(ethYear, ethMonth);
  if (!Number.isInteger(ethDay) || ethDay < 1 || ethDay > maxDays) {
    throw new Error(
      `Invalid Ethiopian day ${ethDay} for year ${ethYear}, month ${ethMonth} (1..${maxDays})`,
    );
  }

  const jdn =
    ETHIOPIC_EPOCH_JDN +
    365 * (ethYear - 1) +
    Math.floor(ethYear / 4) +
    30 * (ethMonth - 1) +
    (ethDay - 1);

  return jdnToIsoDate(jdn);
}

/**
 * Return exact Gregorian YYYY-MM-DD bounds for Ethiopian calendar month 1..13.
 */
export function ethiopianMonthRange(ethYear: number, ethMonth: number): EthiopianMonthRange {
  const days = daysInEthiopianMonth(ethYear, ethMonth);
  return {
    startDate: fromEthiopian(ethYear, ethMonth, 1),
    endDate: fromEthiopian(ethYear, ethMonth, days),
    days,
  };
}
