import { type IsoDate, addDays, diffDays, parseIsoDate } from "./date.js";

export const DEFAULT_EXPIRING_THRESHOLD_DAYS = 3;
export const DEFAULT_GRACE_DAYS = 0;
export const DEFAULT_DUPLICATE_SCAN_WINDOW_MINS = 60;

export type MembershipRowStatus = "valid" | "voided";
export type MemberAccessStatus = "active" | "expiring" | "grace" | "expired";

export interface MembershipInterval {
  status: MembershipRowStatus;
  endDate: IsoDate;
}

export interface MembershipStatusResult {
  status: MemberAccessStatus;
  daysLeft: number | null;
  isLastDay: boolean;
  entryAllowed: boolean;
}

export interface RenewalDatesResult {
  startDate: IsoDate;
  endDate: IsoDate;
}

/**
 * Inclusive end date: start_date + duration_days - 1.
 */
export function calculateEndDate(startDate: IsoDate, durationDays: number): IsoDate {
  parseIsoDate(startDate);
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error(`durationDays must be a positive integer, received ${durationDays}`);
  }
  return addDays(startDate, durationDays - 1);
}

/**
 * Latest end_date among memberships with status = 'valid'.
 */
export function getEffectiveEndDate(
  memberships: ReadonlyArray<MembershipInterval>,
): IsoDate | null {
  let latest: IsoDate | null = null;
  for (const membership of memberships) {
    if (membership.status !== "valid") {
      continue;
    }
    parseIsoDate(membership.endDate);
    if (latest === null || membership.endDate > latest) {
      latest = membership.endDate;
    }
  }
  return latest;
}

/**
 * Calculate active / expiring / grace / expired status from effective_end_date and today.
 */
export function calculateMembershipStatus(params: {
  effectiveEndDate: IsoDate | null;
  today: IsoDate;
  expiringThresholdDays?: number;
  graceDays?: number;
}): MembershipStatusResult {
  parseIsoDate(params.today);
  const threshold = params.expiringThresholdDays ?? DEFAULT_EXPIRING_THRESHOLD_DAYS;
  const graceDays = params.graceDays ?? DEFAULT_GRACE_DAYS;

  if (!Number.isInteger(threshold) || threshold < 0) {
    throw new Error(`expiringThresholdDays must be a non-negative integer`);
  }
  if (!Number.isInteger(graceDays) || graceDays < 0) {
    throw new Error(`graceDays must be a non-negative integer`);
  }

  if (params.effectiveEndDate === null) {
    return { status: "expired", daysLeft: null, isLastDay: false, entryAllowed: false };
  }

  const daysLeft = diffDays(params.effectiveEndDate, params.today);

  if (daysLeft > threshold) {
    return { status: "active", daysLeft, isLastDay: false, entryAllowed: true };
  }
  if (daysLeft >= 0) {
    return {
      status: "expiring",
      daysLeft,
      isLastDay: daysLeft === 0,
      entryAllowed: true,
    };
  }
  if (graceDays > 0 && daysLeft >= -graceDays) {
    return { status: "grace", daysLeft, isLastDay: false, entryAllowed: true };
  }
  return { status: "expired", daysLeft, isLastDay: false, entryAllowed: false };
}

/**
 * Renewal start date rule:
 * - if effective_end_date >= today: new_start = effective_end_date + 1
 * - otherwise (expired or in grace): new_start = today
 * Grace never changes renewal dates.
 */
export function calculateRenewalDates(params: {
  effectiveEndDate: IsoDate | null;
  today: IsoDate;
  durationDays: number;
}): RenewalDatesResult {
  parseIsoDate(params.today);
  if (params.effectiveEndDate !== null) {
    parseIsoDate(params.effectiveEndDate);
  }

  const startDate =
    params.effectiveEndDate !== null && params.effectiveEndDate >= params.today
      ? addDays(params.effectiveEndDate, 1)
      : params.today;

  const endDate = calculateEndDate(startDate, params.durationDays);
  return { startDate, endDate };
}
