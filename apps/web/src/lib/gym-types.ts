export const ACTIVE_GYM_COOKIE = "gympass_active_gym_id";

export type StaffRole = "owner" | "staff";

export interface GymRecord {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  clock_style: "standard" | "ethiopian";
  grace_days: number;
  logo_url: string | null;
}

export interface StaffMembership {
  id: string;
  gym_id: string;
  role: StaffRole;
  full_name: string | null;
  phone: string;
  gym: GymRecord;
}
