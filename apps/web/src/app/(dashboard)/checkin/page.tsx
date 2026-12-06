import { getEffectiveEndDate, type MemberAccessStatus, type MembershipInterval } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  CheckInClient,
  type CachedMemberSnapshot,
  type RecentScanItem,
} from "@/components/CheckInClient";

export default async function CheckInPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership) {
    return null;
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const supabase = await createClient();

  const [
    { data: memberRows, error: membersError },
    { data: membershipRows, error: membershipsError },
    { data: recentRows, error: recentError },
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
    supabase
      .from("check_ins")
      .select(
        "id, outcome, status_at_scan, days_left_at_scan, checked_in_at, member:members!inner(full_name, member_code)",
      )
      .eq("gym_id", gymId)
      .eq("status", "valid")
      .order("checked_in_at", { ascending: false })
      .limit(5),
  ]);

  if (membersError) {
    throw new Error(`Failed to load members: ${membersError.message}`);
  }
  if (membershipsError) {
    throw new Error(`Failed to load memberships: ${membershipsError.message}`);
  }
  if (recentError) {
    throw new Error(`Failed to load recent check-ins: ${recentError.message}`);
  }

  const membershipsByMember = new Map<
    string,
    Array<{ end_date: string; status: "valid" | "voided"; plan_name: string | null }>
  >();

  for (const row of membershipRows ?? []) {
    const rawPlan = row.plan as { name: string } | Array<{ name: string }> | null | undefined;
    const planName = Array.isArray(rawPlan) ? (rawPlan[0]?.name ?? null) : (rawPlan?.name ?? null);
    const list = membershipsByMember.get(row.member_id) ?? [];
    list.push({
      end_date: row.end_date,
      status: row.status as "valid" | "voided",
      plan_name: planName,
    });
    membershipsByMember.set(row.member_id, list);
  }

  const cachedMembers: CachedMemberSnapshot[] = (memberRows ?? []).map((m) => {
    const list = membershipsByMember.get(m.id) ?? [];
    const intervals: MembershipInterval[] = list.map((ms) => ({
      status: ms.status,
      endDate: ms.end_date,
    }));
    const effectiveEndDate = getEffectiveEndDate(intervals);
    const latestValid = list.find((ms) => ms.status === "valid");

    return {
      id: m.id,
      full_name: m.full_name,
      member_code: m.member_code,
      phone: m.phone ?? "",
      effective_end_date: effectiveEndDate,
      plan_name: latestValid?.plan_name ?? null,
    };
  });

  const initialRecentScans: RecentScanItem[] = (recentRows ?? []).map((r) => {
    const rawMember = Array.isArray(r.member) ? r.member[0] : r.member;
    return {
      id: r.id,
      member_name: rawMember?.full_name ?? "Member",
      member_code: rawMember?.member_code ?? "",
      outcome: r.outcome as RecentScanItem["outcome"],
      status_at_scan: r.status_at_scan as MemberAccessStatus,
      days_left_at_scan: r.days_left_at_scan,
      checked_in_at: r.checked_in_at,
    };
  });

  return (
    <CheckInClient
      gymId={gymId}
      gymName={gym.name}
      timezone={gym.timezone || "Africa/Addis_Ababa"}
      clockStyle={gym.clock_style}
      expiringThresholdDays={gym.expiring_threshold_days}
      duplicateWindowMins={gym.duplicate_scan_window_mins}
      cachedMembers={cachedMembers}
      initialRecentScans={initialRecentScans}
    />
  );
}
