import {
  ETHIOPIAN_MONTH_NAMES_AM,
  ETHIOPIAN_MONTH_NAMES_EN,
  toEthiopian,
} from "@gympass/shared/calendar";

export type MemberLocale = "en" | "am";

export const MEMBER_LOCALE_STORAGE_KEY = "gymlink_member_locale";

export function formatEthiopianDateLocalized(
  isoDate: string,
  locale: MemberLocale,
): string {
  const eth = toEthiopian(isoDate);
  const names =
    locale === "am" ? ETHIOPIAN_MONTH_NAMES_AM : ETHIOPIAN_MONTH_NAMES_EN;
  const monthName = names[eth.month - 1] ?? `Month ${eth.month}`;
  return locale === "am"
    ? `${monthName} ${eth.day}፣ ${eth.year} ዓ.ም.`
    : `${monthName} ${eth.day}, ${eth.year} E.C.`;
}

export function getEthiopianMonthName(
  month: number,
  locale: MemberLocale,
): string {
  const names =
    locale === "am" ? ETHIOPIAN_MONTH_NAMES_AM : ETHIOPIAN_MONTH_NAMES_EN;
  return names[month - 1] ?? `${month}`;
}

export const MEMBER_STRINGS = {
  en: {
    tabHome: "Home",
    tabActivity: "Activity",
    tabAccount: "Account",
    switchGym: "Switch",
    signOut: "Sign Out",
    signingOut: "Signing out...",
    currentPlan: "Current Plan",
    noActivePlan: "No active plan",
    validUntil: "Valid Until",
    statusActive: "Active",
    statusLastDay: "Last day",
    statusDaysLeft: (n: number) => `${n} days left`,
    statusExpiredAgo: (n: number) => `Expired ${n}d ago`,
    statusExpired: "Expired",
    renewAtFrontDesk: "Renew at the front desk",
    showCheckInCode: "Show check-in code",
    saveToPhotos: "Save to Photos",
    weeklyGoalTitle: "Weekly Goal (Mon–Sun)",
    visitsOf: (v: number, g: number) => `${v} / ${g} visits`,
    weekStreak: (w: number) => `${w} wk${w === 1 ? "" : "s"}`,
    weeklyGoalReached: "Weekly goal reached!",
    visitsRemaining: (n: number) =>
      `${n} more visit${n === 1 ? "" : "s"} to reach your weekly goal.`,
    frontDeskSupport: "Front desk support",
    // Activity
    activityTitle: "Your Activity",
    totalVisits: "Total Visits",
    thisMonth: "This Eth. Month",
    attendanceCalendar: "Attendance Calendar",
    prevMonth: "Prev",
    nextMonth: "Next",
    recentHistory: "Recent Check-Ins",
    noCheckInsYet: "No check-ins recorded yet.",
    outcomeAdmitted: "Admitted",
    outcomeOverride: "Allowed Once",
    outcomeDenied: "Denied",
    deniedReasonExpired: "Membership expired",
    deniedReasonGeneric: "Access denied",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as readonly string[],
    calendarLegendVisited: "Visited",
    calendarLegendDenied: "Denied",
    // Account
    accountTitle: "Account & Profile",
    profilePhoto: "Profile Photo",
    retakeSelfie: "Take Live Selfie",
    uploadPhoto: "Upload Photo",
    savingPhoto: "Saving photo...",
    photoUpdated: "Profile photo updated.",
    weeklyGoalLabel: "Weekly Visit Goal",
    weeklyGoalHint: "Target gym visits per week (Monday–Sunday).",
    saveGoal: "Save Goal",
    saving: "Saving...",
    goalSaved: "Weekly goal saved.",
    languageLabel: "Language / ቋንቋ",
    supportTitle: "Gym Support",
    hoursLabel: "Opening Hours",
    phoneLabel: "Front Desk Phone",
    legalLinks: "Legal",
    privacyPolicy: "Privacy Policy",
    terms: "Terms & Conditions",
    dangerZone: "Delete Account",
    deleteAccountHint:
      "Deletes your login and unlinks your member profile. If no active membership remains, your personal info and photo are anonymized immediately.",
    deleteAccountBtn: "Delete My Account",
    deleteModalTitle: "Delete your account?",
    deleteModalBody:
      "This will remove your login access. If you still have an active membership, your gym record stays pending until it ends or the gym owner approves anonymization.",
    deleteReasonPlaceholder: "Optional reason...",
    cancel: "Cancel",
    confirmDelete: "Yes, Delete Account",
    deleting: "Deleting...",
    // PWA & Offline (F20)
    offlineSavedPass: "Offline — Showing saved pass",
    installAppTitle: (gymName: string) => `Install ${gymName}`,
    installAppDesc:
      "Add to your home screen for quick offline QR pass access at the gym entrance.",
    installBtn: "Install App",
    iosInstallHint: 'On iPhone: tap Share, then "Add to Home Screen".',
    dismiss: "Not now",
    installSectionTitle: "Install App",
    // Live Gym Busyness (F24)
    busynessTitle: "Live Floor Traffic",
    busynessQuiet: "Quiet Now",
    busynessModerate: "Moderate",
    busynessBusy: "Busy",
    busynessFloorCount: (n: number) => `${n} checked in (last 90m)`,
    busynessPeakHoursToggle: "Typical hours today",
    busynessPeakHoursHint: "4-week average for this day (06:00–22:00)",
    busynessNoHistory: "Not enough check-in history yet for hourly averages.",
    busynessOfflineNote: "Live traffic requires an internet connection.",
    busynessNowTag: "Now",
  },
  am: {
    tabHome: "መነሻ",
    tabActivity: "እንቅስቃሴ",
    tabAccount: "መለያ",
    switchGym: "ቀይር",
    signOut: "ውጣ",
    signingOut: "በመውጣት ላይ...",
    currentPlan: "የአሁኑ ዕቅድ",
    noActivePlan: "ንቁ ዕቅድ የለም",
    validUntil: "የሚያበቃበት ቀን",
    statusActive: "ንቁ",
    statusLastDay: "የመጨረሻ ቀን",
    statusDaysLeft: (n: number) => `${n} ቀናት ቀርተዋል`,
    statusExpiredAgo: (n: number) => `ከ${n} ቀን በፊት አብቅቷል`,
    statusExpired: "ጊዜው አልፏል",
    renewAtFrontDesk: "በመቀበያው (front desk) ያድሱ",
    showCheckInCode: "የመግቢያ QR ኮድ አሳይ",
    saveToPhotos: "ወደ ፎቶዎች አስቀምጥ",
    weeklyGoalTitle: "ሳምንታዊ ግብ (ሰኞ–እሁድ)",
    visitsOf: (v: number, g: number) => `${v} / ${g} ጉብኝቶች`,
    weekStreak: (w: number) => `${w} ሳምንት`,
    weeklyGoalReached: "የሳምንቱ ግብ ተሳክቷል!",
    visitsRemaining: (n: number) => `የሳምንቱን ግብ ለመሙላት ${n} ጉብኝት ይቀራል።`,
    frontDeskSupport: "የመቀበያ ድጋፍ",
    // Activity
    activityTitle: "የእርስዎ እንቅስቃሴ",
    totalVisits: "ጠቅላላ ጉብኝቶች",
    thisMonth: "በዚህ ወር",
    attendanceCalendar: "የተገኝነት ቀን መቁጠሪያ",
    prevMonth: "ቀዳሚ",
    nextMonth: "ቀጣይ",
    recentHistory: "የቅርብ ጊዜ መግቢያዎች",
    noCheckInsYet: "እስካሁን የተመዘገበ መግቢያ የለም።",
    outcomeAdmitted: "ተፈቅዷል",
    outcomeOverride: "ለአንድ ጊዜ ተፈቅዷል",
    outcomeDenied: "ተከልክሏል",
    deniedReasonExpired: "አባልነት ጊዜው አልፏል",
    deniedReasonGeneric: "መግቢያ ተከልክሏል",
    weekdays: ["ሰኞ", "ማክ", "ረቡ", "ሐሙ", "ዓር", "ቅዳ", "እሑ"] as readonly string[],
    calendarLegendVisited: "ተገኝቷል",
    calendarLegendDenied: "ተከልክሏል",
    // Account
    accountTitle: "መለያ እና መገለጫ",
    profilePhoto: "የመገለጫ ፎቶ",
    retakeSelfie: "ቀጥታ ፎቶ አንሳ",
    uploadPhoto: "ፎቶ ጫን",
    savingPhoto: "ፎቶ በማስቀመጥ ላይ...",
    photoUpdated: "የመገለጫ ፎቶ ተዘምኗል።",
    weeklyGoalLabel: "ሳምንታዊ የጉብኝት ግብ",
    weeklyGoalHint: "በሳምንት (ሰኞ–እሁድ) ለመምጣት ያቀዱት ቀናት ብዛት።",
    saveGoal: "ግብ አስቀምጥ",
    saving: "በማስቀመጥ ላይ...",
    goalSaved: "ሳምንታዊ ግብ ተቀምጧል።",
    languageLabel: "ቋንቋ / Language",
    supportTitle: "የጂም ድጋፍ",
    hoursLabel: "የስራ ሰዓት",
    phoneLabel: "የመቀበያ ስልክ",
    legalLinks: "ህጋዊ",
    privacyPolicy: "የግላዊነት ፖሊሲ",
    terms: "ውሎች እና ሁኔታዎች",
    dangerZone: "መለያ ሰርዝ",
    deleteAccountHint:
      "የመግቢያ መለያዎን ይሰርዛል። ንቁ አባልነት ከሌለዎት የግል መረጃዎ እና ፎቶዎ ወዲያውኑ ይሰረዛሉ።",
    deleteAccountBtn: "መለያዬን ሰርዝ",
    deleteModalTitle: "መለያዎን መሰረዝ ይፈልጋሉ?",
    deleteModalBody:
      "ይህ የመግቢያ መለያዎን ያስወግዳል። ንቁ አባልነት ካለዎት የአባልነት ጊዜው እስኪያልቅ ወይም ባለቤቱ እስኪያጸድቅ ድረስ መዝገቡ ይቆያል።",
    deleteReasonPlaceholder: "ምክንያት (አማራጭ)...",
    cancel: "ተወው",
    confirmDelete: "አዎ፣ መለያ ሰርዝ",
    deleting: "በመሰረዝ ላይ...",
    // PWA & Offline (F20)
    offlineSavedPass: "ከመስመር ውጭ — የተቀመጠ ካርድ",
    installAppTitle: (gymName: string) => `${gymName}ን ይጫኑ`,
    installAppDesc:
      "በጂም መግቢያ ያለ ኢንተርኔት በፍጥነት QR ኮድ ለማሳየት ወደ መነሻ ገጽዎ ያክሉት።",
    installBtn: "መተግበሪያ ጫን",
    iosInstallHint: 'በአይፎን ላይ፡ Share ይንኩ፣ ከዚያ "Add to Home Screen" ይምረጡ።',
    dismiss: "በኋላ",
    installSectionTitle: "መተግበሪያ ጫን",
    // Live Gym Busyness (F24)
    busynessTitle: "የአሁኑ የጂም መጨናነቅ",
    busynessQuiet: "አሁን ጸጥ ያለ ነው",
    busynessModerate: "መካከለኛ",
    busynessBusy: "ተጨናንቋል",
    busynessFloorCount: (n: number) => `ባለፉት 90 ደቂቃ ${n} ገብተዋል`,
    busynessPeakHoursToggle: "የዛሬ የተለመደ መጨናነቅ",
    busynessPeakHoursHint: "የ4 ሳምንት አማካይ (06:00–22:00)",
    busynessNoHistory: "የሰዓት አማካይ ለማሳየት በቂ ታሪክ የለም።",
    busynessOfflineNote: "የቀጥታ መረጃ ኢንተርኔት ይፈልጋል።",
    busynessNowTag: "አሁን",
  },
} as const;
