"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ETHIOPIAN_MONTH_NAMES_EN,
  formatTime,
  type ClockStyle,
} from "@gympass/shared";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";
import {
  OwnerPassStatementCard,
  type OwnerPassStatementData,
} from "@/components/OwnerPassStatementCard";

export interface BillingPreviewData {
  eth_year: number;
  eth_month: number;
  period_start: string;
  period_end: string;
  live_member_count: number;
  live_rate_birr: number;
  live_amount_birr: number;
  billing_period_id: string | null;
  snapshot_status: "draft" | "sent" | "paid" | null;
  snapshot_member_count: number | null;
  snapshot_rate_birr: number | null;
  snapshot_amount_birr: number | null;
  finalized_at: string | null;
}

export interface BillingPeriodSnapshot {
  id: string;
  eth_year: number;
  eth_month: number;
  period_start: string;
  period_end: string;
  member_count: number;
  rate_birr: number;
  amount_birr: number;
  status: "draft" | "sent" | "paid";
  finalized_at: string | null;
}

export interface BillingPaymentRow {
  id: string;
  amount_birr: number;
  expected_amount_birr: number;
  payment_method: "cash" | "mobile_money" | "bank_transfer";
  recorded_at: string;
  local_date: string;
  member_name: string;
  member_code: string;
  plan_name: string;
}

interface BillingReportClientProps {
  gymId: string;
  gymName: string;
  gymSlug: string;
  timezone: string;
  clockStyle: ClockStyle;
  currentEthYear: number;
  defaultPeriodYm: string;
  passStatement: OwnerPassStatementData | null;
  preview: BillingPreviewData;
  history: BillingPeriodSnapshot[];
  payments: BillingPaymentRow[];
}

type ChannelFilter = "all" | "mobile_money" | "bank_transfer" | "cash";

function formatBirr(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getBillingMonthLabel(ethMonth: number): string {
  const base = ETHIOPIAN_MONTH_NAMES_EN[ethMonth - 1] ?? `Month ${ethMonth}`;
  return ethMonth === 12 ? `${base} + Pagume` : base;
}

function formatMethodLabel(method: BillingPaymentRow["payment_method"]): string {
  if (method === "mobile_money") return "Mobile money";
  if (method === "bank_transfer") return "Bank transfer";
  return "Cash";
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function SnapshotStatusBadge({
  status,
}: {
  status: "draft" | "sent" | "paid" | null;
}) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-outline" />
        Live Preview
      </span>
    );
  }
  if (status === "paid") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
        Finalized · Paid
      </span>
    );
  }
  if (status === "sent") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
        Finalized · Sent
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed text-[11px] font-bold uppercase tracking-wider">
      <span className="w-2 h-2 rounded-full bg-primary" />
      Finalized · Draft
    </span>
  );
}

