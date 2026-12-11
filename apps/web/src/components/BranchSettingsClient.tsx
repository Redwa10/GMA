"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_BUSY_THRESHOLD,
  ETHIOPIAN_PHONE_REGEX,
  MIN_BUSY_THRESHOLD,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";
import type { GymRecord } from "@/lib/gym-types";
import {
  buildGymThemePalette,
  DEFAULT_GYM_PRIMARY_COLOR,
  DEFAULT_GYM_THEME_PRESET,
  GYM_THEME_PRESETS,
  HEX_COLOR_REGEX,
  normalizeHexColor,
  normalizeThemePreset,
  type GymThemePresetId,
} from "@/lib/gym-theme";

interface BranchSettingsClientProps {
  gym: GymRecord;
}

export function BranchSettingsClient({ gym }: BranchSettingsClientProps) {
  const router = useRouter();
  const [logoUrl, setLogoUrl] = useState(gym.logo_url ?? "");
  const [openingHours, setOpeningHours] = useState(gym.opening_hours ?? "");
  const [supportPhone, setSupportPhone] = useState(gym.support_phone ?? "");
  const [expiringDays, setExpiringDays] = useState(
    String(gym.expiring_threshold_days),
  );
  const [duplicateWindowMins, setDuplicateWindowMins] = useState(
    String(gym.duplicate_scan_window_mins),
  );
  const [busyThreshold, setBusyThreshold] = useState(
    String(gym.busy_threshold ?? DEFAULT_BUSY_THRESHOLD),
  );
  const [themePreset, setThemePreset] = useState<GymThemePresetId>(() =>
    normalizeThemePreset(gym.theme_preset),
  );
  const [primaryColor, setPrimaryColor] = useState(() =>
    normalizeHexColor(gym.primary_color),
  );
  const [hexInput, setHexInput] = useState(() =>
    normalizeHexColor(gym.primary_color),
  );
  const [applyToDashboard, setApplyToDashboard] = useState(
    gym.apply_theme_to_dashboard ?? true,
  );

  const previewPalette = buildGymThemePalette(primaryColor);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setErrorMsg("Logo must be a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg("Logo file size must be 2 MB or smaller.");
      return;
    }

    setUploadingLogo(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `${gym.id}/logo-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("gym-logos")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        setErrorMsg(`Logo upload failed: ${uploadError.message}`);
        return;
      }

      const { data: publicData } = supabase.storage
        .from("gym-logos")
        .getPublicUrl(filePath);

      setLogoUrl(publicData.publicUrl);
      setSuccessMsg("Logo uploaded. Click Save Changes to apply.");
    } catch {
      setErrorMsg("Unable to upload logo. Please try again.");
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedPhone = supportPhone.trim();
    if (trimmedPhone && !ETHIOPIAN_PHONE_REGEX.test(trimmedPhone)) {
      setErrorMsg(
        "Support phone must match +2519XXXXXXXX or +2517XXXXXXXX (or leave blank).",
      );
      return;
    }

    const parsedExpiring = Number.parseInt(expiringDays, 10);
    const parsedDuplicate = Number.parseInt(duplicateWindowMins, 10);
    const parsedBusyThreshold = Number.parseInt(busyThreshold, 10);

    if (!Number.isInteger(parsedExpiring) || parsedExpiring < 0) {
      setErrorMsg("Expiring warning days must be 0 or greater.");
      return;
    }
    if (!Number.isInteger(parsedDuplicate) || parsedDuplicate <= 0) {
      setErrorMsg("Duplicate scan window must be greater than 0 minutes.");
      return;
    }
    if (
      !Number.isInteger(parsedBusyThreshold) ||
      parsedBusyThreshold < MIN_BUSY_THRESHOLD
    ) {
      setErrorMsg(
        `Busy capacity threshold must be at least ${MIN_BUSY_THRESHOLD}.`,
      );
      return;
    }

    const normalizedHex = hexInput.trim().toLowerCase();
    if (!HEX_COLOR_REGEX.test(normalizedHex)) {
      setErrorMsg("Primary color must be a valid 6-digit hex code (#rrggbb).");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_gym_settings", {
        p_gym_id: gym.id,
        p_logo_url: logoUrl.trim() || null,
        p_opening_hours: openingHours.trim() || null,
        p_support_phone: trimmedPhone || null,
        p_expiring_threshold_days: parsedExpiring,
        p_duplicate_scan_window_mins: parsedDuplicate,
        p_theme_preset: themePreset,
        p_primary_color: normalizedHex,
        p_apply_theme_to_dashboard: applyToDashboard,
        p_busy_threshold: parsedBusyThreshold,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      setSuccessMsg("Branch settings saved.");
      router.refresh();
    } catch {
      setErrorMsg("Unable to save settings. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="px-4 sm:px-6 py-6 flex flex-col gap-6 max-w-7xl mx-auto w-full"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 text-on-surface-variant text-[12px] font-semibold uppercase tracking-wider mb-1">
            <span>Settings</span>
            <span>/</span>
            <span>{gym.name}</span>
            <span>/</span>
            <span className="text-primary font-bold">Branch Settings</span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold text-on-surface tracking-tight leading-tight">
            Branch Settings
          </h1>
          <p className="text-[14px] text-on-surface-variant max-w-2xl mt-1">
            Configure membership status thresholds, duplicate check-in window,
            gym logo, opening hours, and member support contact.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || uploadingLogo}
          className="h-12 px-5 rounded-xl bg-primary-container text-on-primary hover:bg-primary transition-all flex items-center justify-center gap-2 shadow-md font-semibold text-[14px] disabled:opacity-60 cursor-pointer self-start md:self-auto"
        >
          <span className="material-symbols-outlined text-[18px]">save</span>
          <span>{saving ? "Saving..." : "Save Changes"}</span>
        </button>
      </div>

      {successMsg && (
        <div className="rounded-xl bg-[#dcfce7] text-[#15803d] px-4 py-3 text-[13px] font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">
            check_circle
          </span>
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-[13px] font-semibold flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main 12-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Column (8 cols) */}
        <div className="xl:col-span-8 flex flex-col gap-6">
          {/* Card 1: Check-In & Membership Rules */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[22px]">
                  rule_settings
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="text-[18px] font-bold text-on-surface">
                  Status &amp; Check-In Rules
                </h2>
                <span className="text-[12px] text-on-surface-variant">
                  Applied across the web check-in station, scanner app, and
                  member pass
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="expiring-days"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Expiring Warning (Days)
                </label>
                <input
                  id="expiring-days"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={expiringDays}
                  onChange={(e) => setExpiringDays(e.target.value)}
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
                <span className="text-[11px] text-on-surface-variant">
                  Shows orange warning when days left &le; threshold.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="duplicate-window"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Duplicate Window (Mins)
                </label>
                <input
                  id="duplicate-window"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={duplicateWindowMins}
                  onChange={(e) => setDuplicateWindowMins(e.target.value)}
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
                <span className="text-[11px] text-on-surface-variant">
                  Rescans inside this window show already checked in.
                </span>
              </div>

              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label
                  htmlFor="busy-threshold"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Busy Capacity Threshold (90-Min Floor Count)
                </label>
                <input
                  id="busy-threshold"
                  type="number"
                  min={MIN_BUSY_THRESHOLD}
                  step={1}
                  required
                  value={busyThreshold}
                  onChange={(e) => setBusyThreshold(e.target.value)}
                  className="w-full sm:max-w-xs h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[15px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
                <span className="text-[11px] text-on-surface-variant">
                  Used on the Member Pass to show Quiet (&lt;40%), Moderate
                  (40–79%), and Busy (&ge;80%) floor traffic. Minimum{" "}
                  {MIN_BUSY_THRESHOLD}.
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Opening Hours & Support Phone */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[22px]">
                  storefront
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="text-[18px] font-bold text-on-surface">
                  Hours &amp; Member Support
                </h2>
                <span className="text-[12px] text-on-surface-variant">
                  Displayed on the member PWA home and account screens
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="opening-hours"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Opening Hours
                </label>
                <input
                  id="opening-hours"
                  type="text"
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="Mon-Sat 06:00-21:00, Sun 08:00-14:00"
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="support-phone"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Support Phone (+251)
                </label>
                <input
                  id="support-phone"
                  type="tel"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  placeholder="+251911000000"
                  className="w-full h-[50px] px-4 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>

          {/* Card 3: Brand & Theme */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-[22px]">
                    palette
                  </span>
                </div>
                <div className="flex flex-col">
                  <h2 className="text-[18px] font-bold text-on-surface">
                    Brand &amp; Theme
                  </h2>
                  <span className="text-[12px] text-on-surface-variant">
                    Customize your Member PWA, Web App Manifest, and optional
                    dashboard colors
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setThemePreset(DEFAULT_GYM_THEME_PRESET);
                  setPrimaryColor(DEFAULT_GYM_PRIMARY_COLOR);
                  setHexInput(DEFAULT_GYM_PRIMARY_COLOR);
                }}
                className="text-[12px] font-semibold text-primary hover:underline cursor-pointer shrink-0"
              >
                Reset to Default
              </button>
            </div>

            {/* Curated High-Contrast Presets */}
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Curated Presets
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {GYM_THEME_PRESETS.map((preset) => {
                  const selected =
                    themePreset === preset.id && primaryColor === preset.hex;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setThemePreset(preset.id);
                        setPrimaryColor(preset.hex);
                        setHexInput(preset.hex);
                      }}
                      className={`h-11 px-3 rounded-xl border text-[13px] font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
                        selected
                          ? "border-primary bg-surface-container-low ring-2 ring-primary/25 text-on-surface"
                          : "border-outline-variant/60 bg-surface-container-lowest hover:bg-surface-container-low text-on-surface"
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Hex Picker + Contrast Readout */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="primary-color-hex"
                  className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
                >
                  Custom Brand Color
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    aria-label="Pick custom brand color"
                    value={primaryColor}
                    onChange={(e) => {
                      const next = e.target.value.toLowerCase();
                      setThemePreset("custom");
                      setPrimaryColor(next);
                      setHexInput(next);
                    }}
                    className="w-12 h-[48px] rounded-xl border border-outline-variant/60 bg-surface-container-low p-1 cursor-pointer shrink-0"
                  />
                  <input
                    id="primary-color-hex"
                    type="text"
                    value={hexInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHexInput(raw);
                      const cleaned = raw.trim().toLowerCase();
                      if (HEX_COLOR_REGEX.test(cleaned)) {
                        const matchingPreset = GYM_THEME_PRESETS.find(
                          (p) => p.hex === cleaned,
                        );
                        setThemePreset(matchingPreset ? matchingPreset.id : "custom");
                        setPrimaryColor(cleaned);
                      }
                    }}
                    placeholder="#006a63"
                    maxLength={7}
                    className="w-full h-[48px] px-3.5 rounded-xl bg-surface-container-low text-on-surface font-mono font-bold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-surface-container-low px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Button Text Contrast
                  </span>
                  <span className="text-[13px] font-bold text-on-surface">
                    {previewPalette.contrastRatio.toFixed(1)}:1 (
                    {previewPalette.contrastRatio >= 4.5
                      ? "WCAG AA"
                      : "Large text"}
                    )
                  </span>
                </div>
                <span
                  className="px-3 py-1.5 rounded-lg text-[12px] font-bold shadow-xs"
                  style={{
                    backgroundColor: previewPalette.primary,
                    color: previewPalette.onPrimary,
                  }}
                >
                  Sample Aa
                </span>
              </div>
            </div>

            {/* Scope Toggle: Apply to Owner & Staff Dashboard */}
            <label className="rounded-xl bg-surface-container-low p-4 flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex flex-col">
                <span className="text-[14px] font-bold text-on-surface">
                  Apply custom theme to Owner &amp; Staff Dashboard too
                </span>
                <span className="text-[12px] text-on-surface-variant">
                  When off, your Owner &amp; Staff portal stays in default
                  GymLink emerald while your Member PWA uses your custom colors.
                </span>
              </div>
              <input
                type="checkbox"
                checked={applyToDashboard}
                onChange={(e) => setApplyToDashboard(e.target.checked)}
                className="w-5 h-5 accent-primary cursor-pointer shrink-0"
              />
            </label>

            {/* Live Mini-Preview of Member Pass Card */}
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Live Member Pass Preview
              </span>
              <div
                className="rounded-2xl p-4 border"
                style={{
                  backgroundColor: previewPalette.bg,
                  borderColor: previewPalette.border,
                }}
              >
                <div className="max-w-sm mx-auto bg-white rounded-2xl border border-[#e3eae7] shadow-xs p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden"
                        style={{
                          backgroundColor: previewPalette.primary,
                          color: previewPalette.onPrimary,
                        }}
                      >
                        {logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={logoUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="material-symbols-outlined text-[18px]">
                            fitness_center
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-extrabold text-[#161d1c] truncate">
                          {gym.name}
                        </p>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DCFCE7] border border-[#86EFAC] text-[#16A34A] text-[10px] font-bold uppercase">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                          Active · 24d left
                        </div>
                      </div>
                    </div>
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
                      style={{
                        backgroundColor: previewPalette.tint,
                        color: previewPalette.primary,
                      }}
                    >
                      3 / 3 wks
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className="rounded-xl p-2.5"
                      style={{ backgroundColor: previewPalette.tint }}
                    >
                      <p className="text-[10px] font-bold uppercase text-[#6c7a77]">
                        Current Plan
                      </p>
                      <p className="text-[12px] font-bold text-[#161d1c]">
                        Monthly Pro
                      </p>
                    </div>
                    <div
                      className="rounded-xl p-2.5"
                      style={{ backgroundColor: previewPalette.tint }}
                    >
                      <p className="text-[10px] font-bold uppercase text-[#6c7a77]">
                        Valid Until
                      </p>
                      <p className="text-[12px] font-bold text-[#161d1c]">
                        Tahsas 24, 2019
                      </p>
                    </div>
                  </div>

                  <div
                    className="h-10 rounded-xl font-bold text-[13px] flex items-center justify-center gap-1.5"
                    style={{
                      backgroundColor: previewPalette.primary,
                      color: previewPalette.onPrimary,
                    }}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      qr_code_2
                    </span>
                    <span>Show check-in code</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (4 cols) */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {/* Card 3: Gym Logo */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[22px]">
                  image
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="text-[18px] font-bold text-on-surface">
                  Gym Logo
                </h2>
                <span className="text-[12px] text-on-surface-variant">
                  PNG, JPEG, or WebP up to 2 MB
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4 bg-surface-container-low p-3 rounded-xl">
              <div className="w-16 h-16 rounded-xl bg-surface-container-lowest shadow-xs flex items-center justify-center overflow-hidden flex-shrink-0">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoUrl}
                    alt={`${gym.name} logo`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="material-symbols-outlined text-primary text-[28px]">
                    fitness_center
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <label className="h-9 px-3 rounded-lg bg-surface-container-lowest hover:bg-surface-container-high text-on-surface font-semibold text-[12px] shadow-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]">
                    upload
                  </span>
                  <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingLogo}
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl("")}
                    className="text-[11px] font-semibold text-error hover:underline text-left cursor-pointer"
                  >
                    Remove logo
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="logo-url"
                className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant"
              >
                Logo URL
              </label>
              <input
                id="logo-url"
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-[46px] px-3.5 rounded-xl bg-surface-container-low text-on-surface font-medium text-[13px] border border-outline-variant/50 focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Card 4: Branch Metadata */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 flex flex-col gap-3">
            <h2 className="text-[16px] font-bold text-on-surface">
              Branch Profile
            </h2>
            <div className="bg-surface-container-low rounded-xl p-3 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-on-surface-variant">
                URL Slug
              </span>
              <span className="text-[13px] font-bold text-on-surface font-mono">
                {gym.slug}
              </span>
            </div>
            <div className="bg-surface-container-low rounded-xl p-3 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-on-surface-variant">
                Timezone
              </span>
              <span className="text-[13px] font-bold text-on-surface">
                {gym.timezone}
              </span>
            </div>
            <div className="bg-surface-container-low rounded-xl p-3 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-on-surface-variant">
                Clock Style
              </span>
              <span className="text-[13px] font-bold text-on-surface capitalize">
                {gym.clock_style}
              </span>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
