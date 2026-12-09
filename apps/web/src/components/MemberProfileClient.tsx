"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  addDays,
  calculateEndDate,
  calculateRenewalDates,
  formatTime,
  todayInGymTz,
  type MemberAccessStatus,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";
import { EthiopianDatePicker } from "@/components/EthiopianDatePicker";

export interface ProfileMembershipRow {
  id: string;
  plan_name: string;
  duration_days: number;
  start_date: string;
  end_date: string;
  status: "valid" | "voided";
  void_reason: string | null;
}

export interface ProfilePaymentRow {
  id: string;
  membership_id: string;
  amount_birr: number;
  expected_amount_birr: number;
  payment_method: "cash" | "mobile_money" | "bank_transfer";
  status: "valid" | "voided";
  void_reason: string | null;
  recorded_at: string;
}

export interface ProfileCheckInRow {
  id: string;
  checked_in_at: string;
  source: "scanner_app" | "usb_scanner" | "manual";
  outcome: "admitted" | "override" | "denied";
  override_reason: string | null;
  status_at_scan: MemberAccessStatus;
  days_left_at_scan: number | null;
  status: "valid" | "voided";
  void_reason: string | null;
}

export interface ProfileAuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
  details: Record<string, unknown>;
}

export interface ProfileActivePlanOption {
  id: string;
  name: string;
  duration_days: number;
  price_birr: number;
}

interface MemberProfileClientProps {
  gymId: string;
  gymName: string;
  gymLogoUrl: string | null;
  timezone: string;
  clockStyle: "standard" | "ethiopian";
  todayIso: string;
  isOwner: boolean;
  member: {
    id: string;
    full_name: string;
    member_code: string;
    phone: string;
    photo_url: string | null;
    created_at: string;
  };
  status: MemberAccessStatus;
  daysLeft: number | null;
  isLastDay: boolean;
  effectiveEndDate: string | null;
  currentPlanName: string | null;
  activePlans: ProfileActivePlanOption[];
  initialOpenRenew?: boolean;
  memberships: ProfileMembershipRow[];
  payments: ProfilePaymentRow[];
  checkIns: ProfileCheckInRow[];
  auditLogs: ProfileAuditLogRow[] | null;
}

type DossierTab = "checkins" | "payments" | "audit";
type PaymentMethod = "cash" | "mobile_money" | "bank_transfer";

function formatPaymentMethod(method: ProfilePaymentRow["payment_method"]): string {
  if (method === "mobile_money") return "Mobile Money";
  if (method === "bank_transfer") return "Bank Transfer";
  return "Cash";
}

function StatusPill({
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
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
        Active{daysLeft !== null ? ` \u2022 ${daysLeft}d left` : ""}
      </span>
    );
  }
  if (status === "expiring") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] text-[#b45309] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
        {isLastDay ? "Last day" : `Expiring \u2022 ${daysLeft}d left`}
      </span>
    );
  }
  if (status === "grace") {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ffedd5] text-[#c2410c] text-[11px] font-bold uppercase tracking-wider">
        <span className="w-2 h-2 rounded-full bg-[#ea580c]" />
        Grace ({Math.abs(daysLeft ?? 0)}d past)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-on-error-container text-[11px] font-bold uppercase tracking-wider">
      <span className="w-2 h-2 rounded-full bg-error" />
      Expired
    </span>
  );
}

