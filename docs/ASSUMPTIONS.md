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
