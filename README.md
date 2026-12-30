# GNDEC Compass

A public, per-device GNDEC timetable companion. Each student chooses or finds their own section and subsection; that choice, chat history, and parsed timetable stay in that browser. One student's setup never changes another student's Compass.

For an AI-agent-ready project overview, feature and chat reference, current data inventory, privacy and architecture notes, and guidance for copying or integrating Compass into another project, see [PROJECT_REFERENCE_FOR_AI_AGENTS.md](PROJECT_REFERENCE_FOR_AI_AGENTS.md).

## What it does

- Begins as a neutral device setup instead of pretending every visitor is one student.
- Lets a student find their official profile from GNDEC's current branch rosters using name, CRN, registration number, or serial number, or save a manual section/subsection choice.
- Parses official FET timetable HTML locally, including parallel subgroup practicals.
- Answers factual timetable questions locally: current/next class, day schedules, rooms, teachers, and all matching subject classes across the week. These requests never use AI.
- Answers verified college catalogue questions such as the current seven B.Tech engineering branches, while distinguishing that branch scope from GNDEC's broader UG/PG programme catalogue.
- (Legacy local app only) Sends only genuine open-ended study questions to a configured external AI; names, CRNs, registration numbers, current/old serials, and mentor details are removed in both the browser and Worker. Production GNDEC Pulse and Compass Next never call external AI inference.
- Discovers the current official sources from `https://appsc.gndec.ac.in/time_tables`, validates them, and keeps a previous verified registry when GNDEC changes its filenames or links.
- Has a verified `R4` bootstrap source so first-load still works while GNDEC or KV is temporarily unavailable.

## Production apps and local legacy

Production currently serves two self-contained apps:

- **GNDEC Pulse** — the installable campus companion under `temp/gndec-pulse/`, deployed to the production Worker `gndec-compass`. Its deterministic **Compass Brain** runs locally with no LLM, neural embeddings, or external inference API.
- **GNDEC Compass Next** — the static-first app under `next/`, deployed to the separate Worker `gndec-compass-next`. It bundles its own verified JSON snapshots and Brain engines under `next/data/` and `next/vendor/brain/`; `/api/legacy/*` and `/api/chat` are retired (`410`).

The original legacy Compass (`public/` + `src/worker.js`) is preserved locally for development only. `wrangler.jsonc` and `wrangler.legacy.jsonc` both target the local-only name `gndec-compass-legacy-local` with no Cron Triggers, and no deploy script can publish legacy code to production.

```powershell
npm run dev             # legacy Compass, local Worker on http://localhost:3000
npm run update:pulse    # rebuild Pulse data from verified snapshots, then test
npm run deploy:pulse    # test Pulse, write an external temp Wrangler config, deploy to gndec-compass
npm run deploy:pulse -- --update   # update Pulse data first, then test and deploy
npm run deploy:next     # deploy the self-contained Next Worker
```

`npm run deploy` is an alias for `npm run deploy:pulse`; it never overwrites Pulse with legacy code. Pulse has no Cloudflare files, links, bindings, or deployment configuration inside `temp/gndec-pulse` — `scripts/deploy-pulse.mjs` generates the temporary deploy config outside both the repository and Pulse.

## Legacy source update design (local only)

The legacy Worker still discovers current official sources from `https://appsc.gndec.ac.in/time_tables` and validates all six FET HTML files plus published student PDFs when run locally:

```text
GNDEC /time_tables
        ↓ discover current labelled links
validate all six FET HTML files + published student PDFs
        ↓
local verified source registry
public legacy timetable / student-list APIs
```

Validation requires an official `appsc.gndec.ac.in` URL, downloadable content, FET timetable markers and weekdays for HTML, and a real PDF header for student lists. A failed discovery never overwrites the active registry. Next no longer reads that legacy Worker: `next/data/sources.json` lists all six official exports, and the refresh/verification scripts read the local registry and download official files directly over HTTPS. They refuse unreadable, partial, older, or parser-invalid releases and keep the last verified bundle.

## Roster and profile updates