export function BillingReportClient({
  gymId,
  gymName,
  gymSlug,
  timezone,
  clockStyle,
  currentEthYear,
  defaultPeriodYm,
  passStatement,
  preview,
  history,
  payments,
}: BillingReportClientProps) {
  const router = useRouter();
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");

  const isFinalized = preview.billing_period_id !== null;
  const displayMemberCount = isFinalized
    ? (preview.snapshot_member_count ?? preview.live_member_count)
    : preview.live_member_count;
  const displayRateBirr = isFinalized
    ? (preview.snapshot_rate_birr ?? preview.live_rate_birr)
    : preview.live_rate_birr;
  const displayAmountBirr = isFinalized
    ? (preview.snapshot_amount_birr ?? preview.live_amount_birr)
    : preview.live_amount_birr;

  const revenueStats = useMemo(() => {
    // Accumulate in integer cents to prevent IEEE-754 floating-point drift
    let totalCents = 0;
    let mobileMoneyCents = 0;
    let bankTransferCents = 0;
    let cashCents = 0;
    let mobileCount = 0;
    let bankCount = 0;
    let cashCount = 0;
    const byPlan = new Map<string, { cents: number; count: number }>();

    for (const p of payments) {
      const cents = Math.round(p.amount_birr * 100);
      totalCents += cents;
      if (p.payment_method === "mobile_money") {
        mobileMoneyCents += cents;
        mobileCount += 1;
      } else if (p.payment_method === "bank_transfer") {
        bankTransferCents += cents;
        bankCount += 1;
      } else {
        cashCents += cents;
        cashCount += 1;
      }

      const existing = byPlan.get(p.plan_name) ?? { cents: 0, count: 0 };
      existing.cents += cents;
      existing.count += 1;
      byPlan.set(p.plan_name, existing);
    }

    const planBreakdown = Array.from(byPlan.entries())
      .map(([name, info]) => ({
        name,
        amount: info.cents / 100,
        count: info.count,
        sharePct:
          totalCents > 0 ? Math.round((info.cents / totalCents) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const share = (cents: number) =>
      totalCents > 0 ? Math.round((cents / totalCents) * 100) : 0;

    return {
      total: totalCents / 100,
      mobileMoney: mobileMoneyCents / 100,
      bankTransfer: bankTransferCents / 100,
      cash: cashCents / 100,
      mobileCount,
      bankCount,
      cashCount,
      mobileShare: share(mobileMoneyCents),
      bankShare: share(bankTransferCents),
      cashShare: share(cashCents),
      planBreakdown,
    };
  }, [payments]);

  const filteredPayments = useMemo(() => {
    if (channelFilter === "all") return payments;
    return payments.filter((p) => p.payment_method === channelFilter);
  }, [channelFilter, payments]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentEthYear - 3; y <= currentEthYear + 1; y++) {
      if (y >= 2000) years.add(y);
    }
    years.add(preview.eth_year);
    for (const h of history) years.add(h.eth_year);
    return Array.from(years).sort((a, b) => b - a);
  }, [currentEthYear, history, preview.eth_year]);

  function navigateToPeriod(ethYear: number, ethMonth: number) {
    router.push(`/billing?year=${ethYear}&month=${ethMonth}`);
  }

  function handlePrevMonth() {
    if (preview.eth_month === 1) {
      navigateToPeriod(Math.max(2000, preview.eth_year - 1), 12);
    } else {
      navigateToPeriod(preview.eth_year, preview.eth_month - 1);
    }
  }

  function handleNextMonth() {
    if (preview.eth_month === 12) {
      navigateToPeriod(preview.eth_year + 1, 1);
    } else {
      navigateToPeriod(preview.eth_year, preview.eth_month + 1);
    }
  }

  function handleExportCsv() {
    const lines: string[] = [
      [
        "Section",
        "Date (Ethiopian)",
        "Date (Gregorian)",
        "Member Name",
        "Member Code",
        "Plan",
        "Payment Method",
        "Amount (ETB)",
        "Expected (ETB)",
      ]
        .map(csvEscape)
        .join(","),
    ];

    for (const p of filteredPayments) {
      lines.push(
        [
          "Payment",
          formatEthiopianDate(p.local_date),
          p.local_date,
          p.member_name,
          p.member_code,
          p.plan_name,
          formatMethodLabel(p.payment_method),
          p.amount_birr.toFixed(2),
          p.expected_amount_birr.toFixed(2),
        ]
          .map(csvEscape)
          .join(","),
      );
    }

    lines.push("");
    lines.push(
      [
        "Platform Billing Summary",
        `${getBillingMonthLabel(preview.eth_month)} ${preview.eth_year} E.C.`,
        `${preview.period_start} to ${preview.period_end}`,
        `Billable Members: ${displayMemberCount}`,
        `Rate: ${displayRateBirr.toFixed(2)} ETB`,
        `Total Fee: ${displayAmountBirr.toFixed(2)} ETB`,
        `Status: ${preview.snapshot_status ?? "live_preview"}`,
      ]
        .map(csvEscape)
        .join(","),
    );

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${gymSlug}-billing-${preview.eth_year}-${String(preview.eth_month).padStart(2, "0")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const periodLabel = `${getBillingMonthLabel(preview.eth_month)} ${preview.eth_year} E.C.`;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6 max-w-7xl mx-auto w-full">
      {/* Header & Export Action */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-on-surface-variant text-[12px] font-semibold uppercase tracking-wider">
            <span>Finance &amp; Billing</span>
            <span>/</span>
            <span>{gymName}</span>
            <span>/</span>
            <span className="text-primary font-bold">
              Revenue &amp; Platform Fee Summary
            </span>
          </div>
          <h1 className="text-[24px] sm:text-[28px] font-extrabold text-on-surface tracking-tight">
            Billing &amp; Revenue Report
          </h1>
          <p className="text-[14px] text-on-surface-variant max-w-3xl">
            Recorded off-app membership revenue collected by staff and monthly
            platform usage fees for {gymName}. Invoicing and settlement happen
            outside the app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-11 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-[14px] transition-all flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              download
            </span>
            <span>Export Period CSV</span>
          </button>
        </div>
      </div>

      {/* F27: Read-Only Monthly Digital Pass Statement */}
      <OwnerPassStatementCard
        gymId={gymId}
        initialStatement={passStatement}
        defaultPeriodYm={defaultPeriodYm}
      />

      {/* Ethiopian Month Selector Bar */}
      <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="h-10 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              chevron_left
            </span>
            <span>Prev</span>
          </button>

          <select
            aria-label="Ethiopian month"
            value={preview.eth_month}
            onChange={(e) =>
              navigateToPeriod(preview.eth_year, Number(e.target.value))
            }
            className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-on-surface font-bold text-[13px] focus:outline-none focus:border-primary"
          >
            {Array.from({ length: 12 }, (_, idx) => {
              const monthNum = idx + 1;
              return (
                <option key={monthNum} value={monthNum}>
                  {monthNum}. {getBillingMonthLabel(monthNum)}
                </option>
              );
            })}
          </select>

          <select
            aria-label="Ethiopian year"
            value={preview.eth_year}
            onChange={(e) =>
              navigateToPeriod(Number(e.target.value), preview.eth_month)
            }
            className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-on-surface font-bold text-[13px] focus:outline-none focus:border-primary"
          >
            {yearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {yr} E.C.
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleNextMonth}
            className="h-10 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Next</span>
            <span className="material-symbols-outlined text-[18px]">
              chevron_right
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-surface-container-low px-3.5 py-2 rounded-xl text-[13px]">
            <span className="material-symbols-outlined text-primary text-[18px]">
              calendar_month
            </span>
            <span className="font-bold text-on-surface">{periodLabel}</span>
            <span className="text-outline font-normal font-mono text-[12px]">
              ({preview.period_start} – {preview.period_end})
            </span>
          </div>
          <SnapshotStatusBadge status={preview.snapshot_status} />
        </div>
      </div>

      {/* 4 KPI Stat Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-on-surface-variant font-bold uppercase tracking-wider">
              Total Collected Revenue
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface-container text-primary text-[11px] font-bold">
              {payments.length} recorded
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-extrabold text-on-surface tracking-tight font-mono">
              {formatBirr(revenueStats.total)}
            </span>
            <span className="text-[13px] font-bold text-primary">ETB</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">
            Valid front-desk payments in {periodLabel}
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-on-surface-variant font-bold uppercase tracking-wider">
              Mobile Money
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container text-primary text-[11px] font-bold">
              {revenueStats.mobileShare}% share
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-extrabold text-on-surface tracking-tight font-mono">
              {formatBirr(revenueStats.mobileMoney)}
            </span>
            <span className="text-[13px] font-bold text-secondary">ETB</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">
            {revenueStats.mobileCount} mobile transfer
            {revenueStats.mobileCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-on-surface-variant font-bold uppercase tracking-wider">
              Bank Transfer
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container text-tertiary text-[11px] font-bold">
              {revenueStats.bankShare}% share
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-extrabold text-on-surface tracking-tight font-mono">
              {formatBirr(revenueStats.bankTransfer)}
            </span>
            <span className="text-[13px] font-bold text-tertiary">ETB</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">
            {revenueStats.bankCount} bank transfer
            {revenueStats.bankCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-on-surface-variant font-bold uppercase tracking-wider">
              Cash
            </span>
            <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant text-[11px] font-bold">
              {revenueStats.cashShare}% share
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-extrabold text-on-surface tracking-tight font-mono">
              {formatBirr(revenueStats.cash)}
            </span>
            <span className="text-[13px] font-bold text-on-surface-variant">
              ETB
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">
            {revenueStats.cashCount} cash receipt
            {revenueStats.cashCount === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {/* Mid Bento Grid: Revenue by Plan (7 cols) + Platform Usage Fee (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col gap-5">
          <div>
            <h2 className="text-[18px] font-bold text-on-surface">
              Revenue by Plan
            </h2>
            <p className="text-[13px] text-on-surface-variant">
              Recorded front-desk payments grouped by membership plan for{" "}
              {periodLabel}
            </p>
          </div>

          {revenueStats.planBreakdown.length === 0 ? (
            <div className="rounded-xl bg-surface-container-low p-6 text-center text-[13px] text-on-surface-variant">
              No valid payments recorded in {periodLabel}.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {revenueStats.planBreakdown.map((tier) => (
                <div key={tier.name} className="space-y-1.5">
                  <div className="flex justify-between items-center text-[13px] font-semibold text-on-surface gap-2">
                    <span className="truncate">
                      {tier.name}{" "}
                      <span className="text-on-surface-variant font-normal">
                        ({tier.count})
                      </span>
                    </span>
                    <span className="font-mono shrink-0">
                      {formatBirr(tier.amount)} ETB{" "}
                      <span className="text-on-surface-variant font-normal text-[12px]">
                        ({tier.sharePct}%)
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-container-low overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: `${Math.min(100, tier.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Platform Billing Summary Card (No Pay Button) */}
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-bold text-on-surface">
                Platform Usage Summary
              </h2>
              <SnapshotStatusBadge status={preview.snapshot_status} />
            </div>
            <p className="text-[13px] text-on-surface-variant">
              Distinct members with at least one valid membership day
              overlapping {periodLabel} (includes anonymized members).
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    groups
                  </span>
                </div>
                <div>
                  <span className="text-[13px] font-bold text-on-surface block">
                    Billable Members
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    {isFinalized ? "Finalized snapshot count" : "Live count"}
                  </span>
                </div>
              </div>
              <span className="text-[18px] font-extrabold text-on-surface font-mono">
                {displayMemberCount}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-surface-container-high text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">
                    sell
                  </span>
                </div>
                <div>
                  <span className="text-[13px] font-bold text-on-surface block">
                    Per-Member Rate
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Configured gym billing rate
                  </span>
                </div>
              </div>
              <span className="text-[16px] font-bold text-on-surface font-mono">
                {formatBirr(displayRateBirr)} ETB
              </span>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-high/70 flex items-center justify-between">
              <div>
                <span className="text-[13px] font-bold text-on-surface block">
                  Total Period Usage Fee
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  {displayMemberCount} × {formatBirr(displayRateBirr)} ETB
                </span>
              </div>
              <span className="text-[20px] font-extrabold text-primary font-mono">
                {formatBirr(displayAmountBirr)} ETB
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-surface-container text-[12px] text-on-surface-variant flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] text-primary shrink-0 mt-0.5">
              info
            </span>
            <span>
              Invoicing and payment are handled outside the app. Finalized
              periods are locked by platform administration.
            </span>
          </div>
        </div>
      </div>

      {/* Recorded Payments Ledger */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-bold text-on-surface">
              Recorded Payments ({periodLabel})
            </h2>
            <p className="text-[13px] text-on-surface-variant">
              Valid off-app payments recorded by staff during this billing
              period
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-surface-container-low p-1 rounded-xl">
            {(
              [
                { key: "all", label: `All (${payments.length})` },
                {
                  key: "mobile_money",
                  label: `Mobile money (${revenueStats.mobileCount})`,
                },
                {
                  key: "bank_transfer",
                  label: `Bank transfer (${revenueStats.bankCount})`,
                },
                { key: "cash", label: `Cash (${revenueStats.cashCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setChannelFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                  channelFilter === tab.key
                    ? "bg-surface-container-lowest text-primary shadow-xs"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right">Amount (ETB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-[13px] text-on-surface">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-on-surface-variant"
                  >
                    No payments match this filter for {periodLabel}.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((p) => {
                  const mismatch =
                    Math.abs(p.amount_birr - p.expected_amount_birr) > 0.009;
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-surface-container-low/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-semibold block">
                          {formatEthiopianDate(p.local_date)}
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          {formatTime(p.recorded_at, clockStyle, { timezone })}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed font-bold text-[11px] flex items-center justify-center shrink-0">
                            {getInitials(p.member_name)}
                          </div>
                          <div className="min-w-0">
                            <span className="font-semibold block truncate">
                              {p.member_name}
                            </span>
                            <span className="text-[11px] font-mono text-on-surface-variant">
                              {p.member_code}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-medium">{p.plan_name}</td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-bold text-on-surface">
                          {formatMethodLabel(p.payment_method)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        <span className="font-bold text-on-surface block">
                          {formatBirr(p.amount_birr)}
                        </span>
                        {mismatch ? (
                          <span className="text-[11px] text-[#b45309] font-semibold">
                            Expected {formatBirr(p.expected_amount_birr)}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Finalized Billing Snapshots History */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-5">
          <h2 className="text-[18px] font-bold text-on-surface">
            Finalized Billing Periods
          </h2>
          <p className="text-[13px] text-on-surface-variant">
            Immutable monthly billing snapshots locked by platform
            administration
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
                <th className="py-3 px-4">Ethiopian Month</th>
                <th className="py-3 px-4">Gregorian Window</th>
                <th className="py-3 px-4 text-right">Members</th>
                <th className="py-3 px-4 text-right">Rate (ETB)</th>
                <th className="py-3 px-4 text-right">Total (ETB)</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-[13px] text-on-surface">
              {history.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-on-surface-variant"
                  >
                    No finalized billing periods yet.
                  </td>
                </tr>
              ) : (
                history.map((bp) => (
                  <tr
                    key={bp.id}
                    onClick={() => navigateToPeriod(bp.eth_year, bp.eth_month)}
                    className="hover:bg-surface-container-low/70 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-bold text-primary">
                      {getBillingMonthLabel(bp.eth_month)} {bp.eth_year} E.C.
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-on-surface-variant">
                      {bp.period_start} – {bp.period_end}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold">
                      {bp.member_count}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono">
                      {formatBirr(bp.rate_birr)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold">
                      {formatBirr(bp.amount_birr)}
                    </td>
                    <td className="py-3.5 px-4">
                      <SnapshotStatusBadge status={bp.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
