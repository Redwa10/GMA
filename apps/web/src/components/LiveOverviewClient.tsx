"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  formatTime,
  todayInGymTz,
  type MemberAccessStatus,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";

export interface LiveFeedRow {
  id: string;
  member_id: string;
  member_name: string;
  member_code: string;
  plan_name: string | null;
  checked_in_at: string;
  source: "scanner_app" | "usb_scanner" | "manual";
  outcome: "admitted" | "override" | "denied";
  status_at_scan: MemberAccessStatus;
  days_left_at_scan: number | null;
  status: "valid" | "voided";
}

export interface LiveMemberLookup {
  id: string;
  full_name: string;
  member_code: string;
  plan_name: string | null;
}

export interface TodayPaymentBreakdown {
  mobile_money: number;
  bank_transfer: number;
  cash: number;
  total: number;
}

interface LiveOverviewClientProps {
  gymId: string;
  gymName: string;
  timezone: string;
  clockStyle: "standard" | "ethiopian";
  todayIso: string;
  initialTodayCheckInsCount: number;
  activeCount: number;
  expiringCount: number;
  expiredCount: number;
  initialFeed: LiveFeedRow[];
  memberLookup: LiveMemberLookup[];
  todayPayments: TodayPaymentBreakdown;
}

type FeedFilter = "all" | "admitted" | "alerts" | "denied_override";

function formatSourceLabel(source: LiveFeedRow["source"]): string {
  if (source === "usb_scanner") return "USB Scanner";
  if (source === "scanner_app") return "Scanner App";
  return "Manual";
}

function getRowHighlightClass(row: LiveFeedRow): string {
  if (row.status === "voided") return "opacity-60";
  if (row.status_at_scan === "expired") return "bg-[#fef2f2]/60";
  if (row.status_at_scan === "expiring" || row.status_at_scan === "grace") {
    return "bg-[#fffbeb]/60";
  }
  return "";
}

function ScanDecisionBadge({ row }: { row: LiveFeedRow }) {
  if (row.status === "voided") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-bold uppercase">
        <span className="w-2 h-2 rounded-full bg-outline" />
        Voided
      </span>
    );
  }
  if (row.outcome === "denied") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fee2e2] text-[#b91c1c] text-[11px] font-bold uppercase">
        <span className="w-2 h-2 rounded-full bg-[#dc2626]" />
        Denied (Expired)
      </span>
    );
  }
  if (row.outcome === "override") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold uppercase">
        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
        Override Allowed
      </span>
    );
  }
  if (row.status_at_scan === "expiring") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold uppercase">
        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
        {row.days_left_at_scan === 0
          ? "Expiring (Last day)"
          : `Expiring (${row.days_left_at_scan ?? 0}d)`}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold uppercase">
      <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
      Admitted
    </span>
  );
}

