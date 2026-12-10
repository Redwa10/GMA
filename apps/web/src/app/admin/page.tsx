import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { todayInGymTz, toEthiopian } from "@gympass/shared";
import { createClient } from "@/lib/supabase/server";
import {
  PlatformAdminClient,
  type AdminBillingPeriodRow,
  type AdminGymOverviewRow,
} from "@/components/PlatformAdminClient";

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
    redirect("/login");
  }

  const { data: isAdmin, error: adminCheckError } = await supabase.rpc(
    "check_is_platform_admin",
  );

  if (adminCheckError || !isAdmin) {
    notFound();
  }

  const [gymsResult, periodsResult, configResult] = await Promise.all([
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
  ]);

  if (gymsResult.error) {
    throw new Error(`Failed to load gyms overview: ${gymsResult.error.message}`);
  }
  if (periodsResult.error) {
    throw new Error(
      `Failed to load billing periods: ${periodsResult.error.message}`,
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
      g.latest_billing_eth_year !== null && g.latest_billing_eth_year !== undefined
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

  const todayIso = todayInGymTz("Africa/Addis_Ababa");
  const todayEth = toEthiopian(todayIso);

  return (
    <PlatformAdminClient
      gyms={gyms}
      billingPeriods={billingPeriods}
      minScannerVersion={configResult.data?.min_scanner_version ?? "1.0.0"}
      configUpdatedAt={configResult.data?.updated_at ?? null}
      defaultEthYear={todayEth.year}
      defaultEthMonth={Math.min(12, todayEth.month)}
    />
  );
}
