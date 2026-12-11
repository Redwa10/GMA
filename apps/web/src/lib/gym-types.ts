export const ACTIVE_GYM_COOKIE = "gympass_active_gym_id";

export type StaffRole = "owner" | "staff";

export interface GymRecord {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  clock_style: "standard" | "ethiopian";
  expiring_threshold_days: number;
  duplicate_scan_window_mins: number;
  busy_threshold: number;
  opening_hours: string | null;
  support_phone: string | null;
  logo_url: string | null;
  theme_preset: string;
  primary_color: string;
  apply_theme_to_dashboard: boolean;
}

export interface StaffMembership {
  id: string;
  gym_id: string;
  role: StaffRole;
  full_name: string | null;
  phone: string;
  gym: GymRecord;
}
