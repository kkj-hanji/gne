# GNDEC Compass Next

`GNDEC Compass Next` is the new, fully self-contained static-first Compass app.
It ships as its own Cloudflare Worker (`gndec-compass-next`) next to the
production Pulse Worker (`gndec-compass`). The legacy build (`public/` +
`src/worker.js`) is kept locally runnable only; it is not deployed to
production and has no Cron Triggers.

- New app: <https://gndec-compass-next.koush3069.workers.dev>
- Production Pulse app: <https://gndec-compass.koush3069.workers.dev>
- Repository: <https://github.com/kkj-hanji/gne>

The two deployed apps run on different origins and therefore different
service-worker scopes. Neither cache or deploy can overwrite the other. Next
serves its own bundled verified data and Brain engines; it never needs the
legacy Worker.

---

## 1. What the new app adds

| Area | Change |
| --- | --- |
| Pages | `Today`, `Timetable`, `Rooms`, `Teachers`, `Ask`, `Notices`, `Papers`, `Syllabus`, `Calendar`, `Directory`, `Compare`, `Settings`, `Admin` |
| Settings | 104 typed flags in 12 categories, 6 one-click presets, searchable, URL-overridable |
| Ask Compass | Deterministic multi-engine chain with Hinglish / Punjabi-in-Latin / Hindi-in-Latin / English understanding and safe fallback |
| SEO | Per-route metadata and JSON-LD injected by the Worker, 283 pre-rendered static college pages, sitemap, robots, OG cover |
| PWA | Installable, offline shell + cached verified data, update banner |
| Data | Bundled verified snapshots under `next/data/` and Brain engines under `next/vendor/brain/` |
| Automation | CI, daily data refresh, daily live verifier, GitHub issue on failure |

---

## 2. Architecture

```text
Browser
  │
  ├─ https://gndec-compass-next…          ← Next Worker (assets: next/)
  │     ├─ /, /today, /timetable, /rooms, /ask, /notices, /directory, /compare, /settings
  │     ├─ /college/…                     ← pre-rendered static SEO pages
  │     ├─ /sitemap.xml, /robots.txt, /icons/og-cover.svg
  │     ├─ /data/*.json, /data/timetable-*.html   ← bundled verified data (self-contained)
  │     ├─ /vendor/brain/*.js             ← bundled deterministic Brain engines
  │     ├─ /api/version, /api/health, /api/sources
  │     └─ /api/legacy/*, /api/chat       ← retired (410); no upstream proxy
  │
  └─ https://gndec-compass…               ← production GNDEC Pulse (assets: temp/gndec-pulse/public/)
        ├─ local-first static app + deterministic Compass Brain
        └─ bundled verified data under /data/
```

### Worker responsibilities

`src/next-worker.js` exports `fetch`. The implementation lives in
`src/next-core.js`:

1. Serve `next/` assets with long-lived immutable caching for hashed/static
   files and `no-cache` for HTML.
2. Inject route-specific `<title>`, description, canonical, Open Graph,
   Twitter card and JSON-LD into the static shell for every app route, so a
   crawler with or without JavaScript sees correct metadata.
3. Serve bundled verified data through the app's own static asset binding:
   `/api/sources` reads `/data/sources.json` via `ASSETS` and never calls an
   external origin.
4. Return `410` for the retired `/api/legacy/*` proxy and `/api/chat` relay;
   no request is forwarded and no upstream secrets are used.
5. Expose `/api/version` and `/api/health` with self-contained app, data and
   engine state.
6. Add security headers (`nosniff`, referrer policy, frame options, permissions
   policy) to every response, and keep 304 responses untouched.

`wrangler.next.jsonc` sets `assets.directory = "next"` and
`run_worker_first` for `/api/*` plus the eight app routes, so the Worker — not
the asset server — owns routing and metadata.

---

## 3. Data provenance

Compass never invents timetable, teacher, room, profile or syllabus facts.

