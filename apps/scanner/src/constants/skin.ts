export type AppSkin = "gym" | "study_hub";

export function getAppSkin(): AppSkin {
  return process.env.EXPO_PUBLIC_APP_SKIN === "study_hub" ? "study_hub" : "gym";
}

export interface SkinCopy {
  appName: string;
  orgLabel: string;
  orgLabelLower: string;
  orgPluralLower: string;
  orgOwnerLower: string;
  registerAction: string;
  registerShort: string;
  memberNoun: string;
  memberNounLower: string;
  memberPluralLower: string;
  planLabel: string;
  periodLabel: string;
  validStatus: string;
  validBadge: string;
  expiredStatus: string;
  expiredBadge: string;
  todayCountLabel: string;
  entryNounLower: string;
  entryPluralLower: string;
  searchTitle: string;
  searchPlaceholder: string;
  scanHint: string;
  cameraPermissionBody: string;
  loginSubtitlePhone: string;
  noAccessTitle: string;
  noAccessBody: string;
  chooseOrgEyebrow: string;
  chooseOrgTitle: string;
  chooseOrgBody: (count: number) => string;
  chooseAnotherOrg: string;
  switchOrg: string;
  firstSyncFetching: string;
  firstSyncSaving: (count: number) => string;
  firstSyncDesc: string;
  cachedMembersLabel: string;
  cachedMembersInline: (count: number) => string;
  memberNotFound: string;
  notInOrgCache: string;
  notInLocalCache: string;
  registerNeedsInternet: string;
  registerNameRequired: string;
  registerDesc: string;
  passReadyTitle: string;
  photoAppHint: string;
  openQuickView: string;
  recordPaymentHint: string;
  overrideAuditHint: string;
  noValidPlanPrompt: string;
  undoPresetWrongMember: string;
  undoPresetLeftImmediately: string;
  refreshNeedsInternet: string;
  cacheRefreshed: string;
  syncedSummary: (total: number, flushed: number) => string;
  // Legal copy & URLs
  privacyTitle: string;
  privacyBody: string;
  privacyPath: string;
  termsTitle: string;
  termsBody: string;
  termsPath: string;
  supportEmail: string;
  supportContactLabel: string;
}

