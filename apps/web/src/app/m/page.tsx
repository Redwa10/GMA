import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { MemberOtpLoginClient } from "@/components/MemberOtpLoginClient";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";

export const metadata: Metadata = {
  title: "Member Portal — GymLink",
  robots: { index: false, follow: false },
};

interface MemberGymItem {
  memberId: string;
  memberCode: string;
  fullName: string;
  gymId: string;
  gymName: string;
  gymSlug: string;
  logoUrl: string | null;
  openingHours: string | null;
}

export default async function MemberEntryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return <MemberOtpLoginClient />;
  }

  const { data: rows, error } = await supabase
    .from("members")
    .select(
      `
      id,
      member_code,
      full_name,
      gym:gyms!inner (
        id,
        name,
        slug,
        logo_url,
        opening_hours
      )
    `,
    )
    .eq("user_id", user.id)
    .is("anonymized_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to load memberships: ${error.message}`);
  }

  const items: MemberGymItem[] = (rows ?? []).map((row) => {
    const rawGym = Array.isArray(row.gym) ? row.gym[0] : row.gym;
    return {
      memberId: row.id as string,
      memberCode: row.member_code as string,
      fullName: row.full_name as string,
      gymId: rawGym.id as string,
      gymName: rawGym.name as string,
      gymSlug: rawGym.slug as string,
      logoUrl: (rawGym.logo_url as string | null) ?? null,
      openingHours: (rawGym.opening_hours as string | null) ?? null,
    };
  });

  if (items.length === 1) {
    redirect(`/m/${items[0].gymSlug}`);
  }

  if (items.length === 0) {
    return (
      <main className="min-h-screen bg-[#f4fbf8] flex flex-col justify-center px-4 py-10">
        <div className="w-full max-w-md mx-auto bg-white rounded-2xl shadow-[0_1px_6px_rgba(15,23,42,0.08)] p-6 sm:p-8 flex flex-col gap-5 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#eff5f3] text-[#006a63] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[24px]">
              person_off
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[22px] font-extrabold text-[#161d1c]">
              No active membership found
            </h1>
            <p className="text-[14px] text-[#3c4947]">
              This phone number is not currently linked to an active gym
              membership. Ask your gym&apos;s front desk to register your phone
              number.
            </p>
          </div>
          <MemberSignOutButton className="h-11 rounded-xl bg-[#006a63] text-white font-bold text-[14px]" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4fbf8] px-4 py-10">
      <div className="w-full max-w-lg mx-auto flex flex-col gap-6">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63]">
              GymLink Member Portal
            </p>
            <h1 className="text-[26px] font-extrabold text-[#161d1c] tracking-tight">
              Choose your gym
            </h1>
          </div>
          <MemberSignOutButton />
        </header>

        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <Link
              key={item.memberId}
              href={`/m/${item.gymSlug}`}
              className="bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-4 flex items-center gap-4 hover:shadow-md transition-shadow"
            >
              {item.logoUrl ? (
                <img
                  src={item.logoUrl}
                  alt={item.gymName}
                  className="w-12 h-12 rounded-xl object-cover bg-[#eff5f3] shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#006a63] text-white flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">
                    fitness_center
                  </span>
                </div>
              )}

              <div className="flex-1 min-w-0">
                <h2 className="text-[17px] font-bold text-[#161d1c] truncate">
                  {item.gymName}
                </h2>
                <p className="text-[12px] text-[#3c4947] truncate">
                  {item.fullName} &bull;{" "}
                  <span className="font-mono">{item.memberCode}</span>
                </p>
                {item.openingHours ? (
                  <p className="text-[11px] text-[#6c7a77] truncate mt-0.5">
                    {item.openingHours}
                  </p>
                ) : null}
              </div>

              <span className="material-symbols-outlined text-[#6c7a77]">
                chevron_right
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
