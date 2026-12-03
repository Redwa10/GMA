const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type IsoDate = string;

export interface GregorianParts {
  year: number;
  month: number;
  day: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

/**
 * Convert a valid Gregorian date (proleptic Gregorian calendar) to Julian Day Number.
 */
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/**
 * Convert a Julian Day Number to Gregorian year, month (1..12), and day (1..31).
 */
export function jdnToGregorian(jdn: number): GregorianParts {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

/**
 * Parse and validate an ISO YYYY-MM-DD date string strictly.
 */
export function parseIsoDate(isoDate: string): GregorianParts {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date format (expected YYYY-MM-DD): "${isoDate}"`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Invalid Gregorian calendar date: "${isoDate}"`);
  }

  const roundTripped = jdnToGregorian(gregorianToJdn(year, month, day));
  if (
    roundTripped.year !== year ||
    roundTripped.month !== month ||
    roundTripped.day !== day
  ) {
    throw new Error(`Invalid Gregorian calendar date: "${isoDate}"`);
  }

  return { year, month, day };
}

/**
 * Check whether a string is a valid YYYY-MM-DD Gregorian calendar date.
 */
export function isValidIsoDate(value: string): boolean {
  try {
    parseIsoDate(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Format Gregorian parts into a strict YYYY-MM-DD string.
 */
export function formatIsoDate(parts: GregorianParts): IsoDate {
  return `${pad4(parts.year)}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/**
 * Convert a strict YYYY-MM-DD string to Julian Day Number.
 */
export function isoDateToJdn(isoDate: IsoDate): number {
  const { year, month, day } = parseIsoDate(isoDate);
  return gregorianToJdn(year, month, day);
}

/**
 * Convert a Julian Day Number to a strict YYYY-MM-DD string.
 */
export function jdnToIsoDate(jdn: number): IsoDate {
  return formatIsoDate(jdnToGregorian(jdn));
}

/**
 * Add signed calendar days to a YYYY-MM-DD date string.
 */
export function addDays(isoDate: IsoDate, deltaDays: number): IsoDate {
  if (!Number.isInteger(deltaDays)) {
    throw new Error(`deltaDays must be an integer, received ${deltaDays}`);
  }
  return jdnToIsoDate(isoDateToJdn(isoDate) + deltaDays);
}

/**
 * Return signed calendar day difference (laterDate - earlierDate).
 */
export function diffDays(laterDate: IsoDate, earlierDate: IsoDate): number {
  return isoDateToJdn(laterDate) - isoDateToJdn(earlierDate);
}
