import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { getActivePwaGymBranding } from "@/lib/pwa-branding";

export const dynamic = "force-dynamic";

async function readFallbackIcon(size: 192 | 512): Promise<Buffer> {
  const iconPath = path.join(
    process.cwd(),
    "public",
    "icons",
    `icon-${size}.png`,
  );
  return fs.readFile(iconPath);
}

export async function GET(request: NextRequest) {
  const rawSize = request.nextUrl.searchParams.get("size");
  const size: 192 | 512 = rawSize === "512" ? 512 : 192;
  const gymId = request.nextUrl.searchParams.get("gym");

  try {
    const branding = await getActivePwaGymBranding(gymId);
    if (branding?.logoUrl) {
      const res = await fetch(branding.logoUrl, { cache: "no-store" });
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
            "Cache-Control": "no-store, max-age=0",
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
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
