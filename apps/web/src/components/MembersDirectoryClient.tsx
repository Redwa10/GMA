"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatTime, type MemberAccessStatus } from "@gympass/shared";
import {
  formatEthiopianDate,
  getInitials,
} from "@/lib/ethiopian-format";

export interface DirectoryMemberRow {
  id: string;
  full_name: string;
  member_code: string;
  phone: string;
  photo_url: string | null;
  latest_plan_id: string | null;
  latest_plan_name: string | null;
  effective_end_date: string | null;
  status: MemberAccessStatus;
  days_left: number | null;
  is_last_day: boolean;
  valid_visits: number;
  last_check_in_at: string | null;
}

export interface DirectoryPlanFilter {
  id: string;
  name: string;
}

interface MembersDirectoryClientProps {
  gymName: string;
  timezone: string;
  clockStyle: "standard" | "ethiopian";
  graceDays: number;
  expiringThresholdDays: number;
  isOwner?: boolean;
  members: DirectoryMemberRow[];
  plans: DirectoryPlanFilter[];
}

type StatusFilter = "all" | MemberAccessStatus;

const PAGE_SIZE = 20;

function StatusBadge({
  status,
  daysLeft,
  isLastDay,
}: {
  status: MemberAccessStatus;
  daysLeft: number | null;
  isLastDay: boolean;
}) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] uppercase tracking-wider font-bold">
        <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
        Active{daysLeft !== null ? ` (${daysLeft}d)` : ""}
      </span>
    );
  }
  if (status === "expiring") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] uppercase tracking-wider font-bold">
        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
        {isLastDay ? "Last day" : `Expiring (${daysLeft}d)`}
      </span>
    );
  }
  if (status === "grace") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ffedd5] text-[#c2410c] text-[11px] uppercase tracking-wider font-bold">
        <span className="w-2 h-2 rounded-full bg-[#ea580c]" />
        Grace ({Math.abs(daysLeft ?? 0)}d past)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-on-error-container text-[11px] uppercase tracking-wider font-bold">
      <span className="w-2 h-2 rounded-full bg-error" />
      Expired
    </span>
  );
}

