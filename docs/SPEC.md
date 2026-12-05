# GYMPASS: SYSTEM SPECIFICATION AND ENGINEERING BRIEF (v2)

You are building GymPass, a multi-tenant gym check-in and membership-tracking SaaS for local gyms in Ethiopia. Obey every constraint below. Anything marked ASSUMPTION must be implemented as a named constant or setting and listed in `docs/ASSUMPTIONS.md`. If something is ambiguous, stop and ask instead of inventing behavior.

## 1. PRODUCT RULES AND SCOPE

1. **Off-app payments only.** Members never pay inside any app. Gyms collect fees at the front desk (cash, mobile money, bank transfer) outside the software. Staff only RECORD a received payment (amount in birr plus `cash | mobile_money | bank_transfer`). No payment gateways, checkout screens, "Pay" buttons, or payment-provider names or logos anywhere.
2. **Copy rules.** No marketing claims ("integrated with", "secure payments", "instant", "AI-powered", statistics, testimonials). Expiring and expired member states say "Renew at the front desk". Staff UI says "Record renewal", never "Pay".
3. **Check-in architecture.**
   - Primary: front-desk PC running the web app at `/checkin` with a USB 2D QR scanner (keyboard emulation). Any keyboard-style source works (for example a phone acting as a Bluetooth keyboard through a third-party app), so never depend on input focus.
   - Backup: Android scanner app (Expo). Distributed first as an APK through EAS internal distribution, later on Google Play. It scans with the camera, evaluates offline against a local cache, and syncs.
   - `/checkin` is online-only in v1. The scanner app is the offline path.
4. **Ethiopian calendar.** Store Gregorian `DATE` / `TIMESTAMPTZ`. Display and enter all user-facing dates (membership dates, attendance calendar, CSV import, billing months) in the Ethiopian calendar: 12 months of 30 days plus Pagume (5 days, 6 in a leap year, when `year % 4 == 3`). Write `packages/shared/calendar` with `toEthiopian`, `fromEthiopian`, `ethiopianMonthRange`, and month names in English and Amharic. Do not rely on `Intl` for the Ethiopian calendar. Unit-test Pagume, leap years, and the Gregorian boundaries. Suggested vectors, which you must verify against an independent converter before trusting: Meskerem 1, 2016 = 2023-09-12; Meskerem 1, 2019 = 2026-09-11.
5. **Time.** `gyms.timezone` defaults to `Africa/Addis_Ababa`. "Today" always means the date in the gym's timezone (`todayInGymTz` helper). Store timestamps in UTC. `gyms.clock_style` (`standard` | `ethiopian`, default `standard`) plus a `formatTime` helper (Ethiopian clock = standard hour minus 6, wrapping). No UI toggle until owners confirm.
6. **Domain formulas.**
   - `end_date = start_date + duration_days - 1` (inclusive).
   - A membership is valid when `memberships.status = 'valid'`.
   - `effective_end_date` = latest `end_date` among the member's valid memberships. `days_left = effective_end_date - today`.
   - Status (`gyms.expiring_threshold_days` default 3, `gyms.grace_days` default 0):
     - `active`: `days_left > threshold`
     - `expiring`: `0 <= days_left <= threshold` (0 is shown as "Last day")
     - `grace`: `grace_days > 0` and `-grace_days <= days_left <= -1` (entry allowed, shown orange)
     - `expired`: no valid membership, or `days_left < -grace_days`
   - Renewal: if `effective_end_date >= today` then `new_start = effective_end_date + 1`, otherwise `new_start = today`. Grace never changes renewal dates.
   - Duplicate scan window: `gyms.duplicate_scan_window_mins` default 60. A rescan inside the window shows an informational "Already checked in at HH:MM" and creates no row.
7. **Billing.** Periods are Ethiopian months 1 to 12, with month 12 (Nehase) extended through Pagume (ASSUMPTION, constant in shared). Count DISTINCT members (including anonymized ones) with at least one valid membership day overlapping the period. Grace days do not count, and check-in frequency is irrelevant. Amount = count x `gyms.billing_rate_birr` (default 100). Finalizing a period writes an immutable snapshot to `billing_periods`. Invoicing and payment happen outside the app, and the report has no Pay button.
8. **Out of scope.** Class scheduling and booking, workout libraries, nutrition, gamification, retail, turnstile integration, chat, in-app payments. The `section` field exists but has no UI in v1.

## 2. STACK

TypeScript (strict) in a `pnpm` + Turborepo monorepo: `packages/shared`, `apps/web`, `apps/member`, `apps/scanner`, `supabase/`.

