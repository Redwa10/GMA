# Assumptions

All items marked `ASSUMPTION` in `docs/SPEC.md` (and any confirmed engineering assumptions) must be implemented as named constants or database settings and documented here.

| ID | Topic | Assumption | Implementation Location | Status |
| --- | --- | --- | --- | --- |
| A1 | Ethiopian phone format | Valid Ethiopian mobile numbers match `^\+251[79]\d{8}$` (confirm against Ethiopian telecom numbering plan). | `packages/shared` (planned in F3), DB constraint (planned in F2) | Pending confirmation |
| A2 | Billing month 12 (Nehase) | Billing month 12 extends through Pagume (days 1–5, or 1–6 in Ethiopian leap years). | `packages/shared` constant (planned in F3) | Pending implementation |
| A3 | Ethiopian calendar vectors | Suggested vectors `Meskerem 1, 2016 = 2023-09-12` and `Meskerem 1, 2019 = 2026-09-11` must be verified against an independent converter before relying on them in tests. | `packages/shared/calendar` (planned in F3) | Pending verification |
