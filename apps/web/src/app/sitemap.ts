import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { getCanonicalGymUrl, getDefaultSiteOrigin } from "@/lib/site-url";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return [];
  }

  try {
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.rpc("list_public_gyms");
    if (error || !Array.isArray(data)) {
      return [];
    }

    const origin = getDefaultSiteOrigin();
    const entries: MetadataRoute.Sitemap = [];

    for (const row of data as Array<{ slug: string; updated_at?: string }>) {
      const lastModified = row.updated_at ? new Date(row.updated_at) : new Date();
      // Public gym landing page (/[slug])
      entries.push({
        url: `${origin}/${encodeURIComponent(row.slug)}`,
        lastModified,
        changeFrequency: "weekly",
        priority: 0.9,
      });
      // Member portal entry (/m/[slug] or subdomain)
      entries.push({
        url: getCanonicalGymUrl(row.slug),
        lastModified,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    return entries;
  } catch {
    return [];
  }
}