- **Supabase:** Postgres, RLS, Auth, Realtime, Storage, Deno Edge Functions. The `service_role` key is used only in Edge Functions and CLI scripts, never in a client.
- **`packages/shared`:** pure TS, `zod` schemas, generated DB types, calendar module, status, renewal, and billing helpers.
- **`apps/web`:** Next.js (App Router), Tailwind, `@supabase/ssr`, desktop-installable PWA, responsive down to phone width.
- **`apps/member`:** Next.js, Tailwind, `qrcode.react`, `@supabase/ssr`, Serwist service worker, per-gym routing `/g/[slug]`.
- **`apps/scanner`:** current Expo SDK (pin it), `expo-camera` (`CameraView`, `barcodeTypes: ['qr']`), `expo-sqlite`, `expo-file-system`, `@react-native-community/netinfo`, `expo-audio`, `expo-keep-awake`, `expo-updates`.
- **Monorepo:** use `expo/metro-config`. If pnpm isolation causes errors, set `nodeLinker: hoisted`. Keep one React and one React Native version across workspaces, and match the Next.js apps to Expo's React version.
- **Supabase in React Native:** AsyncStorage session plus an AppState listener to start and stop auto-refresh.

## 3. DATA MODEL (RLS on every table)

- `gyms`: `id, name, slug (unique), logo_url, icon_paths, opening_hours, support_phone, timezone, clock_style, expiring_threshold_days, grace_days, duplicate_scan_window_mins, billing_rate_birr`.
- `gym_staff`: `id, gym_id, user_id (nullable), full_name, phone (E.164 with +), phone_digits (generated, digits only), role ('owner'|'staff'), is_active`.
- `plans`: `id, gym_id, name, duration_days, price_birr, is_active`.
- `members`: `id, gym_id, user_id (nullable), member_code, full_name, phone (E.164 with +), phone_digits (generated, digits only), photo_path, weekly_goal (default 3), deletion_requested_at, anonymized_at, updated_at`.
  - `member_code` is GLOBALLY unique: `M-` plus 7 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`. A code from another gym resolves to "unknown", never revealing that gym's data.
  - Unique on `(gym_id, phone_digits)` for non-anonymized rows.
- `memberships`: `id, gym_id, member_id, plan_id, start_date, end_date, status ('valid'|'voided'), void_reason, created_by`.
- `payments`: `id, gym_id, member_id, membership_id, amount_birr, expected_amount_birr, payment_method, status ('valid'|'voided'), void_reason, recorded_by, recorded_at`.
- `check_ins`: `id (client UUID), gym_id, member_id, checked_in_at, source ('scanner_app'|'usb_scanner'|'manual'), section, outcome ('admitted'|'override'|'denied'), override_reason, status_at_scan, days_left_at_scan, client_status, device_id, recorded_by, status ('valid'|'voided'), void_reason, voided_at, voided_by, synced_at`. Attendance counts and streaks use `admitted` and `override` rows with `status = 'valid'`.
- `billing_periods`: `id, gym_id, eth_year, eth_month, period_start, period_end, member_count, rate_birr, amount_birr, status ('draft'|'sent'|'paid'), finalized_at`.
- `platform_admins`: `user_id`.
- `app_config`: `min_scanner_version`.
- `audit_logs`: `id, gym_id, actor_id, action, entity_type, entity_id, details jsonb, created_at`. Append-only: revoke UPDATE and DELETE.

## 4. SECURITY AND DATABASE FUNCTIONS

- Clients get scoped SELECT only on tenant tables. ALL writes go through `SECURITY DEFINER` functions. A function may accept `gym_id` only to choose among the gyms the caller belongs to; it must verify the caller is an active `gym_staff` row for that gym (or the member, for member-scoped calls) and never trust any other client-supplied identity. Audit log entries are written inside the same transaction.
- Every `SECURITY DEFINER` function sets an explicit `search_path`, revokes EXECUTE from `PUBLIC` and `anon`, grants it only to `authenticated`, and re-checks authorization inside its body.
- Helpers in a `private` schema: `is_gym_staff(gym_id)`, `is_gym_owner(gym_id)`, `is_own_member(member_id)`, `is_platform_admin()`.
- **The database is authoritative for dates and status.** Functions compute start dates, end dates, status, and `days_left` using the gym's timezone and the rules in section 1. The shared TypeScript helpers are used for display, previews, and offline evaluation, and must pass the same test vectors as the SQL.
- **Idempotency.** `register_member`, `record_renewal`, `void_check_in`, and `void_payment` take a client-generated `request_id`. Store `(gym_id, function_name, request_id, result, created_at)` in `idempotency_keys`, unique on `(gym_id, function_name, request_id)`. A repeated call returns the stored result and changes nothing. `record_check_in` is idempotent on `client_id`.
- Functions, each introduced with the feature that needs it (section 8): `register_member`, `record_renewal`, `record_check_in`, `void_check_in`, `void_payment`, `get_scanner_sync`, `request_account_deletion`, `finalize_billing_period`, `platform_create_gym`.
- `register_member(gym_id, request_id, full_name, phone, photo_path, plan_id, amount_birr, payment_method, start_date?)`:
  - Creates the member, membership, payment, and audit entry in one transaction. Staff or owner only.
  - Normalizes the phone, and generates `member_code`.
  - If the phone already exists in that gym, return `{result: 'exists', member_id}` and create nothing.
  - If `start_date` is null, use today in the gym's timezone. If supplied (web only), validate it (ASSUMPTION: between 30 days before and 30 days after today) and audit it. The scanner app never sends it.
- `record_renewal(gym_id, request_id, member_id, plan_id, amount_birr, payment_method, start_date?)`:
  - Computes the start date by the renewal rule in section 1, with the same optional `start_date` handling.
  - Stores `expected_amount_birr` from the plan and flags a mismatch.
  - Creates the membership, payment, and audit entry in one transaction.
- `record_check_in(gym_id, client_id, member_code, checked_in_at, device_now, source, section, outcome, override_reason, client_status, device_id)`:
  - `outcome` is `admitted | override | denied`. `source` is `scanner_app | usb_scanner | manual`.
  - Verify the caller is active staff of the gym, and resolve the member within that gym.
  - Apply the duplicate window server-side across all devices, against admitted or override rows only. `denied` rows ignore the window.
  - Compute `status_at_scan` and `days_left_at_scan` as of the gym-local date of the corrected `checked_in_at`.
  - Reject `admitted` for an expired member (grace excepted). `override` requires a reason. Manual check-ins follow the same rules.
  - Clock skew (ASSUMPTION): `skew = server_now - device_now`. Store `server_received_at` and `clock_skew_seconds`. If `abs(skew) > 600`, set `clock_suspect = true` and shift `checked_in_at` by the skew.
  - Return `{result: 'recorded' | 'duplicate' | 'unknown' | 'rejected'}` per call.
- `void_check_in(gym_id, request_id, check_in_id, reason)`: reason required. Staff within 10 minutes of the corrected `checked_in_at`, owner anytime.
- `void_payment(gym_id, request_id, payment_id, reason)`: reason required. Also voids the linked membership (`status = 'voided'`).
- `get_scanner_sync(gym_id, since)`: returns members changed since `since` (non-anonymized, including expired) with `member_code`, name, phone, thumbnail path, plan name, and `effective_end_date`. It also returns the ids of members removed or anonymized since then (so the cache deletes them), the gym's settings, and its active plans. A trigger bumps `members.updated_at` whenever the member's memberships, payments, or photo change.
- Add `check_ins` to the Realtime publication and test that RLS applies to subscribers.

## 5. AUTH

- **Owners and staff:** phone OTP (`+251[79]\d{8}`) via the `send-sms` Send SMS Hook (same OTP flow as members). Owners/staff can be pre-created by phone (`user_id` nullable) and automatically linked to `auth.users` on first verified sign-in. Deactivating a staff member sets `is_active = false` and revokes their sessions. People at several gyms pick a gym after login.
- **All users (owners, staff, and members) via Supabase Send SMS Hook (`supabase/functions/send-sms`):**
  1. Verify the Standard Webhooks signature (`SEND_SMS_HOOK_SECRET`).
  2. Normalize the phone to digits only. Supabase stores auth phone numbers WITHOUT the leading `+`.
  3. Refuse to send unless the digits match an active `gym_staff` row (`is_active = true`) OR a non-anonymized `members` row (`anonymized_at IS NULL`).
  4. Apply per-phone and per-IP rate limits (scheduled in F17).
  5. When `AFROMESSAGE_ENABLED=true`, send via AfroMessage (`POST https://api.afromessage.com/api/send` with Bearer token `AFROMESSAGE_TOKEN`, `sender`, optional `from`, `to`, `message`). When `AFROMESSAGE_ENABLED=false` (dev), skip external delivery for test OTP `123456`.
