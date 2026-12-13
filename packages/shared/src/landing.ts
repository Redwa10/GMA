export const RESERVED_GYM_SLUGS = new Set<string>([
  "admin",
  "api",
  "billing",
  "checkin",
  "dashboard",
  "exercises",
  "expiring",
  "favicon.ico",
  "icons",
  "import",
  "login",
  "m",
  "manifest.webmanifest",
  "members",
  "offline",
  "plans",
  "privacy",
  "robots.txt",
  "settings",
  "sitemap.xml",
  "staff",
  "studyhub-privacy",
  "studyhub-terms",
  "sw.js",
  "terms",
  "www",
]);

export function isReservedGymSlug(slug: string): boolean {
  return RESERVED_GYM_SLUGS.has(slug.trim().toLowerCase());
}

export interface GymAmenityPreset {
  key: string;
  en: string;
  am: string;
  icon: string;
}

/**
 * 10 curated gym amenity presets with bilingual English & Amharic labels.
 * Stored as canonical English labels in public.gyms.amenities so custom free-text amenities
 * interoperate seamlessly.
 */
export const GYM_AMENITY_PRESETS: readonly GymAmenityPreset[] = [
  {
    key: "Strength Zone",
    en: "Strength Zone",
    am: "የጥንካሬ ክፍል",
    icon: "fitness_center",
  },
  {
    key: "Cardio",
    en: "Cardio",
    am: "ካርዲዮ",
    icon: "directions_run",
  },
  {
    key: "Showers",
    en: "Showers",
    am: "ሻወር",
    icon: "shower",
  },
  {
    key: "Lockers",
    en: "Lockers",
    am: "ሎከሮች",
    icon: "lock",
  },
  {
    key: "Personal Coaching",
    en: "Personal Coaching",
    am: "የግል አሰልጣኝ",
    icon: "sports",
  },
  {
    key: "Group Classes",
    en: "Group Classes",
    am: "የቡድን ልምምድ",
    icon: "groups",
  },
  {
    key: "Steam / Sauna",
    en: "Steam / Sauna",
    am: "ስቲም እና ሳውና",
    icon: "hot_tub",
  },
  {
    key: "Ladies-Only Hours",
    en: "Ladies-Only Hours",
    am: "የሴቶች ብቻ ሰዓት",
    icon: "female",
  },
  {
    key: "Parking",
    en: "Parking",
    am: "የመኪና ማቆሚያ",
    icon: "local_parking",
  },
  {
    key: "Free Wi-Fi",
    en: "Free Wi-Fi",
    am: "ነጻ ዋይፋይ",
    icon: "wifi",
  },
] as const;

export function getAmenityLabel(
  rawAmenity: string,
  locale: "en" | "am",
): { label: string; icon: string } {
  const normalized = rawAmenity.trim().toLowerCase();
  const preset = GYM_AMENITY_PRESETS.find(
    (p) => p.key.toLowerCase() === normalized || p.en.toLowerCase() === normalized,
  );
  if (preset) {
    return { label: locale === "am" ? preset.am : preset.en, icon: preset.icon };
  }
  return { label: rawAmenity.trim(), icon: "check_circle" };
}

export function normalizeSocialHandle(
  input: string | null | undefined,
): string | null {
  if (!input) return null;
  const cleaned = input
    .trim()
    .replace(/^(https?:\/\/(www\.)?(t\.me|telegram\.me|tiktok\.com)\/)+/i, "")
    .replace(/^@+/, "")
    .replace(/\/+$/, "")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export interface GymOperatingHours {
  weekdays?: string | null;
  weekends?: string | null;
}

export interface PublicGymPlan {
  id: string;
  name: string;
  duration_days: number;
  price_birr: number;
}

export interface PublicGymLandingProfile {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  opening_hours: string | null;
  support_phone: string | null;
  theme_preset: string;
  primary_color: string;
  updated_at: string | null;
  tagline: string | null;
  description: string | null;
  address_text: string | null;
  google_maps_url: string | null;
  phone_public: string | null;
  telegram_handle: string | null;
  tiktok_handle: string | null;
  operating_hours: GymOperatingHours | null;
  amenities: string[];
  hero_image_url: string | null;
  plans: PublicGymPlan[];
}
