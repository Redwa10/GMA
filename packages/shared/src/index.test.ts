import { describe, expect, it } from "vitest";
import {
  BILLING_MONTH_12_INCLUDES_PAGUME,
  MEMBER_CODE_REGEX,
  billingPeriodRange,
  calculateMembershipStatus,
  calculateRenewalDates,
  formatTime,
  generateMemberCode,
  toEthiopian,
  todayInGymTz,
} from "./index.js";

describe("@gympass/shared public entrypoint", () => {
  it("re-exports core domain helpers and constants", () => {
    expect(BILLING_MONTH_12_INCLUDES_PAGUME).toBe(true);
    expect(toEthiopian("2026-09-11").monthNameEn).toBe("Meskerem");
    expect(generateMemberCode()).toMatch(MEMBER_CODE_REGEX);
    expect(typeof calculateMembershipStatus).toBe("function");
    expect(typeof calculateRenewalDates).toBe("function");
    expect(typeof billingPeriodRange).toBe("function");
    expect(typeof formatTime).toBe("function");
    expect(typeof todayInGymTz).toBe("function");
  });
});
