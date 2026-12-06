import { redirect } from "next/navigation";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  StaffAccountsClient,
  type StaffAccountRow,
} from "@/components/StaffAccountsClient";

export default async function StaffPage() {
  const { userId, activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  const gym = activeMembership.gym;
  const supabase = await createClient();

  const { data: staffRows, error } = await supabase
    .from("gym_staff")
    .select("id, user_id, full_name, phone, role, is_active, created_at")
    .eq("gym_id", gym.id)
    .order("is_active", { ascending: false })
    .order("role", { ascending: true })
    .order("full_name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load staff accounts: ${error.message}`);
  }

  return (
    <StaffAccountsClient
      gymId={gym.id}
      gymName={gym.name}
      currentUserId={userId}
      staff={(staffRows ?? []) as StaffAccountRow[]}
    />
  );
}
