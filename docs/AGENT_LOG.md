# Nexus Agent Log

Chronological handoff and change log for coding agents working in this repository.

## 2026-11-30 — Initial project baseline & agent docs unification

- **Agent:** Gemini 4 Hydrogen
- **Project state:**
  - React 19 + TypeScript + Vite (`@cloudflare/vite-plugin`) PWA with a Cloudflare Worker API (`worker/index.ts`) configured in `wrangler.jsonc`.
  - Storage & bindings: D1 (`DB` -> `nexus`, migrations `0001_auth.sql` through `0041_project_catalog_icon.sql`), R2 (`DATA` -> `nexus-data`), hourly cron trigger (`0 * * * *`), and Service Bindings `UNRAIDWATCH` (`unraidwatch-api`), `PCWATCH` (`pcwatch-worker`), and `REPOBOARD` (`repo-board`).
  - Active modules span auth/users, Garmin & Motion, Wellbeing & Miyagi, Weather, Electricity/Eloverblik, Calendar, MELCloud, Unraid Watch, PC Watch, Repo Board, Privateering, Project Map / Projects Catalog (including public `/apps`), and paired kiosk Displays (`/display`, `/display/kitchen`).
  - Isolated Playwright widget/layout regression tests live in `tools/widget-tests/`.
- **Summary of changes:**
  - Fact-checked `AGENTS.md` against `package.json`, `wrangler.jsonc`, `worker/`, `src/`, `migrations/`, and `tools/`, updating the stack/bindings section (notably active Service Bindings `UNRAIDWATCH`, `PCWATCH`, `REPOBOARD`, and the existing hourly cron trigger), repository layout, `package.json` scripts, and doc index; folded `Shared UI building blocks` cleanly under `UI and product rules`.
  - Replaced `CLAUDE.md` with the `@AGENTS.md` pointer stub.
  - Created `docs/AGENT_LOG.md` with this initial baseline and change entry.
- **Gotchas / Decisions:**
  - `npm run db:migrations:list` and `npm run db:migrate` target `--remote` D1 (`nexus`), and deployments do not apply migrations automatically.
  - `GEMINI.md` already points to `AGENTS.md` and was left unchanged.
  - Did not run `npm run build` or `npm run check` since only Markdown documentation files were edited.
- **Next steps:**
  - Review and merge `chore/unify-agent-docs` into `main` when ready.
