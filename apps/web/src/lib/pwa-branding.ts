import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_GYM_COOKIE } from "@/lib/gym-types";

export interface PwaGymBranding {
  gymId: string;
  name: string;
  logoUrl: string | null;
  updatedAt: string;
}

/**
 * Resolve the signed-in staff user's active gym branding for the desktop PWA manifest
 * and dynamic icon route. Returns null when unauthenticated or on lookup failure.
 */
export async function getActivePwaGymBranding(
  requestedGymId?: string | null,
): Promise<PwaGymBranding | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const { data: rows, error: staffError } = await supabase
      .from("gym_staff")
      .select("gym_id, gym:gyms!inner(id, name, logo_url, updated_at)")
      .eq("user_id", user.id)
      .eq("is_active", true);

    if (staffError || !rows || rows.length === 0) {
      return null;
    }

    const cookieStore = await cookies();
    const targetGymId =
      requestedGymId || cookieStore.get(ACTIVE_GYM_COOKIE)?.value;

    const chosen =
      rows.find((r) => r.gym_id === targetGymId) ?? rows[0];

    if (!chosen) {
      return null;
    }

    const rawGym = chosen.gym as
      | { id: string; name: string; logo_url: string | null; updated_at: string }
      | Array<{ id: string; name: string; logo_url: string | null; updated_at: string }>;
    const gym = Array.isArray(rawGym) ? rawGym[0] : rawGym;

    if (!gym) {
      return null;
    }

    return {
      gymId: gym.id,
      name: gym.name,
      logoUrl: gym.logo_url,
      updatedAt: gym.updated_at,
    };
  } catch {
    return null;
  }
}
