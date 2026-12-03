import { describe, expect, it } from "vitest";
import {
  ETHIOPIAN_PHONE_REGEX,
  ethiopianPhoneSchema,
  isoDateSchema,
  memberCodeSchema,
  paymentMethodSchema,
} from "./schemas.js";

describe("shared zod schemas", () => {
  it("validates Ethiopian mobile numbers matching +251[79]XXXXXXXX", () => {
    expect(ETHIOPIAN_PHONE_REGEX.source).toBe("^\\+251[79]\\d{8}$");
    expect(ethiopianPhoneSchema.safeParse("+251911223344").success).toBe(true);
    expect(ethiopianPhoneSchema.safeParse("+251711223344").success).toBe(true);
    expect(ethiopianPhoneSchema.safeParse("251911223344").success).toBe(false);
    expect(ethiopianPhoneSchema.safeParse("+251811223344").success).toBe(false);
    expect(ethiopianPhoneSchema.safeParse("+25191122334").success).toBe(false);
  });

  it("validates ISO date, member code, and payment methods", () => {
    expect(isoDateSchema.safeParse("2026-09-11").success).toBe(true);
    expect(isoDateSchema.safeParse("2023-02-29").success).toBe(false);
    expect(memberCodeSchema.safeParse("M-ABCDEFG").success).toBe(true);
    expect(memberCodeSchema.safeParse("M-ABCDEFO").success).toBe(false);
    expect(paymentMethodSchema.safeParse("cash").success).toBe(true);
    expect(paymentMethodSchema.safeParse("mobile_money").success).toBe(true);
    expect(paymentMethodSchema.safeParse("bank_transfer").success).toBe(true);
    expect(paymentMethodSchema.safeParse("card").success).toBe(false);
  });
});
