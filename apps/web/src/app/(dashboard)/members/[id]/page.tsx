import { notFound } from "next/navigation";
import {
  calculateMembershipStatus,
  getEffectiveEndDate,
  todayInGymTz,
  type MembershipInterval,
} from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  MemberProfileClient,
  type ProfileAuditLogRow,
  type ProfileCheckInRow,
  type ProfileMembershipRow,
  type ProfilePaymentRow,
} from "@/components/MemberProfileClient";

export default async function MemberProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ renew?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const initialOpenRenew = query.renew === "1";
  const { activeMembership } = await getGymContext();

  if (!activeMembership) {
    return null;
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const isOwner = activeMembership.role === "owner";
  const timezone = gym.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);
  const supabase = await createClient();

  const { data: memberRow, error: memberError } = await supabase
    .from("members")
    .select(
      "id, full_name, member_code, phone, photo_path, created_at, anonymized_at",
    )
    .eq("id", id)
    .eq("gym_id", gymId)
    .maybeSingle();

  if (memberError) {
    throw new Error(`Failed to load member: ${memberError.message}`);
  }
  if (!memberRow || memberRow.anonymized_at !== null) {
    notFound();
  }

  const [
    { data: membershipRows, error: membershipsError },
    { data: paymentRows, error: paymentsError },
    { data: checkInRows, error: checkInsError },
    { data: activePlanRows, error: activePlansError },
    signedPhotoResult,
  ] = await Promise.all([
    supabase
      .from("memberships")
      .select(
        "id, start_date, end_date, status, void_reason, plan:plans(name, duration_days)",
      )
      .eq("gym_id", gymId)
      .eq("member_id", memberRow.id)
      .order("start_date", { ascending: false }),
    supabase
      .from("payments")
      .select(
        "id, membership_id, amount_birr, expected_amount_birr, payment_method, status, void_reason, recorded_at",
      )
      .eq("gym_id", gymId)
      .eq("member_id", memberRow.id)
      .order("recorded_at", { ascending: false }),
    supabase
      .from("check_ins")
      .select(
        "id, checked_in_at, source, outcome, override_reason, status_at_scan, days_left_at_scan, status, void_reason",
      )
      .eq("gym_id", gymId)
      .eq("member_id", memberRow.id)
      .order("checked_in_at", { ascending: false }),
    supabase
      .from("plans")
      .select("id, name, duration_days, price_birr")
      .eq("gym_id", gymId)
      .eq("is_active", true)
      .order("created_at", { ascending: true }),
    memberRow.photo_path
      ? supabase.storage
          .from("member-photos")
          .createSignedUrl(memberRow.photo_path, 3600)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (membershipsError) {
    throw new Error(`Failed to load memberships: ${membershipsError.message}`);
  }
  if (paymentsError) {
    throw new Error(`Failed to load payments: ${paymentsError.message}`);
  }
  if (checkInsError) {
    throw new Error(`Failed to load check-ins: ${checkInsError.message}`);
  }
  if (activePlansError) {
    throw new Error(`Failed to load active plans: ${activePlansError.message}`);
  }

  const memberships: ProfileMembershipRow[] = (membershipRows ?? []).map(
    (row) => {
      const rawPlan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
      return {
        id: row.id,
        plan_name: rawPlan?.name ?? "Plan",
        duration_days: rawPlan?.duration_days ?? 0,
        start_date: row.start_date,
        end_date: row.end_date,
        status: row.status as "valid" | "voided",
        void_reason: row.void_reason,
      };
    },
  );

  const payments: ProfilePaymentRow[] = (paymentRows ?? []).map((row) => ({
    id: row.id,
    membership_id: row.membership_id,
    amount_birr: Number(row.amount_birr),
    expected_amount_birr: Number(row.expected_amount_birr),
    payment_method: row.payment_method as ProfilePaymentRow["payment_method"],
    status: row.status as "valid" | "voided",
    void_reason: row.void_reason,
    recorded_at: row.recorded_at,
  }));

  const checkIns: ProfileCheckInRow[] = (checkInRows ?? []).map((row) => ({
    id: row.id,
    checked_in_at: row.checked_in_at,
    source: row.source as ProfileCheckInRow["source"],
    outcome: row.outcome as ProfileCheckInRow["outcome"],
    override_reason: row.override_reason,
    status_at_scan: row.status_at_scan as ProfileCheckInRow["status_at_scan"],
    days_left_at_scan: row.days_left_at_scan,
    status: row.status as "valid" | "voided",
    void_reason: row.void_reason,
  }));

  let auditLogs: ProfileAuditLogRow[] | null = null;
  if (isOwner) {
    const relatedIds = [
      memberRow.id,
      ...memberships.map((m) => m.id),
      ...payments.map((p) => p.id),
      ...checkIns.map((c) => c.id),
    ];
    const { data: auditRows, error: auditError } = await supabase
      .from("audit_logs")
      .select("id, action, entity_type, created_at, details")
      .eq("gym_id", gymId)
      .in("entity_id", relatedIds)
      .order("created_at", { ascending: false });

    if (auditError) {
      throw new Error(`Failed to load audit logs: ${auditError.message}`);
    }
    auditLogs = (auditRows ?? []).map((row) => ({
      id: row.id,
      action: row.action,
      entity_type: row.entity_type,
      created_at: row.created_at,
      details: (row.details ?? {}) as Record<string, unknown>,
    }));
  }

  const intervals: MembershipInterval[] = memberships.map((ms) => ({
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

  const latestValid = memberships.find((ms) => ms.status === "valid");
  const currentPlanName = (latestValid ?? memberships[0])?.plan_name ?? null;

  const activePlans = (activePlanRows ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    duration_days: p.duration_days,
    price_birr: Number(p.price_birr),
  }));

  return (
    <MemberProfileClient
      gymId={gymId}
      gymName={gym.name}
      gymLogoUrl={gym.logo_url}
      timezone={timezone}
      clockStyle={gym.clock_style}
      todayIso={todayIso}
      isOwner={isOwner}
      member={{
        id: memberRow.id,
        full_name: memberRow.full_name,
        member_code: memberRow.member_code,
        phone: memberRow.phone ?? "",
        photo_url: signedPhotoResult.data?.signedUrl ?? null,
        created_at: memberRow.created_at,
      }}
      status={statusResult.status}
      daysLeft={statusResult.daysLeft}
      isLastDay={statusResult.isLastDay}
      effectiveEndDate={effectiveEndDate}
      currentPlanName={currentPlanName}
      activePlans={activePlans}
      initialOpenRenew={initialOpenRenew}
      memberships={memberships}
      payments={payments}
      checkIns={checkIns}
      auditLogs={auditLogs}
    />
  );
}
