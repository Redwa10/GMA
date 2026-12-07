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

/** Auto-reset duration for Green and Blue scan result overlays (SPEC §6B). */
export const AUTO_RESET_RESULT_MS = 2500;
