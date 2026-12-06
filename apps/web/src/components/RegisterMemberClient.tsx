"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  ETHIOPIAN_PHONE_REGEX,
  addDays,
  calculateEndDate,
} from "@gympass/shared";
import {
  ETHIOPIAN_MONTH_NAMES_EN,
  toEthiopian,
} from "@gympass/shared/calendar";
import { createClient } from "@/lib/supabase/client";
import { EthiopianDatePicker } from "@/components/EthiopianDatePicker";

export interface ActivePlanOption {
  id: string;
  name: string;
  duration_days: number;
  price_birr: number;
}

interface RegisterMemberClientProps {
  gymId: string;
  gymName: string;
  gymLogoUrl: string | null;
  todayIso: string;
  plans: ActivePlanOption[];
}

interface CreatedMemberCardData {
  memberId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  planName: string;
  startDate: string;
  endDate: string;
  amountBirr: number;
  expectedAmountBirr: number;
}

type PaymentMethod = "cash" | "mobile_money" | "bank_transfer";

function formatEthiopianDisplay(isoDate: string): string {
  const eth = toEthiopian(isoDate);
  const monthName = ETHIOPIAN_MONTH_NAMES_EN[eth.month - 1] ?? `Month ${eth.month}`;
  return `${monthName} ${eth.day}, ${eth.year} E.C.`;
}

function normalizePhoneInput(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, "");
  if (trimmed.startsWith("+251")) return trimmed;
  if (trimmed.startsWith("09") || trimmed.startsWith("07")) {
    return `+251${trimmed.slice(1)}`;
  }
  if (/^[79]\d{8}$/.test(trimmed)) {
    return `+251${trimmed}`;
  }
  return trimmed;
}

