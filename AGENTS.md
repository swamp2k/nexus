# AGENTS.md

This file is the canonical repository guidance for coding agents working on Nexus.

`CLAUDE.md` and `GEMINI.md` must only point here. Do not duplicate project guidance into tool-specific files. If guidance changes, update this file.

## What Nexus is

Nexus is a private personal/family PWA that aggregates data, status, and small tools from otherwise separate systems.

Nexus is the **aggregation, presentation, and analysis layer**. It is not a dumping ground that absorbs every existing project.

The product should feel simple enough for non-technical family members even when the implementation behind it is not.

## Core architectural rules

1. **KISS.** Prefer the smallest clear solution that solves the actual problem.
2. **Modular monolith over microservices.** Code boundaries matter; separate deployments usually do not.
3. **Reuse mature domain logic; keep one source of truth.** Nexus is deliberately an aggregation layer over our specialist projects. Unraid Watch, PC Watch, Repo Board, DBA Gold, Home Assistant, and similar are **reusable domain components**, not isolated systems Nexus should avoid depending on. Do not reimplement domain logic that already exists and works elsewhere — reuse that implementation and let it stay the SSOT for its domain.
4. **Separate the integration contract from its transport.** A specialist service exposes a stable, platform-neutral **contract**; Nexus depends on that contract, never on the mechanism carrying it. Platform-specific mechanisms — a Cloudflare Service Binding today, HTTP or something else later — are transport optimizations chosen per case, and must not define the domain contract. The test to apply: *if this transport disappeared tomorrow, could a small adapter in front of the same service keep the DTOs and the Nexus UI unchanged?* The answer must be yes. Within that constraint be pragmatic rather than dogmatic, and optimize in this order:
   1. one source of truth
   2. least duplicated code
   3. least operational complexity
   4. easiest maintenance

   Do not optimize for theoretical service independence, and do not build a second transport before it is needed. See `docs/ARCHITECTURE.md` for the contract conventions, the Unraid Watch reference implementation, and the PC Watch sibling integration.
5. **Multi-user from day one.** User-owned data must always be scoped by `user_id` unless explicitly shared.
6. **Raw and normalized data serve different jobs.** Normalize data Nexus needs to query/chart/correlate; retain useful source artifacts separately.
7. **Do not add infrastructure speculatively.** No Kafka, Kubernetes, extra queues, services, or databases without a concrete requirement.
8. **Make reversible decisions where practical.** Especially during feature development.
9. **Do not hide complexity in the UI.** The UI should stay calm, compact, and understandable.
10. **Inspect current code before changing it.** Repository state beats assumptions and old documentation.

## Stack and bindings

- **Frontend:** React 19, TypeScript, Vite (`vite.config.ts`), PWA (`public/manifest.webmanifest`), Leaflet + OpenStreetMap for Motion route maps
- **Backend / Build:** Cloudflare Worker API (`worker/index.ts`), `@cloudflare/vite-plugin`, deployed via Cloudflare Workers Builds from GitHub (or `npm run deploy`)
- **Configuration (`wrangler.jsonc`):**
  - **D1 (`DB`):** `nexus`, migrations in `migrations/`
  - **R2 (`DATA`):** `nexus-data`
  - **Service Bindings (`entrypoint: "NexusIntegration"`):** `UNRAIDWATCH` (`unraidwatch-api`), `PCWATCH` (`pcwatch-worker`), `REPOBOARD` (`repo-board`)
  - **Cron Trigger:** `0 * * * *` (hourly `scheduled()` handler in `worker/index.ts` for scheduled Garmin syncs and wellbeing check-in reminders)
  - **Assets:** SPA fallback (`not_found_handling: "single-page-application"`) with `run_worker_first: ["/api/*"]`

Queues are not used and should only be introduced for a concrete requirement.

## Repository layout

