"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ETHIOPIAN_MONTH_NAMES_EN,
  ETHIOPIAN_PHONE_REGEX,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import { SignOutButton } from "@/components/SignOutButton";
import {
  AdminPassBillingSection,
  type PlatformPassBillingRow,
} from "@/components/AdminPassBillingSection";
import {
  PublicProfileEditorCard,
  type PublicProfileEditorInitial,
} from "@/components/PublicProfileEditorCard";

export interface AdminGymOverviewRow {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  billing_rate_birr: number;
  created_at: string;
  active_member_count: number;
  total_member_count: number;
  owner_name: string | null;
  owner_phone: string | null;
  owner_linked: boolean;
  latest_billing_eth_year: number | null;
  latest_billing_eth_month: number | null;
  latest_billing_status: "draft" | "sent" | "paid" | null;
  latest_billing_amount_birr: number | null;
}

export interface AdminBillingPeriodRow {
  id: string;
  gym_id: string;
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

interface PlatformAdminClientProps {
  gyms: AdminGymOverviewRow[];
  billingPeriods: AdminBillingPeriodRow[];
  passBillingRows: PlatformPassBillingRow[];
  defaultPeriodYm: string;
  loadWarnings?: string[];
  minScannerVersion: string;
  configUpdatedAt: string | null;
  defaultEthYear: number;
  defaultEthMonth: number;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function getMonthLabel(m: number): string {
  const name = ETHIOPIAN_MONTH_NAMES_EN[m - 1] ?? `Month ${m}`;
  return m === 12 ? `${name} + Pagume` : name;
}

export function PlatformAdminClient({
  gyms,
  billingPeriods,
  passBillingRows,
  defaultPeriodYm,
  loadWarnings = [],
  minScannerVersion,
  configUpdatedAt,
  defaultEthYear,
  defaultEthMonth,
}: PlatformAdminClientProps) {
  const router = useRouter();

  // Create Gym form state
  const [gymName, setGymName] = useState("");
  const [gymSlug, setGymSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("+251");
  const [timezone, setTimezone] = useState("Africa/Addis_Ababa");
  const [billingRate, setBillingRate] = useState("100");
  const [seedPlans, setSeedPlans] = useState(true);
  const [creatingGym, setCreatingGym] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Per-gym billing rate edits
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const g of gyms) map[g.id] = String(g.billing_rate_birr);
    return map;
  });
  const [savingRateId, setSavingRateId] = useState<string | null>(null);
  const [rateMsg, setRateMsg] = useState<string | null>(null);
  const [rateErr, setRateErr] = useState<string | null>(null);