- **Validation (ASSUMPTION, confirm the numbering plan):** `^\+251[79]\d{8}$`.
- **Linking:** triggers on `auth.users` insert/phone confirmation AND on `gym_staff` / `members` insert or phone update set `user_id` for matching `phone_digits` across gyms. Members and staff at several gyms get a gym switcher.

## 6. APPS AND WORKFLOWS

### A. Web app (`apps/web`)

- **Live dashboard:** counters (today's check-ins, active, expiring, expired) and a Realtime feed. Non-active scans are highlighted using `status_at_scan`.
- **`/checkin`:**
  - A global `keydown` listener treats a fast burst of characters (short inter-key gaps) matching the `member_code` pattern, ending in Enter, as a scan.
  - It ignores ordinary typing, and works when no field is focused.
  - Result panel states: Green (active), Orange (expiring or grace, showing days left and a Record renewal button), Red (expired: Record renewal, Allow once with required reason, or Cancel), Blue (duplicate), Gray (unknown code).
  - Beep on result and auto-reset after 2.5 seconds. Show name and photo. Show a clear "No connection" state.
  - Outcome is written after staff resolve the screen. An unresolved red screen that times out records `denied`.
- **Staff and owner:** register member, search (name, phone, code), profile with history and audit trail, record renewal, manual check-in, void check-in, void payment (reason required, logged), expiring list.
- **Owner-only:** plans, staff accounts, CSV import (Ethiopian dates, row preview, atomic commit), revenue totals and export, billing report (Ethiopian month selector).
- **Platform admin (minimal, v1.1):** create gyms and owners, set billing rate, finalize periods. Until then use SQL scripts in `supabase/scripts/`.

### B. Scanner app (`apps/scanner`): full staff app

- **Screens (18):** staff login, gym picker, first sync, scan, result (green, orange, red, blue, gray), member search, member quick view, undo confirmation, renew sheet, register form, register success (with QR), allow-once dialog, settings, update required.
- **Auth:** phone OTP. Staff at several gyms pick a gym after login.
- **Sync:** download ALL non-anonymized members, including expired ones, with `member_code`, name, phone, plan name, `effective_end_date`, and a photo thumbnail saved with `expo-file-system`, plus the gym's settings and its active plans (name, price, duration). Incremental by `updated_at`. Warn if the last sync is over 24 hours old. Allow "Refresh member" when online.
- **Scan:** evaluate with the shared helpers in under 200 ms, show the result with sound, and keep the screen awake. Write to the `unsynced_check_ins` SQLite table with a client UUID, device timestamp, and `client_status`.
- **Results and actions:**
  - Green (active): auto-reset after 2.5 seconds.
  - Orange (expiring or grace): shows days left, with Renew and Continue.
  - Red (expired): Renew now, Allow once, Cancel. It stays until staff choose an action. After a timeout (ASSUMPTION: 20 seconds) with no action it records `denied`.
  - Blue (duplicate within the gym's window): informational, no new row.
  - Gray (unknown code): Search by name or phone, or Try again.
- **Allow once:** reason required (preset reasons plus free text). Records `outcome = override` with `override_reason`. Works offline and is queued.
- **Member search:** by name, phone, or code against the local cache, with status chips. Opens the member quick view (photo, name, phone, plan, effective end date, status, today's check-in state) with Manual check-in, Renew, and Undo (when eligible).
- **Manual check-in:** queued like a scan, with `source = manual`. Works offline.
- **Undo:** a button on the scan screen for the last check-in, available for 10 minutes (and from the quick view). Reason required. If the check-in is still unsynced, remove it from the queue locally (nothing reached the server; ASSUMPTION). If it has synced, call `void_check_in`, which needs a connection.
- **Renew (online only in v1):** plan list, amount defaulting to the plan price (a different amount is flagged, with `expected_amount_birr` stored), payment method (`cash | mobile_money | bank_transfer`, helper text "Record how the gym received the payment"), then confirm. The start date comes from the shared renewal rule, with no date picker. Calls `record_renewal`. On success, update the local cache record at once.
- **Register (online only in v1):** name, phone (+251 validation), optional photo (`expo-image-picker`, compressed with `expo-image-manipulator`, uploaded to the private bucket), plan, amount, payment method. The start date is today, with no picker. Calls `register_member`. On success, show the member card with a QR of `member_code` (`react-native-qrcode-svg`) and update the cache. A duplicate phone opens the existing member.
- **Idempotency:** renew and register send a client-generated `request_id`, so a double tap or a retry on a bad connection never creates duplicates.
- **Offline matrix:** works offline: scan, search, manual check-in, allow once, undo of unsynced check-ins. Needs internet, with a clear "needs internet" state and no hidden queueing: renew, register, undo of synced check-ins, refresh member.
- **Flush** to `record_check_in` on app foreground, on reconnect, and on a 30-second timer while the queue is non-empty. Do not depend on background tasks. Show the pending count.
- **Permissions:** staff and owners can renew and register. Voiding payments stays on the web app.
- **Not in the scanner:** void payment, plans, staff management, CSV import, billing, reports, revenue.
- **Settings:** version, gym, last sync, pending count, refresh data, log out.
- **Updates:** EAS Build profiles (`preview` APK, `production` AAB) plus `expo-updates` channels. Block scanning if the app is older than `min_scanner_version` (update required screen).

### C. Member PWA (`apps/member`)

- **Sign-in:** phone OTP, then a gym switcher if needed.
- **Home:** gym logo, name, and hours; membership card (plan, Ethiopian expiry date, days left, status color, "Renew at the front desk" when expiring or expired); "Show check-in code"; weekly streak.
- **Check-in code:** high-contrast QR of `member_code` plus Save to Photos.
- **Activity:** counts, Ethiopian-calendar attendance grid, history.
- **Account:** profile, English/Amharic toggle (all strings in i18n files), gym support contact, log out.
- **Delete account:** deletes the login and unlinks it, and anonymizes the member record only when no valid membership remains or the owner approves the request.
- **PWA:**
  - Per-gym manifest at `/g/[slug]/manifest.webmanifest`, with `start_url` and `scope` inside that path.
  - Per-gym icons at 192 and 512 (maskable) plus a 180 `apple-touch-icon`, generated from the logo at upload.
  - A service worker caching the app shell and the last-known membership and QR so the QR works offline.
  - An iPhone install guide ("Share, then Add to Home Screen").
  - Test on a real iPhone.

## 7. QUALITY GATES (tests required)

- Cross-tenant RLS tests with two seeded gyms, including Realtime and Storage.
- Shared-module unit tests for the Ethiopian calendar, status, renewal, grace, and billing.
- Offline sync tests: idempotency, duplicate window across two devices, stale cache, and expired-member scans.
- Phone linking tests for both trigger directions.

## 8. EXECUTION ORDER

Work on ONE feature (F#) at a time. Within a feature: database and functions first, then screens, then tests. Do not start the next feature until the current one passes its checks. Plan before coding, keep commits small, and record assumptions in `docs/ASSUMPTIONS.md`. For F2, F3, and any feature touching RLS, money, or dates, show the diff and wait for approval before committing.

### Phase 0: foundation (no screens)

- **F1** Monorepo, local Supabase, docs, AGENTS.md.
- **F2** Core tables, indexes, constraints, RLS, private helpers, `idempotency_keys`, append-only audit protection, seed data (2 gyms, about 40 members each in mixed statuses), pgTAP cross-tenant tests. No business functions yet.
- **F3** `packages/shared`: calendar, status, renewal, member codes, billing helpers, all tested.

### Phase 1: owner and staff web app

- **F4** Login, gym context, role-based shell, script to create the first gym and owner.
- **F5** Plans and gym settings.
- **F6** Register member (`register_member`) and the member card with QR.
- **F7** Member list and profile.
- **F8** `/checkin` page (`record_check_in`).
- **F9** Live dashboard (Realtime).
- **F10** Renewals and corrections (`record_renewal`, `void_check_in`, `void_payment`).
- **F11** Expiring list and staff accounts.
- **GATE: pilot-ready.** A gym can run a full day with a USB scanner.

### Phase 2: scanner app

- **F12** Staff login, gym picker, member sync (`get_scanner_sync`), first sync screen.
- **F13** Scan and result screens, evaluated offline from the cache.
- **F14** Offline queue and sync, allow once, `denied` timeout, settings, update-required screen, EAS Build and updates.
- **GATE: offline-ready.** In airplane mode, scans work and queue. After reconnecting they sync, duplicates are ignored across two devices, and an expired member shows red.
- **F15** Member search, quick view, manual check-in, undo.
- **F16** Renew and register in the scanner (online only), photo upload, success QR.

### Phase 3: member PWA

- **F17** Phone OTP login (SMS hook, phone-linking triggers, rate limits), gym switcher.
- **F18** Home and QR.
- **F19** Activity and account (`request_account_deletion`).
- **F20** PWA install: per-gym manifest and icons, offline.

### Phase 4: money and onboarding

- **F21** Billing report and snapshots (`finalize_billing_period`).
- **F22** CSV import.
- **F23** Operator tooling (`platform_create_gym`).
