import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { extractGymSubdomain } from "@/lib/site-url";

interface MiddlewareCookieToSet {
  name: string;
  value: string;
  options?: CookieOptions;
}

const SUBDOMAIN_PASSTHROUGH_PREFIXES = [
  "/m",
  "/admin",
  "/api",
  "/_next",
  "/icons",
  "/manifest.webmanifest",
  "/privacy",
  "/terms",
  "/studyhub-privacy",
  "/studyhub-terms",
  "/sitemap.xml",
  "/robots.txt",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const subdomainSlug = extractGymSubdomain(request.headers.get("host"));

  let rewriteUrl: URL | null = null;
  if (
    subdomainSlug &&
    !SUBDOMAIN_PASSTHROUGH_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  ) {
    rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname =
      pathname === "/"
        ? `/m/${subdomainSlug}`
        : `/m/${subdomainSlug}${pathname}`;
  }

  const makeResponse = () =>
    rewriteUrl
      ? NextResponse.rewrite(rewriteUrl, {
          request: { headers: request.headers },
        })
      : NextResponse.next({
          request: { headers: request.headers },
        });

  let response = makeResponse();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: MiddlewareCookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = makeResponse();
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Refresh session cookie when expired; route-level guards handle redirects.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|privacy|terms|studyhub-privacy|studyhub-terms|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
