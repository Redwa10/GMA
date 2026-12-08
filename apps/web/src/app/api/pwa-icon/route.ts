import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { getActivePwaGymBranding } from "@/lib/pwa-branding";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readFallbackIcon(size: 180 | 192 | 512): Promise<Buffer> {
  const sourceSize = size === 512 ? 512 : 192;
  const iconPath = path.join(
    process.cwd(),
    "public",
    "icons",
    `icon-${sourceSize}.png`,
  );
  const raw = await fs.readFile(iconPath);
  if (size === 180) {
    return sharp(raw).resize(180, 180, { fit: "cover" }).png().toBuffer();
  }
  return raw;
}

async function resolvePublicLogoUrlByGymId(
  gymId: string,
): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const supabase = createSupabaseClient(url, anonKey);
  const { data, error } = await supabase.rpc("get_gym_branding_by_id", {
    p_gym_id: gymId,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return null;
  }

  return (data[0] as { logo_url?: string | null }).logo_url ?? null;
}

export async function GET(request: NextRequest) {
  const rawSize = request.nextUrl.searchParams.get("size");
  const size: 180 | 192 | 512 =
    rawSize === "512" ? 512 : rawSize === "180" ? 180 : 192;
  const gymId = request.nextUrl.searchParams.get("gym");

  try {
    let logoUrl: string | null = null;

    if (gymId && UUID_REGEX.test(gymId)) {
      logoUrl = await resolvePublicLogoUrlByGymId(gymId);
    }
    if (!logoUrl) {
      const branding = await getActivePwaGymBranding(gymId);
      logoUrl = branding?.logoUrl ?? null;
    }

    if (logoUrl) {
      const res = await fetch(logoUrl, { cache: "no-store" });
      if (res.ok) {
        const inputBuffer = Buffer.from(await res.arrayBuffer());
        const pngBuffer = await sharp(inputBuffer)
          .resize(size, size, { fit: "cover", position: "center" })
          .png()
          .toBuffer();

        return new NextResponse(new Uint8Array(pngBuffer), {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
  } catch {
    // Fall back to static default icon
  }

  const fallback = await readFallbackIcon(size);
  return new NextResponse(new Uint8Array(fallback), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
