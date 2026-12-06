import { redirect } from "next/navigation";
import { todayInGymTz } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import { PlansClient, type PlanWithRoster } from "@/components/PlansClient";

export default async function PlansPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  const gymId = activeMembership.gym_id;
  const todayIso = todayInGymTz(
    activeMembership.gym.timezone || "Africa/Addis_Ababa",
  );
  const supabase = await createClient();

  const [{ data: planRows, error: plansError }, { data: membershipRows, error: membershipsError }] =
    await Promise.all([
      supabase
        .from("plans")
        .select("id, gym_id, name, duration_days, price_birr, is_active")
        .eq("gym_id", gymId)
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true }),
      supabase
        .from("memberships")
        .select("plan_id")
        .eq("gym_id", gymId)
        .eq("status", "valid")
        .gte("end_date", todayIso),
    ]);

  if (plansError) {
    throw new Error(`Failed to load plans: ${plansError.message}`);
  }
  if (membershipsError) {
    throw new Error(`Failed to load active rosters: ${membershipsError.message}`);
  }

  const countByPlan = new Map<string, number>();
  for (const row of membershipRows ?? []) {
    countByPlan.set(row.plan_id, (countByPlan.get(row.plan_id) ?? 0) + 1);
  }

  const plans: PlanWithRoster[] = (planRows ?? []).map((row) => ({
    id: row.id,
    gym_id: row.gym_id,
    name: row.name,
    duration_days: row.duration_days,
    price_birr: Number(row.price_birr),
    is_active: row.is_active,
    active_membership_count: countByPlan.get(row.id) ?? 0,
  }));

  return (
    <PlansClient
      gymId={gymId}
      gymName={activeMembership.gym.name}
      plans={plans}
    />
  );
}
