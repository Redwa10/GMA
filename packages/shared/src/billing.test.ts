import { describe, expect, it } from "vitest";
import {
  BILLING_MONTH_12_INCLUDES_PAGUME,
  DEFAULT_BILLING_RATE_BIRR,
  billingPeriodRange,
  calculateBillingSummary,
  doesMembershipOverlapPeriod,
} from "./billing.js";

describe("billing helpers", () => {
  it("exposes named constants for billing assumptions", () => {
    expect(BILLING_MONTH_12_INCLUDES_PAGUME).toBe(true);
    expect(DEFAULT_BILLING_RATE_BIRR).toBe(100);
  });

  it("computes Ethiopian billing periods 1..12 with month 12 extended through Pagume", () => {
    expect(billingPeriodRange(2016, 1)).toEqual({
      ethYear: 2016,
      ethMonth: 1,
      periodStart: "2023-09-12",
      periodEnd: "2023-10-11",
    });

    // Non-leap 2016: Nehase 1 (2024-08-07) through Pagume 5 (2024-09-10)
    expect(billingPeriodRange(2016, 12)).toEqual({
      ethYear: 2016,
      ethMonth: 12,
      periodStart: "2024-08-07",
      periodEnd: "2024-09-10",
    });

    // Leap 2019: Nehase 1 (2027-08-07) through Pagume 6 (2027-09-11)
    expect(billingPeriodRange(2019, 12)).toEqual({
      ethYear: 2019,
      ethMonth: 12,
      periodStart: "2027-08-07",
      periodEnd: "2027-09-11",
    });

    expect(() => billingPeriodRange(2016, 13)).toThrow();
    expect(() => billingPeriodRange(2016, 0)).toThrow();
  });

  it("counts distinct members with at least one valid overlapping day", () => {
    const { periodStart, periodEnd } = billingPeriodRange(2019, 1); // 2026-09-11 .. 2026-10-10

    expect(
      doesMembershipOverlapPeriod(
        { status: "valid", startDate: "2026-08-01", endDate: "2026-09-11" },
        periodStart,
        periodEnd,
      ),
    ).toBe(true);
    expect(
      doesMembershipOverlapPeriod(
        { status: "valid", startDate: "2026-08-01", endDate: "2026-09-10" },
        periodStart,
        periodEnd,
      ),
    ).toBe(false);
    expect(
      doesMembershipOverlapPeriod(
        { status: "voided", startDate: "2026-09-11", endDate: "2026-10-10" },
        periodStart,
        periodEnd,
      ),
    ).toBe(false);

    const summary = calculateBillingSummary({
      periodStart,
      periodEnd,
      rateBirr: 100,
      memberships: [
        // Same member with two valid overlapping memberships counts once
        { memberId: "m1", status: "valid", startDate: "2026-09-01", endDate: "2026-09-15" },
        { memberId: "m1", status: "valid", startDate: "2026-09-16", endDate: "2026-10-15" },
        // Second valid member
        { memberId: "m2", status: "valid", startDate: "2026-10-10", endDate: "2026-11-08" },
        // Voided membership excluded
        { memberId: "m3", status: "voided", startDate: "2026-09-11", endDate: "2026-10-10" },
        // Non-overlapping membership excluded
        { memberId: "m4", status: "valid", startDate: "2026-08-01", endDate: "2026-09-10" },
      ],
    });

    expect(summary).toEqual({ memberCount: 2, rateBirr: 100, amountBirr: 200 });

    // Fractional birr rate avoids IEEE-754 floating-point drift (3 * 100.10 = 300.30)
    const fractional = calculateBillingSummary({
      periodStart,
      periodEnd,
      rateBirr: 100.1,
      memberships: [
        { memberId: "m1", status: "valid", startDate: "2026-09-11", endDate: "2026-09-11" },
        { memberId: "m2", status: "valid", startDate: "2026-10-10", endDate: "2026-10-10" },
        { memberId: "m3", status: "valid", startDate: "2026-09-01", endDate: "2026-10-15" },
      ],
    });
    expect(fractional).toEqual({ memberCount: 3, rateBirr: 100.1, amountBirr: 300.3 });
  });
});