export const SKIN_COPY: Record<AppSkin, SkinCopy> = {
  gym: {
    appName: "GymLink Gate",
    orgLabel: "Gym",
    orgLabelLower: "gym",
    orgPluralLower: "gyms",
    orgOwnerLower: "gym owner",
    registerAction: "Register Member",
    registerShort: "+ Register",
    memberNoun: "Member",
    memberNounLower: "member",
    memberPluralLower: "members",
    planLabel: "Membership Plan",
    periodLabel: "Membership Period",
    validStatus: "Active Member",
    validBadge: "ADMITTED",
    expiredStatus: "Expired",
    expiredBadge: "EXPIRED",
    todayCountLabel: "Today's Check-ins",
    entryNounLower: "check-in",
    entryPluralLower: "check-ins",
    searchTitle: "Member Search",
    searchPlaceholder: "Search name, +251 phone, or M-code...",
    scanHint: "Point camera at member QR code",
    cameraPermissionBody:
      "Allow camera access to scan member QR codes at the gate.",
    loginSubtitlePhone:
      "Sign in with the phone number your gym owner registered for you.",
    noAccessTitle: "No gym access",
    noAccessBody:
      "This phone number is not an active staff account at any gym. Ask the gym owner to add you.",
    chooseOrgEyebrow: "Choose gym",
    chooseOrgTitle: "Which gym are you working at?",
    chooseOrgBody: (count) =>
      `You are staff at ${count} gyms. Each gym keeps its own member cache on this phone.`,
    chooseAnotherOrg: "Choose another gym",
    switchOrg: "Switch Gym",
    firstSyncFetching: "Downloading members, plans, and gym settings...",
    firstSyncSaving: (count) => `Saving ${count} members on this phone...`,
    firstSyncDesc:
      "All members (including expired ones), active plans, and gym settings are saved on this phone so scanning keeps working offline.",
    cachedMembersLabel: "Cached members",
    cachedMembersInline: (count) => `${count} members cached`,
    memberNotFound: "Member not found",
    notInOrgCache: "is not in this gym's cache.",
    notInLocalCache: "This member is not in the local cache on this phone.",
    registerNeedsInternet: "Needs internet to register a new member.",
    registerNameRequired: "Member full name is required.",
    registerDesc:
      "Starts today. Members upload their mandatory profile photo in the Member App.",
    passReadyTitle: "Member Pass Ready",
    photoAppHint:
      "Member sets their mandatory profile photo when opening the Member App.",
    openQuickView: "Open Member Quick View",
    recordPaymentHint: "Record how the gym received the payment",
    overrideAuditHint: "A reason is required and logged to the gym audit trail.",
    noValidPlanPrompt: "No valid membership — Renew at the front desk",
    undoPresetWrongMember: "Scanned wrong member",
    undoPresetLeftImmediately: "Member left immediately",
    refreshNeedsInternet: "Needs internet to refresh member data.",
    cacheRefreshed: "Member cache refreshed.",
    syncedSummary: (total, flushed) =>
      `Synced ${total} members. ${flushed} queued check-in(s) uploaded.`,
    privacyTitle: "Privacy Policy",
    privacyBody:
      "GymLink Gate uses the camera strictly on-device to scan member QR check-in codes and records gym check-in timestamps, member names, Ethiopian phone numbers, and membership validity for authorized gyms. Zero third-party ad SDKs or cross-app tracking are used.",
    privacyPath: "/privacy",
    termsTitle: "Terms & Conditions",
    termsBody:
      "GymLink Gate is intended solely for authorized gym owners and front-desk staff to verify member QR passes, record off-app payments, and log gym check-ins accurately.",
    termsPath: "/terms",
    supportEmail: "support@gymlink.et",
    supportContactLabel: "GymLink Support",
  },
  study_hub: {
    appName: "StudyHub Access",
    orgLabel: "Study Space",
    orgLabelLower: "study space",
    orgPluralLower: "study spaces",
    orgOwnerLower: "space administrator",
    registerAction: "Issue Study Pass",
    registerShort: "+ Issue Pass",
    memberNoun: "Pass Holder",
    memberNounLower: "pass holder",
    memberPluralLower: "pass holders",
    planLabel: "Access Plan",
    periodLabel: "Access Period",
    validStatus: "Access Granted",
    validBadge: "ACCESS GRANTED",
    expiredStatus: "Pass Expired",
    expiredBadge: "PASS EXPIRED",
    todayCountLabel: "Today's Entries",
    entryNounLower: "entry",
    entryPluralLower: "entries",
    searchTitle: "Pass Holder Search",
    searchPlaceholder: "Search name, +251 phone, or pass code...",
    scanHint: "Point camera at study pass QR code",
    cameraPermissionBody:
      "Allow camera access to scan pass QR codes at the desk.",
    loginSubtitlePhone:
      "Sign in with the phone number your space administrator registered for you.",
    noAccessTitle: "No study space access",
    noAccessBody:
      "This phone number is not an active staff account at any study space. Ask your space administrator to add you.",
    chooseOrgEyebrow: "Choose study space",
    chooseOrgTitle: "Which study space are you staffing?",
    chooseOrgBody: (count) =>
      `You are staff at ${count} study spaces. Each space keeps its own pass holder cache on this phone.`,
    chooseAnotherOrg: "Choose another study space",
    switchOrg: "Switch Study Space",
    firstSyncFetching:
      "Downloading pass holders, access plans, and space settings...",
    firstSyncSaving: (count) => `Saving ${count} pass holders on this phone...`,
    firstSyncDesc:
      "All pass holders (including expired passes), active access plans, and space settings are saved on this phone so scanning keeps working offline.",
    cachedMembersLabel: "Cached pass holders",
    cachedMembersInline: (count) => `${count} pass holders cached`,
    memberNotFound: "Pass holder not found",
    notInOrgCache: "is not in this study space's cache.",
    notInLocalCache:
      "This pass holder is not in the local cache on this phone.",
    registerNeedsInternet: "Needs internet to issue a new study pass.",
    registerNameRequired: "Pass holder full name is required.",
    registerDesc:
      "Starts today. Pass holders upload their profile photo when opening the Pass App.",
    passReadyTitle: "Study Pass Ready",
    photoAppHint:
      "Pass holder sets their profile photo when opening the Pass App.",
    openQuickView: "Open Pass Holder View",
    recordPaymentHint: "Record how the study space received the payment",
    overrideAuditHint:
      "A reason is required and logged to the study space audit trail.",
    noValidPlanPrompt: "No valid access plan — Renew at the front desk",
    undoPresetWrongMember: "Scanned wrong pass holder",
    undoPresetLeftImmediately: "Pass holder left immediately",
    refreshNeedsInternet: "Needs internet to refresh pass holder data.",
    cacheRefreshed: "Pass holder cache refreshed.",
    syncedSummary: (total, flushed) =>
      `Synced ${total} pass holders. ${flushed} queued entry(s) uploaded.`,
    privacyTitle: "Privacy Policy",
    privacyBody:
      "StudyHub Access uses the camera strictly on-device to scan QR access passes and records study-space entry timestamps, pass-holder names, phone numbers, and 30/90-day desk pass validity for private study spaces and co-working labs. Camera frames are never recorded or uploaded, and zero third-party ad or tracking SDKs are used.",
    privacyPath: "/studyhub-privacy",
    termsTitle: "Terms of Service",
    termsBody:
      "StudyHub Access is intended solely for authorized study-space staff and receptionists to issue desk passes, verify pass-holder QR codes, and log study-space entries accurately.",
    termsPath: "/studyhub-terms",
    supportEmail: "support@studyhubaccess.app",
    supportContactLabel: "StudyHub Access Support",
  },
};

export const skin: SkinCopy = SKIN_COPY[getAppSkin()];
