import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GymPass — Gym Operations & Staff Portal",
    short_name: "GymPass",
    description:
      "Multi-tenant gym management, front-desk check-in, and billing portal.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fbf9f9",
    theme_color: "#006a63",
    icons: [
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
    ],
  };
}
