"use client";

import { useState } from "react";
import { formatEtb, type SettlementStatus } from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";

export interface OwnerPassStatementEvent {
  id: string;
  member_id: string;
  member_name: string;
  member_code: string;
  membership_id: string | null;
  event_type: "activation" | "renewal" | "complimentary";
  unit_fee_etb: number;
  is_voided: boolean;
  created_at: string;
}

export interface OwnerPassStatementData {
  gym_id: string;
  gym_name: string;
  gym_slug: string;
  billing_period_ym: string;
  pass_fee_etb: number;
  billing_grace_members: number;
  billable_passes: number;
  complimentary_passes: number;
  voided_passes: number;
  total_due_etb: number;
  settlement: {
    id: string;
    status: SettlementStatus;
    billable_passes: number;
    complimentary_passes: number;
    total_due_etb: number;
    payment_reference: string | null;
    paid_at: string | null;
    notes: string | null;
  } | null;
  events: OwnerPassStatementEvent[];
}

interface OwnerPassStatementCardProps {
  gymId: string;
  initialStatement: OwnerPassStatementData | null;
  defaultPeriodYm: string;
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function OwnerPassStatementCard({
  gymId,
  initialStatement,
  defaultPeriodYm,
}: OwnerPassStatementCardProps) {
  const [periodYm, setPeriodYm] = useState(
    initialStatement?.billing_period_ym ?? defaultPeriodYm,
  );
  const [statement, setStatement] = useState<OwnerPassStatementData | null>(
    initialStatement,
  );
  const [loading, setLoading] = useState(false);
  const [showEvents, setShowEvents] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!statement) {
    return null;
  }

  async function handlePeriodChange(nextYm: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextYm)) return;
    setPeriodYm(nextYm);
    setLoading(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("get_gym_billing_statement", {
        p_gym_id: gymId,
        p_billing_period_ym: nextYm,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      if (data && typeof data === "object") {
        setStatement(data as OwnerPassStatementData);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleExportCsv() {
    if (!statement) return;
    const header = [
      "Gym",
      "Period",
      "Member Name",
      "Member Code",
      "Event Type",
      "Status",
      "Date (UTC)",
      "Unit Fee (ETB)",
    ];
    const rows = [
      header.join(","),
      ...statement.events.map((ev) =>
        [
          csvEscape(statement.gym_name),
          csvEscape(statement.billing_period_ym),
          csvEscape(ev.member_name),
          csvEscape(ev.member_code),
          csvEscape(ev.event_type),
          csvEscape(ev.is_voided ? "voided" : "valid"),
          csvEscape(ev.created_at),
          csvEscape(ev.is_voided ? "0.00" : Number(ev.unit_fee_etb).toFixed(2)),
        ].join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${statement.gym_slug}-digital-pass-statement-${statement.billing_period_ym}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const status: SettlementStatus = statement.settlement?.status ?? "draft";
  const statusTone =
    status === "paid"
      ? "bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]"
      : status === "invoiced"
        ? "bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]"
        : "bg-surface-container-high text-on-surface-variant border-outline-variant/40";

  return (
    <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
            Read-Only Platform Statement
          </span>
          <h2 className="text-[18px] font-extrabold text-on-surface mt-0.5">
            Monthly Digital Pass Statement ({Number(statement.pass_fee_etb).toFixed(0)} ETB / Pass)
          </h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="month"
            value={periodYm}
            onChange={(e) => void handlePeriodChange(e.target.value)}
            disabled={loading}
            className="h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/50 text-[13px] font-bold"
          />
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/50 text-[12px] font-bold inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[16px]">
              download
            </span>
            Export CSV
          </button>
        </div>
      </div>

      {errorMsg ? (
        <p className="text-[13px] font-semibold text-[#DC2626]">{errorMsg}</p>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-surface-container-low p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Billable Passes
          </p>
          <p className="text-[22px] font-extrabold text-on-surface mt-1">
            {statement.billable_passes}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Complimentary / Grace
          </p>
          <p className="text-[22px] font-extrabold text-on-surface mt-1">
            {statement.complimentary_passes}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Total Platform Fee Due
          </p>
          <p className="text-[20px] font-extrabold text-primary mt-1">
            {formatEtb(Number(statement.total_due_etb))}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Settlement Status
          </p>
          <div className="mt-1.5 flex flex-col items-start gap-1">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold uppercase tracking-wider ${statusTone}`}
            >
              {status}
            </span>
            {statement.settlement?.payment_reference ? (
              <span className="text-[11px] font-mono text-on-surface-variant">
                Ref: {statement.settlement.payment_reference}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <p className="text-[12px] text-on-surface-variant">
          {statement.events.length} ledger event
          {statement.events.length === 1 ? "" : "s"} in {periodYm}
          {statement.voided_passes > 0
            ? ` (${statement.voided_passes} voided excluded)`
            : ""}
        </p>
        {statement.events.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            className="text-[12px] font-bold text-primary hover:underline"
          >
            {showEvents ? "Hide itemized passes" : "View itemized passes"}
          </button>
        ) : null}
      </div>

      {showEvents && statement.events.length > 0 ? (
        <div className="overflow-x-auto border-t border-outline-variant/30 pt-3">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-on-surface-variant border-b border-outline-variant/30">
                <th className="py-2 pr-3">Member</th>
                <th className="py-2 px-3">Event</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 pl-3 text-right">Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20">
              {statement.events.slice(0, 50).map((ev) => (
                <tr
                  key={ev.id}
                  className={ev.is_voided ? "opacity-60 line-through" : ""}
                >
                  <td className="py-2 pr-3">
                    <span className="font-bold text-on-surface">
                      {ev.member_name}
                    </span>{" "}
                    <span className="font-mono text-on-surface-variant">
                      ({ev.member_code})
                    </span>
                  </td>
                  <td className="py-2 px-3 capitalize">
                    {ev.event_type}
                    {ev.is_voided ? " (voided)" : ""}
                  </td>
                  <td className="py-2 px-3 text-on-surface-variant">
                    {ev.created_at.slice(0, 10)}
                  </td>
                  <td className="py-2 pl-3 text-right font-bold">
                    {ev.is_voided
                      ? formatEtb(0)
                      : formatEtb(Number(ev.unit_fee_etb))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
