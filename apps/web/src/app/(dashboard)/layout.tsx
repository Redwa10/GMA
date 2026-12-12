import type { ReactNode } from "react";
import Link from "next/link";
import type { Viewport } from "next";
import { todayInGymTz } from "@gympass/shared";
import { getGymContext } from "@/lib/gym-context";
import { createClient } from "@/lib/supabase/server";
import {
  buildGymThemeStyle,
  DEFAULT_GYM_PRIMARY_COLOR,
  normalizeHexColor,
} from "@/lib/gym-theme";
import { AppShellClient } from "@/components/AppShellClient";
import { SignOutButton } from "@/components/SignOutButton";

export async function generateViewport(): Promise<Viewport> {
  try {
    const { activeMembership } = await getGymContext();
    if (activeMembership?.gym.apply_theme_to_dashboard) {
      return {
        themeColor: normalizeHexColor(activeMembership.gym.primary_color),
      };
    }
  } catch {
    // Fall back to default GymLink emerald
  }
  return { themeColor: DEFAULT_GYM_PRIMARY_COLOR };
}

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { userId, memberships, activeMembership } = await getGymContext();

  if (!activeMembership) {
    const supabase = await createClient();
    let isPlatformAdmin = false;
    const { data: rpcAdmin, error: rpcAdminError } = await supabase.rpc(
      "check_is_platform_admin",
    );
    if (!rpcAdminError && rpcAdmin === true) {
      isPlatformAdmin = true;
    } else {
      const { data: directAdmin } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (directAdmin?.user_id === userId) {
        isPlatformAdmin = true;
      }
    }

    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-container-lowest rounded-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-error-container text-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">
                block
              </span>
            </div>
            <div>
              <h1 className="text-[18px] font-bold text-on-surface">
                No Active Gym Access
              </h1>
              <p className="text-[12px] text-on-surface-variant">
                Staff account not linked or inactive
              </p>
            </div>
          </div>
          <p className="text-[14px] text-on-surface-variant">
            Your phone number does not currently have an active staff or owner
            assignment on any gym. Ask your gym owner to add your number or sign
            out.
          </p>
          {isPlatformAdmin ? (
            <Link
              href="/admin"
              className="w-full h-11 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[14px] flex items-center justify-center gap-2 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">
                admin_panel_settings
              </span>
              <span>Go to Platform Admin (/admin)</span>
            </Link>
          ) : null}
          <SignOutButton />
        </div>
      </div>
    );
  }

  const todayIso = todayInGymTz(
    activeMembership.gym.timezone || "Africa/Addis_Ababa",
  );
  const dashboardThemeStyle = activeMembership.gym.apply_theme_to_dashboard
    ? buildGymThemeStyle(activeMembership.gym.primary_color)
    : undefined;

  return (
    <div style={dashboardThemeStyle}>
      <link
        rel="manifest"
        href="/manifest.webmanifest"
        crossOrigin="use-credentials"
      />
      <AppShellClient
        memberships={memberships}
        activeMembership={activeMembership}
        todayIso={todayIso}
      >
        {children}
      </AppShellClient>
    </div>
  );
}
