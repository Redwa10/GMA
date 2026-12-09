import {
  calculateMembershipStatus,
  getEffectiveEndDate,
  todayInGymTz,
  type MembershipInterval,
} from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  MembersDirectoryClient,
  type DirectoryMemberRow,
  type DirectoryPlanFilter,
} from "@/components/MembersDirectoryClient";

export default async function MembersDirectoryPage() {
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
    { data: checkInRows, error: checkInsError },
    { data: planRows, error: plansError },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, member_code, phone, photo_path, created_at")
      .eq("gym_id", gymId)
      .is("anonymized_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("memberships")
      .select("member_id, plan_id, end_date, status, plan:plans(name)")
      .eq("gym_id", gymId)
      .order("end_date", { ascending: false }),
    supabase
      .from("check_ins")
      .select("member_id, checked_in_at, outcome, status")
      .eq("gym_id", gymId)
      .eq("status", "valid")
      .in("outcome", ["admitted", "override"])
      .order("checked_in_at", { ascending: false }),
    supabase
      .from("plans")
      .select("id, name")
      .eq("gym_id", gymId)
      .order("name", { ascending: true }),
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
  if (plansError) {
    throw new Error(`Failed to load plans: ${plansError.message}`);
  }

  const membershipsByMember = new Map<
    string,
    Array<{
      plan_id: string;
      plan_name: string | null;
      end_date: string;
      status: "valid" | "voided";
    }>
  >();

  for (const row of membershipRows ?? []) {
    const rawPlan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
    const list = membershipsByMember.get(row.member_id) ?? [];
    list.push({
      plan_id: row.plan_id,
      plan_name: rawPlan?.name ?? null,
      end_date: row.end_date,
      status: row.status as "valid" | "voided",
    });
    membershipsByMember.set(row.member_id, list);
  }

  const visitsByMember = new Map<
    string,
    { count: number; lastCheckedInAt: string | null }
  >();
  for (const row of checkInRows ?? []) {
    const existing = visitsByMember.get(row.member_id);
    if (!existing) {
      visitsByMember.set(row.member_id, {
        count: 1,
        lastCheckedInAt: row.checked_in_at,
      });
    } else {
      existing.count += 1;
    }
  }

  const photoPaths = Array.from(
    new Set(
      (memberRows ?? [])
        .map((m) => m.photo_path as string | null)
        .filter((p): p is string => Boolean(p)),
    ),
  );

  const signedUrlByPath = new Map<string, string>();
  if (photoPaths.length > 0) {
    const { data: signedRows } = await supabase.storage
      .from("member-photos")
      .createSignedUrls(photoPaths, 3600);
    for (const item of signedRows ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlByPath.set(item.path, item.signedUrl);
      }
    }
  }

  const members: DirectoryMemberRow[] = (memberRows ?? []).map((m) => {
    const memberMemberships = membershipsByMember.get(m.id) ?? [];
    const intervals: MembershipInterval[] = memberMemberships.map((ms) => ({
      status: ms.status,
      endDate: ms.end_date,
    }));
    const effectiveEndDate = getEffectiveEndDate(intervals);
    const statusResult = calculateMembershipStatus({
      effectiveEndDate,
      today: todayIso,
      expiringThresholdDays: gym.expiring_threshold_days,
      graceDays: gym.grace_days,
    });

    const latestValid = memberMemberships.find((ms) => ms.status === "valid");
    const latestAny = latestValid ?? memberMemberships[0] ?? null;
    const visitInfo = visitsByMember.get(m.id);

    return {
      id: m.id,
      full_name: m.full_name,
      member_code: m.member_code,
      phone: m.phone ?? "",
      photo_url: m.photo_path
        ? (signedUrlByPath.get(m.photo_path) ?? null)
        : null,
      latest_plan_id: latestAny?.plan_id ?? null,
      latest_plan_name: latestAny?.plan_name ?? null,
      effective_end_date: effectiveEndDate,
      status: statusResult.status,
      days_left: statusResult.daysLeft,
      is_last_day: statusResult.isLastDay,
      valid_visits: visitInfo?.count ?? 0,
      last_check_in_at: visitInfo?.lastCheckedInAt ?? null,
    };
  });

  const plans: DirectoryPlanFilter[] = (planRows ?? []).map((p) => ({
    id: p.id,
    name: p.name,
  }));

  return (
    <MembersDirectoryClient
      gymName={gym.name}
      timezone={timezone}
      clockStyle={gym.clock_style}
      graceDays={gym.grace_days}
      expiringThresholdDays={gym.expiring_threshold_days}
      isOwner={activeMembership.role === "owner"}
      members={members}
      plans={plans}
    />
  );
}
