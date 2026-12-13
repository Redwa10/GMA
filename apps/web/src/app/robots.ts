import type { MetadataRoute } from "next";
import { getDefaultSiteOrigin } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const siteOrigin = getDefaultSiteOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/m/", "/privacy", "/terms"],
        disallow: [
          "/api/",
          "/login",
          "/dashboard",
          "/checkin",
          "/members",
          "/expiring",
          "/plans",
          "/settings",
          "/staff",
          "/billing",
          "/import",
          "/admin",
          "/studyhub-privacy",
          "/studyhub-terms",
        ],
      },
    ],
    sitemap: `${siteOrigin}/sitemap.xml`,
  };
}
