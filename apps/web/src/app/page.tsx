import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import DashboardLayout from "@/app/(dashboard)/layout";
import { DashboardHomeServer } from "@/components/DashboardHomeServer";

export const metadata: Metadata = {
  title: "GymLink — Digital QR Passes & Free Websites for Ethiopian Gyms",
  description:
    "Discover modern gyms across Ethiopia with instant Digital QR Passes, offline 3D workout guides, and transparent ETB membership packages powered by GymLink.",
  robots: { index: true, follow: true },
};

function formatSlugAsTitle(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default async function RootHomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed-in owners, staff, and platform admins keep their exact Dashboard experience at /
  if (user) {
    return (
      <DashboardLayout>
        <DashboardHomeServer />
      </DashboardLayout>
    );
  }

  // Public visitors & Googlebot see the crawlable GymLink directory with links to every active /{slug}
  const { data: publicGyms } = await supabase.rpc("list_public_gyms");
  const gyms = Array.isArray(publicGyms)
    ? (publicGyms as Array<{ slug: string; updated_at?: string }>)
    : [];

  return (
    <div className="min-h-screen bg-[#090B0E] text-white flex flex-col">
      <header className="sticky top-0 z-40 bg-[#090B0E]/85 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#006a63] text-white flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                fitness_center
              </span>
            </div>
            <span className="text-[16px] font-black uppercase tracking-wider">
              GymLink
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/m"
              prefetch={true}
              className="h-9 px-3.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[12px] font-bold inline-flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">
                qr_code_2
              </span>
              <span>Member Pass</span>
            </Link>
            <Link
              href="/login"
              prefetch={true}
              className="h-9 px-3.5 rounded-lg bg-[#006a63] hover:bg-[#09b4a8] text-white text-[12px] font-extrabold inline-flex items-center gap-1.5"
            >
              <span>Owner / Staff Sign-In</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-14 sm:py-20 flex flex-col gap-16">
        <section className="flex flex-col gap-5 max-w-3xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/15 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#50dbce] w-fit">
            ADAMA &amp; ETHIOPIA · DIGITAL GYM PLATFORM
          </span>
          <h1 className="text-[36px] sm:text-[56px] font-black uppercase tracking-tight leading-[0.98]">
            DIGITAL QR PASSES &amp; FREE WEBSITES FOR GYMS
          </h1>
          <p className="text-[15px] sm:text-[17px] text-white/70 leading-relaxed">
            Instant front-desk QR check-ins, offline-ready member passes,
            bilingual English &amp; Amharic workout guides, and transparent
            Ethiopian Birr membership management.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/login"
              prefetch={true}
              className="min-h-[48px] px-6 rounded-xl bg-[#006a63] hover:bg-[#09b4a8] text-white font-black text-[13px] uppercase tracking-wider inline-flex items-center gap-2"
            >
              <span>Owner &amp; Staff Portal →</span>
            </Link>
            <Link
              href="/m"
              prefetch={true}
              className="min-h-[48px] px-6 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white font-extrabold text-[13px] uppercase tracking-wider inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">
                qr_code_2
              </span>
              <span>Open Member Pass</span>
            </Link>
          </div>
        </section>

        {/* Crawlable Active Gyms Directory for Googlebot & Visitors */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em] text-[#50dbce]">
              {"// PARTNER GYMS"}
            </span>
            <h2 className="text-[24px] sm:text-[32px] font-black uppercase tracking-tight">
              ACTIVE GYMS ON GYMLINK
            </h2>
          </div>

          {gyms.length === 0 ? (
            <p className="text-[14px] text-white/60">
              Partner gym pages will appear here automatically once active.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {gyms.map((g) => (
                <Link
                  key={g.slug}
                  href={`/${encodeURIComponent(g.slug)}`}
                  prefetch={true}
                  className="rounded-2xl bg-[#11141A] border border-white/10 hover:border-[#006a63] p-5 flex items-center justify-between gap-3 transition-all active:scale-[0.98] touch-manipulation group"
                >
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-extrabold uppercase tracking-tight text-white group-hover:text-[#50dbce] truncate">
                      {formatSlugAsTitle(g.slug)}
                    </h3>
                    <p className="text-[12px] font-mono text-white/50 truncate mt-0.5">
                      /{g.slug}
                    </p>
                  </div>
                  <span className="material-symbols-outlined text-[20px] text-white/40 group-hover:text-[#50dbce] shrink-0">
                    arrow_forward
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-white/10 py-6 px-4 sm:px-6 text-[12px] text-white/50">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© {new Date().getFullYear()} GymLink · Ethiopia</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-white">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