export function MemberProfileClient({
  gymId,
  gymName,
  gymLogoUrl,
  timezone,
  clockStyle,
  todayIso,
  isOwner,
  member,
  status,
  daysLeft,
  isLastDay,
  effectiveEndDate,
  currentPlanName,
  activePlans,
  initialOpenRenew = false,
  memberships,
  payments,
  checkIns,
  auditLogs,
}: MemberProfileClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DossierTab>("checkins");
  const [printOpen, setPrintOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  // Renewal modal state
  const defaultPlan = activePlans[0] ?? null;
  const defaultRenewal = defaultPlan
    ? calculateRenewalDates({
        effectiveEndDate,
        today: todayIso,
        durationDays: defaultPlan.duration_days,
      })
    : { startDate: todayIso, endDate: todayIso };

  const [renewOpen, setRenewOpen] = useState(initialOpenRenew && activePlans.length > 0);
  const [renewRequestId, setRenewRequestId] = useState(() => crypto.randomUUID());
  const [renewPlanId, setRenewPlanId] = useState(defaultPlan?.id ?? "");
  const [renewStartDate, setRenewStartDate] = useState(defaultRenewal.startDate);
  const [renewMethod, setRenewMethod] = useState<PaymentMethod>("cash");
  const [renewAmount, setRenewAmount] = useState(
    defaultPlan ? String(defaultPlan.price_birr) : "",
  );
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);

  // Void modal state (check-in or payment)
  const [voidTarget, setVoidTarget] = useState<
    | { type: "check_in"; id: string; label: string }
    | { type: "payment"; id: string; label: string }
    | null
  >(null);
  const [voidRequestId, setVoidRequestId] = useState(() => crypto.randomUUID());
  const [voidReason, setVoidReason] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const minCustomStart = addDays(todayIso, -30);
  const maxCustomStart = addDays(todayIso, 30);
  const selectedRenewPlan =
    activePlans.find((p) => p.id === renewPlanId) ?? null;
  const parsedRenewAmount = Number.parseFloat(renewAmount);
  const renewAmountMismatch =
    selectedRenewPlan !== null &&
    !Number.isNaN(parsedRenewAmount) &&
    parsedRenewAmount > 0 &&
    Math.abs(parsedRenewAmount - selectedRenewPlan.price_birr) > 0.009;
  const renewEndDate = selectedRenewPlan
    ? calculateEndDate(renewStartDate, selectedRenewPlan.duration_days)
    : null;

  const joinedIso = todayInGymTz(timezone, new Date(member.created_at));
  const validCheckInsCount = checkIns.filter(
    (c) =>
      c.status === "valid" &&
      (c.outcome === "admitted" || c.outcome === "override"),
  ).length;
  const totalValidPaid = payments
    .filter((p) => p.status === "valid")
    .reduce((sum, p) => sum + p.amount_birr, 0);

  const paymentByMembership = new Map<string, ProfilePaymentRow>();
  for (const p of payments) {
    if (!paymentByMembership.has(p.membership_id)) {
      paymentByMembership.set(p.membership_id, p);
    }
  }

  function openRenewModal() {
    const plan = activePlans[0] ?? null;
    if (!plan) return;
    const dates = calculateRenewalDates({
      effectiveEndDate,
      today: todayIso,
      durationDays: plan.duration_days,
    });
    setRenewPlanId(plan.id);
    setRenewStartDate(dates.startDate);
    setRenewMethod("cash");
    setRenewAmount(String(plan.price_birr));
    setRenewRequestId(crypto.randomUUID());
    setRenewError(null);
    setRenewOpen(true);
  }

  function handleRenewPlanChange(nextPlanId: string) {
    setRenewPlanId(nextPlanId);
    const plan = activePlans.find((p) => p.id === nextPlanId);
    if (plan) {
      setRenewAmount(String(plan.price_birr));
      const dates = calculateRenewalDates({
        effectiveEndDate,
        today: todayIso,
        durationDays: plan.duration_days,
      });
      setRenewStartDate(dates.startDate);
    }
  }

  async function handleRecordRenewal(e: FormEvent) {
    e.preventDefault();
    setRenewError(null);

    if (!selectedRenewPlan) {
      setRenewError("Select an active plan.");
      return;
    }
    if (renewStartDate < minCustomStart || renewStartDate > maxCustomStart) {
      setRenewError(
        `Start date must be within 30 days of today (${minCustomStart} to ${maxCustomStart}).`,
      );
      return;
    }
    if (Number.isNaN(parsedRenewAmount) || parsedRenewAmount <= 0) {
      setRenewError("Recorded amount must be greater than 0 ETB.");
      return;
    }

    setRenewBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("record_renewal", {
        p_gym_id: gymId,
        p_request_id: renewRequestId,
        p_member_id: member.id,
        p_plan_id: selectedRenewPlan.id,
        p_amount_birr: parsedRenewAmount,
        p_payment_method: renewMethod,
        p_start_date: renewStartDate,
      });

      if (error) {
        setRenewError(error.message);
        return;
      }

      setRenewOpen(false);
      setFeedbackMsg(`Recorded renewal for ${selectedRenewPlan.name}.`);
      router.refresh();
    } catch {
      setRenewError("Unable to record renewal. Please try again.");
    } finally {
      setRenewBusy(false);
    }
  }

  function openVoidModal(
    target:
      | { type: "check_in"; id: string; label: string }
      | { type: "payment"; id: string; label: string },
  ) {
    setVoidTarget(target);
    setVoidRequestId(crypto.randomUUID());
    setVoidReason("");
    setVoidError(null);
  }

  async function handleConfirmVoid(e: FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    const reason = voidReason.trim();
    if (!reason) {
      setVoidError("Enter a reason before voiding.");
      return;
    }

    setVoidBusy(true);
    setVoidError(null);
    try {
      const supabase = createClient();
      if (voidTarget.type === "check_in") {
        const { error } = await supabase.rpc("void_check_in", {
          p_gym_id: gymId,
          p_request_id: voidRequestId,
          p_check_in_id: voidTarget.id,
          p_reason: reason,
        });
        if (error) {
          setVoidError(error.message);
          return;
        }
        setFeedbackMsg("Check-in voided.");
      } else {
        const { error } = await supabase.rpc("void_payment", {
          p_gym_id: gymId,
          p_request_id: voidRequestId,
          p_payment_id: voidTarget.id,
          p_reason: reason,
        });
        if (error) {
          setVoidError(error.message);
          return;
        }
        setFeedbackMsg("Payment and linked membership voided.");
      }

      setVoidTarget(null);
      router.refresh();
    } catch {
      setVoidError("Unable to complete void operation.");
    } finally {
      setVoidBusy(false);
    }
  }

  return (
    <div className="px-4 sm:px-6 py-5 bg-surface flex flex-col gap-6 max-w-7xl mx-auto w-full">
      {/* Breadcrumb */}
      <nav className="no-print flex items-center gap-1.5 text-on-surface-variant text-[12px] font-semibold flex-wrap">
        <Link
          href="/members"
          className="hover:text-primary transition-colors flex items-center gap-1"
        >
          <span className="material-symbols-outlined text-[16px]">group</span>
          <span>Members Directory</span>
        </Link>
        <span className="material-symbols-outlined text-[14px] text-outline">
          chevron_right
        </span>
        <span>Member Profile</span>
        <span className="material-symbols-outlined text-[14px] text-outline">
          chevron_right
        </span>
        <span className="font-bold text-on-surface bg-surface-container-high px-2 py-0.5 rounded-md">
          {member.full_name} ({member.member_code})
        </span>
      </nav>

      {feedbackMsg && (
        <div className="no-print rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Member Identity Banner */}
      <div className="no-print bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0">
          {member.photo_url && !photoFailed ? (
            <img
              src={member.photo_url}
              alt={member.full_name}
              onError={() => setPhotoFailed(true)}
              className="w-20 h-20 rounded-2xl object-cover border border-outline-variant/40 shadow-sm flex-shrink-0 bg-surface-container"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-primary-fixed text-on-primary-fixed font-extrabold text-[24px] flex items-center justify-center shadow-sm flex-shrink-0">
              {getInitials(member.full_name)}
            </div>
          )}

          <div className="flex flex-col min-w-0 gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[24px] font-extrabold text-on-surface tracking-tight">
                {member.full_name}
              </h1>
              <StatusPill
                status={status}
                daysLeft={daysLeft}
                isLastDay={isLastDay}
              />
            </div>

            <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-on-surface-variant text-[14px]">
              <div className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px] text-outline">
                  badge
                </span>
                <span className="font-mono font-bold text-on-surface">
                  {member.member_code}
                </span>
              </div>
              <span className="text-outline-variant">&bull;</span>
              <div className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px] text-outline">
                  phone_iphone
                </span>
                <span className="font-semibold text-on-surface">
                  {member.phone}
                </span>
              </div>
              <span className="text-outline-variant">&bull;</span>
              <div className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px] text-outline">
                  calendar_month
                </span>
                <span>Joined: {formatEthiopianDate(joinedIso)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
          {activePlans.length > 0 && (
            <button
              type="button"
              onClick={openRenewModal}
              className="h-11 px-4 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[13px] flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                autorenew
              </span>
              <span>Record renewal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="h-11 px-4 rounded-xl bg-surface-container-low hover:bg-surface-container-high text-on-surface font-semibold text-[13px] flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px] text-primary">
              qr_code_2
            </span>
            <span>Print Card</span>
          </button>
        </div>
      </div>

      {/* Key Metrics Bento Row */}
      <div className="no-print grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
                Current Plan
              </span>
              <span className="text-[20px] font-extrabold text-on-surface mt-0.5">
                {currentPlanName ?? "No Active Plan"}
              </span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[22px]">
                loyalty
              </span>
            </div>
          </div>
          <div className="bg-surface-container-low p-3 rounded-xl flex flex-col gap-1">
            <div className="flex justify-between items-center text-[12px]">
              <span className="text-on-surface-variant">Valid Until:</span>
              <span className="font-bold text-on-surface">
                {effectiveEndDate
                  ? formatEthiopianDate(effectiveEndDate)
                  : "—"}
              </span>
            </div>
            <div className="flex justify-between items-center text-[11px] text-outline">
              <span>Gregorian:</span>
              <span>{effectiveEndDate ?? "—"}</span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
                Attendance
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-[24px] font-extrabold text-on-surface">
                  {validCheckInsCount}
                </span>
                <span className="text-[14px] font-semibold text-on-surface-variant">
                  valid check-ins
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[22px]">
                event_available
              </span>
            </div>
          </div>
          <div className="bg-surface-container-low p-3 rounded-xl text-[12px] text-on-surface-variant">
            Counts valid admitted and override check-ins.
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider">
                Recorded Payments
              </span>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-[24px] font-extrabold text-on-surface">
                  {totalValidPaid.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}
                </span>
                <span className="text-[13px] font-bold text-primary">ETB</span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[22px]">
                payments
              </span>
            </div>
          </div>
          <div className="bg-surface-container-low p-3 rounded-xl text-[12px] text-on-surface-variant">
            {payments.filter((p) => p.status === "valid").length} valid
            front-desk payments recorded.
          </div>
        </div>
      </div>

      {/* Tabbed History Section */}
      <div className="no-print bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-2 bg-surface-container-low flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("checkins")}
            className={`h-10 px-4 rounded-xl text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === "checkins"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              how_to_reg
            </span>
            <span>Check-Ins ({checkIns.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("payments")}
            className={`h-10 px-4 rounded-xl text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === "payments"
                ? "bg-primary-container text-on-primary shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              receipt_long
            </span>
            <span>Memberships &amp; Payments ({memberships.length})</span>
          </button>

          {isOwner && auditLogs !== null && (
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`h-10 px-4 rounded-xl text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-all ${
                activeTab === "audit"
                  ? "bg-primary-container text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                shield
              </span>
              <span>Audit Trail ({auditLogs.length})</span>
            </button>
          )}
        </div>

        {/* Tab 1: Check-Ins */}
        {activeTab === "checkins" && (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4">Status at Scan</th>
                  <th className="py-3 px-4">Record State</th>
                  <th className="py-3 px-4 text-right">Correction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-[13px]">
                {checkIns.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-on-surface-variant"
                    >
                      No check-ins recorded yet.
                    </td>
                  </tr>
                ) : (
                  checkIns.map((ci) => {
                    const localDate = todayInGymTz(
                      timezone,
                      new Date(ci.checked_in_at),
                    );
                    const localTime = formatTime(ci.checked_in_at, clockStyle, {
                      timezone,
                    });
                    const withinStaffWindow =
                      Date.now() - Date.parse(ci.checked_in_at) <= 10 * 60_000;
                    const canVoid =
                      ci.status === "valid" && (isOwner || withinStaffWindow);

                    return (
                      <tr key={ci.id}>
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="font-semibold text-on-surface">
                              {formatEthiopianDate(localDate)} &bull;{" "}
                              {localTime}
                            </span>
                            <span className="text-[11px] text-on-surface-variant">
                              {localDate}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[12px] text-on-surface-variant">
                          {ci.source}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                              ci.outcome === "admitted"
                                ? "bg-[#dcfce7] text-[#15803d]"
                                : ci.outcome === "override"
                                  ? "bg-[#fef3c7] text-[#b45309]"
                                  : "bg-error-container text-on-error-container"
                            }`}
                          >
                            {ci.outcome}
                          </span>
                          {ci.override_reason && (
                            <p className="text-[11px] text-on-surface-variant mt-0.5">
                              Reason: {ci.override_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 capitalize text-on-surface">
                          {ci.status_at_scan}
                          {ci.days_left_at_scan !== null
                            ? ` (${ci.days_left_at_scan}d)`
                            : ""}
                        </td>
                        <td className="py-3 px-4">
                          {ci.status === "voided" ? (
                            <span className="text-[12px] font-semibold text-error">
                              Voided
                              {ci.void_reason ? ` (${ci.void_reason})` : ""}
                            </span>
                          ) : (
                            <span className="text-[12px] font-semibold text-[#15803d]">
                              Valid
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canVoid && (
                            <button
                              type="button"
                              onClick={() =>
                                openVoidModal({
                                  type: "check_in",
                                  id: ci.id,
                                  label: `${formatEthiopianDate(localDate)} at ${localTime}`,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-error-container/60 hover:bg-error-container text-on-error-container text-[11px] font-bold cursor-pointer"
                            >
                              Void
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Memberships & Payments */}
        {activeTab === "payments" && (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Period (Ethiopian / G.C.)</th>
                  <th className="py-3 px-4">Recorded Payment</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Correction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-[13px]">
                {memberships.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-on-surface-variant"
                    >
                      No memberships recorded yet.
                    </td>
                  </tr>
                ) : (
                  memberships.map((ms) => {
                    const payment = paymentByMembership.get(ms.id);
                    return (
                      <tr key={ms.id}>
                        <td className="py-3 px-4 font-semibold text-on-surface">
                          {ms.plan_name} ({ms.duration_days}d)
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="font-semibold text-on-surface">
                              {formatEthiopianDate(ms.start_date)} &rarr;{" "}
                              {formatEthiopianDate(ms.end_date)}
                            </span>
                            <span className="text-[11px] text-on-surface-variant">
                              {ms.start_date} to {ms.end_date}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {payment ? (
                            <div className="flex flex-col">
                              <span className="font-bold text-on-surface">
                                {payment.amount_birr.toLocaleString("en-US", {
                                  maximumFractionDigits: 2,
                                })}{" "}
                                ETB
                              </span>
                              {payment.amount_birr !==
                                payment.expected_amount_birr && (
                                <span className="text-[11px] text-[#b45309]">
                                  Plan price:{" "}
                                  {payment.expected_amount_birr.toLocaleString(
                                    "en-US",
                                    { maximumFractionDigits: 2 },
                                  )}{" "}
                                  ETB
                                </span>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 px-4 text-on-surface-variant">
                          {payment
                            ? formatPaymentMethod(payment.payment_method)
                            : "—"}
                        </td>
                        <td className="py-3 px-4">
                          {ms.status === "voided" ? (
                            <span className="text-[12px] font-semibold text-error">
                              Voided
                              {ms.void_reason ? ` (${ms.void_reason})` : ""}
                            </span>
                          ) : (
                            <span className="text-[12px] font-semibold text-[#15803d]">
                              Valid
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {payment && payment.status === "valid" && (
                            <button
                              type="button"
                              onClick={() =>
                                openVoidModal({
                                  type: "payment",
                                  id: payment.id,
                                  label: `${ms.plan_name} — ${payment.amount_birr} ETB`,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-error-container/60 hover:bg-error-container text-on-error-container text-[11px] font-bold cursor-pointer"
                            >
                              Void Payment
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Owner-only Audit Trail */}
        {isOwner && auditLogs !== null && activeTab === "audit" && (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 text-on-surface-variant text-[11px] uppercase tracking-wider font-bold">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-[13px]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 px-4 text-center text-on-surface-variant"
                    >
                      No audit entries recorded for this member yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => {
                    const localDate = todayInGymTz(
                      timezone,
                      new Date(log.created_at),
                    );
                    const localTime = formatTime(log.created_at, clockStyle, {
                      timezone,
                    });
                    return (
                      <tr key={log.id}>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-on-surface">
                            {formatEthiopianDate(localDate)} &bull; {localTime}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[12px] font-bold text-primary">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 text-on-surface-variant">
                          {log.entity_type}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-on-surface-variant">
                          {JSON.stringify(log.details)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Renewal Modal */}
      {renewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-xl p-6 flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[20px] font-bold text-on-surface">
                  Record renewal
                </h2>
                <p className="text-[12px] text-on-surface-variant">
                  {member.full_name} ({member.member_code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            {renewError && (
              <div
                role="alert"
                className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold"
              >
                {renewError}
              </div>
            )}

            <form onSubmit={handleRecordRenewal} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="renew-plan"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Plan
                </label>
                <select
                  id="renew-plan"
                  value={renewPlanId}
                  onChange={(e) => handleRenewPlanChange(e.target.value)}
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                >
                  {activePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} —{" "}
                      {p.price_birr.toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })}{" "}
                      ETB ({p.duration_days}d)
                    </option>
                  ))}
                </select>
              </div>

              <EthiopianDatePicker
                idPrefix="renew-start"
                label="Start Date (Ethiopian)"
                value={renewStartDate}
                minDate={minCustomStart}
                maxDate={maxCustomStart}
                onChange={setRenewStartDate}
              />

              {renewEndDate && (
                <div className="bg-surface-container-low rounded-xl px-3.5 py-2.5 text-[12px] text-on-surface-variant">
                  New expiry:{" "}
                  <strong className="text-on-surface">
                    {formatEthiopianDate(renewEndDate)}
                  </strong>{" "}
                  ({renewEndDate})
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="renew-method"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Payment Method
                  </label>
                  <select
                    id="renew-method"
                    value={renewMethod}
                    onChange={(e) =>
                      setRenewMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  >
                    <option value="cash">Cash</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                  <span className="text-[11px] text-on-surface-variant">
                    Record how the gym received the payment
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="renew-amount"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Amount (ETB)
                  </label>
                  <input
                    id="renew-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={renewAmount}
                    onChange={(e) => setRenewAmount(e.target.value)}
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              {renewAmountMismatch && selectedRenewPlan && (
                <div className="rounded-xl bg-[#fef3c7] text-[#b45309] px-3.5 py-2.5 text-[12px] font-semibold">
                  Amount differs from plan price (
                  {selectedRenewPlan.price_birr} ETB). Both recorded and
                  expected amounts will be stored.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRenewOpen(false)}
                  className="h-11 px-4 rounded-xl bg-surface-container-high text-on-surface font-semibold text-[13px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renewBusy}
                  className="h-11 px-5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[13px] disabled:opacity-60 cursor-pointer"
                >
                  {renewBusy ? "Saving..." : "Confirm Renewal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Void Confirmation Modal */}
      {voidTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-xs"
        >
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-xl p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-on-surface">
                {voidTarget.type === "check_in"
                  ? "Void Check-In"
                  : "Void Payment"}
              </h2>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <p className="text-[13px] text-on-surface-variant">
              {voidTarget.type === "payment"
                ? `Voiding "${voidTarget.label}" will also void the linked membership.`
                : `Void check-in from ${voidTarget.label}.`}
            </p>

            {voidError && (
              <div
                role="alert"
                className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold"
              >
                {voidError}
              </div>
            )}

            <form onSubmit={handleConfirmVoid} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="void-reason"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Reason (Required)
                </label>
                <input
                  id="void-reason"
                  type="text"
                  autoFocus
                  required
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Enter reason for voiding"
                  className="w-full h-[48px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="h-10 px-4 rounded-xl bg-surface-container-high text-on-surface font-semibold text-[13px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={voidBusy}
                  className="h-10 px-4 rounded-xl bg-error text-on-error font-semibold text-[13px] disabled:opacity-60 cursor-pointer"
                >
                  {voidBusy ? "Voiding..." : "Confirm Void"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable QR Card Modal */}
      {printOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-xs print:static print:bg-white print:p-0"
        >
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-xl p-6 flex flex-col gap-5 print:shadow-none print:border-2 print:border-on-surface">
            <div className="no-print flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-on-surface">
                Printable Member Pass
              </h2>
              <button
                type="button"
                onClick={() => setPrintOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-surface-container pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center overflow-hidden">
                  {gymLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={gymLogoUrl}
                      alt={`${gymName} logo`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="material-symbols-outlined text-on-primary text-[20px]">
                      fitness_center
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-[16px] font-extrabold text-on-surface">
                    {gymName}
                  </p>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Member Check-In Pass
                  </p>
                </div>
              </div>
              <StatusPill
                status={status}
                daysLeft={daysLeft}
                isLastDay={isLastDay}
              />
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="p-3 rounded-xl bg-white border-2 border-outline-variant/60 flex flex-col items-center gap-1.5 flex-shrink-0">
                <QRCodeSVG
                  value={member.member_code}
                  size={150}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#000000"
                />
                <span className="font-mono text-[14px] font-extrabold tracking-widest text-on-surface">
                  {member.member_code}
                </span>
              </div>

              <div className="flex-1 flex flex-col gap-2 text-center sm:text-left">
                <p className="text-[20px] font-extrabold text-on-surface">
                  {member.full_name}
                </p>
                <p className="text-[13px] font-semibold text-on-surface-variant">
                  {member.phone}
                </p>
                <p className="text-[13px] text-on-surface">
                  Plan: <strong>{currentPlanName ?? "—"}</strong>
                </p>
                <p className="text-[13px] text-on-surface">
                  Valid Until:{" "}
                  <strong>
                    {effectiveEndDate
                      ? formatEthiopianDate(effectiveEndDate)
                      : "—"}
                  </strong>
                </p>
              </div>
            </div>

            <div className="no-print flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPrintOpen(false)}
                className="h-10 px-4 rounded-xl bg-surface-container-high text-on-surface font-semibold text-[13px] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-10 px-4 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[13px] flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  print
                </span>
                <span>Print Pass</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
