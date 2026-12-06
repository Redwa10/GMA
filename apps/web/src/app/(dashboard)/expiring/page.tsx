import {
  calculateMembershipStatus,
  getEffectiveEndDate,
  todayInGymTz,
  type MembershipInterval,
} from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  ExpiringMembersClient,
  type ExpiringMemberRow,
} from "@/components/ExpiringMembersClient";

export default async function ExpiringPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership) {
    return null;
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const timezone = gym.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);
  const supabase = await createClient();

  const [
    { data: memberRows, error: membersError },
    { data: membershipRows, error: membershipsError },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, member_code, phone")
      .eq("gym_id", gymId)
      .is("anonymized_at", null)
      .order("full_name", { ascending: true }),
    supabase
      .from("memberships")
      .select("member_id, end_date, status, plan:plans(name)")
      .eq("gym_id", gymId)
      .order("end_date", { ascending: false }),
  ]);

  if (membersError) {
    throw new Error(`Failed to load members: ${membersError.message}`);
  }
  if (membershipsError) {
    throw new Error(`Failed to load memberships: ${membershipsError.message}`);
  }

  const membershipsByMember = new Map<
    string,
    Array<{
      plan_name: string | null;
      end_date: string;
      status: "valid" | "voided";
    }>
  >();

  for (const row of membershipRows ?? []) {
    const rawPlan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
    const list = membershipsByMember.get(row.member_id) ?? [];
    list.push({
      plan_name: rawPlan?.name ?? null,
      end_date: row.end_date,
      status: row.status as "valid" | "voided",
    });
    membershipsByMember.set(row.member_id, list);
  }

  const rows: ExpiringMemberRow[] = [];

  for (const member of memberRows ?? []) {
    const memberMemberships = membershipsByMember.get(member.id) ?? [];
    const intervals: MembershipInterval[] = memberMemberships.map((m) => ({
      endDate: m.end_date,
      status: m.status,
    }));
    const effectiveEndDate = getEffectiveEndDate(intervals);
    const statusResult = calculateMembershipStatus({
      effectiveEndDate,
      today: todayIso,
      expiringThresholdDays: gym.expiring_threshold_days,
      graceDays: 0,
    });

    if (
      statusResult.status !== "expiring" &&
      statusResult.status !== "expired"
    ) {
      continue;
    }

    const latestValid = memberMemberships.find((m) => m.status === "valid");

    rows.push({
      id: member.id,
      full_name: member.full_name,
      member_code: member.member_code,
      phone: member.phone,
      plan_name:
        latestValid?.plan_name ?? memberMemberships[0]?.plan_name ?? null,
      effective_end_date: effectiveEndDate,
      status: statusResult.status,
      days_left: statusResult.daysLeft,
      is_last_day: statusResult.isLastDay,
    });
  }

  return (
    <ExpiringMembersClient
      gymName={gym.name}
      expiringThresholdDays={gym.expiring_threshold_days}
      rows={rows}
    />
  );
}
