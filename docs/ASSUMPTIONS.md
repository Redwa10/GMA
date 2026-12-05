# Assumptions

All items marked `ASSUMPTION` in `docs/SPEC.md` (and any confirmed engineering assumptions) must be implemented as named constants or database settings and documented here.

| ID | Topic | Assumption | Implementation Location | Status |
| --- | --- | --- | --- | --- |
| A1 | Ethiopian phone format | Valid Ethiopian mobile numbers match `^\+251[79]\d{8}$`. | `members.phone` CHECK constraint in `supabase/migrations/20261203190000_f2_core_schema.sql`; `ETHIOPIAN_PHONE_REGEX` in `packages/shared/src/schemas.ts` | Confirmed & implemented |
| A2 | Billing month 12 (Nehase) | Billing month 12 extends through Pagume (days 1–5, or 1–6 in Ethiopian leap years). | `BILLING_MONTH_12_INCLUDES_PAGUME` in `packages/shared/src/billing.ts` | Confirmed & implemented |
| A3 | Ethiopian calendar vectors | Confirmed Gregorian↔Ethiopian reference vectors (`2023-09-11`, `2023-09-12`, `2024-09-10`, `2024-09-11`, `2025-09-11`, `2026-09-11`, `2027-09-11`, `2027-09-12`) plus daily round-trips 1900–2100. | `packages/shared/src/calendar.ts` & `packages/shared/src/calendar.test.ts` | Confirmed & tested |
| A4 | Money column precision | All birr monetary columns (`price_birr`, `amount_birr`, `expected_amount_birr`, `billing_rate_birr`, `rate_birr`) use `numeric(10, 2)`. | `supabase/migrations/20261203190000_f2_core_schema.sql` | Confirmed & implemented |
| A5 | Gym metadata column types | `gyms.icon_paths` is `jsonb` and `gyms.opening_hours` is `text`. | `supabase/migrations/20261203190000_f2_core_schema.sql` | Confirmed & implemented |
| A6 | Client SELECT visibility | Members can read their own `payments` rows; `audit_logs` and `billing_periods` SELECT is restricted to `owner` and `platform_admin`; `gyms` SELECT is restricted to `authenticated`, with pre-login `/g/[slug]` branding served via `public.get_gym_branding(text)`. | `supabase/migrations/20261203190100_f2_rls_policies.sql` | Confirmed & implemented |
| A7 | Ethiopian clock period boundaries | `formatTime(..., 'ethiopian')` uses 6-hour standard-time buckets: `06:00–11:59` (`morning` / `ጠዋት`), `12:00–17:59` (`afternoon` / `ቀን`), `18:00–23:59` (`evening` / `ማታ`), `00:00–05:59` (`night` / `ሌሊት`). | `ETHIOPIAN_CLOCK_PERIODS` in `packages/shared/src/time.ts` | Confirmed & implemented |
| A8 | Unified Phone OTP auth | All users (owners, staff, and members) authenticate via Phone OTP (`+251[79]\d{8}`) through the `send-sms` Supabase Auth hook and AfroMessage (`AFROMESSAGE_ENABLED=false` in dev with test OTP `123456`). | `supabase/migrations/20261204073000_f4_staff_phone_otp.sql`, `supabase/functions/send-sms/index.ts`, `apps/web` | Confirmed |
| A9 | Active gym selection persistence | For staff/owners belonging to multiple gyms, the selected `gym_id` is stored in an HTTP cookie (`gympass_active_gym_id`) and validated server-side against active `gym_staff` rows on every request. | `apps/web` gym context helper | Confirmed |
| A10 | Frontend React/Next version alignment | `apps/web` pins `react` / `react-dom` to `19.1.0` with Next.js `15.x` so React stays aligned across web and upcoming Expo SDK workspaces. | `apps/web/package.json` | Confirmed |
