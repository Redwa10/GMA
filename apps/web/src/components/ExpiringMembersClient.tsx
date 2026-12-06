"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";

export interface ExpiringMemberRow {
  id: string;
  full_name: string;
  member_code: string;
  phone: string;
  plan_name: string | null;
  effective_end_date: string | null;
  status: "expiring" | "expired";
  days_left: number | null;
  is_last_day: boolean;
}

interface ExpiringMembersClientProps {
  gymName: string;
  expiringThresholdDays: number;
  rows: ExpiringMemberRow[];
}

type TabKey = "expiring" | "expired";

export function ExpiringMembersClient({
  gymName,
  expiringThresholdDays,
  rows,
}: ExpiringMembersClientProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("expiring");
  const [search, setSearch] = useState("");

  const expiringRows = useMemo(
    () =>
      rows
        .filter((r) => r.status === "expiring")
        .sort((a, b) => (a.days_left ?? 999) - (b.days_left ?? 999)),
    [rows],
  );

  const expiredRows = useMemo(
    () =>
      rows
        .filter((r) => r.status === "expired")
        .sort((a, b) => {
          if (a.days_left === null && b.days_left === null) {
            return a.full_name.localeCompare(b.full_name);
          }
          if (a.days_left === null) return 1;
          if (b.days_left === null) return -1;
          return b.days_left - a.days_left;
        }),
    [rows],
  );

  const filtered = useMemo(() => {
    const source = activeTab === "expiring" ? expiringRows : expiredRows;
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.member_code.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q),
    );
  }, [activeTab, expiringRows, expiredRows, search]);

  return (
    <div className="px-4 sm:px-6 py-6 flex flex-col gap-6 max-w-[1440px] mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
            {gymName} &bull; Front Desk Follow-Up
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-on-surface tracking-tight leading-tight">
            Expiring &amp; Expired Memberships
          </h1>
          <p className="text-[14px] text-on-surface-variant mt-1">
            Members within {expiringThresholdDays} day
            {expiringThresholdDays === 1 ? "" : "s"} of expiry or already expired.
            Renew at the front desk.
          </p>
        </div>

        <Link
          href="/members"
          className="h-11 px-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-on-surface hover:bg-surface-container-low transition-colors inline-flex items-center gap-2 text-[14px] font-semibold self-start md:self-auto"
        >
          <span className="material-symbols-outlined text-[18px]">badge</span>
          <span>All Members</span>
        </Link>
      </div>

      {/* Tabs + Search */}
      <div className="bg-surface-container-lowest rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("expiring")}
            className={`h-10 px-4 rounded-lg text-[13px] font-bold inline-flex items-center gap-2 transition-colors ${
              activeTab === "expiring"
                ? "bg-primary text-on-primary shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              schedule
            </span>
            <span>Expiring Soon</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                activeTab === "expiring"
                  ? "bg-white/20 text-white"
                  : "bg-[#fef3c7] text-[#b45309]"
              }`}
            >
              {expiringRows.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("expired")}
            className={`h-10 px-4 rounded-lg text-[13px] font-bold inline-flex items-center gap-2 transition-colors ${
              activeTab === "expired"
                ? "bg-primary text-on-primary shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              event_busy
            </span>
            <span>Expired</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                activeTab === "expired"
                  ? "bg-white/20 text-white"
                  : "bg-[#ffdad6] text-[#ba1a1a]"
              }`}
            >
              {expiredRows.length}
            </span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, phone, or M-code..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-[13px] text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      {/* Table / Empty state */}
      <div className="bg-surface-container-lowest rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-[36px] text-outline">
              {activeTab === "expiring" ? "verified" : "person_search"}
            </span>
            <p className="text-[15px] font-bold text-on-surface">
              {search.trim()
                ? "No matching members found"
                : activeTab === "expiring"
                  ? "No memberships expiring soon"
                  : "No expired memberships"}
            </p>
            <p className="text-[13px] text-on-surface-variant">
              {search.trim()
                ? "Try clearing the search filter."
                : activeTab === "expiring"
                  ? `Members within ${expiringThresholdDays} days of expiry will appear here.`
                  : "All members with past-due plans will appear here."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-[13px]">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-surface-container-low/50 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-primary-fixed text-on-primary-fixed font-bold text-[12px] flex items-center justify-center shrink-0">
                          {getInitials(row.full_name)}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/members/${row.id}`}
                            className="font-bold text-on-surface hover:text-primary transition-colors block truncate"
                          >
                            {row.full_name}
                          </Link>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {row.member_code}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-on-surface">
                      {row.phone}
                    </td>
                    <td className="py-3.5 px-4 text-on-surface">
                      {row.plan_name ?? "—"}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.effective_end_date ? (
                        <div>
                          <div className="font-semibold text-on-surface">
                            {formatEthiopianDate(row.effective_end_date)}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {row.effective_end_date}
                          </div>
                        </div>
                      ) : (
                        <span className="text-on-surface-variant">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {row.status === "expiring" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
                          {row.is_last_day
                            ? "Last day"
                            : `${row.days_left}d left`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ffdad6] text-[#ba1a1a] text-[11px] font-bold uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#ba1a1a]" />
                          {row.days_left === null
                            ? "No valid plan"
                            : `Expired ${Math.abs(row.days_left)}d ago`}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/members/${row.id}?renew=1`}
                          className="h-8 px-3 rounded-lg bg-primary text-on-primary hover:bg-primary/90 transition-colors inline-flex items-center gap-1.5 text-[12px] font-bold"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            autorenew
                          </span>
                          <span>Record renewal</span>
                        </Link>
                        <Link
                          href={`/members/${row.id}`}
                          className="h-8 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors inline-flex items-center text-[12px] font-semibold"
                        >
                          Dossier
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
