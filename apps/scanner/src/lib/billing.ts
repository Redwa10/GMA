import NetInfo from "@react-native-community/netinfo";
import {
  findCachedMemberById,
  getGymDb,
  updateMemberRenewalCache,
  upsertRegisteredMemberCache,
  type CachedPlan,
} from "./db";
import { supabase } from "./supabase";
import { runScannerSync } from "./sync";

export type PaymentMethod = "cash" | "mobile_money" | "bank_transfer";

export const PAYMENT_METHOD_OPTIONS: Array<{
  value: PaymentMethod;
  label: string;
}> = [
  { value: "cash", label: "Cash" },
  { value: "mobile_money", label: "Mobile Money" },
  { value: "bank_transfer", label: "Bank Transfer" },
];

export function normalizeEthiopianPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("251")) return `+${digits}`;
  if (digits.startsWith("0")) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits;
}

export interface SubmitRenewalResult {
  ok: boolean;
  needsInternet: boolean;
  errorMessage: string | null;
  startDate?: string;
  endDate?: string;
}

export async function submitScannerRenewal(params: {
  gymId: string;
  requestId: string;
  memberId: string;
  plan: CachedPlan;
  amountBirr: number;
  paymentMethod: PaymentMethod;
}): Promise<SubmitRenewalResult> {
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    return {
      ok: false,
      needsInternet: true,
      errorMessage: "Needs internet to record a renewal.",
    };
  }

  try {
    const { data, error } = await supabase.rpc("record_renewal", {
      p_gym_id: params.gymId,
      p_request_id: params.requestId,
      p_member_id: params.memberId,
      p_plan_id: params.plan.id,
      p_amount_birr: params.amountBirr,
      p_payment_method: params.paymentMethod,
      p_start_date: null,
    });

    if (error) {
      return {
        ok: false,
        needsInternet: false,
        errorMessage: error.message,
      };
    }

    const payload = (data ?? {}) as {
      start_date?: string;
      end_date?: string;
    };

    if (payload.end_date) {
      const db = await getGymDb(params.gymId);
      await updateMemberRenewalCache(db, {
        memberId: params.memberId,
        planName: params.plan.name,
        effectiveEndDate: payload.end_date,
        updatedAt: new Date().toISOString(),
      });
    }

    return {
      ok: true,
      needsInternet: false,
      errorMessage: null,
      startDate: payload.start_date,
      endDate: payload.end_date,
    };
  } catch (err) {
    return {
      ok: false,
      needsInternet: true,
      errorMessage:
        err instanceof Error
          ? `${err.message}. Needs internet to record a renewal.`
          : "Needs internet to record a renewal.",
    };
  }
}

export type SubmitRegistrationResult =
  | {
      ok: true;
      result: "exists";
      memberId: string;
    }
  | {
      ok: true;
      result: "created";
      memberId: string;
      memberCode: string;
      startDate: string;
      endDate: string;
    }
  | {
      ok: false;
      needsInternet: boolean;
      errorMessage: string;
    };

export async function submitScannerRegistration(params: {
  gymId: string;
  requestId: string;
  fullName: string;
  phone: string;
  plan: CachedPlan;
  amountBirr: number;
  paymentMethod: PaymentMethod;
}): Promise<SubmitRegistrationResult> {
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    return {
      ok: false,
      needsInternet: true,
      errorMessage: "Needs internet to register a new member.",
    };
  }

  try {
    const { data, error } = await supabase.rpc("register_member", {
      p_gym_id: params.gymId,
      p_request_id: params.requestId,
      p_full_name: params.fullName,
      p_phone: params.phone,
      p_photo_path: null,
      p_plan_id: params.plan.id,
      p_amount_birr: params.amountBirr,
      p_payment_method: params.paymentMethod,
      p_start_date: null,
    });

    if (error) {
      return {
        ok: false,
        needsInternet: false,
        errorMessage: error.message,
      };
    }

    const payload = (data ?? {}) as {
      result?: "exists" | "created";
      member_id?: string;
      member_code?: string;
      start_date?: string;
      end_date?: string;
    };

    if (payload.result === "exists" && payload.member_id) {
      const db = await getGymDb(params.gymId);
      const local = await findCachedMemberById(db, payload.member_id);
      if (!local) {
        await runScannerSync(params.gymId);
      }
      return {
        ok: true,
        result: "exists",
        memberId: payload.member_id,
      };
    }

    if (
      payload.result === "created" &&
      payload.member_id &&
      payload.member_code &&
      payload.start_date &&
      payload.end_date
    ) {
      const db = await getGymDb(params.gymId);
      await upsertRegisteredMemberCache(db, {
        id: payload.member_id,
        member_code: payload.member_code,
        full_name: params.fullName,
        phone: params.phone,
        plan_name: params.plan.name,
        effective_end_date: payload.end_date,
        updated_at: new Date().toISOString(),
      });

      return {
        ok: true,
        result: "created",
        memberId: payload.member_id,
        memberCode: payload.member_code,
        startDate: payload.start_date,
        endDate: payload.end_date,
      };
    }

    return {
      ok: false,
      needsInternet: false,
      errorMessage: "Unexpected response from register_member.",
    };
  } catch (err) {
    return {
      ok: false,
      needsInternet: true,
      errorMessage:
        err instanceof Error
          ? `${err.message}. Needs internet to register a new member.`
          : "Needs internet to register a new member.",
    };
  }
}
