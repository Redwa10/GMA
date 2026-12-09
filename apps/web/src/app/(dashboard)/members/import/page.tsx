import { redirect } from "next/navigation";
import { todayInGymTz } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  ImportMembersClient,
  type ImportPlanOption,
} from "@/components/ImportMembersClient";

export default async function ImportMembersPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  const gym = activeMembership.gym;
  const gymId = gym.id;
  const timezone = gym.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);
  const supabase = await createClient();

  const [
    { data: planRows, error: plansError },
    { data: memberRows, error: membersError },
  ] = await Promise.all([
    supabase
      .from("plans")
      .select("id, name, duration_days, price_birr")
      .eq("gym_id", gymId)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("members")
      .select("phone_digits")
      .eq("gym_id", gymId)
      .is("anonymized_at", null),
  ]);

  if (plansError) {
    throw new Error(`Failed to load active plans: ${plansError.message}`);
  }
  if (membersError) {
    throw new Error(`Failed to load existing members: ${membersError.message}`);
  }

  const plans: ImportPlanOption[] = (planRows ?? []).map((p) => ({
    id: p.id as string,
    name: p.name as string,
    duration_days: Number(p.duration_days),
    price_birr: Number(p.price_birr),
  }));

  const existingPhoneDigits = (memberRows ?? [])
    .map((m) => m.phone_digits as string | null)
    .filter((d): d is string => Boolean(d));

  return (
    <ImportMembersClient
      gymId={gymId}
      gymName={gym.name}
      gymSlug={gym.slug}
      todayIso={todayIso}
      plans={plans}
      existingPhoneDigits={existingPhoneDigits}
    />
  );
}