- The verified release is bundled inside `next/data/`: `sources.json` lists
  all six official FET exports and their verified hashes, while the timetable
  snapshots, notices, campus facts, faculty/roster indexes, syllabus index and
  end-semester datesheet are committed static JSON/HTML under `next/data/`.
- The new app reads only its own origin: bundled data under `/data/*` and
  `/api/sources` served from that bundle. `/api/legacy/*` is retired (`410`).
- Static SEO pages are generated from the same bundled/local verified release,
  so a crawler and a student see identical section, subject, teacher and room
  facts.
- Absent or unverified data is shown as absent. Compass does not fill gaps with
  guesses.

The release label shown in the UI is read at runtime from `/api/sources`; it is
not hard-coded into the bundle. `scripts/verify-next-live.mjs` reads the local
registry and downloads the official exports directly; `scripts/bundle-next-timetable.mjs`
replaces a bundled file only after parser and release-freshness validation, and
`scripts/build-next-seo.mjs` uses bundled/local snapshots plus official HTTPS
URLs.

---

## 4. Ask Compass

Ask Compass keeps the original `legacyAnswerWithoutAi()` path available as the
independent, deterministic fallback. On top of it, the new chain adds:

- `next/engine/language.js` — normalisation for English (US/UK/Indian),
  Hinglish, Punjabi written in Latin script, Hindi written in Latin script,
  mixed input, shortforms, abbreviations, subject codes and nicknames.
  It uses fixed transliteration tables, phrase and word synonym maps, and
  bounded Levenshtein + Dice fuzzy matching. No model, no embeddings, no
  network call.
- `next/engine/answer.js` — the deterministic planner and answer contract.
- `next/engine/brain-bridge.js` — reuses the verified Brain engines
  (`brain-kernel.js`, `brain-v1-2.js`, `brain-v2-2.js`, `brain-v2.js`) when they
  return a verified result.
- `next/engine/datetime.js`, `fet-parser.js`, `free-rooms.js` — calendar,
  timetable parsing and room availability.
- `next/engine/ics.js`, `reminders.js` — calendar export and local reminders.
- `next/engine/storage.js` — device profile, snapshots and persistence.
- Admin-published date sheets are matched ahead of the official ESE sheet only
  when the question names them; the official sheet remains the default.

Rules enforced by the pipeline and its tests:

1. Every personalised answer uses the active device profile and timetable
   selection. There is no "default student".
2. Uncertain, malformed, oversized, unsafe, unverified or failed Brain results
   fall back to `legacyAnswerWithoutAi()`.
3. Plans are bounded and browser-friendly; no unbounded loops, no large
   intermediate strings, no blocking work.
4. The pipeline is deterministic on-device: no runtime LLM, neural embeddings or
   external inference API, and the retired `/api/chat` relay returns `410`.

Supported input examples:

| Input | Language shape |
| --- | --- |
| `meri agli class kadon hai` | Hinglish |
| `meri next class kithe hai` | Hinglish / Punjabi mix |
| `menu apni timetable chahidi hai` | Punjabi in Latin script |
| `meri agli class kab hai` | Hindi in Latin script |
| `phy da lab kithe hunda` | Punjabi + subject abbreviation |
| `CSD 2nd sem timetable` | English + section + semester |
| `wt is free room rn?` | shortforms and broken input |

---

## 5. Settings

`next/settings-registry.js` defines:

- 12 categories: Experience, Appearance, Navigation, Today, Timetable, Rooms,
  Ask Compass, Data & offline, Notifications, Privacy, Accessibility,
  Advanced & Labs.
- 104 flags with stable dotted ids, types, defaults, dependencies, risk levels
  and search keywords.
- 6 presets: Balanced, Battery saver, Data saver, Accessibility, Exam week,
  Developer.
- Precedence: URL parameter → admin override → device setting → registry
  default.
- Legacy migration: existing `gndec.compass.*` keys are read once and mapped to
  the new schema.
- Labs are off by default and individually reversible.

`next/settings-store.js` persists to the device, validates values on read, and
never sends settings to a server.

---

## 6. SEO

