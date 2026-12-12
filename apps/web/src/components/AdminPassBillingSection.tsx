"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatEtb, type SettlementStatus } from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";

export interface PlatformPassBillingRow {
  gym_id: string;
  gym_name: string;
  gym_slug: string;
  timezone: string;
  active_member_count: number;
  pass_fee_etb: number;
  billing_grace_members: number;
  billable_passes: number;
  complimentary_passes: number;
  voided_passes: number;
  total_due_etb: number;
  settlement_id: string | null;
  settlement_status: SettlementStatus;
  settlement_billable_passes: number | null;
  settlement_complimentary_passes: number | null;
  settlement_total_due_etb: number | null;
  payment_reference: string | null;
  paid_at: string | null;
  notes: string | null;
}

interface AdminPassBillingSectionProps {
  initialRows: PlatformPassBillingRow[];
  defaultPeriodYm: string;
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number.parseInt(yStr ?? "2026", 10);
  const m = Number.parseInt(mStr ?? "1", 10);
  const total = y * 12 + (m - 1) + deltaMonths;
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12 + 1;
  return `${String(nextY).padStart(4, "0")}-${String(nextM).padStart(2, "0")}`;
}

function mapRawSummaryRow(r: Record<string, unknown>): PlatformPassBillingRow {
  return {
    gym_id: String(r.gym_id),
    gym_name: String(r.gym_name),
    gym_slug: String(r.gym_slug),
    timezone: String(r.timezone ?? "Africa/Addis_Ababa"),
    active_member_count: Number(r.active_member_count ?? 0),
    pass_fee_etb: Number(r.pass_fee_etb ?? 100),
    billing_grace_members: Number(r.billing_grace_members ?? 0),
    billable_passes: Number(r.billable_passes ?? 0),
    complimentary_passes: Number(r.complimentary_passes ?? 0),
    voided_passes: Number(r.voided_passes ?? 0),
    total_due_etb: Number(r.total_due_etb ?? 0),
    settlement_id: (r.settlement_id as string | null) ?? null,
    settlement_status:
      (r.settlement_status as SettlementStatus | null) ?? "draft",
    settlement_billable_passes:
      r.settlement_billable_passes !== null &&
      r.settlement_billable_passes !== undefined
        ? Number(r.settlement_billable_passes)
        : null,
    settlement_complimentary_passes:
      r.settlement_complimentary_passes !== null &&
      r.settlement_complimentary_passes !== undefined
        ? Number(r.settlement_complimentary_passes)
        : null,
    settlement_total_due_etb:
      r.settlement_total_due_etb !== null &&
      r.settlement_total_due_etb !== undefined
        ? Number(r.settlement_total_due_etb)
        : null,
    payment_reference: (r.payment_reference as string | null) ?? null,
    paid_at: (r.paid_at as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
  };
}

export function AdminPassBillingSection({
  initialRows,
  defaultPeriodYm,
}: AdminPassBillingSectionProps) {
  const router = useRouter();
  const [periodYm, setPeriodYm] = useState(defaultPeriodYm);
  const [rows, setRows] = useState<PlatformPassBillingRow[]>(initialRows);
  const [loadingPeriod, setLoadingPeriod] = useState(false);

  const [feeDrafts, setFeeDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const r of initialRows) map[r.gym_id] = String(r.pass_fee_etb);
    return map;
  });
  const [graceDrafts, setGraceDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const r of initialRows)
      map[r.gym_id] = String(r.billing_grace_members);
    return map;
  });

  const [savingTermsId, setSavingTermsId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [exportingGymId, setExportingGymId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Paid modal state (Telebirr / CBE reference + notes)
  const [paidTarget, setPaidTarget] = useState<PlatformPassBillingRow | null>(
    null,
  );
  const [paymentRefInput, setPaymentRefInput] = useState("");
  const [notesInput, setNotesInput] = useState("");

  async function loadPeriod(nextYm: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextYm)) return;
    setPeriodYm(nextYm);
    setLoadingPeriod(true);
    setErr(null);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc(
        "get_platform_billing_summary",
        { p_billing_period_ym: nextYm },
      );
      if (error) {
        setErr(error.message);
        return;
      }
      const mapped = ((data ?? []) as Array<Record<string, unknown>>).map(
        mapRawSummaryRow,
      );
      setRows(mapped);
      const nextFees: Record<string, string> = {};
      const nextGraces: Record<string, string> = {};
      for (const r of mapped) {
        nextFees[r.gym_id] = String(r.pass_fee_etb);
        nextGraces[r.gym_id] = String(r.billing_grace_members);
      }
      setFeeDrafts(nextFees);
      setGraceDrafts(nextGraces);
    } finally {
      setLoadingPeriod(false);
    }
  }

  async function handleSaveTerms(gymId: string) {
    setErr(null);
    setMsg(null);
    const fee = Number.parseFloat(feeDrafts[gymId] ?? "");
    const grace = Number.parseInt(graceDrafts[gymId] ?? "", 10);
    if (!Number.isFinite(fee) || fee < 0) {
      setErr("Pass fee must be a valid non-negative number.");
      return;
    }
    if (!Number.isInteger(grace) || grace < 0) {
      setErr("Grace members must be a whole number >= 0.");
      return;
    }

    setSavingTermsId(gymId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_gym_billing_terms", {
        p_gym_id: gymId,
        p_pass_fee_etb: fee,
        p_billing_grace_members: grace,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      setMsg("Updated gym billing terms.");
      await loadPeriod(periodYm);
      router.refresh();
    } finally {
      setSavingTermsId(null);
    }
  }

  async function handleUpdateSettlement(
    gymId: string,
    nextStatus: SettlementStatus,
    paymentReference?: string,
    notes?: string,
  ) {
    setErr(null);
    setMsg(null);
    setUpdatingStatusId(gymId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("upsert_gym_settlement_status", {
        p_gym_id: gymId,
        p_billing_period_ym: periodYm,
        p_status: nextStatus,
        p_payment_reference: paymentReference ?? null,
        p_notes: notes ?? null,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      setPaidTarget(null);
      setPaymentRefInput("");
      setNotesInput("");
      setMsg(`Updated settlement status to "${nextStatus}".`);
      await loadPeriod(periodYm);
      router.refresh();
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleExportGymCsv(row: PlatformPassBillingRow) {
    setErr(null);
    setExportingGymId(row.gym_id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("get_gym_billing_statement", {
        p_gym_id: row.gym_id,
        p_billing_period_ym: periodYm,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      const payload = data as {
        events?: Array<{
          member_name: string;
          member_code: string;
          event_type: string;
          unit_fee_etb: number;
          is_voided: boolean;
          created_at: string;
        }>;
      } | null;

      const events = payload?.events ?? [];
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
      const csvRows = [
        header.join(","),
        ...events.map((ev) =>
          [
            csvEscape(row.gym_name),
            csvEscape(periodYm),
            csvEscape(ev.member_name),
            csvEscape(ev.member_code),
            csvEscape(ev.event_type),
            csvEscape(ev.is_voided ? "voided" : "valid"),
            csvEscape(ev.created_at),
            csvEscape(
              ev.is_voided ? "0.00" : Number(ev.unit_fee_etb).toFixed(2),
            ),
          ].join(","),
        ),
      ];

      const blob = new Blob([csvRows.join("\n")], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${row.gym_slug}-pass-statement-${periodYm}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setExportingGymId(null);
    }
  }

  const kpis = useMemo(() => {
    let billable = 0;
    let complimentary = 0;
    let totalDue = 0;
    let collected = 0;
    let pending = 0;

    for (const r of rows) {
      const effectiveBillable =
        r.settlement_status === "draft"
          ? r.billable_passes
          : (r.settlement_billable_passes ?? r.billable_passes);
      const effectiveComp =
        r.settlement_status === "draft"
          ? r.complimentary_passes
          : (r.settlement_complimentary_passes ?? r.complimentary_passes);
      const effectiveDue =
        r.settlement_status === "draft"
          ? r.total_due_etb
          : (r.settlement_total_due_etb ?? r.total_due_etb);

      billable += effectiveBillable;
      complimentary += effectiveComp;
      totalDue += effectiveDue;
      if (r.settlement_status === "paid") {
        collected += effectiveDue;
      } else {
        pending += effectiveDue;
      }
    }

    return {
      billable,
      complimentary,
      totalDue: Math.round(totalDue * 100) / 100,
      collected: Math.round(collected * 100) / 100,
      pending: Math.round(pending * 100) / 100,
    };
  }, [rows]);

  return (
    <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 p-5 sm:p-6 flex flex-col gap-5">
      {/* Header + Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
            B2B2C Monthly Pass Ledger · 100% Platform Fee
          </span>
          <h2 className="text-[18px] font-extrabold text-on-surface leading-tight mt-0.5">
            Pass Billing &amp; Settlements (100 ETB / Member)
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPeriod(shiftYearMonth(periodYm, -1))}
            disabled={loadingPeriod}
            className="h-9 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-[12px] font-bold"
            aria-label="Previous month"
          >
            ‹
          </button>
          <input
            type="month"
            value={periodYm}
            onChange={(e) => void loadPeriod(e.target.value)}
            disabled={loadingPeriod}
            className="h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/50 text-[13px] font-bold text-on-surface"
          />
          <button
            type="button"
            onClick={() => void loadPeriod(shiftYearMonth(periodYm, 1))}
            disabled={loadingPeriod}
            className="h-9 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-[12px] font-bold"
            aria-label="Next month"
          >
            ›
          </button>
        </div>
      </div>

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-surface-container-low p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Billable Passes ({periodYm})
          </p>
          <p className="text-[24px] font-extrabold text-on-surface mt-1">
            {kpis.billable}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Complimentary / Grace
          </p>
          <p className="text-[24px] font-extrabold text-on-surface mt-1">
            {kpis.complimentary}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Total Platform Due
          </p>
          <p className="text-[22px] font-extrabold text-primary mt-1">
            {formatEtb(kpis.totalDue)}
          </p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Collected / Pending
          </p>
          <p className="text-[15px] font-extrabold text-[#16A34A] mt-1">
            {formatEtb(kpis.collected)}
          </p>
          <p className="text-[12px] font-bold text-[#B45309]">
            Pending: {formatEtb(kpis.pending)}
          </p>
        </div>
      </div>

      {err ? (
        <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] px-4 py-2.5 text-[13px] font-semibold text-[#DC2626]">
          {err}
        </div>
      ) : null}
      {msg ? (
        <div className="rounded-xl bg-[#DCFCE7] border border-[#86EFAC] px-4 py-2.5 text-[13px] font-semibold text-[#16A34A]">
          {msg}
        </div>
      ) : null}

      {/* Per-Gym Breakdown & Terms Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-outline-variant/40 text-[11px] uppercase tracking-wider text-on-surface-variant">
              <th className="py-2.5 pr-3">Gym</th>
              <th className="py-2.5 px-3">Passes ({periodYm})</th>
              <th className="py-2.5 px-3">Terms (Fee / Grace)</th>
              <th className="py-2.5 px-3">Total Owed</th>
              <th className="py-2.5 px-3">Settlement</th>
              <th className="py-2.5 pl-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/25">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-6 text-center text-on-surface-variant"
                >
                  No gyms found for {periodYm}.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const effectiveDue =
                  row.settlement_status === "draft"
                    ? row.total_due_etb
                    : (row.settlement_total_due_etb ?? row.total_due_etb);
                const statusTone =
                  row.settlement_status === "paid"
                    ? "bg-[#DCFCE7] text-[#16A34A] border-[#86EFAC]"
                    : row.settlement_status === "invoiced"
                      ? "bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]"
                      : "bg-surface-container-high text-on-surface-variant border-outline-variant/40";

                return (
                  <tr key={row.gym_id} className="align-top">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-on-surface">
                        {row.gym_name}
                      </p>
                      <p className="text-[11px] text-on-surface-variant font-mono">
                        /{row.gym_slug} · {row.active_member_count} active
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-bold text-on-surface">
                        {row.billable_passes} billable
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {row.complimentary_passes} grace
                        {row.voided_passes > 0
                          ? ` · ${row.voided_passes} voided`
                          : ""}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={feeDrafts[row.gym_id] ?? String(row.pass_fee_etb)}
                          onChange={(e) =>
                            setFeeDrafts((prev) => ({
                              ...prev,
                              [row.gym_id]: e.target.value,
                            }))
                          }
                          className="w-20 h-8 px-2 rounded-lg bg-surface-container-low border border-outline-variant/50 text-[12px] font-bold"
                          aria-label={`Pass fee ETB for ${row.gym_name}`}
                          title="Pass fee (ETB)"
                        />
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={
                            graceDrafts[row.gym_id] ??
                            String(row.billing_grace_members)
                          }
                          onChange={(e) =>
                            setGraceDrafts((prev) => ({
                              ...prev,
                              [row.gym_id]: e.target.value,
                            }))
                          }
                          className="w-16 h-8 px-2 rounded-lg bg-surface-container-low border border-outline-variant/50 text-[12px] font-bold"
                          aria-label={`Grace members for ${row.gym_name}`}
                          title="Day-1 grace members"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveTerms(row.gym_id)}
                          disabled={savingTermsId === row.gym_id}
                          className="h-8 px-2.5 rounded-lg bg-surface-container-high hover:bg-primary hover:text-on-primary text-[11px] font-bold transition-colors disabled:opacity-50"
                        >
                          {savingTermsId === row.gym_id ? "..." : "Save"}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-extrabold text-on-surface whitespace-nowrap">
                      {formatEtb(effectiveDue)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold uppercase tracking-wider ${statusTone}`}
                      >
                        {row.settlement_status}
                      </span>
                      {row.payment_reference ? (
                        <p className="text-[11px] font-mono text-on-surface-variant mt-1">
                          Ref: {row.payment_reference}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        {row.settlement_status === "draft" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateSettlement(
                                row.gym_id,
                                "invoiced",
                              )
                            }
                            disabled={updatingStatusId === row.gym_id}
                            className="h-8 px-2.5 rounded-lg bg-[#FEF3C7] text-[#B45309] hover:opacity-90 text-[11px] font-bold"
                          >
                            Mark Invoiced
                          </button>
                        ) : null}
                        {row.settlement_status !== "paid" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPaidTarget(row);
                              setPaymentRefInput(row.payment_reference ?? "");
                              setNotesInput(row.notes ?? "");
                            }}
                            disabled={updatingStatusId === row.gym_id}
                            className="h-8 px-2.5 rounded-lg bg-[#DCFCE7] text-[#16A34A] hover:opacity-90 text-[11px] font-bold"
                          >
                            Mark Paid
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleExportGymCsv(row)}
                          disabled={exportingGymId === row.gym_id}
                          className="h-8 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/50 text-[11px] font-bold"
                        >
                          {exportingGymId === row.gym_id
                            ? "..."
                            : "Export CSV"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mark Paid Modal (Telebirr / CBE reference) */}
      {paidTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mark settlement paid"
        >
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl p-6 flex flex-col gap-4 shadow-2xl border border-outline-variant/40">
            <div>
              <h3 className="text-[18px] font-extrabold text-on-surface">
                Mark Settlement Paid
              </h3>
              <p className="text-[13px] text-on-surface-variant mt-0.5">
                {paidTarget.gym_name} · {periodYm} ·{" "}
                <span className="font-bold text-on-surface">
                  {formatEtb(
                    paidTarget.settlement_status === "draft"
                      ? paidTarget.total_due_etb
                      : (paidTarget.settlement_total_due_etb ??
                          paidTarget.total_due_etb),
                  )}
                </span>
              </p>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-bold text-on-surface-variant">
                Telebirr / CBE Transfer Reference
              </span>
              <input
                type="text"
                value={paymentRefInput}
                onChange={(e) => setPaymentRefInput(e.target.value)}
                placeholder="e.g. FT26345ABC12 or Telebirr ref"
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-bold text-on-surface-variant">
                Notes (optional)
              </span>
              <input
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Optional reconciliation note..."
                className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-[14px]"
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPaidTarget(null)}
                className="flex-1 h-10 rounded-xl bg-surface-container-high text-on-surface text-[13px] font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateSettlement(
                    paidTarget.gym_id,
                    "paid",
                    paymentRefInput,
                    notesInput,
                  )
                }
                disabled={updatingStatusId === paidTarget.gym_id}
                className="flex-1 h-10 rounded-xl bg-[#16A34A] text-white text-[13px] font-bold disabled:opacity-50"
              >
                {updatingStatusId === paidTarget.gym_id
                  ? "Saving..."
                  : "Confirm Paid"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
