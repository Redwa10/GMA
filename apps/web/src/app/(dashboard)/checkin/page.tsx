import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  CheckInClient,
  type CheckInSearchMember,
  type RecentScanItem,
} from "@/components/CheckInClient";
import type { MemberAccessStatus } from "@gympass/shared";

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
    { data: recentRows, error: recentError },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, member_code, phone")
      .eq("gym_id", gymId)
      .is("anonymized_at", null)
      .order("full_name", { ascending: true }),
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
  if (recentError) {
    throw new Error(`Failed to load recent check-ins: ${recentError.message}`);
  }

  const searchableMembers: CheckInSearchMember[] = (memberRows ?? []).map(
    (m) => ({
      id: m.id,
      full_name: m.full_name,
      member_code: m.member_code,
      phone: m.phone ?? "",
    }),
  );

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
      graceDays={gym.grace_days}
      duplicateWindowMins={gym.duplicate_scan_window_mins}
      searchableMembers={searchableMembers}
      initialRecentScans={initialRecentScans}
    />
  );
}
