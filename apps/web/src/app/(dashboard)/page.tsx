import {
  addDays,
  calculateMembershipStatus,
  getEffectiveEndDate,
  todayInGymTz,
  type MemberAccessStatus,
  type MembershipInterval,
} from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  LiveOverviewClient,
  type LiveFeedRow,
  type LiveMemberLookup,
  type TodayPaymentBreakdown,
} from "@/components/LiveOverviewClient";

export default async function DashboardHomePage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership) {
    return null;
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const timezone = gym.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);
  const windowStartUtc = `${addDays(todayIso, -1)}T00:00:00.000Z`;
  const supabase = await createClient();

  const [
    { data: memberRows, error: membersError },
    { data: membershipRows, error: membershipsError },
    { data: checkInRows, error: checkInsError },
    { data: paymentRows, error: paymentsError },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, member_code")
      .eq("gym_id", gymId)
      .is("anonymized_at", null),
    supabase
      .from("memberships")
      .select("member_id, end_date, status, plan:plans(name)")
      .eq("gym_id", gymId)
      .order("end_date", { ascending: false }),
    supabase
      .from("check_ins")
      .select(
        "id, member_id, checked_in_at, source, outcome, status_at_scan, days_left_at_scan, status",
      )
      .eq("gym_id", gymId)
      .order("checked_in_at", { ascending: false })
      .limit(100),
    supabase
      .from("payments")
      .select("amount_birr, payment_method, recorded_at")
      .eq("gym_id", gymId)
      .eq("status", "valid")
      .gte("recorded_at", windowStartUtc),
  ]);

  if (membersError) {
    throw new Error(`Failed to load members: ${membersError.message}`);
  }
  if (membershipsError) {
    throw new Error(`Failed to load memberships: ${membershipsError.message}`);
  }
  if (checkInsError) {
    throw new Error(`Failed to load check-ins: ${checkInsError.message}`);
  }
  if (paymentsError) {
    throw new Error(`Failed to load payments: ${paymentsError.message}`);
  }

  const membershipsByMember = new Map<
    string,
    Array<{ end_date: string; status: "valid" | "voided"; plan_name: string | null }>
  >();

  for (const row of membershipRows ?? []) {
    const rawPlan = row.plan as
      | { name: string }
      | Array<{ name: string }>
      | null
      | undefined;
    const planName = Array.isArray(rawPlan)
      ? (rawPlan[0]?.name ?? null)
      : (rawPlan?.name ?? null);
    const list = membershipsByMember.get(row.member_id) ?? [];
    list.push({
      end_date: row.end_date,
      status: row.status as "valid" | "voided",
      plan_name: planName,
    });
    membershipsByMember.set(row.member_id, list);
  }

  let activeCount = 0;
  let expiringCount = 0;
  let expiredCount = 0;
  const memberLookupMap = new Map<string, LiveMemberLookup>();

  for (const m of memberRows ?? []) {
    const list = membershipsByMember.get(m.id) ?? [];
    const intervals: MembershipInterval[] = list.map((ms) => ({
      status: ms.status,
      endDate: ms.end_date,
    }));
    const effectiveEndDate = getEffectiveEndDate(intervals);
    const statusRes = calculateMembershipStatus({
      effectiveEndDate,
      today: todayIso,
      expiringThresholdDays: gym.expiring_threshold_days,
    });

    if (statusRes.status === "active") activeCount++;
    else if (statusRes.status === "expiring") expiringCount++;
    else expiredCount++;

    const latestValid = list.find((ms) => ms.status === "valid");
    memberLookupMap.set(m.id, {
      id: m.id,
      full_name: m.full_name,
      member_code: m.member_code,
      plan_name: latestValid?.plan_name ?? list[0]?.plan_name ?? null,
    });
  }

  let initialTodayCheckInsCount = 0;
  const initialFeed: LiveFeedRow[] = [];

  for (const row of checkInRows ?? []) {
    if (
      row.status === "valid" &&
      (row.outcome === "admitted" || row.outcome === "override") &&
      todayInGymTz(timezone, new Date(row.checked_in_at)) === todayIso
    ) {
      initialTodayCheckInsCount++;
    }

    if (initialFeed.length < 30) {
      const info = memberLookupMap.get(row.member_id);
      initialFeed.push({
        id: row.id,
        member_id: row.member_id,
        member_name: info?.full_name ?? "Member",
        member_code: info?.member_code ?? "",
        plan_name: info?.plan_name ?? null,
        checked_in_at: row.checked_in_at,
        source: row.source as LiveFeedRow["source"],
        outcome: row.outcome as LiveFeedRow["outcome"],
        status_at_scan: row.status_at_scan as MemberAccessStatus,
        days_left_at_scan: row.days_left_at_scan,
        status: row.status as "valid" | "voided",
      });
    }
  }

  let mobileCents = 0;
  let bankCents = 0;
  let cashCents = 0;

  for (const p of paymentRows ?? []) {
    if (todayInGymTz(timezone, new Date(p.recorded_at)) !== todayIso) {
      continue;
    }
    const cents = Math.round(Number(p.amount_birr) * 100);
    if (p.payment_method === "mobile_money") mobileCents += cents;
    else if (p.payment_method === "bank_transfer") bankCents += cents;
    else cashCents += cents;
  }

  const todayPayments: TodayPaymentBreakdown = {
    mobile_money: mobileCents / 100,
    bank_transfer: bankCents / 100,
    cash: cashCents / 100,
    total: (mobileCents + bankCents + cashCents) / 100,
  };

  return (
    <LiveOverviewClient
      gymId={gymId}
      gymName={gym.name}
      timezone={timezone}
      clockStyle={gym.clock_style}
      todayIso={todayIso}
      initialTodayCheckInsCount={initialTodayCheckInsCount}
      activeCount={activeCount}
      expiringCount={expiringCount}
      expiredCount={expiredCount}
      initialFeed={initialFeed}
      memberLookup={Array.from(memberLookupMap.values())}
      todayPayments={todayPayments}
    />
  );
}
