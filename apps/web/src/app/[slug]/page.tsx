import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import {
  isReservedGymSlug,
  type GymOperatingHours,
  type PublicGymLandingProfile,
  type PublicGymPlan,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/server";
import { getDefaultSiteOrigin } from "@/lib/site-url";
import { normalizeHexColor, normalizeThemePreset } from "@/lib/gym-theme";
import { PublicGymLandingClient } from "@/components/PublicGymLandingClient";

interface PageProps {
  params: Promise<{ slug: string }>;
}

const getPublicGymProfile = cache(
  async (slug: string): Promise<PublicGymLandingProfile | null> => {
    const normalized = slug.trim().toLowerCase();
    if (!normalized || isReservedGymSlug(normalized)) {
      return null;
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_gym_landing", {
      p_slug: normalized,
    });
    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }

    const row = data[0] as Record<string, unknown>;
    const rawPlans = Array.isArray(row.plans) ? row.plans : [];
    const plans: PublicGymPlan[] = rawPlans.map((p) => {
      const item = p as Record<string, unknown>;
      return {
        id: String(item.id),
        name: String(item.name),
        duration_days: Number(item.duration_days ?? 30),
        price_birr: Number(item.price_birr ?? 0),
      };
    });

    const rawHours =
      row.operating_hours && typeof row.operating_hours === "object"
        ? (row.operating_hours as GymOperatingHours)
        : null;

    const rawAmenities = Array.isArray(row.amenities)
      ? row.amenities.filter((a): a is string => typeof a === "string")
      : [];

    return {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      logo_url: (row.logo_url as string | null) ?? null,
      opening_hours: (row.opening_hours as string | null) ?? null,
      support_phone: (row.support_phone as string | null) ?? null,
      theme_preset: normalizeThemePreset(row.theme_preset as string | null),
      primary_color: normalizeHexColor(row.primary_color as string | null),
      updated_at: (row.updated_at as string | null) ?? null,
      tagline: (row.tagline as string | null) ?? null,
      description: (row.description as string | null) ?? null,
      address_text: (row.address_text as string | null) ?? null,
      google_maps_url: (row.google_maps_url as string | null) ?? null,
      phone_public: (row.phone_public as string | null) ?? null,
      telegram_handle: (row.telegram_handle as string | null) ?? null,
      tiktok_handle: (row.tiktok_handle as string | null) ?? null,
      operating_hours: rawHours,
      amenities: rawAmenities,
      hero_image_url: (row.hero_image_url as string | null) ?? null,
      plans,
    };
  },
);

export async function generateViewport({
  params,
}: PageProps): Promise<Viewport> {
  const { slug } = await params;
  const gym = await getPublicGymProfile(slug);
  return {
    themeColor: normalizeHexColor(gym?.primary_color),
  };
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const gym = await getPublicGymProfile(slug);

  if (!gym) {
    return {
      title: "Gym Not Found — GymLink",
      robots: { index: false, follow: false },
    };
  }

  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  const origin = host ? `${proto}://${host}` : getDefaultSiteOrigin();
  const canonical = `${origin.replace(/\/+$/, "")}/${encodeURIComponent(gym.slug)}`;

  const title = gym.tagline
    ? `${gym.name} — ${gym.tagline}`
    : `${gym.name} — Membership & Digital Pass`;

  const description =
    gym.description ||
    (gym.address_text
      ? `${gym.name} in ${gym.address_text}. View membership packages, hours, and open your Digital QR Pass.`
      : `View membership packages, facilities, hours, and open your Digital QR Pass at ${gym.name}.`);

  const ogImage = gym.hero_image_url || gym.logo_url || undefined;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      siteName: gym.name,
      ...(ogImage ? { images: [{ url: ogImage, alt: gym.name }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
    robots: { index: true, follow: true },
  };
}

export default async function PublicGymLandingPage({ params }: PageProps) {
  const { slug } = await params;
  const gym = await getPublicGymProfile(slug);

  if (!gym) {
    notFound();
  }

  return <PublicGymLandingClient gym={gym} />;
}
