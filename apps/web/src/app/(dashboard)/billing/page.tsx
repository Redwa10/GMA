import { redirect } from "next/navigation";
import {
  addDays,
  billingPeriodRange,
  todayInGymTz,
  toEthiopian,
} from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  BillingReportClient,
  type BillingPaymentRow,
  type BillingPeriodSnapshot,
  type BillingPreviewData,
} from "@/components/BillingReportClient";
import type { OwnerPassStatementData } from "@/components/OwnerPassStatementCard";

interface BillingPageProps {
  searchParams: Promise<{ year?: string; month?: string }>;
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  const { activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const timezone = gym.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);
  const todayEth = toEthiopian(todayIso);
  const defaultEthYear = todayEth.year;
  // Pagume (month 13) belongs to billing month 12 (Nehase + Pagume, ASSUMPTION A2)
  const defaultEthMonth = Math.min(12, todayEth.month);

  const query = await searchParams;
  const parsedYear = Number.parseInt(query.year ?? "", 10);
  const parsedMonth = Number.parseInt(query.month ?? "", 10);

  const selectedEthYear =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : defaultEthYear;
  const selectedEthMonth =
    Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : defaultEthMonth;

  const range = billingPeriodRange(selectedEthYear, selectedEthMonth);
  const utcWindowStart = `${addDays(range.periodStart, -1)}T00:00:00.000Z`;
  const utcWindowEnd = `${addDays(range.periodEnd, 1)}T23:59:59.999Z`;
  const supabase = await createClient();

  const defaultPeriodYm = todayIso.slice(0, 7);

  const [previewResult, historyResult, paymentsResult, passStatementResult] =
    await Promise.all([
      supabase.rpc("get_billing_preview", {
        p_gym_id: gymId,
        p_eth_year: selectedEthYear,
        p_eth_month: selectedEthMonth,
      }),
      supabase
        .from("billing_periods")
        .select(
          "id, eth_year, eth_month, period_start, period_end, member_count, rate_birr, amount_birr, status, finalized_at",
        )
        .eq("gym_id", gymId)
        .order("eth_year", { ascending: false })
        .order("eth_month", { ascending: false }),
      supabase
        .from("payments")
        .select(
          "id, amount_birr, expected_amount_birr, payment_method, recorded_at, member:members(full_name, member_code), membership:memberships(plan:plans(name))",
        )
        .eq("gym_id", gymId)
        .eq("status", "valid")
        .gte("recorded_at", utcWindowStart)
        .lte("recorded_at", utcWindowEnd)
        .order("recorded_at", { ascending: false }),
      supabase.rpc("get_gym_billing_statement", {
        p_gym_id: gymId,
        p_billing_period_ym: defaultPeriodYm,
      }),
    ]);

  if (previewResult.error) {
    throw new Error(
      `Failed to load billing preview: ${previewResult.error.message}`,
    );
  }
  if (historyResult.error) {
    throw new Error(
      `Failed to load billing history: ${historyResult.error.message}`,
    );
  }
  if (paymentsResult.error) {
    throw new Error(
      `Failed to load payments: ${paymentsResult.error.message}`,
    );
  }

  const rawPreview = Array.isArray(previewResult.data)
    ? previewResult.data[0]
    : previewResult.data;

  const preview: BillingPreviewData = rawPreview
    ? {
        eth_year: Number(rawPreview.eth_year),
        eth_month: Number(rawPreview.eth_month),
        period_start: String(rawPreview.period_start),
        period_end: String(rawPreview.period_end),
        live_member_count: Number(rawPreview.live_member_count ?? 0),
        live_rate_birr: Number(rawPreview.live_rate_birr ?? 100),
        live_amount_birr: Number(rawPreview.live_amount_birr ?? 0),
        billing_period_id: (rawPreview.billing_period_id as string | null) ?? null,
        snapshot_status:
          (rawPreview.snapshot_status as "draft" | "sent" | "paid" | null) ??
          null,
        snapshot_member_count:
          rawPreview.snapshot_member_count !== null &&
          rawPreview.snapshot_member_count !== undefined
            ? Number(rawPreview.snapshot_member_count)
            : null,
        snapshot_rate_birr:
          rawPreview.snapshot_rate_birr !== null &&
          rawPreview.snapshot_rate_birr !== undefined
            ? Number(rawPreview.snapshot_rate_birr)
            : null,
        snapshot_amount_birr:
          rawPreview.snapshot_amount_birr !== null &&
          rawPreview.snapshot_amount_birr !== undefined
            ? Number(rawPreview.snapshot_amount_birr)
            : null,
        finalized_at: (rawPreview.finalized_at as string | null) ?? null,
      }
    : {
        eth_year: selectedEthYear,
        eth_month: selectedEthMonth,
        period_start: range.periodStart,
        period_end: range.periodEnd,
        live_member_count: 0,
        live_rate_birr: 100,
        live_amount_birr: 0,
        billing_period_id: null,
        snapshot_status: null,
        snapshot_member_count: null,
        snapshot_rate_birr: null,
        snapshot_amount_birr: null,
        finalized_at: null,
      };

  const history: BillingPeriodSnapshot[] = (historyResult.data ?? []).map(
    (row) => ({
      id: row.id as string,
      eth_year: Number(row.eth_year),
      eth_month: Number(row.eth_month),
      period_start: String(row.period_start),
      period_end: String(row.period_end),
      member_count: Number(row.member_count),
      rate_birr: Number(row.rate_birr),
      amount_birr: Number(row.amount_birr),
      status: row.status as "draft" | "sent" | "paid",
      finalized_at: (row.finalized_at as string | null) ?? null,
    }),
  );

  // Filter valid payments whose gym-local recorded date falls inside [period_start, period_end]
  const periodPayments: BillingPaymentRow[] = [];
  for (const row of paymentsResult.data ?? []) {
    const localDate = todayInGymTz(
      timezone,
      new Date(row.recorded_at as string),
    );
    if (localDate < preview.period_start || localDate > preview.period_end) {
      continue;
    }

    const rawMember = Array.isArray(row.member) ? row.member[0] : row.member;
    const rawMembership = Array.isArray(row.membership)
      ? row.membership[0]
      : row.membership;
    const rawPlan = rawMembership
      ? Array.isArray(rawMembership.plan)
        ? rawMembership.plan[0]
        : rawMembership.plan
      : null;

    periodPayments.push({
      id: row.id as string,
      amount_birr: Number(row.amount_birr),
      expected_amount_birr: Number(row.expected_amount_birr),
      payment_method: row.payment_method as
        | "cash"
        | "mobile_money"
        | "bank_transfer",
      recorded_at: row.recorded_at as string,
      local_date: localDate,
      member_name: (rawMember?.full_name as string | null) ?? "Member",
      member_code: (rawMember?.member_code as string | null) ?? "",
      plan_name: (rawPlan?.name as string | null) ?? "Plan",
    });
  }

  const passStatement: OwnerPassStatementData | null =
    !passStatementResult.error &&
    passStatementResult.data &&
    typeof passStatementResult.data === "object"
      ? (passStatementResult.data as OwnerPassStatementData)
      : null;

  return (
    <BillingReportClient
      gymId={gymId}
      gymName={gym.name}
      gymSlug={gym.slug}
      timezone={timezone}
      clockStyle={gym.clock_style}
      currentEthYear={defaultEthYear}
      defaultPeriodYm={defaultPeriodYm}
      passStatement={passStatement}
      preview={preview}
      history={history}
      payments={periodPayments}
    />
  );
}