- `next/seo-meta.js` is the single source of route titles, descriptions,
  keywords, canonicals, Open Graph, Twitter cards and JSON-LD. It is imported by
  the Worker, the browser app and the static generator, so all three agree.
- `scripts/build-next-seo.mjs` pre-renders:
  - `/college/section/<slug>/`
  - `/college/subject/<slug>/`
  - `/college/teacher/<slug>/`
  - `/college/room/<slug>/`
  - `/college/exam-datesheet/`
  - `sitemap.xml`, `robots.txt` and the SVG Open Graph cover.
- Static pages are regenerated from the verified release and stale pages are
  removed, so the site cannot advertise a section or teacher that no longer
  exists.
- The generator reads the bundled/local verified snapshots (`next/data/`) or
  fetches official HTTPS exports directly, and refuses a source that contains
  replacement characters, so a truncated or mis-decoded body can never be
  published as fact.
- Canonical origin defaults to
  `https://gndec-compass-next.koush3069.workers.dev` and can be overridden with
  the `PUBLIC_ORIGIN` Worker variable.
- `robots.txt` points at the sitemap; every route and every generated college
  page is listed exactly once.

Build the SEO surface with:

```powershell
npm run build:seo
```

---

## 7. PWA and offline

`next/sw.js` uses three strategies:

- **Shell** — cache-first with background refresh for HTML, CSS, JS, icons and
  the manifest.
- **Data** — network-first with a cached copy when offline, for `/api/*`.
- **Navigation** — network-first, then the cached route or the cached shell; it
  never guesses an offline error page.

The cache name is versioned (`compass-next-v2.2.0`), old `compass-next-*` caches
are deleted on activate, and the update banner calls `SKIP_WAITING`. Installing
the app stores the shell, so the next launch works without a network as long as
the relevant data was cached.

---

## 8. Compatibility

The layout is tested from 320 px phones to ultrawide desktops, at 90–200 %
browser zoom, in portrait and landscape, with and without dynamic browser
chrome.

- Fluid `clamp()` sizing, `rem` typography, `dvh`/`svh` viewport units.
- Safe-area insets for notches and gesture bars.
- 44 px minimum touch targets.
- Overflow guards on every grid, table and long identifier.
- Forced-colors, high-contrast, reduced-motion and print media support.
- No horizontal page scroll at any supported width.
- Works in Chrome, Brave, Edge, Firefox, Safari (iOS/macOS), Samsung Internet
  and the Android WebView shell.

---

## 9. Local development and checks

```powershell
npm run dev:next        # http://localhost:8788
npm run build:seo       # regenerate static college pages + sitemap from bundled/local sources
npm test                # full repository test suite
npm run lint            # syntax checks for every shipped script
npm run build:next      # wrangler dry-run for the new Worker
npm run verify:next     # verify official exports, bundled registry and live Next app
npm run probe:next      # end-to-end Ask probes against the live app
npm run update:pulse    # rebuild Pulse data from verified snapshots, then test
npm run deploy:pulse    # test Pulse and deploy only temp/gndec-pulse/public
npm run deploy          # same as deploy:pulse (never overwrites Pulse with legacy)
```

Focused suites:

```powershell
node --test test/next-engine.test.mjs
node --test test/next-language.test.mjs
node --test test/next-worker.test.mjs
node --test test/next-seo.test.mjs
node --test test/next-pwa.test.mjs
node --test test/next-settings.test.mjs
```

The suite covers the deterministic answer contract, multilingual normalisation,
self-contained bundled data serving and 304 handling, retired legacy routes,
SEO metadata and static generation, the PWA shell/config contract, and the
104-flag settings registry.

---

## 10. Deploy, rollback and automation

```powershell
npm run deploy:pulse    # test + deploy Pulse (temp/gndec-pulse/public) to gndec-compass
npm run update:pulse    # rebuild Pulse public/data + test
npm run deploy:pulse -- --update  # update data, test, deploy Pulse
npm run deploy:next     # wrangler deploy -c wrangler.next.jsonc (self-contained Next Worker)
```

