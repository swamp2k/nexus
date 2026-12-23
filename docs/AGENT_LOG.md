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

## 2026-12-23 — Joe brainstorm: 5 interactive "Køkken Living Village" display scenarios

- **Agent:** Gemini Carbon (Joe brainstorm skill)
- **Summary of changes:**
  - Initialized Paseo `design-canvas` in `design/canvas.json` and `design/kitchen-village/` (`design.json`, `tweaks.css`, and 5 interactive self-contained HTML artboards) without touching production Nexus code.
  - Built 5 side-by-side 1024×680 tablet prototypes exploring diegetic ambient data mapping for `/display/kitchen` (`køkken`):
    1. `pixel-landsby.html` — 90s Amiga pixel village (7-day `elforbrug` as a 7-column woodshed/brændestabel).
    2. `settlers-diorama.html` — Settlers II floating isometric island (7-day `elforbrug` as 7 glowing transformer silos along the power line).
    3. `papercraft-theater.html` — Mechanical wood, brass & cardboard theater (7-day `elforbrug` as 7 telescoping village streetlamps).
    4. `dollhouse-cross-section.html` — SimTower house cutaway (7-day `elforbrug` as 7 glowing underground cellar accumulators + per-room heat pump comfort & hot-water cylinder).
    5. `coastal-harbor.html` — Wildcard 90s Kattegat harbor (offshore turbines for current price, lighthouse beam for upcoming price horizon, and 7 fisherman pier sheds for 7-day `elforbrug`).
- **Gotchas / Decisions:**
  - Purely exploratory design-canvas prototypes; existing `/display` routes and widgets remain untouched until the user picks a direction.
  - Replaced initial programmer-SVG wireframes with 5 full-resolution illustrated concept-art renders under `design/kitchen-village/assets/` (`1-pixel-landsby.jpg` through `5-kattegat-harbor.jpg`), keeping optional explanation pins toggleable via canvas tweaks (`Show explanation pins`, off by default so the artwork stands clean).
  - Added a second `ipad-kattegat-amiga` canvas group with 3 zoomed-in iPad framings (`6-kattegat-close-quay.jpg`, `7-amiga-fjord-hybrid.jpg`, `8-kattegat-porch-rail.jpg`) combining the Kattegat harbor & lighthouse elements with 90s Amiga pixel art at 3-meter kitchen glanceability scale.
  - User converged on **Zoom B (Amiga Fjord Cottage Hybrid)** with a flipped, kitchen-actionable signal mapping:
    - **Lighthouse beam** = current hour electricity price ("here & now").
    - **7 lanterns on the brændeskur** = next 7 hours of electricity prices (`+1h`..`+7h`), with firewood stacks underneath optionally reinforcing price/load height.
    - **2 Windmills on the headland** = historic daily `elforbrug` for the past 2 days (foremost windmill = latest completed day; rear windmill = day before).
    - Explored pre-baked layered pixel art + deterministic browser weather/water FX vs. live generative rendering, plus 6h worst-weather-wins / split-sky weather logic and garbage-truck arrival choreography.
  - Locked in user's three design rules for Zoom B ("Fjord Cottage"):
    1. **Art & Weather Engine:** 4 pre-painted seasonal pixel plates + live browser rain/snow/waves/sky shaders.
    2. **6h Weather Forecast:** Split horizon (cottage/foreground reflects current + next 2h; sky/clouds behind the lighthouse warn of hours +3..+6).
    3. **Garbage Truck Choreography:** Empty lane on normal days -> rumbles in at 14:00 the afternoon before pickup with a blinking amber roof beacon -> pulls up to the gate on pickup morning.
- **Next steps:**
  - Decide touch/peek behavior on iPad (e.g. tapping an object briefly reveals exact kr/kWh or waste label vs. holding to toggle classic numbers grid) and whether to prototype a live interactive scene mode inside `/display`.

## 2026-12-23 — Live interactive prototype of Zoom B ("Fjord Cottage") for `/display` & Design Canvas

