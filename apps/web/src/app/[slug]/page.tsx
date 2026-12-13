import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import {
  isReservedGymSlug,
  normalizeSocialHandle,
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
    ? `${gym.name} — ${gym.tagline} | Gym & Fitness in Adama`
    : `${gym.name} — Gym & Fitness in Adama | Membership & Digital Pass`;

  const description =
    gym.description ||
    (gym.address_text
      ? `${gym.name} in ${gym.address_text}, Adama, Ethiopia. View ETB membership plans, facilities, hours, and open your Digital QR Pass.`
      : `Train at ${gym.name} in Adama, Ethiopia. View ETB membership plans, facilities, hours, and open your Digital QR Pass.`);

  const ogImage = gym.hero_image_url || gym.logo_url || undefined;

  return {
    title,
    description,
    keywords: [
      gym.name,
      `${gym.name} Adama`,
      "Gym in Adama",
      "Fitness Club Adama Ethiopia",
      "Digital Gym Pass Ethiopia",
      "GymLink",
    ],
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

  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  const origin = host ? `${proto}://${host}` : getDefaultSiteOrigin();
  const pageUrl = `${origin.replace(/\/+$/, "")}/${encodeURIComponent(gym.slug)}`;

  const publicPhone = gym.phone_public || gym.support_phone;
  const telegram = normalizeSocialHandle(gym.telegram_handle);
  const tiktok = normalizeSocialHandle(gym.tiktok_handle);
  const sameAs: string[] = [];
  if (telegram) sameAs.push(`https://t.me/${telegram}`);
  if (tiktok) sameAs.push(`https://www.tiktok.com/@${tiktok}`);

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ExerciseGym",
    name: gym.name,
    description:
      gym.description ||
      gym.tagline ||
      `${gym.name} — Strength, fitness, and digital QR pass in Adama, Ethiopia.`,
    url: pageUrl,
    ...(gym.hero_image_url
      ? { image: gym.hero_image_url }
      : gym.logo_url
        ? { image: gym.logo_url }
        : {}),
    ...(gym.logo_url ? { logo: gym.logo_url } : {}),
    ...(publicPhone ? { telephone: publicPhone } : {}),
    address: {
      "@type": "PostalAddress",
      addressLocality: "Adama",
      addressCountry: "ET",
      ...(gym.address_text ? { streetAddress: gym.address_text } : {}),
    },
    ...(gym.google_maps_url ? { hasMap: gym.google_maps_url } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(gym.plans.length > 0
      ? {
          makesOffer: gym.plans.map((p) => ({
            "@type": "Offer",
            name: `${p.name} (${p.duration_days} days)`,
            price: Number(p.price_birr).toFixed(2),
            priceCurrency: "ETB",
            availability: "https://schema.org/InStock",
            url: pageUrl,
          })),
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <PublicGymLandingClient gym={gym} />
    </>
  );
}