export function LiveOverviewClient({
  gymId,
  gymName,
  timezone,
  clockStyle,
  todayIso,
  initialTodayCheckInsCount,
  activeCount,
  expiringCount,
  expiredCount,
  initialFeed,
  memberLookup,
  todayPayments,
}: LiveOverviewClientProps) {
  const router = useRouter();
  const [feed, setFeed] = useState<LiveFeedRow[]>(initialFeed);
  const [todayCheckIns, setTodayCheckIns] = useState(
    initialTodayCheckInsCount,
  );
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "error"
  >("connecting");

  useEffect(() => {
    setFeed(initialFeed);
    setTodayCheckIns(initialTodayCheckInsCount);
  }, [initialFeed, initialTodayCheckInsCount]);

  const memberMap = useMemo(() => {
    const map = new Map<string, LiveMemberLookup>();
    for (const m of memberLookup) {
      map.set(m.id, m);
    }
    return map;
  }, [memberLookup]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`check_ins_live:${gymId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "check_ins",
          filter: `gym_id=eq.${gymId}`,
        },
        async (payload) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as {
              id: string;
              member_id: string;
              checked_in_at: string;
              source: LiveFeedRow["source"];
              outcome: LiveFeedRow["outcome"];
              status_at_scan: MemberAccessStatus;
              days_left_at_scan: number | null;
              status: "valid" | "voided";
            };

            let info = memberMap.get(row.member_id);
            if (!info) {
              const { data: fetched } = await supabase
                .from("members")
                .select("id, full_name, member_code")
                .eq("id", row.member_id)
                .eq("gym_id", gymId)
                .maybeSingle();
              if (fetched) {
                info = {
                  id: fetched.id,
                  full_name: fetched.full_name,
                  member_code: fetched.member_code,
                  plan_name: null,
                };
              }
            }

            const newItem: LiveFeedRow = {
              id: row.id,
              member_id: row.member_id,
              member_name: info?.full_name ?? "Member",
              member_code: info?.member_code ?? "",
              plan_name: info?.plan_name ?? null,
              checked_in_at: row.checked_in_at,
              source: row.source,
              outcome: row.outcome,
              status_at_scan: row.status_at_scan,
              days_left_at_scan: row.days_left_at_scan,
              status: row.status,
            };

            setFeed((prev) => {
              if (prev.some((item) => item.id === newItem.id)) return prev;
              return [newItem, ...prev].slice(0, 30);
            });

            if (
              row.status === "valid" &&
              (row.outcome === "admitted" || row.outcome === "override") &&
              todayInGymTz(timezone, new Date(row.checked_in_at)) === todayIso
            ) {
              setTodayCheckIns((c) => c + 1);
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as {
              id: string;
              status: "valid" | "voided";
              outcome: LiveFeedRow["outcome"];
            };
            setFeed((prev) =>
              prev.map((item) =>
                item.id === updated.id
                  ? { ...item, status: updated.status, outcome: updated.outcome }
                  : item,
              ),
            );
            router.refresh();
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setRealtimeStatus("error");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [gymId, memberMap, router, timezone, todayIso]);

  const filteredFeed = useMemo(() => {
    if (filter === "admitted") {
      return feed.filter((r) => r.outcome === "admitted");
    }
    if (filter === "alerts") {
      return feed.filter((r) => r.status_at_scan !== "active");
    }
    if (filter === "denied_override") {
      return feed.filter(
        (r) => r.outcome === "denied" || r.outcome === "override",
      );
    }
    return feed;
  }, [feed, filter]);

  const totalMembers = activeCount + expiringCount + expiredCount;
  const mobilePct =
    todayPayments.total > 0
      ? Math.round((todayPayments.mobile_money / todayPayments.total) * 100)
      : 0;
  const bankPct =
    todayPayments.total > 0
      ? Math.round((todayPayments.bank_transfer / todayPayments.total) * 100)
      : 0;
  const cashPct =
    todayPayments.total > 0
      ? Math.max(0, 100 - mobilePct - bankPct)
      : 0;

  return (
    <div className="p-4 sm:p-6 flex flex-col gap-6 max-w-7xl mx-auto w-full">
      {/* Top Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-surface-container-lowest p-4 rounded-xl shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-primary-container flex items-center justify-center text-on-primary flex-shrink-0">
            <span className="material-symbols-outlined text-[28px]">
              monitoring
            </span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[20px] font-bold text-on-surface tracking-tight">
                Live Operations Overview
              </h1>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container-high text-primary text-[11px] font-bold uppercase tracking-wide">
                {gymName}
              </span>
            </div>
            <p className="text-[13px] text-on-surface-variant">
              Real-time check-in stream and membership counters for{" "}
              {formatEthiopianDate(todayIso)}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 px-3.5 py-2 bg-surface-container-low rounded-xl">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                realtimeStatus === "connected"
                  ? "bg-[#16a34a] animate-pulse"
                  : realtimeStatus === "connecting"
                    ? "bg-[#f59e0b]"
                    : "bg-error"
              }`}
            />
            <span className="text-[11px] text-on-surface font-bold uppercase tracking-wider">
              {realtimeStatus === "connected"
                ? "Realtime: Live"
                : realtimeStatus === "connecting"
                  ? "Realtime: Connecting"
                  : "Realtime: Reconnecting"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => router.refresh()}
            className="h-10 px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-[13px] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              refresh
            </span>
            <span>Refresh</span>
          </button>

          <Link
            href="/checkin"
            className="h-10 px-4 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[13px] flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">
              qr_code_scanner
            </span>
            <span>Open Scanner</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
              Today&apos;s Check-Ins
            </span>
            <span className="material-symbols-outlined text-primary text-[20px]">
              how_to_reg
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-[34px] font-extrabold text-on-surface leading-none">
              {todayCheckIns}
            </span>
            <span className="text-[13px] text-on-surface-variant">entries</span>
          </div>
          <span className="text-[11px] font-semibold text-[#16a34a]">
            Valid admitted &amp; overrides today
          </span>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
              Active Members
            </span>
            <span className="material-symbols-outlined text-[#16a34a] text-[20px]">
              verified_user
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-[34px] font-extrabold text-on-surface leading-none">
              {activeCount}
            </span>
            <span className="text-[13px] text-on-surface-variant">
              / {totalMembers}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            In good standing
          </span>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#b45309] font-bold uppercase tracking-wider">
              Expiring Soon
            </span>
            <span className="material-symbols-outlined text-[#f59e0b] text-[20px]">
              notification_important
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-[34px] font-extrabold text-on-surface leading-none">
              {expiringCount}
            </span>
            <span className="text-[13px] text-on-surface-variant">members</span>
          </div>
          <span className="text-[11px] font-semibold text-[#b45309]">
            Remind to renew at the front desk
          </span>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-error font-bold uppercase tracking-wider">
              Expired Members
            </span>
            <span className="material-symbols-outlined text-error text-[20px]">
              event_busy
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-[34px] font-extrabold text-on-surface leading-none">
              {expiredCount}
            </span>
            <span className="text-[13px] text-on-surface-variant">members</span>
          </div>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            No valid active pass
          </span>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Real-Time Check-In Feed (8 Cols) */}
        <div className="xl:col-span-8 flex flex-col bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-low">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
              <div>
                <h2 className="text-[18px] font-extrabold text-on-surface tracking-tight">
                  Real-Time Check-In Feed
                </h2>
                <span className="text-[11px] text-on-surface-variant">
                  Non-active scans are highlighted by status at scan
                </span>
              </div>
            </div>

            <div className="flex items-center bg-surface-container-lowest px-3 py-1.5 rounded-lg">
              <span className="text-[11px] text-on-surface-variant font-bold pr-2 uppercase">
                Filter:
              </span>
              <select
                aria-label="Filter check-in feed"
                value={filter}
                onChange={(e) => setFilter(e.target.value as FeedFilter)}
                className="bg-transparent text-[12px] font-bold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="all">All Scans ({feed.length})</option>
                <option value="admitted">Admitted Only</option>
                <option value="alerts">Non-Active Alerts</option>
                <option value="denied_override">Denied &amp; Override</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  <th className="py-3 px-4">Time &amp; Source</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-[13px]">
                {filteredFeed.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-10 px-4 text-center text-on-surface-variant"
                    >
                      No check-in events match this filter yet.
                    </td>
                  </tr>
                ) : (
                  filteredFeed.map((row) => {
                    const localDate = todayInGymTz(
                      timezone,
                      new Date(row.checked_in_at),
                    );
                    const localTime = formatTime(
                      row.checked_in_at,
                      clockStyle,
                      { timezone },
                    );
                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-surface-container-low/80 transition-colors ${getRowHighlightClass(row)}`}
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span
                              className={`font-bold font-mono ${
                                row.status_at_scan === "expired"
                                  ? "text-error"
                                  : row.status_at_scan === "expiring"
                                    ? "text-[#b45309]"
                                    : "text-on-surface"
                              }`}
                            >
                              {localTime}
                            </span>
                            <span className="text-[11px] text-on-surface-variant">
                              {formatEthiopianDate(localDate)} &bull;{" "}
                              {formatSourceLabel(row.source)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <Link
                            href={`/members/${row.member_id}`}
                            className="flex items-center gap-2.5 group"
                          >
                            <div className="w-9 h-9 rounded-full bg-surface-container-high text-primary font-bold text-[12px] flex items-center justify-center flex-shrink-0">
                              {getInitials(row.member_name)}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="font-bold text-on-surface group-hover:text-primary truncate">
                                {row.member_name}
                              </span>
                              <span className="text-[11px] text-on-surface-variant font-mono">
                                {row.member_code}
                              </span>
                            </div>
                          </Link>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-semibold text-on-surface">
                            {row.plan_name ?? "—"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <ScanDecisionBadge row={row} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Recorded Payments & Quick Links (4 Cols) */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {/* Today's Recorded Payments */}
          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-extrabold text-on-surface">
                Recorded Payments Today
              </h2>
              <span className="text-[12px] font-bold text-primary">
                {todayPayments.total.toLocaleString("en-US", {
                  maximumFractionDigits: 2,
                })}{" "}
                ETB
              </span>
            </div>

            <div className="w-full h-3 rounded-full bg-surface-container flex overflow-hidden">
              {todayPayments.total > 0 && (
                <>
                  <div
                    className="bg-primary h-full"
                    style={{ width: `${mobilePct}%` }}
                  />
                  <div
                    className="bg-primary-container h-full"
                    style={{ width: `${bankPct}%` }}
                  />
                  <div
                    className="bg-secondary-container h-full"
                    style={{ width: `${cashPct}%` }}
                  />
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-primary" />
                  <span className="text-[13px] font-semibold text-on-surface">
                    Mobile Money
                  </span>
                </div>
                <span className="text-[13px] font-bold text-on-surface">
                  {todayPayments.mobile_money.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  ETB
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-primary-container" />
                  <span className="text-[13px] font-semibold text-on-surface">
                    Bank Transfer
                  </span>
                </div>
                <span className="text-[13px] font-bold text-on-surface">
                  {todayPayments.bank_transfer.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  ETB
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded bg-secondary-container" />
                  <span className="text-[13px] font-semibold text-on-surface">
                    Cash
                  </span>
                </div>
                <span className="text-[13px] font-bold text-on-surface">
                  {todayPayments.cash.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  ETB
                </span>
              </div>
            </div>
          </div>

          {/* Quick Desk Operations */}
          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-extrabold text-on-surface">
                Quick Desk Operations
              </h2>
              <span className="material-symbols-outlined text-outline text-[20px]">
                bolt
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
              <Link
                href="/checkin"
                className="flex items-center gap-3 p-3.5 rounded-xl bg-primary-container text-on-primary hover:bg-primary transition-colors shadow-xs"
              >
                <span className="material-symbols-outlined text-[24px]">
                  qr_code_scanner
                </span>
                <div className="flex flex-col">
                  <span className="font-bold text-[14px]">
                    USB Scanner Station
                  </span>
                  <span className="text-[11px] opacity-90">
                    Scan QR codes or manual check-in
                  </span>
                </div>
              </Link>

              <Link
                href="/members/new"
                className="flex items-center gap-3 p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[24px] text-primary">
                  person_add
                </span>
                <div className="flex flex-col">
                  <span className="font-bold text-[14px]">
                    Register New Member
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Record payment and print QR card
                  </span>
                </div>
              </Link>

              <Link
                href="/members"
                className="flex items-center gap-3 p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[24px] text-primary">
                  badge
                </span>
                <div className="flex flex-col">
                  <span className="font-bold text-[14px]">
                    Members Directory
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Search by name, phone, or code
                  </span>
                </div>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
