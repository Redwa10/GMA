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
- `gym_staff`: `id, gym_id, user_id, full_name, role ('owner'|'staff'), is_active`.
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

- Clients get scoped SELECT only on tenant tables. ALL writes go through `SECURITY DEFINER` functions that derive the gym from `gym_staff` (never trust a client-supplied gym) and write the audit log inside the same transaction.
- Helpers in a `private` schema: `is_gym_staff(gym_id)`, `is_gym_owner(gym_id)`, `is_own_member(member_id)`, `is_platform_admin()`.
- Functions: `register_member` (member + membership + payment, atomic), `record_renewal`, `record_check_in`, `void_check_in` (staff within 10 minutes, owner anytime), `void_payment` (also voids the linked membership), `request_account_deletion`, `finalize_billing_period`, `platform_create_gym`.
- `record_check_in(gym_id, client_id, member_code, checked_in_at, source, section, outcome, override_reason, client_status, device_id)`:
  - Verify the caller is active staff of the gym, and resolve the member within that gym.
  - Idempotent on `client_id`.
  - Apply the duplicate window server-side against admitted or override rows only.
  - Compute `status_at_scan` and `days_left_at_scan` as of the check-in date in the gym's timezone.
  - Reject an `admitted` outcome for an expired member, and require a reason for `override`.
  - Return `{result: 'recorded' | 'duplicate' | 'unknown' | 'rejected'}` per call.
- Add `check_ins` to the Realtime publication and test that RLS applies to subscribers.

## 5. AUTH

- **Owners and staff:** email and password. The owner creates staff through an Edge Function (creates the auth user and the `gym_staff` row). Deactivating a staff member sets `is_active = false` and revokes their sessions. People at several gyms pick a gym after login.
- **Members:** phone OTP through a Supabase Send SMS Hook (Deno Edge Function):
  1. Verify the Standard Webhooks signature.
  2. Normalize the phone to digits only. Supabase stores auth phone numbers WITHOUT the leading `+`.
  3. Refuse to send unless the digits match a non-anonymized member.
  4. Apply per-phone and per-IP rate limits.
  5. Call a local Ethiopian SMS gateway with a registered sender ID.
- **Validation (ASSUMPTION, confirm the numbering plan):** `^\+251[79]\d{8}$`.
- **Linking:** triggers on BOTH `auth.users` insert and `members` insert or phone update set `members.user_id` for ALL member rows with the same `phone_digits` across gyms. Members at several gyms get a gym switcher.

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

### B. Scanner app (`apps/scanner`)

- **Screens:** login, gym picker, scan, result (green, orange, red, blue, gray), settings (version, gym, last sync, logout). No search, register, or renew screens. Orange and red say "Renew at the desk".
- **Sync:** download ALL non-anonymized members, including expired ones, with `member_code`, name, plan name, `effective_end_date`, and a photo thumbnail saved with `expo-file-system`, plus the gym's settings. Incremental by `updated_at`. Warn if the last sync is over 24 hours old, and allow "Refresh member" when online.
- **Scan:** evaluate with the shared helpers in under 200 ms, show the result with sound, and keep the screen awake. Write to the `unsynced_check_ins` SQLite table with a client UUID, device timestamp, and `client_status`.
- **Flush** to `record_check_in` on app foreground, on reconnect, and on a 30-second timer while the queue is non-empty. Do not depend on background tasks. Show the pending count.
- **Updates:** EAS Build profiles (`preview` APK, `production` AAB) plus `expo-updates` channels. Block scanning if the app is older than `min_scanner_version`.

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

Work in milestones. Do not start one until the previous passes its tests. Plan before coding, keep commits small, and record assumptions in `docs/ASSUMPTIONS.md`.

1. **M0:** monorepo, local Supabase, seed data (2 gyms, about 40 members each with mixed statuses).
2. **M1:** migrations, RLS, functions, RLS test suite.
3. **M2:** `packages/shared` with tests.
4. **M3:** web app core (auth, plans, members, register, renew, live feed).
5. **M4:** `/checkin` with USB scanner behavior. **Pilot-ready gate.**
6. **M5:** scanner app.
7. **M6:** member PWA.
8. **M7:** billing report, CSV import, platform tooling, hardening.