- `scripts/deploy-pulse.mjs` writes a temporary Wrangler config outside the
  repository and outside Pulse, then deploys only `temp/gndec-pulse/public` to
  `gndec-compass`. `npm run deploy` is an alias for `deploy:pulse`; it cannot
  overwrite Pulse with legacy code.
- The legacy Compass (`public/` + `src/worker.js`) stays local-only.
  `wrangler.jsonc` and `wrangler.legacy.jsonc` both target
  `gndec-compass-legacy-local` with no Cron Triggers; `npm run dev` runs it
  locally. There is no `deploy:legacy` script.
- The Next Worker is self-contained: it reads bundled verified data from its
  own `next/` assets and deterministic Brain engines from `next/vendor/brain/`;
  there is no legacy proxy and no KV dependency for its assets.
- Rollback for Next is a normal Worker version rollback or Settings/data
  snapshot restore; the old UI is no longer linked from Next.
- Data rollback is available from device snapshots in Settings.

GitHub Actions:

| Workflow | Schedule | Purpose |
| --- | --- | --- |
| `next-ci.yml` | push / pull request | lint, test, SEO build, Worker dry-run |
| `next-refresh.yml` | daily 20:40 UTC | verify sources, rebuild SEO pages, commit changes, deploy if `CLOUDFLARE_API_TOKEN` exists |
| `next-verify.yml` | daily 02:15 UTC | live health/SEO/route checks, opens an issue on failure |

Secrets: add `CLOUDFLARE_API_TOKEN` (and account id if required) to enable
scheduled deploys. Without it the refresh still rebuilds and commits the
generated pages, and the verifier still reports failures as GitHub issues.

---

## 11. Privacy

- Device profile, settings and snapshots stay in local storage.
- Directory and student searches run on the device; the new app does not add a
  server search endpoint.
- Next serves only its own bundled public assets and never forwards requests to
  another origin; `/api/legacy/*` and `/api/chat` return `410`.
- Cookies and hop-by-hop headers are never forwarded.
- Pulse and Next answer Ask Compass deterministically on-device with no runtime
  LLM, embedding, or external inference call; `legacyAnswerWithoutAi()` remains
  the independent fallback.

---

## 12. Important files

| File | Role |
| --- | --- |
| `wrangler.next.jsonc` | Self-contained Next Worker config, routes and origins |
| `wrangler.jsonc`, `wrangler.legacy.jsonc` | Local-only legacy configs (`gndec-compass-legacy-local`, no crons) |
| `scripts/deploy-pulse.mjs` | Safe Pulse deploy outside Pulse (external temp Wrangler config) |
| `scripts/update-pulse.mjs` | Rebuild Pulse `public/data` + self-tests |
| `src/next-worker.js` | Worker entrypoint (`fetch` only) |
| `src/next-core.js` | Assets, SEO injection, bundled `/api/sources`, retired legacy routes, health |
| `next/data/` | Bundled verified snapshots (sources registry, timetable HTML, directory/syllabus/notices/campus JSON) |
| `next/vendor/brain/` | Bundled deterministic Brain engines |
| `next/index.html` | Application shell and navigation |
| `next/boot.js` | Boot, settings hydration, service-worker registration |
| `next/app.js` | Routes, state, renderers, universal search |
| `next/styles.css` | Design system and compatibility hardening |
| `next/sw.js` | Offline shell and data caching |
| `next/seo-meta.js` | Shared route metadata and JSON-LD |
| `next/settings-registry.js` | 104 flags, 12 categories, 6 presets |
| `next/settings-store.js` | Device persistence and migration |
| `next/engine/*.js` | Language, answer, Brain bridge, timetable, rooms, storage, reminders, ICS |
| `scripts/build-next-seo.mjs` | Static pages, sitemap, robots, OG cover |
| `scripts/verify-next-live.mjs` | Live verification |
| `scripts/probe-next-ask.mjs` | Live Ask probes |
| `test/next-*.test.mjs` | Contract tests for every subsystem |