export function RegisterMemberClient({
  gymId,
  gymName,
  gymLogoUrl,
  todayIso,
  plans,
}: RegisterMemberClientProps) {
  const minStartDate = addDays(todayIso, -30);
  const maxStartDate = addDays(todayIso, 30);

  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+251");
  const [selectedPlanId, setSelectedPlanId] = useState(plans[0]?.id ?? "");
  const [startDate, setStartDate] = useState(todayIso);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [amountBirr, setAmountBirr] = useState(
    plans[0] ? String(plans[0].price_birr) : "",
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [existingMemberId, setExistingMemberId] = useState<string | null>(null);
  const [createdCard, setCreatedCard] = useState<CreatedMemberCardData | null>(
    null,
  );

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const previewEndDate = selectedPlan
    ? calculateEndDate(startDate, selectedPlan.duration_days)
    : null;
  const parsedAmount = Number.parseFloat(amountBirr);
  const amountMismatch =
    selectedPlan !== null &&
    !Number.isNaN(parsedAmount) &&
    parsedAmount > 0 &&
    Math.abs(parsedAmount - selectedPlan.price_birr) > 0.009;

  function handlePlanChange(planId: string) {
    setSelectedPlanId(planId);
    const plan = plans.find((p) => p.id === planId);
    if (plan) {
      setAmountBirr(String(plan.price_birr));
    }
  }

  function handleResetForNext() {
    setCreatedCard(null);
    setExistingMemberId(null);
    setErrorMsg(null);
    setFullName("");
    setPhone("+251");
    setStartDate(todayIso);
    setPaymentMethod("cash");
    if (plans[0]) {
      setSelectedPlanId(plans[0].id);
      setAmountBirr(String(plans[0].price_birr));
    }
    setRequestId(crypto.randomUUID());
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setExistingMemberId(null);

    const trimmedName = fullName.trim();
    const normalizedPhone = normalizePhoneInput(phone);
    setPhone(normalizedPhone);

    if (!trimmedName) {
      setErrorMsg("Member full name is required.");
      return;
    }
    if (!ETHIOPIAN_PHONE_REGEX.test(normalizedPhone)) {
      setErrorMsg(
        "Enter a valid Ethiopian mobile number (+2519XXXXXXXX or +2517XXXXXXXX).",
      );
      return;
    }
    if (!selectedPlan) {
      setErrorMsg("Select an active membership plan.");
      return;
    }
    if (startDate < minStartDate || startDate > maxStartDate) {
      setErrorMsg(
        `Start date must be within 30 days of today (${minStartDate} to ${maxStartDate}).`,
      );
      return;
    }
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg("Recorded amount must be greater than 0 ETB.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("register_member", {
        p_gym_id: gymId,
        p_request_id: requestId,
        p_full_name: trimmedName,
        p_phone: normalizedPhone,
        p_photo_path: null,
        p_plan_id: selectedPlan.id,
        p_amount_birr: parsedAmount,
        p_payment_method: paymentMethod,
        p_start_date: startDate,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      const payload = data as {
        result: "created" | "exists";
        member_id: string;
        member_code?: string;
        start_date?: string;
        end_date?: string;
        plan_name?: string;
        amount_birr?: number;
        expected_amount_birr?: number;
      };

      if (payload.result === "exists") {
        setExistingMemberId(payload.member_id);
        setRequestId(crypto.randomUUID());
        return;
      }

      setCreatedCard({
        memberId: payload.member_id,
        memberCode: payload.member_code ?? "",
        fullName: trimmedName,
        phone: normalizedPhone,
        planName: payload.plan_name ?? selectedPlan.name,
        startDate: payload.start_date ?? startDate,
        endDate: payload.end_date ?? previewEndDate ?? startDate,
        amountBirr: Number(payload.amount_birr ?? parsedAmount),
        expectedAmountBirr: Number(
          payload.expected_amount_birr ?? selectedPlan.price_birr,
        ),
      });
    } catch {
      setErrorMsg("Unable to register member. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (createdCard) {
    return (
      <div className="p-4 sm:p-6 max-w-3xl mx-auto w-full flex flex-col gap-6">
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="self-start px-2.5 py-0.5 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-bold uppercase tracking-wider">
              Registration Recorded
            </span>
            <h1 className="text-[26px] font-extrabold text-on-surface tracking-tight">
              Member Card &amp; Check-In QR
            </h1>
            <p className="text-[14px] text-on-surface-variant">
              Print or share this pass so the member can check in at the front
              desk.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-11 px-4 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[14px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                print
              </span>
              <span>Print Member Card</span>
            </button>
            <button
              type="button"
              onClick={handleResetForNext}
              className="h-11 px-4 rounded-xl bg-surface-container-lowest hover:bg-surface-container-high text-on-surface font-semibold text-[14px] shadow-sm cursor-pointer"
            >
              Register Another
            </button>
          </div>
        </div>

        {/* Printable Member Card */}
        <div className="bg-surface-container-lowest rounded-2xl shadow-md border border-outline-variant/40 p-6 sm:p-8 flex flex-col gap-6 print:shadow-none print:border-2 print:border-on-surface">
          <div className="flex items-center justify-between gap-4 border-b border-surface-container pb-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-primary-container flex items-center justify-center overflow-hidden flex-shrink-0">
                {gymLogoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={gymLogoUrl}
                    alt={`${gymName} logo`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="material-symbols-outlined text-on-primary text-[24px]">
                    fitness_center
                  </span>
                )}
              </div>
              <div className="flex flex-col">
                <span className="text-[18px] font-extrabold text-on-surface">
                  {gymName}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Official Member Check-In Pass
                </span>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#dcfce7] text-[#15803d] text-[11px] font-extrabold uppercase tracking-wider">
              Active
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            {/* High-Contrast QR Box */}
            <div className="p-4 rounded-2xl bg-white border-2 border-outline-variant/60 flex flex-col items-center gap-2 flex-shrink-0">
              <QRCodeSVG
                value={createdCard.memberCode}
                size={168}
                level="M"
                bgColor="#ffffff"
                fgColor="#000000"
              />
              <span className="font-mono text-[16px] font-extrabold tracking-widest text-on-surface">
                {createdCard.memberCode}
              </span>
            </div>

            {/* Member & Plan Details */}
            <div className="flex-1 w-full flex flex-col gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Member Name
                </span>
                <p className="text-[22px] font-extrabold text-on-surface leading-tight">
                  {createdCard.fullName}
                </p>
                <p className="text-[14px] font-semibold text-on-surface-variant">
                  {createdCard.phone}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="bg-surface-container-low rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Plan
                  </span>
                  <p className="text-[15px] font-bold text-primary">
                    {createdCard.planName}
                  </p>
                </div>
                <div className="bg-surface-container-low rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Recorded Payment
                  </span>
                  <p className="text-[15px] font-bold text-on-surface">
                    {createdCard.amountBirr.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}{" "}
                    ETB
                  </p>
                </div>
                <div className="bg-surface-container-low rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Start Date
                  </span>
                  <p className="text-[14px] font-bold text-on-surface">
                    {formatEthiopianDisplay(createdCard.startDate)}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {createdCard.startDate}
                  </p>
                </div>
                <div className="bg-surface-container-low rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Valid Through
                  </span>
                  <p className="text-[14px] font-bold text-on-surface">
                    {formatEthiopianDisplay(createdCard.endDate)}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    {createdCard.endDate}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto w-full flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 text-on-surface-variant text-[12px] font-semibold uppercase tracking-wider">
            <span>Members</span>
            <span>/</span>
            <span className="text-primary font-bold">Register New Member</span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-on-surface tracking-tight leading-tight">
            Register Member
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Create a member profile, initial membership, and front-desk payment
            record for {gymName}.
          </p>
        </div>
      </div>

      {plans.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-3">
          <h2 className="text-[18px] font-bold text-on-surface">
            No Active Plans Available
          </h2>
          <p className="text-[14px] text-on-surface-variant">
            An owner must create or activate at least one membership plan before
            registering new members.
          </p>
          <div>
            <Link
              href="/plans"
              className="inline-flex h-11 px-4 rounded-xl bg-primary-container text-on-primary font-semibold text-[14px] items-center gap-1.5"
            >
              <span>Go to Plans</span>
            </Link>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6"
        >
          {/* Left Form Column (8 cols) */}
          <div className="xl:col-span-8 flex flex-col gap-6">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px]">
                  error
                </span>
                <span>{errorMsg}</span>
              </div>
            )}

            {existingMemberId && (
              <div className="rounded-xl bg-[#fef3c7] text-[#b45309] px-4 py-3 text-[13px] font-semibold flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">
                    info
                  </span>
                  <span>
                    A member with phone {phone} already exists in this gym.
                  </span>
                </div>
                <Link
                  href={`/members/${existingMemberId}`}
                  className="px-3 py-1.5 rounded-lg bg-[#b45309] text-white text-[12px] font-bold"
                >
                  Open Existing Member
                </Link>
              </div>
            )}

            {/* Member Details */}
            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-4">
              <h2 className="text-[18px] font-bold text-on-surface">
                Member Details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="member-name"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Full Name
                  </label>
                  <input
                    id="member-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Selam Tesfaye"
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="member-phone"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Mobile Number (+251)
                  </label>
                  <input
                    id="member-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251911223344"
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>

            {/* Plan & Start Date */}
            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-4">
              <h2 className="text-[18px] font-bold text-on-surface">
                Membership Plan &amp; Start Date
              </h2>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="member-plan"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Select Plan
                </label>
                <select
                  id="member-plan"
                  value={selectedPlanId}
                  onChange={(e) => handlePlanChange(e.target.value)}
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary cursor-pointer"
                >
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} —{" "}
                      {plan.price_birr.toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })}{" "}
                      ETB ({plan.duration_days} days)
                    </option>
                  ))}
                </select>
              </div>

              <EthiopianDatePicker
                label="Start Date (Ethiopian Calendar)"
                value={startDate}
                minDate={minStartDate}
                maxDate={maxStartDate}
                onChange={setStartDate}
              />
            </div>

            {/* Recorded Payment */}
            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[18px] font-bold text-on-surface">
                  Front-Desk Payment Record
                </h2>
                <p className="text-[12px] text-on-surface-variant">
                  Record how the gym received the payment outside the software.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="payment-method"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Payment Method
                  </label>
                  <select
                    id="payment-method"
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="cash">Cash</option>
                    <option value="mobile_money">Mobile Money</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="payment-amount"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Amount Received (ETB)
                  </label>
                  <input
                    id="payment-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amountBirr}
                    onChange={(e) => setAmountBirr(e.target.value)}
                    className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              {amountMismatch && selectedPlan && (
                <div className="rounded-xl bg-[#fef3c7] text-[#b45309] px-3.5 py-2.5 text-[12px] font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">
                    warning
                  </span>
                  <span>
                    Amount differs from plan price (
                    {selectedPlan.price_birr.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}{" "}
                    ETB). Both recorded and expected amounts will be stored.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Summary Column (4 cols) */}
          <div className="xl:col-span-4 flex flex-col gap-4">
            <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-4 sticky top-24">
              <h2 className="text-[16px] font-bold text-on-surface">
                Registration Summary
              </h2>

              <div className="bg-surface-container-low rounded-xl p-3 flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Selected Plan
                </span>
                <span className="text-[15px] font-bold text-on-surface">
                  {selectedPlan?.name ?? "—"}
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  {selectedPlan
                    ? `${selectedPlan.duration_days} inclusive days`
                    : ""}
                </span>
              </div>

              <div className="bg-surface-container-low rounded-xl p-3 flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Membership Window (Ethiopian)
                </span>
                <span className="text-[13px] font-bold text-on-surface">
                  {formatEthiopianDisplay(startDate)}
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  to{" "}
                  {previewEndDate
                    ? formatEthiopianDisplay(previewEndDate)
                    : "—"}
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[14px] shadow-md transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  person_add
                </span>
                <span>
                  {submitting ? "Registering..." : "Register Member"}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