Current Permanent Sections PDFs are parsed by table column: `S.No.`, `CRN`, student name, branch, section, subsection, mentoring group, mentor, mentor phone, and mentor venue. Parent names are deliberately discarded. Mentor contact details remain in the selected on-device profile and deterministic Compass answers, but are removed before external AI inference. Profile lookup accepts a name, CRN, registration number, current serial, or an old serial already retained by that device.

After a verified profile is selected, Compass reconciles later public roster revisions by stable CRN or registration number. If the section, subsection, mentor, mentor phone, mentor venue, or serial changes, the verified current record updates and the former serial is retained locally as history. It never auto-matches a changed profile by name or serial alone. An old serial that is not present in a public roster and was never saved on the device cannot be discovered without a future trusted data-import system.

## Run locally

```powershell
npm install
npm run dev
```

Open the local URL printed by Wrangler, normally `http://localhost:8787`.

## Android APK

The Kotlin project in `android/` is a small native Android shell around the existing Cloudflare-hosted Compass site. It uses a WebView, so the site remains the frontend and Cloudflare Worker remains the online backend. The profile and preferences continue to use persistent on-device web storage. The PWA service worker can cache the app shell after its first successful online load; the first launch therefore needs internet. Web content updates from Cloudflare without installing another APK; changes to the Kotlin shell need a new APK build.

To build locally, install JDK 17, Android SDK Platform 35 and Build Tools 35.0.0, and Gradle 8.13, then run:

```powershell
cd android
gradle assembleDebug
```

The installable debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions builds the same APK when Android project files change and uploads it as the `gndec-compass-debug-apk` workflow artifact. This initial shell does not add native Room storage, alarms, or push notifications.

Local development works without KV, but it uses the checked-in verified bootstrap URLs and cannot persist source discovery or shared AI limits. Add a KV binding before public deployment.

## Deploy GNDEC Pulse (production)

Pulse is deployed with a temporary Wrangler config generated outside the repository and outside Pulse. The config wires the Worker entrypoint `src/pulse-worker.js`, the static `ASSETS` binding for `temp/gndec-pulse/public`, the dedicated `PULSE_DATA` KV namespace and a Cron Trigger (`17 */4 * * *`). The Pulse app folder itself keeps zero Cloudflare code, links, bindings or config:

```powershell
npm run deploy:pulse              # run Pulse self-tests, deploy, then publish the validated KV snapshot
npm run deploy:pulse -- --dry-run # test + dry-run, deploy nothing
npm run update:pulse              # rebuild public/data from verified local/official snapshots + test
npm run deploy:pulse -- --update  # rebuild data, test, deploy and publish KV
npm run deploy:pulse -- --no-publish-kv # deploy without refreshing KV (leave it to cron)
node scripts/verify-pulse-live.mjs # read-only check of the deployed Worker
```

`https://gndec-compass.koush3069.workers.dev` serves the bundled Pulse snapshot immediately. When a validated newer snapshot exists in `PULSE_DATA`, `/data/meta.json`, `/data/notices.json`, `/data/campus.json` and `/data/room-timetables.json` are overlaid atomically and labelled with `X-Pulse-Data-Source: auto-refresh`; any KV outage, malformed snapshot or older snapshot falls back to the bundled verified files. `/api/health`, `/api/version` and `/api/pulse-status` expose only non-secret configuration, feature and freshness status. A failed scheduled refresh records the error and keeps the last verified snapshot, never marking stale data as fresh.

Pulse automation lives outside `temp/gndec-pulse`:

- `.github/workflows/pulse-ci.yml` — lint, Pulse self-tests, Worker/refresh/KV tests and an external-config dry-run deploy.
- `.github/workflows/pulse-refresh.yml` — runs every 10 minutes, checks official sources with `temp/gndec-pulse/scripts/build-data.mjs`, verifies only when something actually changed, commits real data changes, then deploys and publishes the validated KV snapshot when `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` repository secrets are configured. Without secrets it still refreshes and commits verified data safely; unchanged runs write nothing. Manual `workflow_dispatch` runs also accept `deploy=true` to deploy and publish the validated KV snapshot without waiting for a data change.
- `.github/workflows/pulse-verify.yml` — read-only daily check of the deployed Worker, provenance and notice privacy, opening/commenting on a `pulse-verify` issue on failure.
- Worker Cron Trigger `17 */4 * * *` — refreshes official GNDEC ERP notices and PTU holiday-source fingerprints directly into `PULSE_DATA` between workflow runs. Public notices keep only titles, dates, source labels and sanitized official links; Outlook safe-link wrappers are unwrapped to their public target without tracking tokens or emails, and notice bodies/attachments/PII are never copied.

