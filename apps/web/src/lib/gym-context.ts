import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  ACTIVE_GYM_COOKIE,
  type GymRecord,
  type StaffMembership,
  type StaffRole,
} from "./gym-types";

export { ACTIVE_GYM_COOKIE, type GymRecord, type StaffMembership, type StaffRole };

export interface GymContextData {
  userId: string;
  memberships: StaffMembership[];
  activeMembership: StaffMembership | null;
}

/**
 * Per-request memoized gym staff context (prevents duplicate auth.getUser() +
 * gym_staff roundtrips across generateViewport, DashboardLayout, and child pages).
 */
export const getGymContext = cache(async (): Promise<GymContextData> => {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: rows, error: staffError } = await supabase
    .from("gym_staff")
    .select(
      `
      id,
      gym_id,
      role,
      full_name,
      phone,
      gym:gyms!inner (
        id,
        name,
        slug,
        timezone,
        clock_style,
        expiring_threshold_days,
        duplicate_scan_window_mins,
        busy_threshold,
        opening_hours,
        support_phone,
        logo_url,
        theme_preset,
        primary_color,
        apply_theme_to_dashboard
      )
    `,
    )
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (staffError) {
    throw new Error(`Failed to load gym staff context: ${staffError.message}`);
  }

  const memberships: StaffMembership[] = (rows ?? []).map((row) => {
    const rawGym = Array.isArray(row.gym) ? row.gym[0] : row.gym;
    return {
      id: row.id,
      gym_id: row.gym_id,
      role: row.role as StaffRole,
      full_name: row.full_name,
      phone: row.phone,
      gym: rawGym as GymRecord,
    };
  });

  if (memberships.length === 0) {
    return {
      userId: user.id,
      memberships: [],
      activeMembership: null,
    };
  }

  const cookieStore = await cookies();
  const savedGymId = cookieStore.get(ACTIVE_GYM_COOKIE)?.value;

  const activeMembership =
    memberships.find((m) => m.gym_id === savedGymId) ?? memberships[0];

  return {
    userId: user.id,
    memberships,
    activeMembership,
  };
});