```text
src/                     React UI pages, CSS, and shared UI primitives (`src/ui.css`)
src/dashboard/           Shared Home/Display grid, WidgetCard, ChartFrame, drag/layout helpers
src/fjord/               Opt-in Fjord Cottage animated living-landscape view for paired displays
src/widgets/             Widget catalog, registry, and widget components
src/data/                Client API types, query cache, navigation, settings, refresh helpers
worker/                  Cloudflare Worker API (`worker/index.ts` router + `scheduled()` entrypoint)
worker/auth/             Magic-link auth, sessions, and token hashing
worker/calendar/         Calendar routes and ICS handling
worker/display/          Paired kiosk dashboards, devices, and display data alias
worker/garmin/           Garmin routes, agent sync, credential handling, import/detail processing
worker/mail/             Mail provider interface (`provider.ts`) and Forward Email adapter
worker/melcloud/         MELCloud heat-pump integration
worker/pcwatch/          PC Watch contract, access checks, Service Binding transport, routes
worker/privateering/     Privateering module contract and routes
worker/project-map/      Project Map, Projects Catalog, public `/apps` showcase, favicon fetcher
worker/repo-board/       Repo Board Service Binding route (`REPOBOARD`)
worker/settings/         Per-user settings, home layout, integrations, navigation order
worker/sources/          Weather (MET Norway), electricity prices, Eloverblik, source cache
worker/unraid/           Unraid Watch contract, credentials, Service Binding transport, routes
worker/users/            User management routes
worker/wellbeing/        Wellbeing check-ins, subjects, journal, export, reminders, Miyagi AI
migrations/              Numbered D1 SQL migrations
tools/                   Shared Garmin agent (`nexus-garmin-agent.py`), scripts, and `tools/widget-tests/`
docker/                  Container definitions (`docker/garmin-agent/`)
docs/                    Architecture, UI, operations, and agent log documentation
public/                  Static PWA manifest and app icon
```

Do not reorganize the whole repository simply to match a theoretical ideal. Improve structure when a real maintenance problem justifies it.

## Authentication and security

Nexus uses passwordless magic links with authenticated sessions.

Conceptual roles:

- `admin`
- `member`
- `viewer`

Security rules:

- Never commit credentials, tokens, passwords, API keys, encryption keys, or private URLs containing secrets.
- Never ask users to paste secrets into code or chat when a Worker secret binding can be used instead.
- Use Cloudflare Worker secrets/environment bindings for sensitive configuration (e.g., `FORWARD_EMAIL_API_KEY`, `ANTHROPIC_API_KEY`, `NEXUS_PCWATCH_TOKEN`, credential encryption keys such as `GARMIN_CREDENTIALS_KEY`, `MELCLOUD_CREDENTIALS_KEY`, `UNRAIDWATCH_CREDENTIALS_KEY`, `ELOVERBLIK_CREDENTIALS_KEY`).
- Every personal-data API must verify the authenticated user and scope reads/writes to that user.
- Treat imported health/wellbeing data as private personal data.
- Avoid logging sensitive payloads or credentials.

## Data and storage rules

### D1

D1 (`DB`) contains structured/queryable Nexus data:

- auth/users/session metadata
- user settings, navigation order, home/display layouts, paired displays
- normalized Garmin health/activity data
- wellbeing subjects, check-ins, journal, and AI history
- source caches
- electricity configuration/usage data
- import/job metadata and module state

All user-owned tables should include `user_id` and indexes appropriate to the main access pattern.

### R2

Use R2 (`DATA`) for larger raw/source artifacts worth retaining or reprocessing.

Do not put blobs in D1 merely because it is convenient.

### Provenance

Normalized imported data should retain enough provenance (`import_id`, source identifiers, timestamps, etc.) to understand where it came from and safely reprocess it later.

## D1 migrations

Migrations live in `migrations/` and are applied explicitly.

Useful commands (both target the `--remote` `nexus` D1 database):

```bash
npm run db:migrations:list
npm run db:migrate
```

**Deploys do not automatically apply D1 migrations.**

When adding a migration:

- never silently mutate an already-applied migration
- add a new numbered migration
- make it safe for production data
- update code and documentation in the same workstream where relevant

## Build, test, and deploy workflow

Useful commands from `package.json`:

```bash
npm run dev                  # Vite dev server with Cloudflare Vite plugin
npm run types                # Generate worker-configuration.d.ts via wrangler types
npm run check                # Generate Worker types + tsc -b --pretty false
npm run build                # Generate Worker types + tsc -b + vite build
npm run preview              # Build + vite preview
npm run deploy               # Build + wrangler deploy
npm run db:migrations:list   # List remote D1 migration status
npm run db:migrate           # Apply remote D1 migrations
```

Isolated Playwright regression tests for the dashboard/widget grid live in `tools/widget-tests/` (`npm test` inside that directory; serves Vite with mocked `/api/*` responses).

Cloudflare Workers Builds deploys from GitHub.

Before considering work complete:

- ensure TypeScript/build assumptions are valid (`npm run check` / `npm run build`)
- do not ignore Cloudflare Worker runtime differences
- do not assume Node-only APIs are available just because local Node accepts them
- fix build errors rather than hand-wave them away

## UI and product rules

Nexus UI should be:

- compact
- information-dense without being cluttered
- visually calm
- responsive
- simple enough for non-technical family members
- consistent across light and dark themes

Avoid:

- giant cards with large empty areas
- oversized touch targets when not needed
- repetitive explanatory hero panels inside modules
- duplicate page descriptions
- novelty UI that costs clarity

The compact Settings layout is the preferred reference for density and spacing.

Preserve existing successful visual patterns unless there is a concrete reason to change them.

