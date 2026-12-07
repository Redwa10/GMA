/** Re-fetch rows changed this many seconds before the previous server_now to tolerate
 * transactions that commit after the previous sync started (upserts are idempotent). */
export const SYNC_OVERLAP_SECONDS = 300;

/** Warn staff when the last successful sync is older than this (SPEC §6B Sync). */
export const STALE_SYNC_WARNING_HOURS = 24;

/** Signed URL lifetime used only to download member photo thumbnails into the local cache. */
export const PHOTO_SIGNED_URL_TTL_SECONDS = 600;

/** Max parallel photo downloads during sync. */
export const PHOTO_DOWNLOAD_CONCURRENCY = 4;

export const MEMBER_PHOTOS_BUCKET = "member-photos";

export const SELECTED_GYM_STORAGE_KEY = "gympass_scanner_selected_gym_id";

export const DEVICE_ID_STORAGE_KEY = "gympass_scanner_device_id";

export const MIN_SCANNER_VERSION_STORAGE_KEY = "gympass_scanner_min_version";

/** Auto-reset duration for Green and Blue scan result overlays (SPEC §6B). */
export const AUTO_RESET_RESULT_MS = 2500;

/** Auto-deny timeout for unresolved Red (expired) screens (ASSUMPTION A13). */
export const CHECKIN_EXPIRED_TIMEOUT_SECONDS = 20;

/** Staff undo window for recent check-ins on the scanner (SPEC §6B, ASSUMPTION A17). */
export const UNDO_WINDOW_MINUTES = 10;

/** Interval to retry flushing unsynced_check_ins while non-empty (SPEC §6B). */
export const QUEUE_FLUSH_INTERVAL_MS = 30_000;

export const ALLOW_ONCE_PRESET_REASONS = [
  "Renewing later today",
  "Forgot cash / phone",
  "Owner approved",
] as const;

export const DEFAULT_WEB_URL = "https://gympass-web.vercel.app";

export function getWebBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_WEB_URL;
  return base.replace(/\/+$/, "");
}
