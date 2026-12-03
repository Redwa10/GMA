import { ethiopianMonthRange } from "./calendar.js";
import { type IsoDate, parseIsoDate } from "./date.js";
import type { MembershipRowStatus } from "./membership.js";

/**
 * ASSUMPTION A2: Billing month 12 (Nehase) extends through Pagume (5 or 6 days).
 */
export const BILLING_MONTH_12_INCLUDES_PAGUME = true as const;
export const DEFAULT_BILLING_RATE_BIRR = 100 as const;

export interface BillingPeriodRange {
  ethYear: number;
  ethMonth: number;
  periodStart: IsoDate;
  periodEnd: IsoDate;
}

export interface BillingMembershipSpan {
  memberId: string;
  status: MembershipRowStatus;
  startDate: IsoDate;
  endDate: IsoDate;
}

export interface BillingSummary {
  memberCount: number;
  rateBirr: number;
  amountBirr: number;
}

/**
 * Compute Gregorian period_start and period_end for billing period (ethMonth 1..12).
 * Period 12 (Nehase) extends through Pagume when BILLING_MONTH_12_INCLUDES_PAGUME is true.
 */
export function billingPeriodRange(ethYear: number, ethMonth: number): BillingPeriodRange {
  if (!Number.isInteger(ethYear) || !Number.isInteger(ethMonth)) {
    throw new Error("ethYear and ethMonth must be integers");
  }
  if (ethMonth < 1 || ethMonth > 12) {
    throw new Error(`Billing ethMonth must be between 1 and 12, received ${ethMonth}`);
  }

  const startRange = ethiopianMonthRange(ethYear, ethMonth);
  const endRange =
    ethMonth === 12 && BILLING_MONTH_12_INCLUDES_PAGUME
      ? ethiopianMonthRange(ethYear, 13)
      : startRange;

  return {
    ethYear,
    ethMonth,
    periodStart: startRange.startDate,
    periodEnd: endRange.endDate,
  };
}

/**
 * Whether a membership row has at least one valid day overlapping [periodStart, periodEnd].
 * Grace days do not count.
 */
export function doesMembershipOverlapPeriod(
  membership: Omit<BillingMembershipSpan, "memberId">,
  periodStart: IsoDate,
  periodEnd: IsoDate,
): boolean {
  parseIsoDate(periodStart);
  parseIsoDate(periodEnd);
  parseIsoDate(membership.startDate);
  parseIsoDate(membership.endDate);

  if (membership.status !== "valid") {
    return false;
  }
  return membership.startDate <= periodEnd && membership.endDate >= periodStart;
}

/**
 * Count distinct members with >= 1 valid membership day overlapping [periodStart, periodEnd],
 * and compute amountBirr = memberCount * rateBirr.
 */
export function calculateBillingSummary(params: {
  memberships: ReadonlyArray<BillingMembershipSpan>;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  rateBirr?: number;
}): BillingSummary {
  const rateBirr = params.rateBirr ?? DEFAULT_BILLING_RATE_BIRR;
  if (typeof rateBirr !== "number" || Number.isNaN(rateBirr) || rateBirr < 0) {
    throw new Error(`rateBirr must be a non-negative number`);
  }

  const billableMemberIds = new Set<string>();
  for (const membership of params.memberships) {
    if (doesMembershipOverlapPeriod(membership, params.periodStart, params.periodEnd)) {
      billableMemberIds.add(membership.memberId);
    }
  }

  const memberCount = billableMemberIds.size;
  return {
    memberCount,
    rateBirr,
    amountBirr: memberCount * rateBirr,
  };
}
