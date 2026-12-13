"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GYM_AMENITY_PRESETS,
  type GymOperatingHours,
} from "@gympass/shared";
import { createClient } from "@/lib/supabase/client";

export interface PublicProfileEditorInitial {
  gymId: string;
  gymName: string;
  gymSlug: string;
  tagline: string | null;
  description: string | null;
  address_text: string | null;
  google_maps_url: string | null;
  phone_public: string | null;
  telegram_handle: string | null;
  tiktok_handle: string | null;
  operating_hours: GymOperatingHours | null;
  amenities: string[];
  hero_image_url: string | null;
}

interface PublicProfileEditorCardProps {
  initial: PublicProfileEditorInitial;
  onSaved?: () => void;
}

export function PublicProfileEditorCard({
  initial,
  onSaved,
}: PublicProfileEditorCardProps) {
  const router = useRouter();
  const [tagline, setTagline] = useState(initial.tagline ?? "");
  const [description, setDescription] = useState(initial.description ?? "");
  const [addressText, setAddressText] = useState(initial.address_text ?? "");
  const [googleMapsUrl, setGoogleMapsUrl] = useState(
    initial.google_maps_url ?? "",
  );
  const [phonePublic, setPhonePublic] = useState(initial.phone_public ?? "");
  const [telegramHandle, setTelegramHandle] = useState(
    initial.telegram_handle ?? "",
  );
  const [tiktokHandle, setTiktokHandle] = useState(initial.tiktok_handle ?? "");
  const [weekdaysHours, setWeekdaysHours] = useState(
    initial.operating_hours?.weekdays ?? "",
  );
  const [weekendsHours, setWeekendsHours] = useState(
    initial.operating_hours?.weekends ?? "",
  );
  const [amenities, setAmenities] = useState<string[]>(initial.amenities ?? []);
  const [customAmenity, setCustomAmenity] = useState("");
  const [heroImageUrl, setHeroImageUrl] = useState(
    initial.hero_image_url ?? "",
  );

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const landingPath = `/${initial.gymSlug}`;

  function toggleAmenity(key: string) {
    setAmenities((prev) =>
      prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key],
    );
  }

  function handleAddCustomAmenity() {
    const trimmed = customAmenity.trim();
    if (!trimmed) return;
    if (!amenities.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setAmenities((prev) => [...prev, trimmed]);
    }
    setCustomAmenity("");
  }

  async function handleCopyLink() {
    try {
      const fullUrl = `${window.location.origin}${landingPath}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);

    const mapsTrimmed = googleMapsUrl.trim();
    if (mapsTrimmed && !/^https?:\/\//i.test(mapsTrimmed)) {
      setErr("Google Maps URL must start with http:// or https://");
      return;
    }

    const heroTrimmed = heroImageUrl.trim();
    if (heroTrimmed && !/^https?:\/\//i.test(heroTrimmed)) {
      setErr("Hero image URL must start with http:// or https://");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_gym_public_profile", {
        p_gym_id: initial.gymId,
        p_tagline: tagline.trim() || null,
        p_description: description.trim() || null,
        p_address_text: addressText.trim() || null,
        p_google_maps_url: mapsTrimmed || null,
        p_phone_public: phonePublic.trim() || null,
        p_telegram_handle: telegramHandle.trim() || null,
        p_tiktok_handle: tiktokHandle.trim() || null,
        p_operating_hours:
          weekdaysHours.trim() || weekendsHours.trim()
            ? {
                weekdays: weekdaysHours.trim() || null,
                weekends: weekendsHours.trim() || null,
              }
            : null,
        p_amenities: amenities,
        p_hero_image_url: heroTrimmed || null,
      });

      if (error) {
        setErr(error.message);
        return;
      }

      setMsg("Public landing page saved.");
      router.refresh();
      onSaved?.();
    } catch (e2) {
      setErr(
        e2 instanceof Error ? e2.message : "Failed to save public profile",
      );
    } finally {
      setSaving(false);
    }
  }

  const presetKeys = new Set(GYM_AMENITY_PRESETS.map((p) => p.key));
  const customTags = amenities.filter((a) => !presetKeys.has(a));

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-surface-container-lowest rounded-2xl border border-outline-variant/40 shadow-sm p-5 sm:p-6 flex flex-col gap-5"
    >
      {/* Header + Share / Preview Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-primary">
            Free Public Website · Share on Telegram, TikTok &amp; WhatsApp
          </span>
          <h2 className="text-[18px] font-extrabold text-on-surface mt-0.5">
            Public Landing Page ({landingPath})
          </h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="h-9 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/50 text-[12px] font-bold inline-flex items-center gap-1.5 active:scale-[0.98] touch-manipulation cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              {copied ? "check" : "content_copy"}
            </span>
            <span>{copied ? "Copied!" : "Copy Link"}</span>
          </button>
          <Link
            href={landingPath}
            target="_blank"
            className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-[12px] font-bold inline-flex items-center gap-1.5 active:scale-[0.98] touch-manipulation"
          >
            <span className="material-symbols-outlined text-[16px]">
              open_in_new
            </span>
            <span>Preview Page</span>
          </Link>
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

      {/* Tagline & Description */}
      <div className="grid grid-cols-1 gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Tagline (Headline)
          </span>
          <input
            type="text"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="e.g. Adama's Modern Strength & Fitness Club"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-semibold"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            About Your Gym (Description)
          </span>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tell new visitors about your equipment, trainers, and atmosphere..."
            className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
      </div>

      {/* Location & Contact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Location / Landmark
          </span>
          <input
            type="text"
            value={addressText}
            onChange={(e) => setAddressText(e.target.value)}
            placeholder="e.g. Franko, beside Adama Mall"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Google Maps Link
          </span>
          <input
            type="url"
            value={googleMapsUrl}
            onChange={(e) => setGoogleMapsUrl(e.target.value)}
            placeholder="https://maps.google.com/..."
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Public Contact Phone
          </span>
          <input
            type="text"
            value={phonePublic}
            onChange={(e) => setPhonePublic(e.target.value)}
            placeholder="+2519XXXXXXXX"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px] font-mono"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Optional Hero Banner Image URL
          </span>
          <input
            type="url"
            value={heroImageUrl}
            onChange={(e) => setHeroImageUrl(e.target.value)}
            placeholder="https://... (leave blank for branded gradient)"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Telegram Handle
          </span>
          <input
            type="text"
            value={telegramHandle}
            onChange={(e) => setTelegramHandle(e.target.value)}
            placeholder="@yourgym or https://t.me/yourgym"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            TikTok Handle
          </span>
          <input
            type="text"
            value={tiktokHandle}
            onChange={(e) => setTiktokHandle(e.target.value)}
            placeholder="@yourgym"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
      </div>

      {/* Operating Hours */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Weekday Hours (Mon – Fri)
          </span>
          <input
            type="text"
            value={weekdaysHours}
            onChange={(e) => setWeekdaysHours(e.target.value)}
            placeholder="05:30 AM – 09:00 PM"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
            Weekend Hours (Sat – Sun)
          </span>
          <input
            type="text"
            value={weekendsHours}
            onChange={(e) => setWeekendsHours(e.target.value)}
            placeholder="06:30 AM – 07:00 PM"
            className="h-11 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[14px]"
          />
        </label>
      </div>

      {/* 10 Bilingual Amenity Presets + Custom */}
      <div className="flex flex-col gap-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
          Facilities &amp; Amenities (Auto-translated EN / አማ)
        </span>
        <div className="flex flex-wrap gap-2">
          {GYM_AMENITY_PRESETS.map((preset) => {
            const selected = amenities.includes(preset.key);
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => toggleAmenity(preset.key)}
                className={`h-9 px-3 rounded-xl border text-[12px] font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] touch-manipulation cursor-pointer ${
                  selected
                    ? "bg-primary text-on-primary border-primary shadow-xs"
                    : "bg-surface-container-low text-on-surface border-outline-variant/50 hover:bg-surface-container-high"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {preset.icon}
                </span>
                <span>{preset.en}</span>
              </button>
            );
          })}
        </div>

        {customTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {customTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-high text-[12px] font-bold"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => toggleAmenity(tag)}
                  aria-label={`Remove ${tag}`}
                  className="text-on-surface-variant hover:text-error cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex gap-2 max-w-md pt-1">
          <input
            type="text"
            value={customAmenity}
            onChange={(e) => setCustomAmenity(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddCustomAmenity();
              }
            }}
            placeholder="Add custom amenity (e.g. Protein Bar)..."
            className="flex-1 h-9 px-3 rounded-xl bg-surface-container-low border border-outline-variant/50 text-[13px]"
          />
          <button
            type="button"
            onClick={handleAddCustomAmenity}
            className="h-9 px-3.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-[12px] font-bold cursor-pointer"
          >
            Add
          </button>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-[14px] active:scale-[0.98] touch-manipulation disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : "Save Public Landing Page"}
        </button>
      </div>
    </form>
  );
}