  // Finalize billing period form
  const [finalizeGymId, setFinalizeGymId] = useState(gyms[0]?.id ?? "");
  const [finalizeYear, setFinalizeYear] = useState(String(defaultEthYear));
  const [finalizeMonth, setFinalizeMonth] = useState(String(defaultEthMonth));
  const [finalizing, setFinalizing] = useState(false);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);
  const [billingErr, setBillingErr] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // App config form
  const [minVerDraft, setMinVerDraft] = useState(minScannerVersion);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [configErr, setConfigErr] = useState<string | null>(null);

  // Public landing page editor modal (F28)
  const [editingLanding, setEditingLanding] =
    useState<PublicProfileEditorInitial | null>(null);
  const [loadingLandingId, setLoadingLandingId] = useState<string | null>(null);

  async function handleOpenLandingEditor(g: AdminGymOverviewRow) {
    setLoadingLandingId(g.id);
    try {
      const supabase = createClient();
      const { data } = await supabase.rpc("get_public_gym_landing", {
        p_slug: g.slug,
      });
      const row =
        Array.isArray(data) && data.length > 0
          ? (data[0] as Record<string, unknown>)
          : null;
      setEditingLanding({
        gymId: g.id,
        gymName: g.name,
        gymSlug: g.slug,
        tagline: (row?.tagline as string | null) ?? null,
        description: (row?.description as string | null) ?? null,
        address_text: (row?.address_text as string | null) ?? null,
        google_maps_url: (row?.google_maps_url as string | null) ?? null,
        phone_public: (row?.phone_public as string | null) ?? null,
        telegram_handle: (row?.telegram_handle as string | null) ?? null,
        tiktok_handle: (row?.tiktok_handle as string | null) ?? null,
        operating_hours:
          row?.operating_hours && typeof row.operating_hours === "object"
            ? (row.operating_hours as PublicProfileEditorInitial["operating_hours"])
            : null,
        amenities: Array.isArray(row?.amenities)
          ? row.amenities.filter((a): a is string => typeof a === "string")
          : [],
        hero_image_url: (row?.hero_image_url as string | null) ?? null,
      });
    } finally {
      setLoadingLandingId(null);
    }
  }

  const gymNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of gyms) map.set(g.id, g.name);
    return map;
  }, [gyms]);

  async function handleCreateGym(e: FormEvent) {
    e.preventDefault();
    setCreateMsg(null);
    setCreateErr(null);

    const cleanedPhone = ownerPhone.trim();
    if (!ETHIOPIAN_PHONE_REGEX.test(cleanedPhone)) {
      setCreateErr("Owner phone must match +2519XXXXXXXX or +2517XXXXXXXX.");
      return;
    }

    const parsedRate = Number(billingRate);
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setCreateErr("Billing rate must be a non-negative number.");
      return;
    }

    setCreatingGym(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("platform_create_gym", {
        p_name: gymName.trim(),
        p_slug: gymSlug.trim().toLowerCase(),
        p_owner_full_name: ownerName.trim(),
        p_owner_phone: cleanedPhone,
        p_timezone: timezone.trim() || "Africa/Addis_Ababa",
        p_billing_rate_birr: parsedRate,
        p_seed_default_plans: seedPlans,
      });

      if (error) {
        setCreateErr(error.message);
        return;
      }

      const res = data as { name: string; slug: string; plans_created: number };
      setCreateMsg(
        `Created "${res.name}" (/m/${res.slug}) with ${res.plans_created} starter plans.`,
      );
      setGymName("");
      setGymSlug("");
      setSlugTouched(false);
      setOwnerName("");
      setOwnerPhone("+251");
      router.refresh();
    } catch {
      setCreateErr("Unable to create gym. Please try again.");
    } finally {
      setCreatingGym(false);
    }
  }

  async function handleSaveBillingRate(gymId: string) {
    setRateMsg(null);
    setRateErr(null);
    const parsed = Number(rateDrafts[gymId]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setRateErr("Billing rate must be >= 0.");
      return;
    }

    setSavingRateId(gymId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("platform_update_gym_billing_rate", {
        p_gym_id: gymId,
        p_billing_rate_birr: parsed,
      });
      if (error) {
        setRateErr(error.message);
        return;
      }
      setRateMsg(
        `Updated billing rate for ${gymNameById.get(gymId) ?? "gym"} to ${parsed.toFixed(2)} ETB.`,
      );
      router.refresh();
    } finally {
      setSavingRateId(null);
    }
  }

  async function handleFinalizePeriod(e: FormEvent) {
    e.preventDefault();
    setBillingMsg(null);
    setBillingErr(null);

    if (!finalizeGymId) {
      setBillingErr("Select a gym to finalize.");
      return;
    }

    setFinalizing(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("finalize_billing_period", {
        p_gym_id: finalizeGymId,
        p_eth_year: Number(finalizeYear),
        p_eth_month: Number(finalizeMonth),
      });
      if (error) {
        setBillingErr(error.message);
        return;
      }
      const bp = data as { member_count: number; amount_birr: number };
      setBillingMsg(
        `Finalized period: ${bp.member_count} billable members (${Number(bp.amount_birr).toFixed(2)} ETB).`,
      );
      router.refresh();
    } finally {
      setFinalizing(false);
    }
  }

  async function handleStatusChange(
    periodId: string,
    nextStatus: "draft" | "sent" | "paid",
  ) {
    setBillingMsg(null);
    setBillingErr(null);
    setUpdatingStatusId(periodId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_billing_period_status", {
        p_billing_period_id: periodId,
        p_status: nextStatus,
      });
      if (error) {
        setBillingErr(error.message);
        return;
      }
      setBillingMsg(`Updated billing period status to "${nextStatus}".`);
      router.refresh();
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleSaveAppConfig(e: FormEvent) {
    e.preventDefault();
    setConfigMsg(null);
    setConfigErr(null);

    if (!/^\d+\.\d+\.\d+$/.test(minVerDraft.trim())) {
      setConfigErr("Version must match semver (e.g. 1.0.0).");
      return;
    }

    setSavingConfig(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("platform_update_app_config", {
        p_min_scanner_version: minVerDraft.trim(),
      });
      if (error) {
        setConfigErr(error.message);
        return;
      }
      setConfigMsg(`Updated min_scanner_version to ${minVerDraft.trim()}.`);
      router.refresh();
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <header className="bg-surface-container-lowest border-b border-outline-variant/40 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">
              admin_panel_settings
            </span>
          </div>
          <div>
            <h1 className="text-[16px] font-extrabold leading-tight">
              GymLink Platform Operator
            </h1>
            <p className="text-[11px] text-on-surface-variant font-semibold uppercase tracking-wider">
              Restricted · Platform Admins Only
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="h-9 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-[12px] font-bold flex items-center gap-1"
          >
            Dashboard
          </Link>
          <SignOutButton />
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6">
        {loadWarnings.length > 0 ? (
          <div className="rounded-xl bg-[#FEF3C7] border border-[#FCD34D] px-4 py-3 text-[13px] text-[#92400E] flex flex-col gap-1">
            <p className="font-extrabold">
              Some admin queries returned warnings:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {loadWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* F27: B2B2C Monthly Pass Billing & Settlements (100 ETB/Member) */}
        <AdminPassBillingSection
          initialRows={passBillingRows}
          defaultPeriodYm={defaultPeriodYm}
        />

        {/* Top Row: Create Gym + App Config */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateGym}
            className="lg:col-span-8 bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex flex-col gap-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-primary text-[22px]">
                add_business
              </span>
              <h2 className="text-[18px] font-bold">Onboard New Gym</h2>
            </div>

            {createMsg ? (
              <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-2.5 text-[13px] font-semibold">
                {createMsg}
              </div>
            ) : null}
            {createErr ? (
              <div className="rounded-xl bg-error-container text-on-error-container px-4 py-2.5 text-[13px] font-semibold">
                {createErr}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Gym Name
                </label>
                <input
                  type="text"
                  required
                  value={gymName}
                  onChange={(e) => {
                    setGymName(e.target.value);
                    if (!slugTouched) setGymSlug(slugify(e.target.value));
                  }}
                  placeholder="Bole Iron Fitness"
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-semibold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  URL Slug
                </label>
                <input
                  type="text"
                  required
                  value={gymSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setGymSlug(e.target.value.toLowerCase());
                  }}
                  placeholder="bole-iron-fitness"
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono font-semibold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Initial Owner Full Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Dawit Tadesse"
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-semibold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Owner Phone (+251)
                </label>
                <input
                  type="tel"
                  required
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="+251911223344"
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono font-semibold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Timezone
                </label>
                <input
                  type="text"
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Billing Rate (ETB / Member)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={billingRate}
                  onChange={(e) => setBillingRate(e.target.value)}
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedPlans}
                  onChange={(e) => setSeedPlans(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
                <span>Seed 3 default starter plans (Monthly, Quarterly, Annual)</span>
              </label>

              <button
                type="submit"
                disabled={creatingGym}
                className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[14px] shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {creatingGym ? "Creating..." : "Create Gym & Owner"}
              </button>
            </div>
          </form>

          {/* Scanner App Config Card */}
          <form
            onSubmit={handleSaveAppConfig}
            className="lg:col-span-4 bg-surface-container-lowest rounded-2xl shadow-sm p-6 flex flex-col justify-between gap-4"
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-primary text-[22px]">
                  phonelink_setup
                </span>
                <h2 className="text-[18px] font-bold">Scanner App Config</h2>
              </div>
              <p className="text-[13px] text-on-surface-variant">
                Android scanner builds older than{" "}
                <code className="font-mono">min_scanner_version</code> are
                prompted to update before scanning.
              </p>

              {configMsg ? (
                <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-3 py-2 text-[12px] font-semibold">
                  {configMsg}
                </div>
              ) : null}
              {configErr ? (
                <div className="rounded-xl bg-error-container text-on-error-container px-3 py-2 text-[12px] font-semibold">
                  {configErr}
                </div>
              ) : null}

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Minimum Scanner Version
                </label>
                <input
                  type="text"
                  required
                  value={minVerDraft}
                  onChange={(e) => setMinVerDraft(e.target.value)}
                  placeholder="1.0.0"
                  className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[15px] font-mono font-bold"
                />
                {configUpdatedAt ? (
                  <span className="text-[11px] text-on-surface-variant">
                    Last updated: {new Date(configUpdatedAt).toLocaleString()}
                  </span>
                ) : null}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingConfig}
              className="h-11 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[14px] disabled:opacity-50 cursor-pointer"
            >
              {savingConfig ? "Updating..." : "Update Min Version"}
            </button>
          </form>
        </div>

        {/* Gyms Overview Table */}
        <section className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-bold">
                All Gyms ({gyms.length})
              </h2>
              <p className="text-[12px] text-on-surface-variant">
                Active members, owner account status, and per-member billing
                rates
              </p>
            </div>
            {rateMsg ? (
              <span className="text-[12px] font-semibold text-[#15803d]">
                {rateMsg}
              </span>
            ) : null}
            {rateErr ? (
              <span className="text-[12px] font-semibold text-error">
                {rateErr}
              </span>
            ) : null}
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-3 px-4">Gym</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4 text-right">Active / Total</th>
                  <th className="py-3 px-4">Latest Billing</th>
                  <th className="py-3 px-4">Billing Rate (ETB)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-[13px]">
                {gyms.map((g) => (
                  <tr key={g.id} className="hover:bg-surface-container-low/50">
                    <td className="py-3.5 px-4">
                      <span className="font-bold block">{g.name}</span>
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        <Link
                          href={`/${g.slug}`}
                          target="_blank"
                          className="text-[11px] font-mono text-primary hover:underline"
                        >
                          /{g.slug}
                        </Link>
                        <span className="text-[11px] text-on-surface-variant">·</span>
                        <Link
                          href={`/m/${g.slug}`}
                          className="text-[11px] font-mono text-on-surface-variant hover:underline"
                        >
                          /m/{g.slug}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleOpenLandingEditor(g)}
                          disabled={loadingLandingId === g.id}
                          className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                        >
                          {loadingLandingId === g.id
                            ? "Loading..."
                            : "Edit Landing"}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold block">
                        {g.owner_name ?? "—"}
                      </span>
                      <span className="text-[11px] font-mono text-on-surface-variant">
                        {g.owner_phone ?? "—"} ·{" "}
                        {g.owner_linked ? "Linked" : "Pending OTP"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold">
                      {g.active_member_count} / {g.total_member_count}
                    </td>
                    <td className="py-3.5 px-4 text-[12px]">
                      {g.latest_billing_eth_year && g.latest_billing_eth_month ? (
                        <span className="font-semibold">
                          {getMonthLabel(g.latest_billing_eth_month)}{" "}
                          {g.latest_billing_eth_year} ·{" "}
                          <span className="uppercase">
                            {g.latest_billing_status}
                          </span>{" "}
                          ({Number(g.latest_billing_amount_birr ?? 0).toFixed(2)}{" "}
                          ETB)
                        </span>
                      ) : (
                        <span className="text-on-surface-variant">None</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={rateDrafts[g.id] ?? String(g.billing_rate_birr)}
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [g.id]: e.target.value,
                            }))
                          }
                          className="w-24 h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50 font-mono font-bold text-[13px]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveBillingRate(g.id)}
                          disabled={savingRateId === g.id}
                          className="h-9 px-3 rounded-lg bg-primary text-on-primary text-[12px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {savingRateId === g.id ? "..." : "Save"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Billing Finalization & Snapshots */}
        <section className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 flex flex-col gap-4 border-b border-surface-container">
            <div>
              <h2 className="text-[18px] font-bold">
                Finalize &amp; Manage Billing Periods
              </h2>
              <p className="text-[12px] text-on-surface-variant">
                Lock immutable monthly snapshots and update settlement status
                (draft → sent → paid)
              </p>
            </div>

            {billingMsg ? (
              <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-2.5 text-[13px] font-semibold">
                {billingMsg}
              </div>
            ) : null}
            {billingErr ? (
              <div className="rounded-xl bg-error-container text-on-error-container px-4 py-2.5 text-[13px] font-semibold">
                {billingErr}
              </div>
            ) : null}

            <form
              onSubmit={handleFinalizePeriod}
              className="flex flex-wrap items-end gap-3"
            >
              <div className="flex flex-col gap-1 min-w-[200px] flex-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Gym
                </label>
                <select
                  value={finalizeGymId}
                  onChange={(e) => setFinalizeGymId(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[13px] font-bold"
                >
                  {gyms.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.slug})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Eth. Year
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={finalizeYear}
                  onChange={(e) => setFinalizeYear(e.target.value)}
                  className="w-24 h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[13px] font-mono font-bold"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Eth. Month (1–12)
                </label>
                <select
                  value={finalizeMonth}
                  onChange={(e) => setFinalizeMonth(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[13px] font-bold"
                >
                  {Array.from({ length: 12 }, (_, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      {idx + 1}. {getMonthLabel(idx + 1)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={finalizing || gyms.length === 0}
                className="h-10 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[13px] disabled:opacity-50 cursor-pointer"
              >
                {finalizing ? "Finalizing..." : "Finalize Period"}
              </button>
            </form>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-3 px-4">Gym</th>
                  <th className="py-3 px-4">Ethiopian Month</th>
                  <th className="py-3 px-4">Window</th>
                  <th className="py-3 px-4 text-right">Members</th>
                  <th className="py-3 px-4 text-right">Amount (ETB)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-[13px]">
                {billingPeriods.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-on-surface-variant"
                    >
                      No billing periods finalized yet.
                    </td>
                  </tr>
                ) : (
                  billingPeriods.map((bp) => (
                    <tr key={bp.id} className="hover:bg-surface-container-low/50">
                      <td className="py-3 px-4 font-bold">
                        {gymNameById.get(bp.gym_id) ?? bp.gym_id}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {getMonthLabel(bp.eth_month)} {bp.eth_year} E.C.
                      </td>
                      <td className="py-3 px-4 font-mono text-[12px] text-on-surface-variant">
                        {bp.period_start} – {bp.period_end}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold">
                        {bp.member_count}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-primary">
                        {bp.amount_birr.toFixed(2)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label="Billing period status"
                          value={bp.status}
                          disabled={updatingStatusId === bp.id}
                          onChange={(e) =>
                            void handleStatusChange(
                              bp.id,
                              e.target.value as "draft" | "sent" | "paid",
                            )
                          }
                          className="h-8 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/50 text-[12px] font-bold uppercase cursor-pointer"
                        >
                          <option value="draft">Draft</option>
                          <option value="sent">Sent</option>
                          <option value="paid">Paid</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Public Landing Page Editor Modal (F28) */}
      {editingLanding ? (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit landing page for ${editingLanding.gymName}`}
        >
          <div className="w-full max-w-3xl my-4 relative">
            <button
              type="button"
              onClick={() => setEditingLanding(null)}
              aria-label="Close landing editor"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-surface-container-high hover:bg-surface-container-highest flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                close
              </span>
            </button>
            <PublicProfileEditorCard
              initial={editingLanding}
              onSaved={() => setEditingLanding(null)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
