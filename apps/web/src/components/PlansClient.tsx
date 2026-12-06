"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export interface PlanWithRoster {
  id: string;
  gym_id: string;
  name: string;
  duration_days: number;
  price_birr: number;
  is_active: boolean;
  active_membership_count: number;
}

interface PlansClientProps {
  gymId: string;
  gymName: string;
  plans: PlanWithRoster[];
}

const DURATION_PRESETS = [
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "180d", days: 180 },
  { label: "365d", days: 365 },
];

export function PlansClient({ gymId, gymName, plans }: PlansClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanWithRoster | null>(null);
  const [name, setName] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  const [priceBirr, setPriceBirr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const activeCount = plans.filter((p) => p.is_active).length;
  const pausedCount = plans.length - activeCount;

  function openCreateModal() {
    setEditingPlan(null);
    setName("");
    setDurationDays("30");
    setPriceBirr("");
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(plan: PlanWithRoster) {
    setEditingPlan(plan);
    setName(plan.name);
    setDurationDays(String(plan.duration_days));
    setPriceBirr(String(plan.price_birr));
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function handleSavePlan(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    const trimmedName = name.trim();
    const parsedDays = Number.parseInt(durationDays, 10);
    const parsedPrice = Number.parseFloat(priceBirr);

    if (!trimmedName) {
      setErrorMsg("Plan name is required.");
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
      setErrorMsg("Duration must be a whole number greater than 0 days.");
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setErrorMsg("Price (ETB) must be 0 or greater.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      if (editingPlan) {
        const { error } = await supabase.rpc("update_plan", {
          p_gym_id: gymId,
          p_plan_id: editingPlan.id,
          p_name: trimmedName,
          p_duration_days: parsedDays,
          p_price_birr: parsedPrice,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        setFeedbackMsg(`Updated "${trimmedName}".`);
      } else {
        const { error } = await supabase.rpc("create_plan", {
          p_gym_id: gymId,
          p_name: trimmedName,
          p_duration_days: parsedDays,
          p_price_birr: parsedPrice,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        setFeedbackMsg(`Created "${trimmedName}".`);
      }

      setModalOpen(false);
      router.refresh();
    } catch {
      setErrorMsg("Unable to save plan. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(plan: PlanWithRoster) {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setTogglingId(plan.id);
    try {
      const supabase = createClient();
      const nextActive = !plan.is_active;
      const { error } = await supabase.rpc("set_plan_active", {
        p_gym_id: gymId,
        p_plan_id: plan.id,
        p_is_active: nextActive,
      });
      if (error) {
        setFeedbackMsg(null);
        setErrorMsg(error.message);
        return;
      }
      setFeedbackMsg(
        nextActive
          ? `"${plan.name}" is now active.`
          : `"${plan.name}" is now paused.`,
      );
      router.refresh();
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full flex flex-col gap-6">
      {/* Top Meta Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[11px] uppercase tracking-wider font-bold">
              Tier Management
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-outline-variant" />
            <span className="text-[11px] text-on-surface-variant font-semibold truncate">
              {gymName}
            </span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-on-surface tracking-tight leading-tight">
            Membership Plans &amp; Pricing
          </h1>
          <p className="text-[14px] text-on-surface-variant max-w-2xl">
            Configure membership durations and Ethiopian Birr (ETB) rates used
            when recording registrations and renewals at the front desk.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="h-12 px-5 rounded-xl bg-primary-container text-on-primary hover:bg-primary transition-all flex items-center justify-center gap-1.5 font-semibold text-[14px] shadow-md shadow-primary/15 cursor-pointer self-start lg:self-auto"
        >
          <span className="material-symbols-outlined text-[20px]">add</span>
          <span>Create New Plan</span>
        </button>
      </div>

      {/* Status Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[20px]">loyalty</span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Total Plans
            </span>
            <span className="text-[22px] font-extrabold text-on-surface leading-tight">
              {plans.length}
            </span>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#dcfce7] text-[#15803d] flex items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[20px]">
              check_circle
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Active Plans
            </span>
            <span className="text-[22px] font-extrabold text-on-surface leading-tight">
              {activeCount}
            </span>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#fef3c7] text-[#b45309] flex items-center justify-center flex-shrink-0">
            <span className="material-symbols-outlined text-[20px]">
              pause_circle
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Paused Plans
            </span>
            <span className="text-[22px] font-extrabold text-on-surface leading-tight">
              {pausedCount}
            </span>
          </div>
        </div>
      </div>

      {feedbackMsg && (
        <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && !modalOpen && (
        <div
          role="alert"
          className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Plans Card Grid */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[22px]">
              view_carousel
            </span>
            <h2 className="text-[20px] font-bold text-on-surface tracking-tight">
              Membership Tiers
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface text-[11px] font-bold">
              {activeCount} Active
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="bg-surface-container-lowest rounded-xl p-5 shadow-md flex flex-col justify-between relative overflow-hidden transition-all"
            >
              <div
                className={`absolute top-0 right-0 left-0 h-1.5 ${
                  plan.is_active ? "bg-primary-container" : "bg-outline-variant"
                }`}
              />

              <div className="flex flex-col gap-4 pt-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-1 min-w-0">
                    <span
                      className={`self-start inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider ${
                        plan.is_active
                          ? "bg-[#dcfce7] text-[#15803d]"
                          : "bg-[#fef3c7] text-[#b45309]"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          plan.is_active ? "bg-[#16a34a]" : "bg-[#f59e0b]"
                        }`}
                      />
                      {plan.is_active ? "Active" : "Paused"}
                    </span>
                    <h3 className="text-[20px] font-extrabold text-on-surface truncate">
                      {plan.name}
                    </h3>
                  </div>
                </div>

                {/* Price & Duration */}
                <div className="bg-surface-container-low p-3 rounded-xl flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-[28px] font-black text-primary tracking-tight">
                      {Number(plan.price_birr).toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="text-[14px] font-semibold text-on-surface-variant ml-1">
                      ETB
                    </span>
                  </div>
                  <span className="text-[12px] text-on-surface-variant font-semibold">
                    / {plan.duration_days}{" "}
                    {plan.duration_days === 1 ? "Day" : "Days"}
                  </span>
                </div>

                {/* Real Active Roster Count */}
                <div className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        plan.active_membership_count > 0
                          ? "bg-[#16a34a]"
                          : "bg-outline-variant"
                      }`}
                    />
                    <div className="flex flex-col">
                      <span className="text-[11px] text-on-surface-variant font-bold uppercase tracking-wider leading-tight">
                        Active Roster
                      </span>
                      <span className="text-[14px] font-semibold text-on-surface">
                        {plan.active_membership_count}{" "}
                        {plan.active_membership_count === 1
                          ? "Active Membership"
                          : "Active Memberships"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Actions */}
              <div className="pt-4 mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(plan)}
                  className="flex-1 h-10 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-[13px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    edit
                  </span>
                  <span>Edit Plan</span>
                </button>
                <button
                  type="button"
                  disabled={togglingId === plan.id}
                  onClick={() => handleToggleActive(plan)}
                  title={plan.is_active ? "Pause plan" : "Activate plan"}
                  className={`h-10 px-3 rounded-xl font-semibold text-[13px] transition-colors flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 ${
                    plan.is_active
                      ? "bg-surface-container-low hover:bg-[#fef3c7] text-on-surface-variant hover:text-[#b45309]"
                      : "bg-[#dcfce7] hover:bg-[#bbf7d0] text-[#15803d]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {plan.is_active ? "pause" : "play_arrow"}
                  </span>
                  <span>{plan.is_active ? "Pause" : "Activate"}</span>
                </button>
              </div>
            </div>
          ))}

          {/* Add Plan Card */}
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-surface-container-low/70 hover:bg-surface-container-lowest rounded-xl p-6 border-2 border-dashed border-outline-variant hover:border-primary-container transition-all flex flex-col items-center justify-center text-center gap-3 min-h-[260px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full bg-surface-container-lowest shadow-sm flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[26px]">add</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[18px] font-bold text-on-surface">
                Add Membership Plan
              </span>
              <span className="text-[13px] text-on-surface-variant max-w-[220px]">
                Define a new plan duration and ETB price for front-desk
                registrations.
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-xs"
        >
          <div className="w-full max-w-md bg-surface-container-lowest rounded-xl shadow-xl p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h2
                id="plan-modal-title"
                className="text-[20px] font-bold text-on-surface"
              >
                {editingPlan ? "Edit Plan" : "Create New Plan"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSavePlan} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="plan-name"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Plan Name
                </label>
                <input
                  id="plan-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Monthly Unlimited"
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="plan-duration"
                    className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                  >
                    Duration (Days)
                  </label>
                  <div className="flex items-center gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setDurationDays(String(preset.days))}
                        className="px-2 py-0.5 rounded-md bg-surface-container-high hover:bg-secondary-container text-on-surface text-[11px] font-bold cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="plan-duration"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="plan-price"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Price (ETB)
                </label>
                <input
                  id="plan-price"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={priceBirr}
                  onChange={(e) => setPriceBirr(e.target.value)}
                  placeholder="1500"
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-11 px-4 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-[14px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 px-5 rounded-xl bg-primary-container hover:bg-primary text-on-primary font-semibold text-[14px] disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? "Saving..."
                    : editingPlan
                      ? "Save Changes"
                      : "Create Plan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
