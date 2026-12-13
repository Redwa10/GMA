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

const DEFAULT_FALLBACK_AMENITIES = [
  "Strength Zone",
  "Cardio",
  "Personal Coaching",
  "Lockers",
] as const;

const LANDING_STRINGS = {
  en: {
    openNow: "OPEN 7 DAYS",
    openToday: "OPEN NOW",
    memberPassShort: "MEMBER PASS",
    eyebrowCity: "ADAMA · ETHIOPIA",
    defaultTagline: "WHERE STRENGTH IS BUILT",
    defaultDesc:
      "Commercial-grade strength & conditioning equipment, disciplined coaching, and instant digital QR check-in built for serious daily training.",
    openDigitalPass: "OPEN DIGITAL PASS →",
    joinTelegram: "JOIN / ENQUIRE ON TELEGRAM",
    callNow: "CALL NOW TO JOIN",
    marqueeStrength: "STRENGTH & CONDITIONING",
    marqueeQr: "DIGITAL QR PASS",
    // Section 01
    sec01Eyebrow: "// 01 THE GYM",
    sec01Heading: "BUILT FOR THOSE WHO TRAIN SERIOUSLY",
    pillar1Title: "Commercial Equipment",
    pillar1Desc:
      "Heavy-duty free weights, plate-loaded machines, and dedicated cardio zones engineered for high-volume training.",
    pillar2Title: "Structured Training",
    pillar2Desc:
      "Guided form diagrams, clear machine labels, and a disciplined training environment for beginners and athletes alike.",
    pillar3Title: "Instant QR Member Access",
    pillar3Desc:
      "Zero paper cards. Scan your phone at reception in under a second and track every visit automatically.",
    // Section 02
    sec02Eyebrow: "// 02 FACILITIES & TRAINING",
    sec02Heading: "EVERYTHING YOU NEED ON THE FLOOR",
    // Section 03
    sec03Eyebrow: "// 03 MEMBERSHIP PLANS",
    sec03Heading: "TRANSPARENT ETB PRICING",
    sec03Sub:
      "No hidden fees. Every active membership includes your personal Digital QR Pass and bilingual Workout & Progress App.",
    tierFlexible: "FLEXIBLE",
    tierPopular: "POPULAR",
    tierBestValue: "BEST VALUE",
    daysLabel: (d: number) => `${d} DAYS`,
    incQr: "Instant Digital QR Entry Pass",
    incApp: "Bilingual EN/AM 3D Workout & Progress App Included",
    incLive: "Live Gym Traffic & Peak-Hours Indicator",
    enquireJoin: "ENQUIRE / JOIN →",
    noPlansYet:
      "Contact our front desk on Telegram or phone for current membership packages.",
    // Section 04
    sec04Eyebrow: "// 04 THE MEMBER APP — IN YOUR POCKET",
    sec04Heading: "YOUR GYM PASS, WORKOUT GUIDE & PROGRESS — OFFLINE READY",
    sec04Desc:
      "Every member gets instant access to a branded mobile web app right from their home screen — no app store download required.",
    appFeat1: "Works 100% offline at the gym entrance",
    appFeat2: "21 visual 3D machine & exercise form guides in EN / አማ",
    appFeat3: "Automatic weekly visit streaks, weight log & BMI tracker",
    phoneActiveBadge: "ACTIVE · 26D LEFT",
    phoneScanLabel: "TAP TO SCAN AT RECEPTION",
    phoneTabHome: "Pass",
    phoneTabWorkout: "Workout",
    phoneTabProgress: "Progress",
    // Section 05
    sec05Eyebrow: "// 05 LOCATION, HOURS & DIRECT CONTACT",
    sec05Heading: "VISIT THE FLOOR TODAY",
    cardCallTitle: "Call Reception",
    cardCallAction: "Tap to dial",
    cardTelegramTitle: "Telegram",
    cardTelegramAction: "Message us directly",
    cardMapsTitle: "Google Maps",
    cardMapsAction: "Get turn-by-turn directions",
    cardHoursTitle: "Opening Hours",
    weekdaysLabel: "Mon – Fri",
    weekendsLabel: "Sat – Sun",
    defaultHoursFallback: "Open daily — contact front desk for exact hours",
    tiktokFollow: "Follow on TikTok",
    b2bPrompt: "Want a digital pass & website for your gym?",
    poweredBy: "Powered by GymLink",
  },
  am: {
    openNow: "7 ቀናት ክፍት",
    openToday: "አሁን ክፍት",
    memberPassShort: "የአባል ካርድ",
    eyebrowCity: "አዳማ · ኢትዮጵያ",
    defaultTagline: "ጥንካሬ የሚገነባበት ቦታ",
    defaultDesc:
      "ዘመናዊ የጥንካሬ እና ካርዲዮ መሣሪያዎች፣ ዲሲፕሊን ያለው ስልጠና እና ፈጣን ዲጂታል QR መግቢያ ለዕለታዊ ልምምድዎ።",
    openDigitalPass: "ዲጂታል ካርድ ክፈት →",
    joinTelegram: "በቴሌግራም ይመዝገቡ / ይጠይቁ",
    callNow: "ለመመዝገብ አሁን ይደውሉ",
    marqueeStrength: "ጥንካሬ እና ካርዲዮ",
    marqueeQr: "ዲጂታል QR ካርድ",
    // Section 01
    sec01Eyebrow: "// 01 ስለ ጂሙ",
    sec01Heading: "በቁርጠኝነት ለሚሰለጥኑ የተገነባ",
    pillar1Title: "ዘመናዊ የጂም መሣሪያዎች",
    pillar1Desc:
      "ጠንካራ ክብደቶች፣ ማሽኖች እና የካርዲዮ ዞኖች ለከፍተኛ እና ውጤታማ ልምምድ የተዘጋጁ።",
    pillar2Title: "የተደራጀ ስልጠና",
    pillar2Desc:
      "ግልጽ የማሽን እና የልምምድ መመሪያዎች ለጀማሪዎችም ሆነ ለልምድ ላላቸው ሰልጣኞች።",
    pillar3Title: "ፈጣን ዲጂታል QR መግቢያ",
    pillar3Desc:
      "የወረቀት ካርድ ቀረ። ስልክዎን በመቀበያ ላይ በሰከንድ ውስጥ ያስነብቡ እና ጉብኝቶችዎን በራስ-ሰር ይከታተሉ።",
    // Section 02
    sec02Eyebrow: "// 02 መገልገያዎች እና ስልጠና",
    sec02Heading: "ለውጤታማ ልምምድ የሚያስፈልግዎ ሁሉ",
    // Section 03
    sec03Eyebrow: "// 03 የአባልነት ፓኬጆች",
    sec03Heading: "ግልጽ የብር (ETB) ዋጋዎች",
    sec03Sub:
      "ድብቅ ክፍያ የለም። እያንዳንዱ አባልነት ዲጂታል QR ካርድ እና የአማርኛ/እንግሊዝኛ የልምምድ መተግበሪያን ያካትታል።",
    tierFlexible: "ተለዋዋጭ",
    tierPopular: "ተወዳጅ",
    tierBestValue: "ምርጥ ዋጋ",
    daysLabel: (d: number) => `${d} ቀናት`,
    incQr: "ፈጣን ዲጂታል QR መግቢያ ካርድ",
    incApp: "በአማርኛ/እንግሊዝኛ 3D የልምምድ እና እድገት መተግበሪያ",
    incLive: "የቀጥታ የጂም መጨናነቅ እና የሰዓታት አመልካች",
    enquireJoin: "ይጠይቁ / ይመዝገቡ →",
    noPlansYet: "ለወቅታዊ የአባልነት ዋጋዎች በቴሌግራም ወይም በስልክ ያነጋግሩን።",
    // Section 04
    sec04Eyebrow: "// 04 የአባል መተግበሪያ — በኪስዎ ውስጥ",
    sec04Heading: "ዲጂታል ካርድዎ፣ የልምምድ መመሪያዎ እና እድገትዎ — ያለ ኢንተርኔትም ይሰራል",
    sec04Desc:
      "እያንዳንዱ አባል ከስልኩ መነሻ ገጽ በቀጥታ የሚከፈት መተግበሪያ ያገኛል — ከPlay Store ማውረድ አያስፈልግም።",
    appFeat1: "በጂም መግቢያ 100% ያለ ኢንተርኔት ይሰራል",
    appFeat2: "21 የማሽን እና የልምምድ 3D ምስላዊ መመሪያዎች በአማርኛ/እንግሊዝኛ",
    appFeat3: "ሳምንታዊ የጉብኝት ተከታታይነት፣ የክብደት መዝገብ እና BMI መለኪያ",
    phoneActiveBadge: "ንቁ · 26 ቀን ቀረው",
    phoneScanLabel: "በመቀበያ ለማስነበብ ይንኩ",
    phoneTabHome: "ካርድ",
    phoneTabWorkout: "ልምምድ",
    phoneTabProgress: "እድገት",
    // Section 05
    sec05Eyebrow: "// 05 አድራሻ፣ የስራ ሰዓት እና ቀጥታ ግንኙነት",
    sec05Heading: "ዛሬውኑ ይጎብኙን",
    cardCallTitle: "መቀበያ ይደውሉ",
    cardCallAction: "ለመደወል ይንኩ",
    cardTelegramTitle: "ቴሌግራም",
    cardTelegramAction: "ቀጥታ መልዕክት ይላኩ",
    cardMapsTitle: "Google Maps",
    cardMapsAction: "አቅጣጫ ያግኙ",
    cardHoursTitle: "የስራ ሰዓት",
    weekdaysLabel: "ሰኞ – አርብ",
    weekendsLabel: "ቅዳሜ – እሁድ",
    defaultHoursFallback: "በየቀኑ ክፍት — ለዝርዝር ሰዓት መቀበያውን ያነጋግሩ",
    tiktokFollow: "በTikTok ይከተሉን",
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
  const openBadgeText =
    weekendsHours || gym.opening_hours ? t.openNow : t.openToday;

  const displayedAmenities =
    gym.amenities.length >= 4
      ? gym.amenities
      : Array.from(new Set([...gym.amenities, ...DEFAULT_FALLBACK_AMENITIES]));

  const marqueeParts = [
    gym.name.toUpperCase(),
    t.eyebrowCity,
    t.marqueeStrength,
    t.marqueeQr,
    ...displayedAmenities
      .slice(0, 4)
      .map((a) => getAmenityLabel(a, locale).label.toUpperCase()),
  ];
  const marqueeLine = marqueeParts.join("  ·  ") + "  ·  ";

  function buildPlanEnquiryHref(planName: string): {
    href: string;
    external: boolean;
  } {
    if (telegram) {
      const text = encodeURIComponent(
        `Hi ${gym.name}, I'd like to join the ${planName} membership plan.`,
      );
      return {
        href: `https://t.me/${encodeURIComponent(telegram)}?text=${text}`,
        external: true,
      };
    }
    if (publicPhone) {
      return {
        href: `tel:${publicPhone.replace(/\s+/g, "")}`,
        external: false,
      };
    }
    return {
      href: `/m/${encodeURIComponent(gym.slug)}`,
      external: false,
    };
  }

  function getPlanBadge(idx: number, total: number): string {
    if (total === 1) return t.tierPopular;
    if (idx === 0) return t.tierFlexible;
    if (idx === total - 1 && total >= 3) return t.tierBestValue;
    return t.tierPopular;
  }

  return (
    <div
      style={themeStyle}
      className="min-h-screen bg-[#090B0E] text-white flex flex-col selection:bg-[var(--gym-primary)] selection:text-[var(--gym-on-primary)]"
    >
      {/* Sticky Glass Top Bar */}
      <header className="sticky top-0 z-40 bg-[#090B0E]/80 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {gym.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={gym.logo_url}
                alt={`${gym.name} logo`}
                className="w-9 h-9 rounded-lg object-cover border border-white/15 shrink-0 bg-[#11141A]"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  fitness_center
                </span>
              </div>
            )}
            <span className="text-[15px] sm:text-[16px] font-black uppercase tracking-wider text-white truncate">
              {gym.name}
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] font-extrabold uppercase tracking-widest text-white/80 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" />
              {openBadgeText}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLocale}
              className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 active:scale-[0.98] touch-manipulation text-[11px] font-extrabold uppercase tracking-wider text-white transition-all cursor-pointer"
            >
              {locale === "en" ? "አማ" : "EN"}
            </button>
            <Link
              href={`/m/${encodeURIComponent(gym.slug)}`}
              prefetch={true}
              className="h-9 px-3.5 rounded-lg bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] active:scale-[0.98] touch-manipulation text-[var(--gym-on-primary)] text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">
                qr_code_2
              </span>
              <span className="hidden sm:inline">{t.memberPassShort}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Full-Bleed Editorial Hero */}
      <section className="relative overflow-hidden border-b border-white/10">
        {gym.hero_image_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={gym.hero_image_url}
              alt={gym.name}
              className="absolute inset-0 w-full h-full object-cover opacity-45"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#090B0E]/80 via-[#090B0E]/75 to-[#090B0E]" />
          </>
        ) : (
          <>
            <div
              className="absolute inset-0 opacity-25 pointer-events-none"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
                backgroundSize: "40px 40px",
              }}
            />
            <div
              className="absolute -top-32 -right-24 w-[480px] h-[480px] rounded-full blur-[120px] opacity-30 pointer-events-none"
              style={{ backgroundColor: primaryColor }}
            />
            <div
              className="absolute -bottom-32 -left-24 w-[380px] h-[380px] rounded-full blur-[110px] opacity-20 pointer-events-none"
              style={{ backgroundColor: primaryColor }}
            />
          </>
        )}

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 flex flex-col gap-7">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/15 text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/90">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: primaryColor }}
              />
              {t.eyebrowCity}
              {gym.address_text ? ` · ${gym.address_text.toUpperCase()}` : ""}
            </span>
            <span className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] font-extrabold uppercase tracking-widest text-white/80">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" />
              {openBadgeText}
            </span>
          </div>

          <div className="flex flex-col gap-4 max-w-4xl">
            <h1 className="text-[38px] sm:text-[62px] lg:text-[74px] font-black uppercase tracking-[-0.03em] leading-[0.95] text-white">
              {gym.name}
              <span
                className="block mt-2 text-[22px] sm:text-[34px] lg:text-[42px] tracking-[-0.02em]"
                style={{ color: primaryColor }}
              >
                {gym.tagline || t.defaultTagline}
              </span>
            </h1>
            <p className="text-[15px] sm:text-[17px] text-white/75 leading-relaxed max-w-2xl">
              {gym.description || t.defaultDesc}
            </p>
          </div>

          {/* Dual High-Contrast CTAs */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href={`/m/${encodeURIComponent(gym.slug)}`}
              prefetch={true}
              className="min-h-[52px] px-6 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] active:scale-[0.98] touch-manipulation text-[var(--gym-on-primary)] font-black text-[13px] sm:text-[14px] uppercase tracking-wider shadow-lg inline-flex items-center gap-2 transition-all"
            >
              <span className="material-symbols-outlined text-[20px]">
                qr_code_2
              </span>
              <span>{t.openDigitalPass}</span>
            </Link>

            {telegram ? (
              <a
                href={`https://t.me/${encodeURIComponent(telegram)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-6 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.98] touch-manipulation border border-white/20 text-white font-extrabold text-[13px] sm:text-[14px] uppercase tracking-wider inline-flex items-center gap-2 transition-all"
              >
                <span className="material-symbols-outlined text-[19px]">
                  send
                </span>
                <span>{t.joinTelegram}</span>
              </a>
            ) : publicPhone ? (
              <a
                href={`tel:${publicPhone.replace(/\s+/g, "")}`}
                className="min-h-[52px] px-6 rounded-xl bg-white/5 hover:bg-white/10 active:scale-[0.98] touch-manipulation border border-white/20 text-white font-extrabold text-[13px] sm:text-[14px] uppercase tracking-wider inline-flex items-center gap-2 transition-all"
              >
                <span className="material-symbols-outlined text-[19px]">
                  call
                </span>
                <span>{t.callNow}</span>
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {/* Infinite Marquee Ticker Strip */}
      <div
        aria-hidden="true"
        className="overflow-hidden border-b border-white/10 bg-[#11141A] py-3 select-none"
      >
        <div className="animate-gym-marquee">
          <span className="text-[11px] sm:text-[12px] font-black uppercase tracking-[0.2em] text-white/70 whitespace-nowrap pr-6">
            {marqueeLine}
          </span>
          <span className="text-[11px] sm:text-[12px] font-black uppercase tracking-[0.2em] text-white/70 whitespace-nowrap pr-6">
            {marqueeLine}
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-14 sm:py-20 flex flex-col gap-20 sm:gap-24">
        {/* // 01 THE GYM */}
        <section className="flex flex-col gap-8">
          <div className="flex flex-col gap-2 max-w-3xl">
            <span
              className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em]"
              style={{ color: primaryColor }}
            >
              {t.sec01Eyebrow}
            </span>
            <h2 className="text-[28px] sm:text-[40px] font-black uppercase tracking-tight leading-none text-white">
              {t.sec01Heading}
            </h2>
            <p className="text-[15px] text-white/70 leading-relaxed mt-2">
              {gym.description || t.defaultDesc}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                num: "01",
                icon: "fitness_center",
                title: t.pillar1Title,
                desc: t.pillar1Desc,
              },
              {
                num: "02",
                icon: "exercise",
                title: t.pillar2Title,
                desc: t.pillar2Desc,
              },
              {
                num: "03",
                icon: "qr_code_scanner",
                title: t.pillar3Title,
                desc: t.pillar3Desc,
              },
            ].map((pillar) => (
              <div
                key={pillar.num}
                className="rounded-2xl bg-[#11141A] border border-white/10 p-6 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                    <span
                      className="material-symbols-outlined text-[22px]"
                      style={{ color: primaryColor }}
                    >
                      {pillar.icon}
                    </span>
                  </div>
                  <span className="text-[12px] font-mono font-bold text-white/30">
                    {pillar.num}
                  </span>
                </div>
                <div>
                  <h3 className="text-[17px] font-extrabold uppercase tracking-tight text-white">
                    {pillar.title}
                  </h3>
                  <p className="text-[13px] text-white/65 leading-relaxed mt-1.5">
                    {pillar.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* // 02 FACILITIES & TRAINING */}
        <section className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <span
              className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em]"
              style={{ color: primaryColor }}
            >
              {t.sec02Eyebrow}
            </span>
            <h2 className="text-[28px] sm:text-[38px] font-black uppercase tracking-tight leading-none text-white">
              {t.sec02Heading}
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {displayedAmenities.map((item) => {
              const { label, icon } = getAmenityLabel(item, locale);
              return (
                <div
                  key={item}
                  className="rounded-2xl bg-[#11141A] border border-white/10 hover:border-white/20 p-4 flex items-center gap-3 transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                    <span
                      className="material-symbols-outlined text-[20px]"
                      style={{ color: primaryColor }}
                    >
                      {icon}
                    </span>
                  </div>
                  <span className="text-[13px] sm:text-[14px] font-bold text-white leading-snug">
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* // 03 MEMBERSHIP PLANS */}
        <section className="flex flex-col gap-8">
          <div className="flex flex-col gap-2 max-w-2xl">
            <span
              className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em]"
              style={{ color: primaryColor }}
            >
              {t.sec03Eyebrow}
            </span>
            <h2 className="text-[28px] sm:text-[38px] font-black uppercase tracking-tight leading-none text-white">
              {t.sec03Heading}
            </h2>
            <p className="text-[14px] text-white/70 mt-1">{t.sec03Sub}</p>
          </div>

          {gym.plans.length === 0 ? (
            <div className="rounded-2xl bg-[#11141A] border border-white/10 p-6 text-[14px] text-white/70">
              {t.noPlansYet}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {gym.plans.map((plan, idx) => {
                const badge = getPlanBadge(idx, gym.plans.length);
                const isHighlighted =
                  gym.plans.length >= 2 &&
                  idx === Math.min(1, gym.plans.length - 1);
                const cta = buildPlanEnquiryHref(plan.name);

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl bg-[#11141A] p-6 flex flex-col justify-between gap-6 border transition-all ${
                      isHighlighted
                        ? "border-white/30 shadow-xl"
                        : "border-white/10"
                    }`}
                    style={
                      isHighlighted
                        ? { boxShadow: `0 0 0 1px ${primaryColor}66` }
                        : undefined
                    }
                  >
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-widest"
                          style={
                            isHighlighted
                              ? {
                                  backgroundColor: primaryColor,
                                  color: "var(--gym-on-primary)",
                                }
                              : {
                                  backgroundColor: "rgba(255,255,255,0.08)",
                                  color: "rgba(255,255,255,0.85)",
                                }
                          }
                        >
                          {badge}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-white/55">
                          {t.daysLabel(plan.duration_days)}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-[18px] font-black uppercase tracking-tight text-white">
                          {plan.name}
                        </h3>
                        <p className="text-[32px] font-black tracking-tight text-white mt-1.5">
                          {formatEtb(plan.price_birr)}
                        </p>
                      </div>

                      <ul className="flex flex-col gap-2.5 pt-3 border-t border-white/10 text-[13px] text-white/80">
                        {[t.incQr, t.incApp, t.incLive].map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2">
                            <span
                              className="material-symbols-outlined text-[17px] shrink-0 mt-0.5"
                              style={{ color: primaryColor }}
                            >
                              check_circle
                            </span>
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {cta.external ? (
                      <a
                        href={cta.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[46px] w-full rounded-xl font-black text-[12px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 active:scale-[0.98] touch-manipulation transition-all"
                        style={
                          isHighlighted
                            ? {
                                backgroundColor: primaryColor,
                                color: "var(--gym-on-primary)",
                              }
                            : {
                                backgroundColor: "rgba(255,255,255,0.08)",
                                color: "#ffffff",
                              }
                        }
                      >
                        {t.enquireJoin}
                      </a>
                    ) : (
                      <Link
                        href={cta.href}
                        prefetch={true}
                        className="min-h-[46px] w-full rounded-xl font-black text-[12px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 active:scale-[0.98] touch-manipulation transition-all"
                        style={
                          isHighlighted
                            ? {
                                backgroundColor: primaryColor,
                                color: "var(--gym-on-primary)",
                              }
                            : {
                                backgroundColor: "rgba(255,255,255,0.08)",
                                color: "#ffffff",
                              }
                        }
                      >
                        {t.enquireJoin}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* // 04 THE MEMBER APP — IN YOUR POCKET */}
        <section className="rounded-3xl bg-[#11141A] border border-white/10 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 flex flex-col gap-5">
            <span
              className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em]"
              style={{ color: primaryColor }}
            >
              {t.sec04Eyebrow}
            </span>
            <h2 className="text-[26px] sm:text-[36px] font-black uppercase tracking-tight leading-[1.05] text-white">
              {t.sec04Heading}
            </h2>
            <p className="text-[14px] sm:text-[15px] text-white/70 leading-relaxed">
              {t.sec04Desc}
            </p>
            <ul className="flex flex-col gap-3 text-[14px] text-white/85 pt-1">
              {[t.appFeat1, t.appFeat2, t.appFeat3].map((feat) => (
                <li key={feat} className="flex items-center gap-2.5">
                  <span
                    className="material-symbols-outlined text-[19px] shrink-0"
                    style={{ color: primaryColor }}
                  >
                    verified
                  </span>
                  <span className="font-semibold">{feat}</span>
                </li>
              ))}
            </ul>
            <div className="pt-2">
              <Link
                href={`/m/${encodeURIComponent(gym.slug)}`}
                prefetch={true}
                className="min-h-[48px] px-6 rounded-xl bg-[var(--gym-primary)] hover:bg-[var(--gym-primary-hover)] active:scale-[0.98] touch-manipulation text-[var(--gym-on-primary)] font-black text-[13px] uppercase tracking-wider inline-flex items-center gap-2 transition-all"
              >
                <span className="material-symbols-outlined text-[19px]">
                  qr_code_2
                </span>
                <span>{t.openDigitalPass}</span>
              </Link>
            </div>
          </div>

          {/* CSS Phone Frame Showcase */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-[260px] rounded-[34px] bg-[#090B0E] border-[3px] border-white/15 p-3.5 shadow-2xl flex flex-col gap-3">
              {/* Notch */}
              <div className="w-20 h-1.5 rounded-full bg-white/15 mx-auto" />

              {/* Branded Mini Pass Card */}
              <div className="rounded-2xl bg-[#161B22] border border-white/10 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-white truncate">
                    {gym.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#16A34A]/20 border border-[#22c55e]/40 text-[#4ade80] text-[9px] font-black uppercase">
                    {t.phoneActiveBadge}
                  </span>
                </div>

                {/* Crisp Stylized QR Tile */}
                <div className="rounded-xl bg-white p-3 flex flex-col items-center gap-1.5">
                  <span className="material-symbols-outlined text-[64px] text-[#090B0E] leading-none">
                    qr_code_2
                  </span>
                  <span className="text-[10px] font-mono font-extrabold text-[#090B0E] tracking-widest">
                    M-7K9P2X4
                  </span>
                </div>

                <div
                  className="h-8 rounded-lg flex items-center justify-center text-[10px] font-black uppercase tracking-wider"
                  style={{
                    backgroundColor: primaryColor,
                    color: "var(--gym-on-primary)",
                  }}
                >
                  {t.phoneScanLabel}
                </div>
              </div>

              {/* Mini Bottom Nav Preview */}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {[
                  { icon: "qr_code_2", label: t.phoneTabHome, active: true },
                  {
                    icon: "fitness_center",
                    label: t.phoneTabWorkout,
                    active: false,
                  },
                  {
                    icon: "monitoring",
                    label: t.phoneTabProgress,
                    active: false,
                  },
                ].map((tab) => (
                  <div
                    key={tab.label}
                    className={`rounded-lg py-1.5 flex flex-col items-center gap-0.5 text-[9px] font-bold ${
                      tab.active ? "bg-white/10 text-white" : "text-white/45"
                    }`}
                  >
                    <span
                      className="material-symbols-outlined text-[16px]"
                      style={tab.active ? { color: primaryColor } : undefined}
                    >
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* // 05 LOCATION, HOURS & DIRECT CONTACT */}
        <section className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <span
              className="text-[12px] font-mono font-extrabold uppercase tracking-[0.18em]"
              style={{ color: primaryColor }}
            >
              {t.sec05Eyebrow}
            </span>
            <h2 className="text-[28px] sm:text-[38px] font-black uppercase tracking-tight leading-none text-white">
              {t.sec05Heading}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Call Us */}
            <div className="rounded-2xl bg-[#11141A] border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ color: primaryColor }}
                >
                  call
                </span>
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-white/70">
                  {t.cardCallTitle}
                </span>
              </div>
              {publicPhone ? (
                <a
                  href={`tel:${publicPhone.replace(/\s+/g, "")}`}
                  className="flex flex-col gap-1 group"
                >
                  <span className="text-[16px] font-mono font-extrabold text-white group-hover:underline">
                    {publicPhone}
                  </span>
                  <span className="text-[12px] text-white/55">
                    {t.cardCallAction} →
                  </span>
                </a>
              ) : (
                <span className="text-[13px] text-white/50">—</span>
              )}
            </div>

            {/* Telegram */}
            <div className="rounded-2xl bg-[#11141A] border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ color: primaryColor }}
                >
                  send
                </span>
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-white/70">
                  {t.cardTelegramTitle}
                </span>
              </div>
              {telegram ? (
                <a
                  href={`https://t.me/${encodeURIComponent(telegram)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col gap-1 group"
                >
                  <span className="text-[16px] font-extrabold text-white group-hover:underline truncate">
                    @{telegram}
                  </span>
                  <span className="text-[12px] text-white/55">
                    {t.cardTelegramAction} →
                  </span>
                </a>
              ) : tiktok ? (
                <a
                  href={`https://www.tiktok.com/@${encodeURIComponent(tiktok)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col gap-1 group"
                >
                  <span className="text-[16px] font-extrabold text-white group-hover:underline truncate">
                    @{tiktok}
                  </span>
                  <span className="text-[12px] text-white/55">
                    {t.tiktokFollow} →
                  </span>
                </a>
              ) : (
                <span className="text-[13px] text-white/50">—</span>
              )}
            </div>

            {/* Google Maps / Address */}
            <div className="rounded-2xl bg-[#11141A] border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ color: primaryColor }}
                >
                  location_on
                </span>
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-white/70">
                  {t.cardMapsTitle}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[14px] font-bold text-white">
                  {gym.address_text || "Adama, Ethiopia"}
                </span>
                {gym.google_maps_url ? (
                  <a
                    href={gym.google_maps_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[12px] font-bold hover:underline"
                    style={{ color: primaryColor }}
                  >
                    {t.cardMapsAction} →
                  </a>
                ) : null}
              </div>
            </div>

            {/* Opening Hours */}
            <div className="rounded-2xl bg-[#11141A] border border-white/10 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ color: primaryColor }}
                >
                  schedule
                </span>
                <span className="text-[12px] font-extrabold uppercase tracking-wider text-white/70">
                  {t.cardHoursTitle}
                </span>
              </div>
              {hasStructuredHours ? (
                <div className="flex flex-col gap-1 text-[13px]">
                  {weekdaysHours ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-white/55">{t.weekdaysLabel}</span>
                      <span className="font-bold text-white">
                        {weekdaysHours}
                      </span>
                    </div>
                  ) : null}
                  {weekendsHours ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-white/55">{t.weekendsLabel}</span>
                      <span className="font-bold text-white">
                        {weekendsHours}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <span className="text-[13px] font-bold text-white">
                  {gym.opening_hours || t.defaultHoursFallback}
                </span>
              )}
            </div>
          </div>

          {tiktok && telegram ? (
            <div className="flex justify-start">
              <a
                href={`https://www.tiktok.com/@${encodeURIComponent(tiktok)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[12px] font-bold text-white/80"
              >
                <span className="material-symbols-outlined text-[16px]">
                  music_note
                </span>
                <span>
                  {t.tiktokFollow}: @{tiktok}
                </span>
              </a>
            </div>
          ) : null}
        </section>
      </main>

      {/* B2B Footer Attribution */}
      <footer className="border-t border-white/10 bg-[#090B0E] py-8 px-4 sm:px-6 mt-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] text-white/55">
          <span>
            © {new Date().getFullYear()} {gym.name} · {t.b2bPrompt}
          </span>
          <Link
            href="/"
            className="font-extrabold uppercase tracking-wider text-white hover:opacity-80 inline-flex items-center gap-1.5"
          >
            <span
              className="material-symbols-outlined text-[15px]"
              style={{ color: primaryColor }}
            >
              bolt
            </span>
            <span>{t.poweredBy}</span>
          </Link>
        </div>
      </footer>
    </div>
  );
}