export function MembersDirectoryClient({
  gymName,
  timezone,
  clockStyle,
  graceDays,
  expiringThresholdDays,
  isOwner = false,
  members,
  plans,
}: MembersDirectoryClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && search) {
        setSearch("");
        setPage(1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [search]);

  const counts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let grace = 0;
    let expired = 0;
    for (const m of members) {
      if (m.status === "active") active++;
      else if (m.status === "expiring") expiring++;
      else if (m.status === "grace") grace++;
      else expired++;
    }
    return { active, expiring, grace, expired };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");

    return members.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) {
        return false;
      }
      if (planFilter !== "all" && m.latest_plan_id !== planFilter) {
        return false;
      }
      if (!q) return true;

      if (m.full_name.toLowerCase().includes(q)) return true;
      if (m.member_code.toLowerCase().includes(q)) return true;
      if (m.phone.toLowerCase().includes(q)) return true;
      if (qDigits && m.phone.replace(/\D/g, "").includes(qDigits)) return true;
      return false;
    });
  }, [members, search, statusFilter, planFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredMembers.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  function resetFilters() {
    setSearch("");
    setStatusFilter("all");
    setPlanFilter("all");
    setPage(1);
  }

  return (
    <div className="flex flex-col w-full">
      {/* Top Command Ribbon & Summary Strip */}
      <section className="p-4 sm:p-6 bg-surface-container-lowest shadow-sm flex flex-col gap-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-primary-container/10 flex items-center justify-center flex-shrink-0">
              <span className="material-symbols-outlined text-primary text-[28px]">
                badge
              </span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[24px] sm:text-[28px] font-extrabold text-on-surface tracking-tight">
                  Members Directory
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  {members.length} Total Members
                </span>
              </div>
              <p className="text-[14px] text-on-surface-variant">
                Search by name, Ethiopian phone (+251), or member code for{" "}
                {gymName}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
            {isOwner ? (
              <Link
                href="/members/import"
                className="h-12 px-4 bg-surface-container-low hover:bg-surface-container-high text-on-surface rounded-xl font-semibold text-[14px] flex items-center justify-center gap-2 transition-all"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">
                  upload_file
                </span>
                <span>Import CSV</span>
              </Link>
            ) : null}
            <Link
              href="/members/new"
              className="h-12 px-5 bg-primary-container hover:bg-primary text-on-primary rounded-xl font-semibold text-[14px] flex items-center justify-center gap-2 shadow-md transition-all"
            >
              <span className="material-symbols-outlined text-[20px]">
                person_add
              </span>
              <span>+ Register New Member</span>
            </Link>
          </div>
        </div>

        {/* Live Metric Strip */}
        <div
          className={`grid grid-cols-2 ${
            graceDays > 0 ? "md:grid-cols-4" : "md:grid-cols-3"
          } gap-4`}
        >
          <div className="bg-surface-container-low rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-on-surface-variant uppercase tracking-wider font-bold">
                Active
              </span>
              <p className="text-[20px] font-extrabold text-on-surface">
                {counts.active}{" "}
                <span className="text-[13px] text-on-surface-variant font-normal">
                  / {members.length}
                </span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#dcfce7] text-[#15803d] flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                how_to_reg
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-[#b45309] uppercase tracking-wider font-bold">
                Expiring (&le;{expiringThresholdDays}d)
              </span>
              <p className="text-[20px] font-extrabold text-on-surface">
                {counts.expiring}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#fef3c7] text-[#b45309] flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                hourglass_top
              </span>
            </div>
          </div>

          {graceDays > 0 && (
            <div className="bg-surface-container-low rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-[#c2410c] uppercase tracking-wider font-bold">
                  In Grace ({graceDays}d)
                </span>
                <p className="text-[20px] font-extrabold text-on-surface">
                  {counts.grace}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[#ffedd5] text-[#c2410c] flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]">
                  schedule
                </span>
              </div>
            </div>
          )}

          <div className="bg-surface-container-low rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-error uppercase tracking-wider font-bold">
                Expired
              </span>
              <p className="text-[20px] font-extrabold text-on-surface">
                {counts.expired}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-error-container text-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                do_not_disturb_on
              </span>
            </div>
          </div>
        </div>

        {/* Search & Plan Filter */}
        <div className="flex flex-col lg:flex-row items-stretch gap-3">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline text-[22px]">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by member name, phone (+251...), or code (M-XXXXXXX)..."
              className="w-full h-12 pl-12 pr-24 rounded-xl bg-surface-container-low text-on-surface placeholder:text-outline text-[14px] border border-outline-variant/40 focus:bg-surface-container-lowest focus:border-primary focus:outline-none transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 rounded bg-surface-container text-on-surface-variant text-[11px] font-bold uppercase cursor-pointer"
              >
                ESC Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by plan"
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              className="h-12 px-4 rounded-xl bg-surface-container-low text-on-surface text-[14px] font-semibold border border-outline-variant/40 focus:outline-none focus:border-primary cursor-pointer"
            >
              <option value="all">All Plans</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            {(search || statusFilter !== "all" || planFilter !== "all") && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-12 px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  filter_alt_off
                </span>
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              statusFilter === "all"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
            }`}
          >
            <span>All Members</span>
            <span className="px-2 py-0.5 rounded-full bg-black/10 text-[11px] font-bold">
              {members.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter("active");
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              statusFilter === "active"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
            <span>Active</span>
            <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface text-[11px] font-bold">
              {counts.active}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter("expiring");
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              statusFilter === "expiring"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
            <span>Expiring</span>
            <span className="px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold">
              {counts.expiring}
            </span>
          </button>

          {graceDays > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("grace");
                setPage(1);
              }}
              className={`px-4 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
                statusFilter === "grace"
                  ? "bg-primary-container text-on-primary shadow-sm"
                  : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-[#ea580c]" />
              <span>Grace</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ffedd5] text-[#c2410c] text-[11px] font-bold">
                {counts.grace}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setStatusFilter("expired");
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              statusFilter === "expired"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-error" />
            <span>Expired</span>
            <span className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container text-[11px] font-bold">
              {counts.expired}
            </span>
          </button>
        </div>
      </section>

      {/* Members Table */}
      <section className="p-4 sm:p-6">
        <div className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  <th className="py-3.5 px-4 min-w-[220px]">Member &amp; Code</th>
                  <th className="py-3.5 px-4 min-w-[140px]">Phone</th>
                  <th className="py-3.5 px-4 min-w-[150px]">Plan</th>
                  <th className="py-3.5 px-4 min-w-[190px]">
                    Expiry (E.C. / G.C.)
                  </th>
                  <th className="py-3.5 px-4 min-w-[140px]">Status</th>
                  <th className="py-3.5 px-4 min-w-[140px]">Visits</th>
                  <th className="py-3.5 px-4 text-right min-w-[110px]">
                    Profile
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-[14px]">
                {pageRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 px-4 text-center text-on-surface-variant"
                    >
                      No members match your current filters.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => router.push(`/members/${m.id}`)}
                      className="hover:bg-surface-container-low/70 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {m.photo_url && !brokenPhotos[m.id] ? (
                            <img
                              src={m.photo_url}
                              alt={m.full_name}
                              onError={() =>
                                setBrokenPhotos((prev) => ({
                                  ...prev,
                                  [m.id]: true,
                                }))
                              }
                              className="w-10 h-10 rounded-full object-cover border border-outline-variant/40 flex-shrink-0 bg-surface-container"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-primary-fixed text-on-primary-fixed font-bold text-[13px] flex items-center justify-center flex-shrink-0">
                              {getInitials(m.full_name)}
                            </div>
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-semibold text-on-surface truncate group-hover:text-primary transition-colors">
                              {m.full_name}
                            </span>
                            <span className="text-[11px] text-on-surface-variant font-mono">
                              {m.member_code}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[13px] text-on-surface">
                        {m.phone}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-on-surface">
                          {m.latest_plan_name ?? "No plan"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {m.effective_end_date ? (
                          <div className="flex flex-col">
                            <span className="font-semibold text-on-surface">
                              {formatEthiopianDate(m.effective_end_date)}
                            </span>
                            <span className="text-[11px] text-on-surface-variant">
                              {m.effective_end_date}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[12px] text-on-surface-variant">
                            No valid membership
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          status={m.status}
                          daysLeft={m.days_left}
                          isLastDay={m.is_last_day}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col">
                          <span className="font-semibold text-on-surface">
                            {m.valid_visits} visits
                          </span>
                          <span className="text-[11px] text-on-surface-variant">
                            {m.last_check_in_at
                              ? `Last: ${formatTime(m.last_check_in_at, clockStyle, { timezone })}`
                              : "No check-ins"}
                          </span>
                        </div>
                      </td>
                      <td
                        className="py-3 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={`/members/${m.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-on-surface text-[12px] font-semibold"
                        >
                          <span>View</span>
                          <span className="material-symbols-outlined text-[16px]">
                            chevron_right
                          </span>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {filteredMembers.length > 0 && (
            <div className="px-4 py-3 bg-surface-container-low/60 flex items-center justify-between gap-4 flex-wrap">
              <span className="text-[12px] text-on-surface-variant font-medium">
                Showing {(safePage - 1) * PAGE_SIZE + 1} to{" "}
                {Math.min(safePage * PAGE_SIZE, filteredMembers.length)} of{" "}
                {filteredMembers.length} members
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-[12px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-2 text-[12px] font-bold text-on-surface">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-9 px-3 rounded-lg bg-surface-container-lowest text-on-surface text-[12px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