`docs/UI-GUIDE.md` is the design reference: tokens, typography, breakpoints, dashboard cards and sizes, chart rules, editing controls, and the kiosk display. Follow it for any UI change and update it in the same change when a rule moves.

### Shared UI building blocks

New pages must reuse the shared classes in `src/ui.css` (`ui-btn`, `ui-btn--primary`, `ui-btn--ghost`, `ui-link`, `ui-card`, `ui-pill` with `--ok`/`--warn`/`--bad`/`--info`, and `ui-section` with `data-tone`) instead of writing new button/card/badge styles per page. Extend `src/ui.css` when something is missing.

### Dashboard-specific rules

These rules must not regress:

- stored widget order is visual order (no `grid-auto-flow: dense`)
- the grid owns stable widget heights; overflowing content scrolls inside the card and never grows neighboring cards; widgets use the stored 150px, 232px, or 314px height levels, with a registry default and per-card editor override
- every SVG chart renders through `src/dashboard/ChartFrame.tsx` in pixel coordinates with CSS-owned height
- only `src/dashboard/dashboard.css` sizes `.home-widget` and `.chart-frame`

## Module boundaries

### Garmin

Garmin is the health/body-signal domain.

It currently covers normalized data such as:

- daily summaries
- sleep
- resting heart rate
- steps
- stress
- Body Battery
- respiration
- weight/body metrics
- Garmin-sourced activities used by Motion

Do not move training/activity presentation back into the Garmin UI just because Garmin is the source.

### Motion

Motion owns **what the user does**: activities, training history, activity detail, routes, laps, charts, records, and future activity sources beyond Garmin.

Garmin is currently the data source, but Motion should not become Garmin-specific at the product/domain boundary.

Activity detail can include:

- summary stats
- pace/speed derived from distance/time
- heart rate
- elevation
- route maps
- track charts
- laps/splits
- future comparisons and records

Prefer normalized activity-detail data over making the browser parse Garmin FIT files directly.

### Wellbeing

Wellbeing contains subjective user-entered metrics and journal entries.

Important rule: original user input is ground truth. Future AI follow-ups, interpretations, or summaries must remain separate and must not overwrite original entries.

### Weather

Weather currently uses MET Norway (`worker/sources/weather.ts`). Respect caching and stale-data fallback rather than making unnecessary repeated external calls.

### Electricity

Electricity combines spot/day-ahead prices (`worker/sources/energy-prices.ts`) with configurable grid/provider components (`worker/sources/energy-tariffs.ts`) and optional Eloverblik usage (`worker/sources/eloverblik.ts`) to estimate the actual variable price.

Keep fixed subscriptions separate from variable per-kWh cost unless the UX explicitly asks for an all-in monthly calculation.

### External specialist integrations

- **Unraid Watch** (`worker/unraid/`, `UNRAIDWATCH` Service Binding) and **PC Watch** (`worker/pcwatch/`, `PCWATCH` Service Binding) are active examples of external specialist projects that remain the source of truth while Nexus consumes a narrow versioned contract (`contractVersion = 1`).
- **Repo Board** (`worker/repo-board/`, `REPOBOARD` Service Binding) is an admin-only integration following the same narrow-contract Service Binding pattern.
- **MELCloud** (`worker/melcloud/`) is integrated without moving its external responsibility into Nexus.
- **PC Watch** is a deliberately shared family data set rather than per-user device ownership. Admins always have access; non-admin access is granted explicitly through `pcwatch_access`. Never expose `NEXUS_PCWATCH_TOKEN` or other integration tokens to the browser.
- **DBA Gold**, **Home Assistant**, and future specialist projects should follow the same source-of-truth and narrow-contract principles when integrated.

## Garmin shared agent

`tools/nexus-garmin-agent.py` is a shared outbound-only multi-user Garmin synchronization agent, typically run as one Unraid container (`docker/garmin-agent/`).

Principles:

- one agent installation can service multiple Nexus users
- GarminDB config/token state is isolated per Nexus user
- downloaded Garmin data is isolated per Nexus user
- the agent receives credentials only for the claimed job
- credentials are scrubbed from generated config after use
- sync jobs run sequentially
- keep GarminDB GPL code as an external dependency; do not copy large upstream implementations into Nexus

### Capability handling

Missing data is not automatically unsupported.

Capability states include concepts equivalent to:

- `supported`
- `inactive`
- `unsupported`
- `unknown`

Examples:

- HRV may legitimately become `unsupported` when Garmin repeatedly returns valid empty responses and the device does not expose HRV Status.
- Wrist heart rate may become `inactive` when the user disables the sensor, removes the watch, or saves battery. It must be allowed to return later.
- Do not permanently disable a source merely because a few days are empty.

