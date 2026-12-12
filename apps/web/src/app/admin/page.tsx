import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { todayInGymTz, toEthiopian, type SettlementStatus } from "@gympass/shared";
import { createClient } from "@/lib/supabase/server";
import {
  PlatformAdminClient,
  type AdminBillingPeriodRow,
  type AdminGymOverviewRow,
} from "@/components/PlatformAdminClient";
import type { PlatformPassBillingRow } from "@/components/AdminPassBillingSection";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform Operator — GymLink",
  robots: { index: false, follow: false },
};

export default async function PlatformAdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/admin");
  }

  // Primary check via SECURITY DEFINER RPC, with resilient fallback to platform_admins SELECT
  // in case PostgREST schema cache is still refreshing after a migration push.
  let isPlatformAdmin = false;
  const { data: rpcAdmin, error: adminCheckError } = await supabase.rpc(
    "check_is_platform_admin",
  );

  if (!adminCheckError && rpcAdmin === true) {
    isPlatformAdmin = true;
  } else {
    const { data: directAdmin } = await supabase
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (directAdmin?.user_id === user.id) {
      isPlatformAdmin = true;
    }
  }

  if (!isPlatformAdmin) {
    notFound();
  }

  const todayIso = todayInGymTz("Africa/Addis_Ababa");
  const todayEth = toEthiopian(todayIso);
  const defaultPeriodYm = todayIso.slice(0, 7);

  const [gymsResult, periodsResult, configResult, passBillingResult] =
    await Promise.all([
      supabase.rpc("platform_list_gyms_overview"),
      supabase
        .from("billing_periods")
        .select(
          "id, gym_id, eth_year, eth_month, period_start, period_end, member_count, rate_birr, amount_birr, status, finalized_at",
        )
        .order("eth_year", { ascending: false })
        .order("eth_month", { ascending: false })
        .limit(100),
      supabase
        .from("app_config")
        .select("min_scanner_version, updated_at")
        .eq("id", true)
        .maybeSingle(),
      supabase.rpc("get_platform_billing_summary", {
        p_billing_period_ym: defaultPeriodYm,
      }),
    ]);

  const loadWarnings: string[] = [];
  if (gymsResult.error) {
    loadWarnings.push(`Gyms overview: ${gymsResult.error.message}`);
  }
  if (periodsResult.error) {
    loadWarnings.push(`F21 billing periods: ${periodsResult.error.message}`);
  }
  if (passBillingResult.error) {
    loadWarnings.push(
      `F27 pass billing summary: ${passBillingResult.error.message} (run supabase db push if pending)`,
    );
  }

  const gyms: AdminGymOverviewRow[] = (
    (gymsResult.data ?? []) as Array<Record<string, unknown>>
  ).map((g) => ({
    id: String(g.id),
    name: String(g.name),
    slug: String(g.slug),
    timezone: String(g.timezone ?? "Africa/Addis_Ababa"),
    billing_rate_birr: Number(g.billing_rate_birr ?? 100),
    created_at: String(g.created_at),
    active_member_count: Number(g.active_member_count ?? 0),
    total_member_count: Number(g.total_member_count ?? 0),
    owner_name: (g.owner_name as string | null) ?? null,
    owner_phone: (g.owner_phone as string | null) ?? null,
    owner_linked: Boolean(g.owner_linked),
    latest_billing_eth_year:
      g.latest_billing_eth_year !== null &&
      g.latest_billing_eth_year !== undefined
        ? Number(g.latest_billing_eth_year)
        : null,
    latest_billing_eth_month:
      g.latest_billing_eth_month !== null &&
      g.latest_billing_eth_month !== undefined
        ? Number(g.latest_billing_eth_month)
        : null,
    latest_billing_status:
      (g.latest_billing_status as "draft" | "sent" | "paid" | null) ?? null,
    latest_billing_amount_birr:
      g.latest_billing_amount_birr !== null &&
      g.latest_billing_amount_birr !== undefined
        ? Number(g.latest_billing_amount_birr)
        : null,
  }));

  const billingPeriods: AdminBillingPeriodRow[] = (periodsResult.data ?? []).map(
    (bp) => ({
      id: String(bp.id),
      gym_id: String(bp.gym_id),
      eth_year: Number(bp.eth_year),
      eth_month: Number(bp.eth_month),
      period_start: String(bp.period_start),
      period_end: String(bp.period_end),
      member_count: Number(bp.member_count),
      rate_birr: Number(bp.rate_birr),
      amount_birr: Number(bp.amount_birr),
      status: bp.status as "draft" | "sent" | "paid",
      finalized_at: (bp.finalized_at as string | null) ?? null,
    }),
  );

  const passBillingRows: PlatformPassBillingRow[] = (
    (passBillingResult.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => ({
    gym_id: String(r.gym_id),
    gym_name: String(r.gym_name),
    gym_slug: String(r.gym_slug),
    timezone: String(r.timezone ?? "Africa/Addis_Ababa"),
    active_member_count: Number(r.active_member_count ?? 0),
    pass_fee_etb: Number(r.pass_fee_etb ?? 100),
    billing_grace_members: Number(r.billing_grace_members ?? 0),
    billable_passes: Number(r.billable_passes ?? 0),
    complimentary_passes: Number(r.complimentary_passes ?? 0),
    voided_passes: Number(r.voided_passes ?? 0),
    total_due_etb: Number(r.total_due_etb ?? 0),
    settlement_id: (r.settlement_id as string | null) ?? null,
    settlement_status:
      (r.settlement_status as SettlementStatus | null) ?? "draft",
    settlement_billable_passes:
      r.settlement_billable_passes !== null &&
      r.settlement_billable_passes !== undefined
        ? Number(r.settlement_billable_passes)
        : null,
    settlement_complimentary_passes:
      r.settlement_complimentary_passes !== null &&
      r.settlement_complimentary_passes !== undefined
        ? Number(r.settlement_complimentary_passes)
        : null,
    settlement_total_due_etb:
      r.settlement_total_due_etb !== null &&
      r.settlement_total_due_etb !== undefined
        ? Number(r.settlement_total_due_etb)
        : null,
    payment_reference: (r.payment_reference as string | null) ?? null,
    paid_at: (r.paid_at as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
  }));

  return (
    <PlatformAdminClient
      gyms={gyms}
      billingPeriods={billingPeriods}
      passBillingRows={passBillingRows}
      defaultPeriodYm={defaultPeriodYm}
      loadWarnings={loadWarnings}
      minScannerVersion={configResult.data?.min_scanner_version ?? "1.0.0"}
      configUpdatedAt={configResult.data?.updated_at ?? null}
      defaultEthYear={todayEth.year}
      defaultEthMonth={Math.min(12, todayEth.month)}
    />
  );
}
