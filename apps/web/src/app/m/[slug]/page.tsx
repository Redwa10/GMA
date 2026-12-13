import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import {
  calculateMembershipStatus,
  getEffectiveEndDate,
  todayInGymTz,
  type GymBusynessSnapshot,
  type MembershipInterval,
  type WeightLogEntry,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/server";
import { getCanonicalGymUrl } from "@/lib/site-url";
import {
  buildGymThemeStyle,
  normalizeHexColor,
  normalizeThemePreset,
} from "@/lib/gym-theme";
import { computeWeeklyStreak } from "@/lib/member-streak";
import {
  MemberOtpLoginClient,
  type PublicGymBranding,
} from "@/components/MemberOtpLoginClient";
import { MemberPhotoOnboardingClient } from "@/components/MemberPhotoOnboardingClient";
import { MemberHomeClient } from "@/components/MemberHomeClient";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";

interface PageProps {
  params: Promise<{ slug: string }>;
}

interface PublicGymWithMeta extends PublicGymBranding {
  theme_preset?: string | null;
  primary_color?: string | null;
  updated_at?: string | null;
}

export async function generateViewport({
  params,
}: PageProps): Promise<Viewport> {
  const { slug } = await params;
  const gym = await getPublicGym(slug);
  return {
    themeColor: normalizeHexColor(gym?.primary_color),
  };
}

const getPublicGym = cache(
  async (slug: string): Promise<PublicGymWithMeta | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_public_gym_landing", {
      p_slug: slug,
    });
    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }
    return data[0] as PublicGymWithMeta;
  },
);

const getAuthenticatedUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [gym, user] = await Promise.all([
    getPublicGym(slug),
    getAuthenticatedUser(),
  ]);

  if (!gym) {
    return {
      title: "Gym Not Found — GymLink",
      robots: { index: false, follow: false },
    };
  }

  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") || "https";
  const requestOrigin = host ? `${proto}://${host}` : null;
  const canonical = getCanonicalGymUrl(gym.slug, requestOrigin);

  const indexable = !user;
  const versionParam = gym.updated_at
    ? `&v=${encodeURIComponent(gym.updated_at)}`
    : "";
  const appleIconUrl = gym.logo_url
    ? `/api/pwa-icon?gym=${encodeURIComponent(gym.id)}&size=180${versionParam}`
    : "/api/pwa-icon?size=180";

  return {
    title: `${gym.name} — Member Portal | GymLink`,
    description: gym.opening_hours
      ? `Sign in to the ${gym.name} member portal on GymLink. Open: ${gym.opening_hours}.`
      : `Sign in to the ${gym.name} member portal on GymLink to view your membership and check-in pass.`,
    manifest: `/m/${encodeURIComponent(gym.slug)}/manifest.webmanifest`,
    icons: {
      apple: [{ url: appleIconUrl, sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: {
      capable: true,
      title: gym.name,
      statusBarStyle: "default",
    },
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
  const [gym, user] = await Promise.all([
    getPublicGym(slug),
    getAuthenticatedUser(),
  ]);

  if (!gym) {
    notFound();
  }

  if (!user) {
    return <MemberOtpLoginClient gymBranding={gym} />;
  }

  const supabase = await createClient();

  const [{ data: memberRow }, { count: totalGyms }, { data: gymSettings }] =
    await Promise.all([
      supabase
        .from("members")
        .select("id, full_name, member_code, phone, photo_path, weekly_goal")
        .eq("gym_id", gym.id)
        .eq("user_id", user.id)
        .is("anonymized_at", null)
        .maybeSingle(),
      supabase
        .from("members")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .is("anonymized_at", null),
      supabase
        .from("gyms")
        .select("timezone, clock_style, expiring_threshold_days")
        .eq("id", gym.id)
        .maybeSingle(),
    ]);

  if (!memberRow) {
    return (
      <main
        style={buildGymThemeStyle(gym.primary_color)}
        className="min-h-screen bg-[var(--gym-bg)] flex flex-col justify-center px-4 py-10"
      >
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
              className="h-11 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] font-bold text-[14px] flex items-center justify-center"
            >
              {(totalGyms ?? 0) > 0 ? "Go to Gym Switcher" : "Back"}
            </Link>
            <MemberSignOutButton />
          </div>
        </div>
      </main>
    );
  }

  // Enforce mandatory member-only profile photo before accessing Home & QR pass (ASSUMPTION A18)
  if (!memberRow.photo_path) {
    return (
      <MemberPhotoOnboardingClient
        gymId={gym.id}
        gymName={gym.name}
        gymLogoUrl={gym.logo_url}
        gymPrimaryColor={normalizeHexColor(gym.primary_color)}
        memberId={memberRow.id}
        memberName={memberRow.full_name}
        memberCode={memberRow.member_code}
      />
    );
  }

  const [
    { data: membershipRows },
    { data: checkInRows },
    signedPhoto,
    busynessResult,
    progressResult,
  ] = await Promise.all([
    supabase
      .from("memberships")
      .select("end_date, status, plan:plans(name)")
      .eq("gym_id", gym.id)
      .eq("member_id", memberRow.id)
      .order("end_date", { ascending: false }),
    supabase
      .from("check_ins")
      .select("id, checked_in_at, outcome, status_at_scan, override_reason")
      .eq("gym_id", gym.id)
      .eq("member_id", memberRow.id)
      .eq("status", "valid")
      .in("outcome", ["admitted", "override", "denied"])
      .order("checked_in_at", { ascending: false })
      .limit(365),
    supabase.storage
      .from("member-photos")
      .createSignedUrl(memberRow.photo_path, 3600),
    supabase.rpc("get_gym_busyness", { p_gym_id: gym.id }),
    supabase.rpc("get_member_progress", {
      p_member_id: memberRow.id,
      p_limit: 60,
    }),
  ]);

  const busyness: GymBusynessSnapshot | null =
    !busynessResult.error &&
    busynessResult.data &&
    typeof busynessResult.data === "object"
      ? (busynessResult.data as GymBusynessSnapshot)
      : null;

  const progressPayload =
    !progressResult.error &&
    progressResult.data &&
    typeof progressResult.data === "object"
      ? (progressResult.data as {
          height_cm?: number | null;
          logs?: Array<{
            id: string;
            weight_kg: number | string;
            height_cm: number | string | null;
            recorded_on: string;
            created_at?: string;
          }>;
        })
      : null;

  const initialHeightCm: number | null =
    progressPayload?.height_cm !== null &&
    progressPayload?.height_cm !== undefined
      ? Number(progressPayload.height_cm)
      : null;

  const initialWeightLogs: WeightLogEntry[] = Array.isArray(
    progressPayload?.logs,
  )
    ? progressPayload.logs.map((row) => ({
        id: row.id,
        weight_kg: Number(row.weight_kg),
        height_cm:
          row.height_cm !== null && row.height_cm !== undefined
            ? Number(row.height_cm)
            : null,
        recorded_on: row.recorded_on,
        created_at: row.created_at,
      }))
    : [];

  const timezone = gymSettings?.timezone || "Africa/Addis_Ababa";
  const todayIso = todayInGymTz(timezone);

  const normalizedMemberships = (membershipRows ?? []).map((row) => {
    const rawPlan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
    return {
      endDate: row.end_date as string,
      status: row.status as "valid" | "voided",
      planName: (rawPlan?.name as string | null) ?? null,
    };
  });

  const intervals: MembershipInterval[] = normalizedMemberships.map((m) => ({
    endDate: m.endDate,
    status: m.status,
  }));

  const effectiveEndDate = getEffectiveEndDate(intervals);
  const statusResult = calculateMembershipStatus({
    effectiveEndDate,
    today: todayIso,
    expiringThresholdDays: gymSettings?.expiring_threshold_days ?? 3,
  });

  const latestValid = normalizedMemberships.find((m) => m.status === "valid");
  const validVisitRows = (checkInRows ?? []).filter(
    (r) => r.outcome === "admitted" || r.outcome === "override",
  );
  const streak = computeWeeklyStreak({
    checkInTimestamps: validVisitRows.map((r) => r.checked_in_at as string),
    todayIso,
    timezone,
    weeklyGoal: memberRow.weekly_goal ?? 3,
  });

  return (
    <MemberHomeClient
      gym={{
        id: gym.id,
        name: gym.name,
        slug: gym.slug,
        logo_url: gym.logo_url,
        opening_hours: gym.opening_hours,
        support_phone: gym.support_phone,
        timezone,
        clock_style:
          gymSettings?.clock_style === "ethiopian" ? "ethiopian" : "standard",
        expiring_threshold_days: gymSettings?.expiring_threshold_days ?? 3,
        theme_preset: normalizeThemePreset(gym.theme_preset),
        primary_color: normalizeHexColor(gym.primary_color),
      }}
      member={{
        id: memberRow.id,
        full_name: memberRow.full_name,
        member_code: memberRow.member_code,
        phone: memberRow.phone,
        photo_path: memberRow.photo_path,
        photo_url: signedPhoto.data?.signedUrl ?? null,
        weekly_goal: memberRow.weekly_goal ?? 3,
      }}
      membership={{
        plan_name: latestValid?.planName ?? null,
        effective_end_date: effectiveEndDate,
        status: statusResult.status,
        days_left: statusResult.daysLeft,
        is_last_day: statusResult.isLastDay,
      }}
      streak={streak}
      busyness={busyness}
      initialHeightCm={initialHeightCm}
      initialWeightLogs={initialWeightLogs}
      checkIns={(checkInRows ?? []).map((r) => ({
        id: r.id as string,
        checked_in_at: r.checked_in_at as string,
        outcome: r.outcome as "admitted" | "override" | "denied",
        status_at_scan:
          (r.status_at_scan as "active" | "expiring" | "expired" | null) ??
          null,
        override_reason: (r.override_reason as string | null) ?? null,
      }))}
      todayIso={todayIso}
      totalGyms={totalGyms ?? 1}
    />
  );
}