The agent includes a workaround for GarminDB `--latest` using file mtime: old monitoring files are aged before sync so historical FIT files are not reprocessed on every run. Do not undo this without understanding why it exists.

### Garmin sync performance

Current intent is approximately:

```text
Garmin download -> GarminDB import -> package changed Nexus-relevant JSON -> upload -> D1 normalization
```

GarminDB `--analyze` is intentionally not part of the normal agent sync because Nexus does not consume GarminDB's analysis output.

Do not optimize small remaining sync costs at the expense of correctness or maintainability.

## Motion activity data

Garmin activity summary JSON is normalized into `garmin_activities`.

Garmin FIT activity records can contain richer samples such as:

- timestamp
- latitude/longitude
- distance
- cadence
- heart rate
- respiration
- altitude
- speed
- temperature

GarminDB also parses laps/splits and activity-specific details.

When extending Motion:

- keep activity list cards clickable
- use a dedicated activity-detail view/API
- provide maps only when usable GPS points exist
- degrade gracefully for indoor/no-GPS activities
- downsample large tracks if needed rather than shipping pathological payloads
- avoid exposing raw device/source formats directly to UI components

## Paired displays

`/display` is the dedicated kiosk/tablet experience. A device is paired once with an 8-digit code generated on the Displays page and then renders the dashboard assigned to it without a user login. `/display/kitchen` remains an alias of the same view.

Displays render the same registered widgets as Home through the same `WidgetCard` component (`src/dashboard/WidgetCard.tsx`); only the widgets the display data alias can serve are offered (`worker/display/routes.ts`).

It should:

- avoid normal app chrome
- be glanceable and fill the screen without scrolling where the layout allows
- remain usable by touch
- refresh automatically according to the refresh classes in Settings
- show freshness/last-known-good state inside the widget where relevant

Do not force normal desktop navigation patterns into this view. Layout and sizing rules are in `docs/UI-GUIDE.md`.

## Coding style

- Prefer clear boring code over clever abstractions.
- Keep functions/modules reasonably small and domain-focused.
- Use explicit types for API/domain boundaries.
- Avoid `any` unless there is a very good reason.
- Treat external JSON as `unknown` and validate/narrow it.
- Handle missing/partial external data gracefully.
- Preserve backwards compatibility with existing user data where practical.
- Avoid broad refactors while fixing a narrow bug unless the refactor is truly required.
- Do not add dependencies for trivial functionality already easy to implement safely.

## External-source reliability

Garmin, weather, electricity, and other external sources can be partial, delayed, rate-limited, or temporarily unavailable.

Prefer:

- cached/last-known-good data
- bounded retries
- explicit freshness metadata
- graceful partial UI

Avoid turning a temporary source failure into a broken entire Nexus page.

## AI and cross-domain insights

A future Nexus goal is cross-domain analysis such as sleep vs activity, wellbeing vs health, weather vs activity, etc.

Rules:

- deterministic feature engineering first
- AI explains/interprets prepared data rather than being the only analysis engine
- association is not causation
- keep source facts distinguishable from inference
- do not overwrite user-authored source data with AI output

## Documentation discipline

Documentation must describe the system that actually exists.

Important docs:

- `README.md` — project overview and current status
- `AGENTS.md` — canonical coding-agent guidance
- `docs/AGENT_LOG.md` — chronological agent work log (read at session start, append at handoff)
- `docs/ARCHITECTURE.md` — architecture and boundaries
- `docs/MVP.md` — product scope and direction
- `docs/AUTH.md` — authentication
- `docs/MAIL.md` — magic-link mail provider setup
- `docs/GARMIN-AGENT-UNRAID.md` — Garmin agent operations
- `docs/UI-GUIDE.md` — design system, dashboard cards, charts, and displays
- `docs/ROADMAP.md` — implementation roadmap
- `docs/MIYAGI.md` — wellbeing AI assistant notes

When implementation makes a documented statement false, update the relevant document in the same workstream.

## Working style for agents

When asked to make a change:

1. Read `AGENTS.md` and `docs/AGENT_LOG.md` at session start, and inspect the latest relevant files before editing.
2. Understand the existing data/API path end-to-end.
3. Prefer a concrete implementation over a speculative plan when the request is clear.
4. Keep the change focused.
5. Call out real risks/gotchas before destructive or hard-to-reverse changes.
6. Do not ask unnecessary clarifying questions when the repository already answers them.
7. Do not claim runtime/API compatibility without evidence.
8. If an assumption matters, verify it in source/code where possible.
9. Keep secrets out of commits and logs.
10. Before finishing or handing off, append a concise entry to `docs/AGENT_LOG.md` and update `AGENTS.md` if project structure or commands changed.
11. Leave the repository simpler or at least no more confusing than you found it.

Nexus should remain **simple by design**.
