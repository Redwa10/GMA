import { z } from "zod";
import { isValidIsoDate } from "./date.js";
import { MEMBER_CODE_REGEX } from "./member-code.js";

/**
 * ASSUMPTION A1: Ethiopian mobile numbering plan regex.
 */
export const ETHIOPIAN_PHONE_REGEX = /^\+251[79]\d{8}$/;

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { message: "Invalid ISO YYYY-MM-DD date" });

export const ethiopianPhoneSchema = z
  .string()
  .regex(ETHIOPIAN_PHONE_REGEX, "Phone must match +2517XXXXXXXX or +2519XXXXXXXX");

export const memberCodeSchema = z
  .string()
  .regex(MEMBER_CODE_REGEX, "Invalid member code format");

export const gymRoleSchema = z.enum(["owner", "staff"]);
export const clockStyleSchema = z.enum(["standard", "ethiopian"]);
export const paymentMethodSchema = z.enum(["cash", "mobile_money", "bank_transfer"]);
export const checkInSourceSchema = z.enum(["scanner_app", "usb_scanner", "manual"]);
export const checkInOutcomeSchema = z.enum(["admitted", "override", "denied"]);
export const memberAccessStatusSchema = z.enum(["active", "expiring", "grace", "expired"]);
export const rowStatusSchema = z.enum(["valid", "voided"]);
export const billingPeriodStatusSchema = z.enum(["draft", "sent", "paid"]);
