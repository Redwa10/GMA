const DEFAULT_VERCEL_SITE_URL = "https://gma-tau.vercel.app";

export function getConfiguredBaseDomain(): string | null {
  const raw = process.env.NEXT_PUBLIC_APP_BASE_DOMAIN?.trim().toLowerCase();
  if (!raw) return null;
  return raw.replace(/^\.+|\.+$/g, "") || null;
}

export function getDefaultSiteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const base = raw && raw.length > 0 ? raw : DEFAULT_VERCEL_SITE_URL;
  return base.replace(/\/+$/, "");
}

/**
 * Extracts `<slug>` from `<slug>.<NEXT_PUBLIC_APP_BASE_DOMAIN>` when a custom
 * base domain is configured. Ignores `localhost`, `127.0.0.1`, `*.vercel.app`,
 * and `www.<base-domain>`.
 */
export function extractGymSubdomain(hostHeader: string | null): string | null {
  const baseDomain = getConfiguredBaseDomain();
  if (!baseDomain || !hostHeader) return null;

  const host = hostHeader.split(":")[0]?.trim().toLowerCase() ?? "";
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".vercel.app") ||
    host === baseDomain ||
    host === `www.${baseDomain}`
  ) {
    return null;
  }

  const suffix = `.${baseDomain}`;
  if (!host.endsWith(suffix)) {
    return null;
  }

  const slug = host.slice(0, -suffix.length);
  if (!slug || slug.includes(".")) {
    return null;
  }
  return slug;
}

export function getCanonicalGymUrl(
  slug: string,
  requestOrigin?: string | null,
): string {
  const baseDomain = getConfiguredBaseDomain();
  if (baseDomain) {
    return `https://${slug}.${baseDomain}`;
  }
  const origin = (requestOrigin || getDefaultSiteOrigin()).replace(/\/+$/, "");
  return `${origin}/m/${slug}`;
}
