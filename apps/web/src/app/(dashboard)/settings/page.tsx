import { redirect } from "next/navigation";
import { getGymContext } from "@/lib/gym-context";
import { BranchSettingsClient } from "@/components/BranchSettingsClient";

export default async function SettingsPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  return <BranchSettingsClient gym={activeMembership.gym} />;
}
