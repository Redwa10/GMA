"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatEtb,
  getAmenityLabel,
  normalizeSocialHandle,
  type PublicGymLandingProfile,
} from "@gympass/shared";
import { buildGymThemeStyle, normalizeHexColor } from "@/lib/gym-theme";
import { MEMBER_LOCALE_STORAGE_KEY, type MemberLocale } from "@/lib/member-i18n";

const LANDING_STRINGS = {
  en: {
    openDigitalPass: "Open Member Digital Pass",
    memberPassShort: "Member Pass",
    callToJoin: "Call to Join",
    telegram: "Telegram",
    tiktok: "TikTok",
    directions: "Directions",
    openForMembers: "Digital QR Pass Ready",
    packagesHeading: "Membership Packages",
    packagesSub:
      "Every membership includes instant Digital QR check-in plus our bilingual 3D Workout Guide & Progress App.",
    includedBadge:
      "Includes Digital QR Pass + EN/AM Workout & Progress App",
    daysLabel: (d: number) => `${d} day${d === 1 ? "" : "s"}`,
    noPlansYet: "Contact the front desk for current membership packages.",
    facilitiesHeading: "Facilities & Amenities",
    scheduleHeading: "Hours & Location",
    weekdaysLabel: "Mon – Fri",
    weekendsLabel: "Sat – Sun",
    hoursLabel: "Opening Hours",
    locationLabel: "Location",
    openInMaps: "Open in Google Maps",
    alreadyMemberTitle: "Already a member?",
    alreadyMemberDesc:
      "Sign in with your phone number to access your QR pass, live gym traffic, exercise guide, and progress tracker.",
    b2bPrompt: "Want a digital pass & website for your gym?",
    poweredBy: "Powered by GymLink",
  },
  am: {
    openDigitalPass: "ዲጂታል የአባል ካርድ ክፈት",
    memberPassShort: "የአባል ካርድ",
    callToJoin: "ለመመዝገብ ይደውሉ",
    telegram: "ቴሌግራም",
    tiktok: "ቲክቶክ",
    directions: "አቅጣጫ",
    openForMembers: "ዲጂታል QR ካርድ ዝግጁ ነው",
    packagesHeading: "የአባልነት ፓኬጆች",
    packagesSub:
      "እያንዳንዱ አባልነት ፈጣን ዲጂታል QR መግቢያ እና በአማርኛ/እንግሊዝኛ የልምምድ መመሪያ መተግበሪያን ያካትታል።",
    includedBadge: "ዲጂታል QR ካርድ + የልምምድ እና እድገት መተግበሪያን ያካትታል",
    daysLabel: (d: number) => `${d} ቀናት`,
    noPlansYet: "ለወቅታዊ የአባልነት ዋጋዎች መቀበያውን ያነጋግሩ።",
    facilitiesHeading: "አገልግሎቶች እና መገልገያዎች",
    scheduleHeading: "የስራ ሰዓት እና አድራሻ",
    weekdaysLabel: "ሰኞ – አርብ",
    weekendsLabel: "ቅዳሜ – እሁድ",
    hoursLabel: "የስራ ሰዓት",
    locationLabel: "አድራሻ",
    openInMaps: "በGoogle Maps ይክፈቱ",
    alreadyMemberTitle: "ቀድሞውኑ አባል ነዎት?",
    alreadyMemberDesc:
      "የQR ካርድዎን፣ የጂም መጨናነቅን፣ የልምምድ መመሪያን እና እድገትዎን ለማየት በስልክ ቁጥርዎ ይግቡ።",
    b2bPrompt: "ለጂምዎ ዲጂታል ካርድ እና ድረ-ገጽ ይፈልጋሉ?",
    poweredBy: "በ GymLink የተሰራ",
  },
} as const;

interface PublicGymLandingClientProps {
  gym: PublicGymLandingProfile;
}

