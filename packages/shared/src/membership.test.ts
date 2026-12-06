import { describe, expect, it } from "vitest";
import {
  calculateEndDate,
  calculateMembershipStatus,
  calculateRenewalDates,
  getEffectiveEndDate,
} from "./membership.js";

describe("membership domain helpers", () => {
  it("computes inclusive end_date = start_date + duration_days - 1", () => {
    expect(calculateEndDate("2026-09-11", 1)).toBe("2026-09-11");
    expect(calculateEndDate("2026-09-11", 30)).toBe("2026-10-10");
    expect(calculateEndDate("2026-12-06", 30)).toBe("2027-01-04");
    expect(calculateEndDate("2026-11-15", 30)).toBe("2026-12-14");
    expect(() => calculateEndDate("2026-09-11", 0)).toThrow();
  });

  it("derives effective_end_date from latest valid membership only", () => {
    const endDate = getEffectiveEndDate([
      { status: "valid", endDate: "2026-09-20" },
      { status: "voided", endDate: "2026-12-31" },
      { status: "valid", endDate: "2026-10-10" },
    ]);
    expect(endDate).toBe("2026-10-10");
    expect(getEffectiveEndDate([{ status: "voided", endDate: "2026-10-10" }])).toBeNull();
  });

  it("classifies active, expiring, grace, and expired statuses", () => {
    const today = "2026-09-15";

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-19",
        today,
        expiringThresholdDays: 3,
        graceDays: 0,
      }),
    ).toEqual({ status: "active", daysLeft: 4, isLastDay: false, entryAllowed: true });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-18",
        today,
        expiringThresholdDays: 3,
        graceDays: 0,
      }),
    ).toEqual({ status: "expiring", daysLeft: 3, isLastDay: false, entryAllowed: true });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-15",
        today,
        expiringThresholdDays: 3,
        graceDays: 0,
      }),
    ).toEqual({ status: "expiring", daysLeft: 0, isLastDay: true, entryAllowed: true });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-14",
        today,
        expiringThresholdDays: 3,
        graceDays: 0,
      }),
    ).toEqual({ status: "expired", daysLeft: -1, isLastDay: false, entryAllowed: false });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-13",
        today,
        expiringThresholdDays: 3,
        graceDays: 2,
      }),
    ).toEqual({ status: "grace", daysLeft: -2, isLastDay: false, entryAllowed: true });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: "2026-09-12",
        today,
        expiringThresholdDays: 3,
        graceDays: 2,
      }),
    ).toEqual({ status: "expired", daysLeft: -3, isLastDay: false, entryAllowed: false });

    expect(
      calculateMembershipStatus({
        effectiveEndDate: null,
        today,
      }),
    ).toEqual({ status: "expired", daysLeft: null, isLastDay: false, entryAllowed: false });
  });

  it("computes renewal dates and ensures grace never changes renewal start", () => {
    // Effective end >= today: stacks after effective_end_date
    expect(
      calculateRenewalDates({
        effectiveEndDate: "2026-09-15",
        today: "2026-09-15",
        durationDays: 30,
      }),
    ).toEqual({ startDate: "2026-09-16", endDate: "2026-10-15" });

    // Effective end < today (even if in grace): starts today
    expect(
      calculateRenewalDates({
        effectiveEndDate: "2026-09-14",
        today: "2026-09-15",
        durationDays: 30,
      }),
    ).toEqual({ startDate: "2026-09-15", endDate: "2026-10-14" });

    // No prior membership: starts today
    expect(
      calculateRenewalDates({
        effectiveEndDate: null,
        today: "2026-09-15",
        durationDays: 30,
      }),
    ).toEqual({ startDate: "2026-09-15", endDate: "2026-10-14" });
  });
});
