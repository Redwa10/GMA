"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  toEthiopian,
  ETHIOPIAN_MONTH_NAMES_EN,
} from "@gympass/shared/calendar";
import { createClient } from "@/lib/supabase/client";
import { ACTIVE_GYM_COOKIE, type StaffMembership } from "@/lib/gym-types";

interface NavItem {
  label: string;
  href: string;
  icon: string;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Live Overview", href: "/", icon: "speed" },
  { label: "USB Scanner Station", href: "/checkin", icon: "qr_code_scanner" },
  { label: "Members Directory", href: "/members", icon: "badge" },
  { label: "Register Member", href: "/members/new", icon: "person_add" },
  { label: "Expiring Soon", href: "/expiring", icon: "schedule" },
  {
    label: "Plans & Pricing (ETB)",
    href: "/plans",
    icon: "loyalty",
    ownerOnly: true,
  },
  {
    label: "Billing & Revenue",
    href: "/billing",
    icon: "account_balance_wallet",
    ownerOnly: true,
  },
  {
    label: "Import Members",
    href: "/members/import",
    icon: "upload_file",
    ownerOnly: true,
  },
  {
    label: "Staff & Roles",
    href: "/staff",
    icon: "manage_accounts",
    ownerOnly: true,
  },
  {
    label: "Branch Settings",
    href: "/settings",
    icon: "tune",
    ownerOnly: true,
  },
];

interface AppShellClientProps {
  memberships: StaffMembership[];
  activeMembership: StaffMembership;
  todayIso: string;
  children: ReactNode;
}

export function AppShellClient({
  memberships,
  activeMembership,
  todayIso,
  children,
}: AppShellClientProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchingGym, setSwitchingGym] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.ownerOnly || activeMembership.role === "owner",
  );

  const ethDate = toEthiopian(todayIso);
  const ethMonthName =
    ETHIOPIAN_MONTH_NAMES_EN[ethDate.month - 1] ?? `Month ${ethDate.month}`;
  const formattedDateLabel = `${ethMonthName} ${ethDate.day}, ${ethDate.year} E.C. \u2022 ${todayIso}`;

  function handleGymChange(nextGymId: string) {
    setSwitchingGym(true);
    document.cookie = `${ACTIVE_GYM_COOKIE}=${encodeURIComponent(nextGymId)}; path=/; max-age=2592000; samesite=lax`;
    router.refresh();
    setTimeout(() => setSwitchingGym(false), 300);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    document.cookie = `${ACTIVE_GYM_COOKIE}=; path=/; max-age=0`;
    router.replace("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between select-none bg-surface-container-lowest">
      <div className="flex flex-col">
        {/* Brand Header */}
        <div className="p-6 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center shadow-md flex-shrink-0 overflow-hidden">
            {activeMembership.gym.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeMembership.gym.logo_url}
                alt={`${activeMembership.gym.name} logo`}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="material-symbols-outlined text-on-primary text-[22px]">
                fitness_center
              </span>
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[18px] font-extrabold text-on-surface tracking-tight truncate">
              {activeMembership.gym.name}
            </span>
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider truncate">
              GymLink Portal
            </span>
          </div>
        </div>

        {/* Active Gym Switcher */}
        <div className="px-4 mb-4">
          <div className="bg-surface-container-low rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="material-symbols-outlined text-primary text-[20px] flex-shrink-0">
                location_on
              </span>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider leading-none">
                  Active Gym
                </span>
                {memberships.length > 1 ? (
                  <select
                    aria-label="Switch active gym"
                    disabled={switchingGym}
                    value={activeMembership.gym_id}
                    onChange={(e) => handleGymChange(e.target.value)}
                    className="bg-transparent text-[14px] font-semibold text-on-surface truncate focus:outline-none cursor-pointer pt-0.5"
                  >
                    {memberships.map((m) => (
                      <option key={m.gym_id} value={m.gym_id}>
                        {m.gym.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-[14px] font-semibold text-on-surface truncate pt-0.5">
                    {activeMembership.gym.name}
                  </span>
                )}
              </div>
            </div>
            {memberships.length > 1 && (
              <span className="material-symbols-outlined text-outline text-[18px] flex-shrink-0">
                unfold_more
              </span>
            )}
          </div>
        </div>

        {/* Navigation Links */}
        <div className="px-4">
          <p className="px-2 mb-2 text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
            Operational Core
          </p>
          <nav className="flex flex-col gap-1">
            {visibleNav.map((item) => {
              const routeMatches =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              const isActive =
                pendingHref !== null ? pendingHref === item.href : routeMatches;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onPointerDown={() => setPendingHref(item.href)}
                  onClick={() => {
                    setPendingHref(item.href);
                    setMobileOpen(false);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-primary-container text-on-primary font-semibold text-[14px] shadow-sm transition-all active:scale-[0.98] touch-manipulation"
                      : "flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-on-surface-variant font-semibold text-[14px] hover:bg-surface-container-high hover:text-on-surface transition-all active:scale-[0.98] touch-manipulation"
                  }
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Sync Status Card */}
      <div className="p-4 bg-surface-container-low mx-4 mb-6 rounded-xl flex items-center justify-between shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#16a34a] animate-pulse" />
          <div className="flex flex-col">
            <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider leading-tight">
              Cloud Sync
            </span>
            <span className="text-[14px] font-semibold text-on-surface leading-tight">
              Connected
            </span>
          </div>
        </div>
        <span className="material-symbols-outlined text-outline text-[18px]">
          cloud_done
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block fixed left-0 top-0 h-screen w-72 shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-50">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-inverse-surface/40 backdrop-blur-xs"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="lg:pl-72">
        <header className="fixed top-0 left-0 lg:left-72 right-0 h-16 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-40 flex items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3 sm:gap-6 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl bg-surface-container-low flex items-center justify-center text-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">
                menu
              </span>
            </button>

            <div className="flex items-center gap-1.5 bg-surface-container px-2.5 py-1 rounded-full">
              <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
              <span className="text-[11px] text-on-surface-variant uppercase tracking-wider font-bold">
                Online
              </span>
            </div>

            <div className="hidden md:flex items-center gap-1.5 text-on-surface-variant">
              <span className="material-symbols-outlined text-[16px]">
                calendar_today
              </span>
              <span className="text-[12px] font-semibold">
                {formattedDateLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-on-primary text-[18px]">
                  person
                </span>
              </div>
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-[14px] font-semibold text-on-surface leading-tight">
                  {activeMembership.full_name || activeMembership.phone}
                </span>
                <span className="text-[11px] uppercase tracking-wider font-bold text-on-surface-variant leading-tight">
                  {activeMembership.role}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface text-[12px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">
                logout
              </span>
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="w-full pt-16 min-h-screen bg-surface">{children}</main>
      </div>
    </div>
  );
}
