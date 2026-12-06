import { todayInGymTz } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  RegisterMemberClient,
  type ActivePlanOption,
} from "@/components/RegisterMemberClient";

export default async function RegisterMemberPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership) {
    return null;
  }

  const gymId = activeMembership.gym_id;
  const todayIso = todayInGymTz(
    activeMembership.gym.timezone || "Africa/Addis_Ababa",
  );
  const supabase = await createClient();

  const { data: planRows, error } = await supabase
    .from("plans")
    .select("id, name, duration_days, price_birr")
    .eq("gym_id", gymId)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to load active plans: ${error.message}`);
  }

  const plans: ActivePlanOption[] = (planRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    duration_days: row.duration_days,
    price_birr: Number(row.price_birr),
  }));

  return (
    <RegisterMemberClient
      gymId={gymId}
      gymName={activeMembership.gym.name}
      gymLogoUrl={activeMembership.gym.logo_url}
      todayIso={todayIso}
      plans={plans}
    />
  );
}
