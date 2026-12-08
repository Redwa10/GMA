import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getCanonicalGymUrl } from "@/lib/site-url";
import {
  MemberOtpLoginClient,
  type PublicGymBranding,
} from "@/components/MemberOtpLoginClient";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function getPublicGym(slug: string): Promise<PublicGymBranding | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_gym_landing", {
    p_slug: slug,
  });
  if (error || !Array.isArray(data) || data.length === 0) {
    return null;
  }
  return data[0] as PublicGymBranding;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const gym = await getPublicGym(slug);

  if (!gym) {
    return {
      title: "Gym Not Found — GymLink",
      robots: { index: false, follow: false },
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  const requestOrigin = host ? `${proto}://${host}` : null;
  const canonical = getCanonicalGymUrl(gym.slug, requestOrigin);

  // Keep public unauthenticated gym landing pages indexable for search,
  // and keep authenticated member/account views non-indexable.
  const indexable = !user;

  return {
    title: `${gym.name} — Member Portal | GymLink`,
    description: gym.opening_hours
      ? `Sign in to the ${gym.name} member portal on GymLink. Open: ${gym.opening_hours}.`
      : `Sign in to the ${gym.name} member portal on GymLink to view your membership and check-in pass.`,
    alternates: {
      canonical,
    },
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

export default async function MemberGymPage({ params }: PageProps) {
  const { slug } = await params;
  const gym = await getPublicGym(slug);

  if (!gym) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return <MemberOtpLoginClient gymBranding={gym} />;
  }

  const [{ data: memberRow }, { count: totalGyms }] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, member_code, phone, photo_path")
      .eq("gym_id", gym.id)
      .eq("user_id", user.id)
      .is("anonymized_at", null)
      .maybeSingle(),
    supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("anonymized_at", null),
  ]);

  if (!memberRow) {
    return (
      <main className="min-h-screen bg-[#f4fbf8] flex flex-col justify-center px-4 py-10">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl shadow-[0_1px_6px_rgba(15,23,42,0.08)] p-6 sm:p-8 flex flex-col gap-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#ffdad6] text-[#93000a] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[24px]">
              badge
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[20px] font-extrabold text-[#161d1c]">
              You are not a registered member of {gym.name}
            </h1>
            <p className="text-[14px] text-[#3c4947]">
              {(totalGyms ?? 0) > 0
                ? "Switch to one of your registered gyms or sign out."
                : "Ask the gym's front desk to register your phone number."}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <Link
              href="/m"
              className="h-11 rounded-xl bg-[#006a63] text-white font-bold text-[14px] flex items-center justify-center"
            >
              {(totalGyms ?? 0) > 0 ? "Go to Gym Switcher" : "Back"}
            </Link>
            <MemberSignOutButton />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4fbf8] px-4 py-8">
      <div className="w-full max-w-lg mx-auto flex flex-col gap-6">
        <header className="bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {gym.logo_url ? (
              <img
                src={gym.logo_url}
                alt={gym.name}
                className="w-11 h-11 rounded-xl object-cover bg-[#eff5f3] shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#006a63] text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  fitness_center
                </span>
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63]">
                GymLink Member
              </p>
              <h1 className="text-[18px] font-extrabold text-[#161d1c] truncate">
                {gym.name}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(totalGyms ?? 0) > 1 ? (
              <Link
                href="/m"
                className="h-10 px-3 rounded-xl bg-[#eff5f3] hover:bg-[#e3eae7] text-[#006a63] text-[12px] font-bold inline-flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">
                  swap_horiz
                </span>
                <span>Switch</span>
              </Link>
            ) : null}
            <MemberSignOutButton />
          </div>
        </header>

        <section className="bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-6 flex flex-col gap-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
            Signed In Member
          </p>
          <h2 className="text-[22px] font-extrabold text-[#161d1c]">
            {memberRow.full_name}
          </h2>
          <p className="text-[14px] font-mono text-[#3c4947]">
            {memberRow.member_code} &bull; {memberRow.phone}
          </p>
          {gym.opening_hours ? (
            <p className="text-[13px] text-[#3c4947]">
              Hours: {gym.opening_hours}
            </p>
          ) : null}
          <div className="rounded-xl bg-[#eff5f3] p-4 text-[13px] text-[#3c4947] mt-1">
            Your membership card, QR pass, and mandatory profile photo setup
            will appear here in the next update (F18–F19).
          </div>
        </section>
      </div>
    </main>
  );
}
