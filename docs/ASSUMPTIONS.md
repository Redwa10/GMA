# Assumptions

All items marked `ASSUMPTION` in `docs/SPEC.md` (and any confirmed engineering assumptions) must be implemented as named constants or database settings and documented here.

| ID | Topic | Assumption | Implementation Location | Status |
| --- | --- | --- | --- | --- |
| A1 | Ethiopian phone format | Valid Ethiopian mobile numbers match `^\+251[79]\d{8}$`. | `members.phone` CHECK constraint in `supabase/migrations/20261203190000_f2_core_schema.sql`; `packages/shared` (planned in F3) | Confirmed |
| A2 | Billing month 12 (Nehase) | Billing month 12 extends through Pagume (days 1–5, or 1–6 in Ethiopian leap years). | `packages/shared` constant (planned in F3) | Pending implementation |
| A3 | Ethiopian calendar vectors | Suggested vectors `Meskerem 1, 2016 = 2023-09-12` and `Meskerem 1, 2019 = 2026-09-11` must be verified against an independent converter before relying on them in tests. | `packages/shared/calendar` (planned in F3) | Pending verification |
| A4 | Money column precision | All birr monetary columns (`price_birr`, `amount_birr`, `expected_amount_birr`, `billing_rate_birr`, `rate_birr`) use `numeric(10, 2)`. | `supabase/migrations/20261203190000_f2_core_schema.sql` | Confirmed |
| A5 | Gym metadata column types | `gyms.icon_paths` is `jsonb` and `gyms.opening_hours` is `text`. | `supabase/migrations/20261203190000_f2_core_schema.sql` | Confirmed |
| A6 | Client SELECT visibility | Members can read their own `payments` rows; `audit_logs` and `billing_periods` SELECT is restricted to `owner` and `platform_admin`; `gyms` SELECT is restricted to `authenticated`, with pre-login `/g/[slug]` branding served via `public.get_gym_branding(text)`. | `supabase/migrations/20261203190100_f2_rls_policies.sql` | Confirmed |
