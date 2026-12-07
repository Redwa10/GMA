import type { MetadataRoute } from "next";
import { getActivePwaGymBranding } from "@/lib/pwa-branding";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const branding = await getActivePwaGymBranding();

  const appName = branding?.name ?? "GymLink";
  const shortName =
    branding?.name && branding.name.length > 18
      ? `${branding.name.slice(0, 17).trimEnd()}\u2026`
      : appName;

  const icons: MetadataRoute.Manifest["icons"] = branding?.logoUrl
    ? [
        {
          src: `/api/pwa-icon?size=192&gym=${encodeURIComponent(branding.gymId)}&v=${encodeURIComponent(branding.updatedAt)}`,
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: `/api/pwa-icon?size=512&gym=${encodeURIComponent(branding.gymId)}&v=${encodeURIComponent(branding.updatedAt)}`,
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ]
    : [
        {
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ];

  return {
    name: appName,
    short_name: shortName,
    description:
      "Multi-tenant gym management, front-desk check-in, and billing portal.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbf9f9",
    theme_color: "#006a63",
    icons,
  };
}
