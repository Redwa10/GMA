import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { extractGymSubdomain } from "@/lib/site-url";
import { buildGymThemePalette } from "@/lib/gym-theme";

export const dynamic = "force-dynamic";

interface PublicGymRow {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  theme_preset?: string | null;
  primary_color?: string | null;
  updated_at: string | null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let gym: PublicGymRow | null = null;
  if (url && anonKey) {
    try {
      const supabase = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data } = await supabase.rpc("get_public_gym_landing", {
        p_slug: slug,
      });
      if (Array.isArray(data) && data.length > 0) {
        gym = data[0] as PublicGymRow;
      }
    } catch {
      // Fall back to default GymLink branding
    }
  }

  const subdomainSlug = extractGymSubdomain(request.headers.get("host"));
  const isSubdomain = subdomainSlug === slug.toLowerCase();

  const startUrl = isSubdomain ? "/" : `/m/${encodeURIComponent(slug)}`;
  const scope = isSubdomain ? "/" : `/m/${encodeURIComponent(slug)}`;
  const appName = gym?.name ?? "GymLink Member";
  const shortName = appName.slice(0, 12);
  const versionParam = gym?.updated_at
    ? `&v=${encodeURIComponent(gym.updated_at)}`
    : "";

  const icons = gym?.logo_url
    ? [
        {
          src: `/api/pwa-icon?gym=${encodeURIComponent(gym.id)}&size=192${versionParam}`,
          sizes: "192x192",
          type: "image/png",
          purpose: "any maskable",
        },
        {
          src: `/api/pwa-icon?gym=${encodeURIComponent(gym.id)}&size=512${versionParam}`,
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable",
        },
      ]
    : [
        {
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any maskable",
        },
        {
          src: "/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable",
        },
      ];

  const themePalette = buildGymThemePalette(gym?.primary_color);

  const manifest = {
    name: appName,
    short_name: shortName,
    description: `${appName} digital membership card and check-in pass.`,
    start_url: startUrl,
    scope,
    display: "standalone",
    background_color: themePalette.bg,
    theme_color: themePalette.primary,
    icons,
  };

  return new NextResponse(JSON.stringify(manifest), {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