The previous legacy KV/secrets instructions are retained only for local legacy development and are not used by Pulse or Next production deploys. `ADMIN_API_TOKEN` and external inference keys are not required by Pulse.

## Privacy and roles

`localStorage` holds the selected student profile, group/subgroup, chat history, recent name searches, and parsed timetable only on that browser. KV holds public GNDEC source metadata, hashed anonymous AI-limit counters, and current/previous exam publications containing CRN seating assignments. No full student roster or profile is copied into KV or D1. A same-origin seating lookup sends an exact CRN and exam ID to the Worker; it never sends these to an inference service.

The browser-side Kaushik profile check only controls the interface. The Worker repeats the configured profile check before recording the 30-day admin-AI enrollment, while maintenance APIs require `ADMIN_API_TOKEN`. A visitor can still imitate public profile fields in browser storage, so use Cloudflare Access or verified sign-in before treating the profile rule as security-sensitive.

When special student features need real protection, add verified sign-in first (for example Cloudflare Access with an email allowlist/group). Then the Worker can trust a signed identity and grant roles such as `owner`, `special`, and `student`. Until that identity layer exists, all students receive the same safe public features.

## GNDEC Compass Next

A second, fully self-contained static-first app lives in `next/` and deploys as its own Worker, `gndec-compass-next`. It reads only its own bundled assets under `next/data/` and deterministic Brain engines under `next/vendor/brain/`; it never proxies the legacy Worker, and `/api/legacy/*` and `/api/chat` return `410`. The legacy app in `public/` is kept runnable locally only.

```powershell
npm run dev:next        # http://localhost:8788
npm run build:seo       # regenerate static college pages + sitemap from bundled/local verified sources
npm run build:next-bundle # refresh bundled timetable HTML only after official validation
npm run deploy:next
```

It adds Notices, Directory (faculty/students/syllabus), Compare, a 104-flag
settings system with 6 presets, per-route SEO metadata and JSON-LD, 270
pre-rendered college pages, a sitemap, an installable offline PWA and a
deterministic multilingual Ask Compass that reuses the verified Brain engines
and keeps `legacyAnswerWithoutAi()` as its fallback. See
[docs/compass-next.md](docs/compass-next.md) for the architecture, bundled data,
SEO generation, settings precedence, rollback and the CI/refresh workflows.

## Verify

```powershell
npm test
npm run build:next                # Wrangler dry-run bundle of the Next Worker
npm run deploy:pulse -- --dry-run # Pulse tests + Wrangler dry-run, deploys nothing
```

The tests cover FET subgroup parsing, Permanent Sections/CRN parsing, identifier history, neutral first-visit profile behavior, local profile answers, source revisions, AI privacy redaction, multi-result weekly subject queries, local multilingual timetable routing, accessibility hooks, and safe answer formatting.

## Compass Brain

The local chat answers factual questions through a chain of deterministic engines that share one kernel: Brain 2.2 (timetable comparisons with scoped follow-ups), Brain 1.2 (privacy-gated student roster lookup, faculty directory search, safe arithmetic including word numbers, modulo, and percent-of), and Brain 2 engine 2.11.0 (conversation, exact and relative dates, timetable catalogues, multi-subject compound questions, teacher/subject mappings, verified profile facts, progressive cached faculty lookup, free periods, internal breaks, next-subject occurrences, weekly load/building comparisons, multilingual contextual follow-ups, and bounded timetable reasoning). All of it runs locally with no model or external AI call. Uncertain, ambiguous, oversized, malformed, unsafe, or failed results automatically use the preserved legacy engine.

