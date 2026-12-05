# AGENTS.md

Engineering rules for all work in the GymPass repository:

1. **Read `docs/SPEC.md` first.** Always consult `docs/SPEC.md` before designing or implementing any feature.
2. **Plan before coding.** Outline your plan and confirm scope before writing code.
3. **One small task at a time.** Complete the current milestone/task cleanly without jumping ahead to future tasks or unrequested scaffolding.
4. **Commit after each task.** Once the current task passes all checks, create a focused commit for that task.
5. **Run tests before saying done.** Always run typecheck and relevant tests after your final edit and report only directly observed results.
6. **Record every assumption in `docs/ASSUMPTIONS.md`.** Anything marked `ASSUMPTION` (or any confirmed design choice) must be implemented as a named constant or setting and documented in `docs/ASSUMPTIONS.md`.
7. **Never use the `service_role` key in client code.** The Supabase `service_role` key is strictly restricted to Deno Edge Functions and CLI scripts.
8. **Ask when something is ambiguous instead of inventing behavior.** Stop and ask the user whenever a requirement, formula, or edge case in `docs/SPEC.md` is unclear.
9. **Port UI from `docs/design/web app`.** Do NOT design web UI from scratch. Inspect `docs/design/web app` first and port its exact visual layout, color tokens, typography, spacing, and Tailwind styles into `apps/web` as clean, interactive Next.js App Router React components.
