import { redirect } from "next/navigation";
import type { GymOperatingHours } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import { BranchSettingsClient } from "@/components/BranchSettingsClient";
import {
  PublicProfileEditorCard,
  type PublicProfileEditorInitial,
} from "@/components/PublicProfileEditorCard";

export default async function SettingsPage() {
  const { activeMembership } = await getGymContext();

  if (!activeMembership || activeMembership.role !== "owner") {
    redirect("/");
  }

  const gym = activeMembership.gym;
  const supabase = await createClient();
  const { data: landingData } = await supabase.rpc("get_public_gym_landing", {
    p_slug: gym.slug,
  });

  const row =
    Array.isArray(landingData) && landingData.length > 0
      ? (landingData[0] as Record<string, unknown>)
      : null;

  const publicProfile: PublicProfileEditorInitial = {
    gymId: gym.id,
    gymName: gym.name,
    gymSlug: gym.slug,
    tagline: (row?.tagline as string | null) ?? null,
    description: (row?.description as string | null) ?? null,
    address_text: (row?.address_text as string | null) ?? null,
    google_maps_url: (row?.google_maps_url as string | null) ?? null,
    phone_public:
      (row?.phone_public as string | null) ?? gym.support_phone ?? null,
    telegram_handle: (row?.telegram_handle as string | null) ?? null,
    tiktok_handle: (row?.tiktok_handle as string | null) ?? null,
    operating_hours:
      row?.operating_hours && typeof row.operating_hours === "object"
        ? (row.operating_hours as GymOperatingHours)
        : null,
    amenities: Array.isArray(row?.amenities)
      ? row.amenities.filter((a): a is string => typeof a === "string")
      : [],
    hero_image_url: (row?.hero_image_url as string | null) ?? null,
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <BranchSettingsClient gym={gym} />
      <div className="px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        <PublicProfileEditorCard initial={publicProfile} />
      </div>
    </div>
  );
}