Room-schedule views (`G6 timetable`), misspelled weekdays (`thusday`), day-after-tomorrow aliases in Hindi and Punjabi, and bounded section/subsection-scoped public student lists are handled deterministically. Those lists show names and sections only; broad, unscoped roster extraction is not a supported operation. Duplicate student matches use the privacy-safe disambiguation flow.

See [docs/compass-brain.md](docs/compass-brain.md) for the result contract, fallback behavior, kill switch, context rules, privacy contracts, and tests.

## Configured AI grounding (legacy local app only)

The legacy local Worker still has a separately configured AI path that receives bounded, structured, verified context instead of only a timetable transcript. Production Pulse and Next do not call it: their Compass Brain answers deterministically on-device with no runtime LLM, neural embeddings, or external inference API. This includes the active timetable and its subject/teacher/room catalogues, the seven-branch B.Tech catalogue, a relevant official syllabus record, and public professional details for a specifically resolved faculty member. Personal identifiers and mentor details remain on the device and are not sent for inference.

Known catalogue facts are verified again at the application boundary. A model cannot replace a verified branch answer with a claim that the information is missing. Slow or failed preferred models may fall through to another configured model before Compass returns a natural retry response; user-facing messages do not expose internal routing, connectivity, or implementation details.

## Important files

- `public/brain-kernel.js`, `public/brain-v1-2.js`, `public/brain-v2-2.js`, `public/brain-v2.js` — deterministic Brain engines shared with the preserved legacy fallback and bundled into Next under `next/vendor/brain/`.
- `public/app.js` — browser-only student setup, FET parser, timetable engine, and deterministic question routing.
- `src/worker.js` — legacy source discovery, validation, fallback registry, public source proxy, AI proxy and limits (local development only).
- `temp/gndec-pulse/` — production GNDEC Pulse offline-first PWA, verified data snapshots and deterministic Compass Brain (no Cloudflare/server code inside).
- `src/pulse-worker.js`, `src/pulse-core.js`, `src/pulse-refresh.js` — external Pulse Worker entrypoint, `/api/*` + `/data/*.json` routes with validated `PULSE_DATA` KV overlay/fallback, and the shared scheduled refresh/sanitization/merge engine.
- `scripts/pulse-publish-kv.mjs`, `scripts/verify-pulse-live.mjs` — validated snapshot publisher for `PULSE_DATA` and read-only production verification.
- `test/pulse-*.test.mjs` — Pulse Worker, KV overlay/fallback, scheduled refresh, notice privacy, deploy config and workflow contracts.
- `public/index.html` — neutral first-visit UI (legacy).
- `next/` — the self-contained static-first Compass Next app (shell, routes, settings, engines, bundled data, PWA service worker).
- `src/next-worker.js`, `src/next-core.js` — Next Worker entrypoint, SEO injection, bundled data endpoints and retired `/api/legacy/*`/`/api/chat` responses.
- `wrangler.next.jsonc` — self-contained Next Worker deployment config (`gndec-compass-next`).
- `wrangler.jsonc`, `wrangler.legacy.jsonc` — local-only legacy configs (`gndec-compass-legacy-local`, no crons); never used by `npm run deploy`.
- `scripts/deploy-pulse.mjs`, `scripts/update-pulse.mjs` — safe Pulse deploy/update flow; `scripts/deploy-pulse.mjs` generates its temporary Wrangler config (Worker, `PULSE_DATA` KV, Cron Trigger, `ASSETS`) outside the repo and Pulse.
- `scripts/stress-probe.mjs`, `scripts/stress-probe-2.mjs` — 113 end-to-end pipeline probes across four languages; run directly with node, not part of `npm test`.

Never share `.env`, `.dev.vars`, `.wrangler/`, or an archive containing API keys.

## Exam publishing and seating

Exam notices and seating use a validated publication with an owner editing workflow for dates, reporting times, supported seating PDFs/CSV, individual corrections, review, publishing and rollback. The checked-in publication currently contains nine workshop events and zero seating assignments; it is not proof of the live Cloudflare KV publication. See [the exam publishing guide](docs/exam-publishing.md) for source provenance, student behavior, admin instructions, privacy and limits.