export function PublicGymLandingClient({ gym }: PublicGymLandingClientProps) {
  const [locale, setLocale] = useState<MemberLocale>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MEMBER_LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "am") {
        setLocale(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  function toggleLocale() {
    const next: MemberLocale = locale === "en" ? "am" : "en";
    setLocale(next);
    try {
      localStorage.setItem(MEMBER_LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }

  const t = LANDING_STRINGS[locale];
  const primaryColor = normalizeHexColor(gym.primary_color);
  const themeStyle = buildGymThemeStyle(primaryColor);

  const publicPhone = gym.phone_public || gym.support_phone;
  const telegram = normalizeSocialHandle(gym.telegram_handle);
  const tiktok = normalizeSocialHandle(gym.tiktok_handle);
  const weekdaysHours = gym.operating_hours?.weekdays?.trim() || null;
  const weekendsHours = gym.operating_hours?.weekends?.trim() || null;
  const hasStructuredHours = Boolean(weekdaysHours || weekendsHours);
  const hasAnyScheduleOrLocation = Boolean(
    hasStructuredHours ||
      gym.opening_hours ||
      gym.address_text ||
      gym.google_maps_url ||
      publicPhone,
  );

  return (
    <div
      style={themeStyle}
      className="min-h-screen bg-[var(--gym-bg)] text-[#161d1c] flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-[#e3eae7]">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {gym.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={gym.logo_url}
                alt={`${gym.name} logo`}
                className="w-9 h-9 rounded-xl object-cover border border-[var(--gym-border)] shrink-0 bg-white"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  fitness_center
                </span>
              </div>
            )}
            <span className="text-[16px] font-extrabold text-[#161d1c] truncate">
              {gym.name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLocale}
              className="h-9 px-3 rounded-xl bg-[var(--gym-tint)] hover:opacity-90 active:scale-[0.98] touch-manipulation text-[#161d1c] text-[12px] font-bold transition-transform cursor-pointer"
            >
              {locale === "en" ? "አማርኛ" : "EN"}
            </button>
            <Link
              href={`/m/${encodeURIComponent(gym.slug)}`}
              prefetch={true}
              className="h-9 px-3.5 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] active:scale-[0.98] touch-manipulation text-[var(--gym-on-primary)] text-[12px] font-bold inline-flex items-center gap-1.5 transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">
                qr_code_2
              </span>
              <span className="hidden sm:inline">{t.memberPassShort}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-6 sm:py-8 flex flex-col gap-6 sm:gap-8">
        {/* Branded Hero Section */}
        <section className="relative rounded-3xl overflow-hidden shadow-md border border-[var(--gym-border)]">
          {gym.hero_image_url ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={gym.hero_image_url}
                alt={gym.name}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(135deg, ${primaryColor}e6 0%, #0f172ad9 100%)`,
                }}
              />
            </>
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(135deg, ${primaryColor} 0%, #0f172a 100%)`,
              }}
            />
          )}

          <div className="relative z-10 p-6 sm:p-10 text-white flex flex-col gap-5">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs border border-white/25 text-[11px] font-extrabold uppercase tracking-wider text-white">
                <span className="w-2 h-2 rounded-full bg-[#4ade80]" />
                {t.openForMembers}
              </span>
              {gym.address_text ? (
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-white/90">
                  <span className="material-symbols-outlined text-[16px]">
                    location_on
                  </span>
                  {gym.address_text}
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 max-w-2xl">
              <h1 className="text-[28px] sm:text-[40px] font-black tracking-tight leading-tight">
                {gym.name}
              </h1>
              {gym.tagline ? (
                <p className="text-[16px] sm:text-[20px] font-bold text-white/95 leading-snug">
                  {gym.tagline}
                </p>
              ) : null}
              {gym.description ? (
                <p className="text-[14px] sm:text-[15px] text-white/85 leading-relaxed mt-1">
                  {gym.description}
                </p>
              ) : null}
            </div>

            {/* Primary & Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={`/m/${encodeURIComponent(gym.slug)}`}
                prefetch={true}
                className="min-h-[48px] px-5 rounded-2xl bg-white text-[#161d1c] hover:bg-white/95 active:scale-[0.98] touch-manipulation font-extrabold text-[14px] sm:text-[15px] shadow-sm inline-flex items-center gap-2 transition-transform"
              >
                <span className="material-symbols-outlined text-[20px] text-[var(--gym-primary)]">
                  qr_code_2
                </span>
                <span>{t.openDigitalPass}</span>
              </Link>

              {publicPhone ? (
                <a
                  href={`tel:${publicPhone.replace(/\s+/g, "")}`}
                  className="min-h-[48px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.98] touch-manipulation backdrop-blur-xs border border-white/25 text-white font-bold text-[14px] inline-flex items-center gap-1.5 transition-all"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    call
                  </span>
                  <span>{t.callToJoin}</span>
                </a>
              ) : null}

              {telegram ? (
                <a
                  href={`https://t.me/${encodeURIComponent(telegram)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.98] touch-manipulation backdrop-blur-xs border border-white/25 text-white font-bold text-[14px] inline-flex items-center gap-1.5 transition-all"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    send
                  </span>
                  <span>{t.telegram}</span>
                </a>
              ) : null}

              {tiktok ? (
                <a
                  href={`https://www.tiktok.com/@${encodeURIComponent(tiktok)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.98] touch-manipulation backdrop-blur-xs border border-white/25 text-white font-bold text-[14px] inline-flex items-center gap-1.5 transition-all"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    music_note
                  </span>
                  <span>{t.tiktok}</span>
                </a>
              ) : null}

              {gym.google_maps_url ? (
                <a
                  href={gym.google_maps_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.98] touch-manipulation backdrop-blur-xs border border-white/25 text-white font-bold text-[14px] inline-flex items-center gap-1.5 transition-all"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    directions
                  </span>
                  <span>{t.directions}</span>
                </a>
              ) : null}
            </div>
          </div>
        </section>

        {/* Membership Packages Grid */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-[20px] sm:text-[22px] font-extrabold text-[#161d1c]">
              {t.packagesHeading}
            </h2>
            <p className="text-[13px] text-[#6c7a77] mt-0.5">
              {t.packagesSub}
            </p>
          </div>

          {gym.plans.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#e3eae7] p-5 text-[14px] text-[#6c7a77]">
              {t.noPlansYet}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {gym.plans.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[16px] font-extrabold text-[#161d1c]">
                        {plan.name}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--gym-tint)] text-[var(--gym-primary)] text-[11px] font-extrabold">
                        {t.daysLabel(plan.duration_days)}
                      </span>
                    </div>
                    <p className="text-[26px] font-black text-[var(--gym-primary)] tracking-tight">
                      {formatEtb(plan.price_birr)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#eef3f1] flex items-start gap-2 text-[12px] text-[#3c4947]">
                    <span className="material-symbols-outlined text-[17px] text-[var(--gym-primary)] shrink-0 mt-0.5">
                      verified
                    </span>
                    <span className="font-medium leading-snug">
                      {t.includedBadge}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Facilities & Amenities */}
        {gym.amenities.length > 0 ? (
          <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 flex flex-col gap-4">
            <h2 className="text-[18px] font-extrabold text-[#161d1c]">
              {t.facilitiesHeading}
            </h2>
            <div className="flex flex-wrap gap-2">
              {gym.amenities.map((item) => {
                const { label, icon } = getAmenityLabel(item, locale);
                return (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[#161d1c] text-[13px] font-bold"
                  >
                    <span className="material-symbols-outlined text-[17px] text-[var(--gym-primary)]">
                      {icon}
                    </span>
                    <span>{label}</span>
                  </span>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Hours & Location */}
        {hasAnyScheduleOrLocation ? (
          <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 flex flex-col gap-4">
            <h2 className="text-[18px] font-extrabold text-[#161d1c]">
              {t.scheduleHeading}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {hasStructuredHours || gym.opening_hours ? (
                <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[var(--gym-primary)]">
                    <span className="material-symbols-outlined text-[19px]">
                      schedule
                    </span>
                    <span className="text-[12px] font-extrabold uppercase tracking-wider">
                      {t.hoursLabel}
                    </span>
                  </div>
                  {hasStructuredHours ? (
                    <div className="flex flex-col gap-1.5 text-[14px]">
                      {weekdaysHours ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#6c7a77] font-semibold">
                            {t.weekdaysLabel}
                          </span>
                          <span className="font-bold text-[#161d1c]">
                            {weekdaysHours}
                          </span>
                        </div>
                      ) : null}
                      {weekendsHours ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#6c7a77] font-semibold">
                            {t.weekendsLabel}
                          </span>
                          <span className="font-bold text-[#161d1c]">
                            {weekendsHours}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-[14px] font-bold text-[#161d1c]">
                      {gym.opening_hours}
                    </p>
                  )}
                </div>
              ) : null}

              {gym.address_text || gym.google_maps_url || publicPhone ? (
                <div className="rounded-xl bg-[#f7faf9] border border-[#e3eae7] p-4 flex flex-col gap-2.5">
                  <div className="flex items-center gap-2 text-[var(--gym-primary)]">
                    <span className="material-symbols-outlined text-[19px]">
                      location_on
                    </span>
                    <span className="text-[12px] font-extrabold uppercase tracking-wider">
                      {t.locationLabel}
                    </span>
                  </div>
                  {gym.address_text ? (
                    <p className="text-[14px] font-bold text-[#161d1c]">
                      {gym.address_text}
                    </p>
                  ) : null}
                  {publicPhone ? (
                    <a
                      href={`tel:${publicPhone.replace(/\s+/g, "")}`}
                      className="text-[13px] font-mono font-bold text-[var(--gym-primary)] hover:underline"
                    >
                      {publicPhone}
                    </a>
                  ) : null}
                  {gym.google_maps_url ? (
                    <a
                      href={gym.google_maps_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--gym-primary)] hover:underline"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        open_in_new
                      </span>
                      <span>{t.openInMaps}</span>
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Existing Member CTA Card */}
        <section className="rounded-2xl bg-[var(--gym-tint)] border border-[var(--gym-border)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-extrabold text-[#161d1c]">
              {t.alreadyMemberTitle}
            </h2>
            <p className="text-[13px] text-[#3c4947] max-w-xl">
              {t.alreadyMemberDesc}
            </p>
          </div>
          <Link
            href={`/m/${encodeURIComponent(gym.slug)}`}
            prefetch={true}
            className="min-h-[46px] px-5 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] active:scale-[0.98] touch-manipulation text-[var(--gym-on-primary)] font-bold text-[14px] inline-flex items-center justify-center gap-2 shrink-0 transition-all"
          >
            <span className="material-symbols-outlined text-[19px]">
              qr_code_2
            </span>
            <span>{t.openDigitalPass}</span>
          </Link>
        </section>
      </main>

      {/* Subtle B2B Footer Attribution */}
      <footer className="border-t border-[#e3eae7] bg-white/80 py-6 px-4 mt-8">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[#6c7a77]">
          <span>{t.b2bPrompt}</span>
          <Link
            href="/"
            className="font-extrabold text-[var(--gym-primary)] hover:underline inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[15px]">
              bolt
            </span>
            <span>{t.poweredBy}</span>
          </Link>
        </div>
      </footer>
    </div>
  );
}
