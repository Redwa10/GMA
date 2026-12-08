import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { getCanonicalGymUrl } from "@/lib/site-url";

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

    return data.map((row: { slug: string; updated_at?: string }) => ({
      url: getCanonicalGymUrl(row.slug),
      lastModified: row.updated_at ? new Date(row.updated_at) : new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  } catch {
    return [];
  }
}