- **Agent:** Gemini Carbon
- **Summary of changes:**
  - Generated clean animation-ready Winter Fjord 90s Amiga pixel-art base plate (`public/scenes/fjord-cottage/winter-base.jpg`, `1344×756` with bladeless turbine hubs, unlit lighthouse cupola, unlit 7-bay woodshed hooks, smokeless chimney, and empty cobblestone lane) plus a chroma-keyed transparent pixel-art Danish garbage truck sprite (`public/scenes/fjord-cottage/garbage-truck.png`).
  - Created `src/fjord/fjordSceneModel.ts` + `src/fjord/FjordCottageScene.tsx` + `src/fjord-scene.css`:
    - **Lighthouse beam:** Live sweeping green/yellow/red beam & fjord reflection driven by current-hour electricity price (`/api/sources/energy/prices` + user price bands).
    - **7 Woodshed storm lanterns:** Next 7 hours electricity prices (`+1h`..`+7h`) hanging from the 7 roof hooks and casting colored pools onto the snow.
    - **2 Headland windmills:** Past 2 days historic `elforbrug` (`/api/sources/energy/usage`, front mill = latest day, rear mill = day before), spinning at kWh-proportional RPM with green/amber/red blade-tip beacons.
    - **Split-horizon weather:** Foreground snow/rain/wind whitecaps from current + next 2h MET Norway forecast; horizon clouds & distant precipitation streaks behind the lighthouse from hours `+3..+6`.
    - **MELCloud cottage:** Warm pulsing window glow + wind-drifted pixel chimney smoke when heating/DHW is active, plus top-right wooden pixel plaque showing heat-pump outdoor temp and live Copenhagen time.
    - **Garbage truck choreography:** Empty lane on normal days -> parks down the lane at 14:00 the afternoon before pickup with a blinking amber roof beacon and fraction-colored wheelie bins by the gate -> pulls up to the gate with headlights on pickup morning.
    - **Tap-to-peek & Sandbox:** Tapping any landmark pops a 5-second wooden pixel tooltip with exact kr/kWh, kWh, temperatures, or waste fractions; tapping the top-right plaque (or `Vis tal-kort`) flips cleanly back to the classic widget grid; includes a discreet `✦ Test scenarier` sandbox switcher for live demoing.
  - Added an opt-in `🏡` toggle button in `src/DisplayDashboard.tsx` (also reachable directly via `/display?view=fjord` or `/display/kitchen?view=fjord`, remembered per display in `localStorage`) without altering existing widget grid rules or schema.
  - Added `design/kitchen-village/fjord-live-prototype.html` as the lead artboard in `design/kitchen-village/design.json` so the live 60fps Canvas prototype runs directly inside Paseo's `/canvas` offline viewer too.
- **Gotchas / Decisions:**
  - Kept the existing `/display` widget grid as the default (`cards`) so paired displays do not unexpectedly change until toggled via `🏡` or `?view=fjord`.
  - Only the Winter plate (`winter-base.jpg`) is bundled for this first prototype; Spring, Summer, and Autumn plates can plug into the same calibrated `1344×756` coordinate rig next.
- **Next steps:**
  - Try the live prototype on `/canvas` or on the kitchen iPad at `/display/kitchen?view=fjord`, tune spin speeds / colors / peek timings, and add the remaining 3 seasonal base plates when happy.

## 2026-12-23 — Added Spring, Summer & Autumn pixel base plates to Fjord Cottage

- **Agent:** Gemini Carbon
- **Summary of changes:**
  - Generated and verified pixel-aligned `1344×756` 90s Amiga base plates for **Forår** (`public/scenes/fjord-cottage/spring-base.jpg`), **Sommer** (`summer-base.jpg`), and **Efterår** (`autumn-base.jpg`), matching `winter-base.jpg` across all animated anchor coordinates (windmill hubs, lighthouse cupola, chimney, cobblestone lane, and 7 woodshed lantern hooks).
  - Updated `src/fjord/fjordSceneModel.ts`, `src/fjord/FjordCottageScene.tsx`, and `src/fjord-scene.css` so live mode automatically picks the season from the Europe/Copenhagen calendar month (`Mar–May` Forår, `Jun–Aug` Sommer, `Sep–Nov` Efterår, `Dec–Feb` Vinter), while the `✦ Test scenarier` drawer adds `Auto / Forår / Sommer / Efterår / Vinter` chips so any season can be previewed with real live data or sandbox presets on the iPad.
  - Updated `design/kitchen-village/fjord-live-prototype.html` and `design.json` with all 4 seasonal plates.
- **Gotchas / Decisions:**
  - Softened the woodshed lantern ground-reflection alpha slightly on grass/heather (`0.28`) compared to reflective winter snow (`0.44`).
- **Next steps:**
  - Test all 4 seasons on the kitchen iPad and gather real-world feedback on glanceability and ambient feel.
