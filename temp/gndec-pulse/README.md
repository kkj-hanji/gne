# GNDEC Pulse

A local-first, offline-friendly campus companion for **Guru Nanak Dev Engineering College (GNDEC), Ludhiana** — built as a fresh temporary prototype in `temp/gndec-pulse`.

- Zero runtime dependencies: plain HTML, CSS, vanilla ES modules and prebuilt JSON.
- No Cloudflare code, links, bindings or deployment configuration.
- The existing `next` app, legacy app and official GNDEC code are untouched; this app only reads verified data snapshots already collected in the repository.
- **Compass Brain** is deterministic: no LLM, no neural embeddings, no external inference API at runtime.

Data snapshot built: **30 Dec 2026**; the official GNDEC Academic Calendar Jul–Dec 2026 periods plus verified teacher/mentor, campus-location/wayfinding, library floor layout, syllabus, college-knowledge, exam-notice, calculator, multilingual NLU, URN-map and aggregated 8-department room-timetable features were updated **30 Dec 2026** (`public/data/meta.json` has the exact data build timestamp, freshness status and counts).

### Automatic updates and honest freshness

Pulse stays local-first while still updating itself from official sources:

- **Scheduled server-side refresh**: when hosted with the separate deployment wrapper outside this folder, a scheduled refresh (every 4 hours) re-reads the official GNDEC ERP notice board and official PTU holiday sources, validates the public snapshot, and publishes one atomic snapshot keyed by build time. Notices keep only public titles, dates, official links and source labels — never notice bodies, student lists or personal details.
- **Safe fallback**: a failed or uncertain refresh never replaces the last verified snapshot and never marks stale data as fresh. The Worker serves the newer validated snapshot only when its build time is at least as new as the bundled snapshot; otherwise, or if the store is unavailable, it serves the bundled verified snapshot unchanged.
- **Provenance in the app**: `meta.json` carries `freshness` (`checkedAt`, `lastSuccessAt`, `lastAttemptAt`, `source`, `lastError`, `noticesCheckedAt`, `holidaySourcesCheckedAt`) and `notices.json` carries its official fetch time. Settings shows the active snapshot's auto-refresh status and, when hosted, the server's last attempt/success/error from `/api/pulse-status`; Notices states when automatic refresh last reported an issue and that the last verified snapshot is being served.
- **Device update checks**: Pulse compares the served `meta.json` build time with the active snapshot on startup, reconnect, focus and every 10 minutes. Only a real advance in build time warms the full offline cache (including the room timetable and paper archive), confirms the newer snapshot is actually cached, and then reloads the app automatically; the Reload pill is revealed only when automatic reload is blocked (for example while typing in a field or a dialog is open), fails, or has already been attempted for the same update — a session guard prevents automatic reload loops when a cache refresh or snapshot still looks stale after reloading. A failed check keeps the offline copy. Settings' manual "Check now" reports honest status and never claims an update when none exists.
- **Repository refresh**: the root `npm run update:pulse` / `node temp/gndec-pulse/scripts/build-data.mjs` rebuild keeps the previous verified notice list when the official fetch fails, records `meta.freshness` honestly, and writes only stable content changes so scheduled automation does not churn timestamps.

---

## Run it

Requires Node.js 18+ (verified on Node 22.18). There is nothing to install for the app itself.

```powershell
cd temp\gndec-pulse
npm start
# → http://127.0.0.1:4173
```

- Different port: `npm start -- 4300` or set `PORT=4300`.
- Bind is `127.0.0.1` only by design (local/temp app).
- First visit opens the onboarding screen; search your CRN/name/registration number or pick your section, confirm the prefilled group/mentor/mentor phone/venue, and save. You can also skip as a guest or enter details manually.
- Data lives in browser `localStorage` (`gndec-pulse:v1`) only. No account, no server-side storage, no analytics.

```powershell
npm test            # 2,128 self-tests: files, offline precache, data invariants, teacher/location/library/wayfinding/college/exam-notice/academic-calendar checks, calculator/language checks, study-tool/free-window/ICS helpers, Brain all-data eval, Ask UI/copy/voice/share contracts, view contracts, theme/accent/motion/update/freshness/top-clock/boot-splash/scroll/route-announcer contracts, search, server
npm run build:data  # rebuild public/data from verified local sources (see below)
```

---

## What is inside

| Area | Highlights |
| --- | --- |
| **Onboarding** | Searchable official first-year roster (name, CRN, registration no., section); prefilled group, mentor, mentor phone and venue; guest mode; manual setup for branches not in the first-year list; edit profile; reset data. |
| **Home** | Personalised greeting, up-next class, next exam, mentor/venue/phone card, today's rhythm timeline, the official Jul–Dec 2026 semester rhythm strip (profile-aware batch period with current stage and all three periods for guests, caveated and linked to the Academic Calendar), notices preview, quick links and an inline Ask Pulse box. |
| **Study tools** | Local-only attendance tracker (own subject entries, present/absent, target %, safe-to-skip and classes-needed guidance from the bundled calculator, stored only in this browser's `localStorage`, never uploaded or exported); free-sections finder computed from the official timetable snapshot with "free right now" and two-section common-free-time comparison, handling public/half-day holidays honestly; offline `.ics` calendar export for any timetable group (4/8/12 weeks, optional alarms, public-holiday skips, Asia/Kolkata floating times) with clear caveats for half-days, changes and bundled holiday coverage. |
| **Timetable** | Weekly grid for the active group/subgroup (`ECBM1`, `ECB1`, …) with day view, subgroup switching, teacher, room and block details; merges the official section class timetable filtered by subsection with the student's official academic/mentoring group rows (e.g. `ECB1` base 24 + `ECBM1` mentoring = 25), filling only missing mentoring teacher/venue from the saved roster profile; holiday day view shows the holiday banner and the regular day's classes clearly marked "Not held"; mobile card layout. |
| **Rooms** | Full 159-room aggregation of the eight official departmental room timetable exports (Applied Sciences, CE, CSE, ECE, EE, IT, ME, MCA): day picker plus Live now or the nine 8:30–17:30 slots, All/Free/In class/Vacant all day filters, alias-aware search across canonical names, official labels and department aliases, per-card source badges and conflict flags, and a disclosure modal for all 14 preserved source conflicts. Each room modal shows the selected-day timeline, a full Mon–Fri weekly grid, official raw labels/aliases and per-department export links with FET version and export date. Matching duplicates from multiple departments are merged (381), genuine disagreements are kept and flagged rather than hidden, zero-class official rooms stay visible, and MBA room schedules are not invented. |
| **Exams** | ESE Dec 2026 provisional date sheet filtered to the active branch/semester, plus Ask Pulse access to 20 transcribed MSE-II Nov 2026 theory/workshop sittings (by section/profile, with explicit provenance) and 3 transcribed ESE Nov 2026 centre/room allocations (notice `COE/111/977`, programmes only — individual seats are never claimed). |
| **Notices** | Official ERP notice board and GNDEC website notices with dates, categories and original links, plus the published holiday list (2026/2027) and a deep-linked Academic Calendar tab (`#/notices?tab=calendar`) showing the three official Jul–Dec 2026 semester periods (first year, LEET/B.Voc./B.Com. Entrepreneurship, second year onwards) with reference `AS/81/2745`, checked date, official PDF link and an explicit "not individual exam sittings" caveat. |
| **Syllabus** | Unified first-year and all-year/all-branch syllabus UI: First Year Sem 1–2 tabs with Physics/Chemistry group switch, search, credits + L/T/P + CA/ESE/total marks, labs/experiments, unit-by-unit indexed outlines and official PDFs (12 courses, 33 cleaned pages); All Courses search across all 312 verified courses and 127 indexed courses / 714 units / 19 official source PDFs with department/programme/semester filters, expandable units, load-more, source cards, honest "unit text not indexed" labels and deep links such as `#/syllabus?tab=all&sem=3&dept=Computer%20Science%20%26%20Engineering&code=CCS104`. |
| **Papers** | 77 official IT-department question banks plus an archive of 11,001 previous-year papers across 33 sessions, searchable by subject/code, with links to the original files; pre-cached so search and Ask Pulse work fully offline. |
| **Faculty** | 277 faculty directory records with department filter, search, official published photos (safe lazy remote URLs with initials fallback when offline/broken), all published directory/roster phones as `tel:` links on cards and detail modal, plus all 20 role cards and 34 department office contacts. |
| **Teachers & mentors** | Unified verified directory of 314 records built strictly from official timetable exports, the official faculty directory and official first-year roster PDFs (99 timetable-linked, 277 directory, 45 mentoring; 10 mentor-only and 195 directory-only records stay separate). Shows every published phone, email, designation, office, official role, subject, class group, published year label, weekly timetable, teaching rooms/labs, mentoring group/venue and free bell periods across the 8 official bell periods. The teacher modal and Brain profile also surface all published directory fields: qualifications, experience, research interests, professional memberships, journal/conference publication counts, official profile and Vidwan links (blank fields are omitted, never guessed). Name matching is strict: ambiguous names list each record separately, and `(TA)` labels never merge into unrelated faculty. Includes all 20 official role contacts; the two conflicting official-page role notes (Dean Alumni, Chief Warden) are preserved with their conflicting-source link. |
| **Campus locations** | Source-cited locations dataset: 27 places/facilities (including verified block entries), 10 department offices/addresses, 36 rooms/labs and 7 explicit not-published limits from 25 official GNDEC sources. Each entry shows a published/partial/not-published status, structured library floor sections and official evidence quotes/links; map buttons open official links. Admission Cell lists all six IB26 phones, the Academic/Admission line and official address/map links while stating its exact room/floor/block is not published (no guessed gate/poster location). CSE's floor/block is not guessed; Applied Sciences (First Floor, Admin Block), ECE (Ground Floor, Electronics Block), G-12 (Ground Floor, Block-3), IT Project Lab (1st Floor, Block-3) and F107 (partial, no floor/block printed) stay faithful to sources. Block-2 (S-201, OS/WD/HPC labs on the 2nd Floor), Block-3 (G-12/G-13, HW/DBMS labs Ground; MBA/MCA/PL Lab First; S-213/S-214 Second) and Admin/Electronics Blocks list only published floors and mark the rest unpublished. The Central Library shows both conflicting official opening-hours values, both official map markers, the official layout plan's Ground/First Floor sections (Reference Desk/OPAC Ground; Periodical/Reference/E-Library First), marked stairs on both floors, and explicitly notes that no lift, ramp, step-free route, shortest-stair ranking, building/block number or coordinates are published. Campus route queries answer verified start/destination floors/sections but disclose that no surveyed route graph, distances, lifts or turn-by-turn paths are published; library stairs-vs-same-floor guidance asks the current labelled area/floor only when needed, and unknown destinations/starts are called out instead of guessed. |
| **Students** | 1,146 first-year students across 36 verified sections; search by name, CRN, registration number, mentor, mentor phone, section or verified URN; shows each student's official published mentor phone and mentoring group; "Use as my profile" loads a roster profile locally. |
| **Downloads** | 57 official forms, syllabi, academic calendars and department/programme pages, grouped by category. |
| **Ask Pulse** | Deterministic campus assistant with source citations: daily brief, next class and any day's timetable, free gaps between classes, busiest/lightest day stats, room schedules by day/week and free rooms, exams by today/tomorrow/explicit date/subject/code, transcribed MSE-II sittings and ESE centre allocations, official academic calendar periods (semester start, preparatory leave, exam start) by batch/year with profile-aware selection and follow-ups, holidays, notices, complete first-year Sem 1–2 subject overviews and all-year/all-branch syllabus/credits/L-T-P/CA+ESE marks/units/experiments (including multi-branch clarification, active-semester mismatch notes, unindexed-source honesty and numbered subject follow-ups), teacher lookups by subject or course code, published teacher/mentor profiles (phone, email, office, role, subjects, timetable, weekly load, free bell periods, live timetable status, rooms, mentoring, qualifications, experience, research interests, memberships, publications), official roles, verified campus locations (places, verified block floor facts, library sections/stairs, department addresses, rooms/labs, Admission Cell contacts, library, how to reach GNDEC, library route/stairs-vs-same-floor guidance, campus route/lift/step-free limits, unknown-location honesty), dated college-wide facts (history, programmes/intakes, admissions guidance, fees/scholarships honesty, placements guidance, results/admit-card portals, hostels, facilities, blocks, official contact), deterministic academic calculators (percentage-of, bounded arithmetic parsed without `eval`, attendance/target/skip margin, SGPA from credits/grades, CGPA↔percentage with explicit arithmetic-rule disclaimer), HoD/department contacts, official downloads, identifier/URN policy and previous-year papers. Understands Hinglish/Punjabi/SMS phrasing and typo-tolerant queries plus fixed-table Devanagari/Gurmukhi transliteration without remapping ordinary English. Keeps short conversation context for follow-ups (“where is it?”, “and tomorrow?”, “phone number?”, “its credits?”, numbered subject choices), answers compound questions, and falls back safely. |
| **Experience** | Instant boot splash + critical inline styles and an early saved-theme/accent/motion restore before first paint (no flash of wrong theme), module preload and dual light/dark `theme-color` metas; live top-bar date and India Standard Time clock (updates every second, compact on mobile) with a gradient reading-progress line and scrolled depth; floating back-to-top button (hidden until needed, motion-aware smooth scroll, focus returns to content, placed above the mobile bottom nav); route-change live-region announcements; command palette (`Ctrl+K` / `⌘K`) with combobox/listbox ARIA, focus trap/restore, quick actions (theme, cycle accent palette, share view, check for updates, install app, copy view link, refresh cache) and recent pages; light/dark/auto theme with six accent palettes (indigo, ocean, emerald, sunset, rose, violet) and Auto/Reduce motion control applied across gradients, buttons, focus rings and native view transitions; profile-aware Ask Pulse starters, quick-key tips, a single page scroll for the chat (no nested inner scrollbar — any swipe/wheel anywhere reaches the ask bar, which is pinned into view after each render) and staggered motion-safe page/message entrances; `.card-title`/exam programme chips wrap safely on narrow screens; configurable default start page; local JSON backup export/restore with preview and strict validation (profile + preferences only, no recents/cache metadata); responsive sidebar with inert/aria-hidden off-canvas states + mobile bottom nav and drawer; keyboard skip-link, focus-trapped accessible modals, toasts, empty states, escaped not-found/render-error views with retry/search actions; Ask Pulse progressive voice input, share-answer sheet, clean copy and a selectable-text fallback modal when clipboard access is blocked; proactive app-shell + data snapshot update checks on load, reconnect, focus and every 10 minutes with cache-confirmed automatic reload and a loop-guard so the same update is never auto-applied twice (manual Reload pill only as a fallback when auto-reload is blocked, fails, or was already attempted); OS-aware install guidance; `backdrop-filter`/reduced-transparency fallbacks; notch/safe-area + dynamic-viewport support, coarse-pointer touch targets, high-contrast/forced-colors and print styles, PWA install/full offline support. |

Install it as a PWA from the browser menu if wanted: the service worker (`gndec-pulse-v29`) precaches the entire app — 49 entries covering every page, script, icon and data file including the full 11,001-paper archive, language/calculator modules, college/exam-notice snapshots and the aggregated room timetable — so every view and Ask Pulse work on a fully offline device after the first load. The archive is still parsed lazily to keep startup light. Manual cache refresh waits for the worker's acknowledgement, keeps failed cached copies and records the last successful refresh time on the device. Update-check probes bypass the cache so a newer snapshot or app shell is detected without polluting offline storage.

---

## Data provenance

All datasets are snapshots built from verified public/official sources and written into `public/data/`:

| File | Snapshot | Source |
| --- | --- | --- |
| `timetable.json` | 96 subgroups, 54 class groups, 79 room groups, 411 KB | Official GNDEC FET timetable exports |
| `room-timetables.json` | 159 canonical rooms, 2,521 entries, 381 duplicate matches merged, 14 conflicts flagged, 11 zero-class rooms kept, 8 official department exports, 9 day slots | Eight official departmental room exports on `appsc.gndec.ac.in/time_tables` and the CE/CSE/ECE/EE/IT/ME/MCA department sites (FET HTML, export URLs stored per source) |
| `notices.json` | 33 notices | GNDEC ERP notice board and `gndec.ac.in` |
| `campus.json` | 10 departments, 71 holidays, 3 official Academic Calendar Jul–Dec 2026 periods (ref `AS/81/2745`), 20 official role cards, 34 office contacts, 57 downloads | `gndec.ac.in` |
| `datesheet.json` | 18 tentative tabs, 23 provisional programmes | ESE Dec 2026 provisional date sheet (GNDEC COE) |
| `syllabus.json` | 312 courses across 9 programmes (127 courses with 714 indexed units), 19 official source PDFs | Official GNDEC departmental syllabus pages/PDFs |
| `first-year.json` | 12 courses, 33 cleaned syllabus pages, CA/ESE/L-T-P marks, indexed units/experiments (LESC104 7 experiments; MPD101 honestly not-indexed) | Department of Applied Sciences, `appsc.gndec.ac.in` |
| `faculty.json` | 277 records (276 official photos, 33 published phones) | `gndec.ac.in/faculty` directory + official contacts/roster |
| `papers-official.json` | 77 papers | Official IT department question banks |
| `paper-archive.json` | 11,001 papers / 33 sessions | NextLecture public Google Drive archive snapshot (not affiliated with this app or GNDEC) |
| `roster.json` | 1,146 students, 36 sections, 65 verified CRN↔URN pairs in `urnMap` (64 ECB + 1 CS student-provided) | Department of Applied Sciences permanent-section PDFs (`appsc.gndec.ac.in`) + user-supplied ECB MST workbook (marks ignored) and student-provided Mohitveer Singh URN |
| `locations.json` | 27 places (incl. 4 verified block entries), 10 department offices, 36 rooms/labs, 7 not-published limits, 25 sources (checked 2026-12-24) | Official GNDEC pages, department infrastructure PDFs, official library layout plan/floor guide and official contact/prospectus pages |
| `college.json` | 7 B.Tech + 7 M.Tech + 7 other programmes, identity, facilities, hostels, contact/library facts, 9 official sources (checked 2026-11-24) | Official GNDEC history/contact/courses/UGC self-disclosure/admissions/notice board/academic portal and 2022/2024 brochures |
| `exam-notices.json` | 20 transcribed MSE-II sittings; 3 transcribed ESE Nov 2026 centre/room allocations (`COE/111/977`, dated 2026-11-30) | Curated from user-supplied notice/workshop schedule/Examination Branch image transcriptions in the repository `next` app; explicitly labelled transcribed, not independently verified official exports — verify revisions on `erp.gndec.ac.in/notice` |

Rebuilding with `npm run build:data` reads already-collected intermediate snapshots from the repository root (`public/data/*-index.json`) and may refresh cached NextLecture archive data from the network; it does not modify any existing app. The room timetable builder tries the live official department exports and falls back to the cached official HTML in `scripts/_cache/rooms/` (set `PULSE_ROOMS_CACHE_ONLY=1` for a fully offline build). The generated `public/data/` is committed in place so the app runs without a build step or network. Teacher/mentor directory records are derived at runtime from the already-built `faculty.json`, `timetable.json`, `roster.json` and `campus.json` snapshots; no teacher facts are invented. College-knowledge facts are curated with a checked date in `scripts/college-data.mjs`; calculator conversions explicitly state that no official GNDEC/PTU conversion rule is bundled.

### Privacy

- Student roster records keep only: name, CRN, registration number, branch, section, subsection, mentoring group, mentor, the mentor contact phone published for that student in the official roster, mentor venue and source file reference. Verified URN pairs live separately in `roster.json` → `urnMap` (65 entries) and are never derived from CRN/registration patterns. Personal student phone numbers, dates of birth, marks and other sensitive fields are stripped at build time.
- Faculty records keep only official directory/office professional information plus phones published in the official directory, official office/department contacts, or the official first-year roster; each phone carries its source and label.
- No student personal phone, date of birth or other sensitive personal data is included or guessed. The user's profile stays on the device in `localStorage`. Nothing is sent anywhere.
- The runtime app loads only local assets and `public/data/*.json`; external links are plain links that open only when clicked.

---

## URN (University Roll Number) lookup - current status

CRN, registration number and URN are **three different identifiers**:

- **Registration number** — assigned at admission (e.g. registration number in `roster.json`).
- **CRN (College Roll Number)** — assigned with seat/branch/section (printed as "College Roll No." in the Applied Sciences section PDFs).
- **URN (University Roll Number)** — assigned by the university (IKGPTU/PTU) after verification and printed on the ID card.

**Verified mappings loaded: 65 students** (mappings added 17 Dec 2026; snapshot rebuilt 24 Dec 2026), stored in `scripts/_cache/urn-map.json` and compiled into `roster.json` → `urnMap`:

- **64 ECB students** (ECB1 32 + ECB2 32): CRN ↔ URN pairs extracted from the user-supplied official ECB MST marks workbook (`ECB MST MARKS.xlsx`), 2026 batch. Only the University Roll No. and College Roll No. columns were read; **MST/MSE marks were ignored and are not stored anywhere in this app**. Examples: CRN `2617070` ↔ URN `2603798` (Kaushik Jain, ECB1); all 64 pairs matched roster CRNs one-to-one with no duplicates.
- **1 CS student**: Mohitveer Singh (CSD2) — user provided URN `2603422`; the official roster resolves his CRN as `2615231`. Stored as CRN `2615231` ↔ URN `2603422`.

**No broader verified 2026 Sem 1–2 URN list was found for the remaining branches/students.** The official Applied Sciences permanent-section PDFs, ERP/ID-card notices, department sites/PDFs (including marks/mentoring/section lists) and public search surfaces checked do not publish a complete 2026 URN column. Every other student therefore remains **"not published"**.

How the app handles URNs:

- `roster.json` contains `urnMap` with the 65 verified CRN→URN pairs; unverified students have no entry and display "Not published".
- Student directory search, onboarding lookup, profile confirmation, settings and Compass Brain all resolve URNs from `urnMap` by CRN (or registration number) and clearly state the count of verified mappings.
- The app **never derives or guesses** a URN from CRN/registration-number patterns, and never claims a URN lookup succeeded when no verified mapping exists.

If more official verified URNs become available, add them without touching app code:

1. Add pairs to `scripts/_cache/urn-map.json`:
   ```json
   { "source": "official-source-url-or-title", "map": { "<CRN>": "<URN>" } }
   ```
   (keys may also be registration numbers; lookup checks CRN first, then registration number).
2. Run `npm run build:data`.
3. `urnMap` flows automatically into the student directory, profile confirmation, settings and Compass Brain. Unmatched students remain "not published".

Never populate this file from guesses, patterns or unverified third-party datasets, and never add marks or other private data from source workbooks.

---

## Compass Brain / Ask Pulse constraints

- All reasoning runs in `public/js/brain.js` against the loaded JSON snapshot; runtime is fully local and deterministic (no LLM, no embeddings, no network calls).
- Answers use the **active device profile** and selected timetable group. Questions are answered only from available data; every factual answer carries sources.
- Short-term conversation context is kept in memory by the Ask view (and reset on Clear chat or profile switch) so follow-ups like “where is it?”, “and tomorrow?”, “papers for it”, “its credits?” or “and IT?” resolve against the previous turn. Context is a plain object returned with each answer; the answer function itself remains pure/deterministic.
- Compound questions joined by “and” are split (bounded to 3 parts) and each clear part is answered with its own sources, then merged safely; if any part is uncertain the combined path is skipped rather than guessing.
- Uncertain, malformed, unverified or failed results fall back safely to a clear "not enough verified data" response with suggestions. URN is never derived or guessed.
- The repo's independent `legacyAnswerWithoutAi()` fallback is left intact; no existing app logic was modified.
- Tests in both `temp/gndec-pulse` (`npm test`) and the repository root (`npm test`) enforce the no-LLM/no-embeddings rule and safe fallback behaviour.

Example questions that work:

- "Brief me for today"
- "What is my next class?" → "where is it?" → "and tomorrow?"
- "Do I have free periods today?" / "Which day is lightest this week?"
- "When is my next exam?" / "Is there an exam tomorrow?" / "Is there an exam on 31 December 2026?"
- "What classes are in A9 today?" → "this week"
- "Who is my mentor?" / "Who is the HoD of IT?" / "Who teaches BSC101?"
- "Who is Dr. Munish Rattan?" / "What subjects does Dr. Jasmeet Kaur teach?" / "When is Dr. Jasmeet Kaur free on Monday?" → "and tomorrow?" → "where is it?"
- "List teachers in IT" / "List all mentors" / "Who is the mentor of ECBM1?" / "Who is the Principal?" / "Who is the Dean Alumni?"
- `Copy answer` copies only the main answer text plus a `Facts:` list and a `Sources:` list (with clean blank lines, trimmed line whitespace and no trailing spaces) — it never includes action links, starter prompts or follow-up suggestions.
- Ask Pulse uses a single-column calm chat layout with 15px/1.6 answer text, aligned fact rows, separated Open links vs Ask-next follow-ups, a sources footer, grouped starter panels for every data domain, loading state, focus rings, narrow/mobile, forced-colors and print styles. Long structured answers (such as first-year scheme outlines) use blank-line paragraphs and one bullet per unit, and long unit fact values trim at word boundaries with an ellipsis instead of mid-word.
- "Where is the admission cell?" → "phone number?" / "Where is CSE department?" / "Where is room G-12?" / "Where is A9?" / "How do I reach GNDEC?"
- "What is GNDEC history?" / "What courses does GNDEC offer?" / "How many seats in CSE?" / "What is the fee structure?" / "How many hostels are there?" / "When are admissions open?"
- "MSE-II dates for ECA" / "Workshop MSE schedule for ECA" / "ESE exam centre for CSE" / "Which exam centre for IT?" / "Where is my ESE exam centre?"
- "What is 20% of 150?" / "2+3*4" / "Attendance 30 out of 40" / "Attendance 20 out of 40 for 75%" / "SGPA with credits 4, 3, 2 and grades 9, 8, 7" / "CGPA 8.2 to percentage" / "82% to CGPA using AICTE rule"
- "mera timetable dikhao" / "mera mentor kaun hai" / "kya aaj holiday hai" / "kitne seats hai CSE me" / Devanagari or Gurmukhi timetable queries
- "First-year Semester 1 subjects" → "Subject 1" / "What is the syllabus for BSC102?" / "BSC101 assessment" / "How many credits is ESC101?" / "LESC104 experiments" / "MPD101 syllabus"
- "CSE semester 3 subjects" / "CSE semester 3 subject 1" / "DBMS syllabus" / "CSE semester 3 DBMS" / "BBA semester 1 subjects" / "What is the syllabus of CSE and mechanical?"
- "What is on the first floor of the library?" / "Where is the Reference Section?" / "Is there a lift in the library?" / "How do I get from the Library Entrance to the Reference Section?" / "Where is Block-3?" / "How do I get from G-12 to S-201?"
- "Which rooms are free right now?" / "Is COMP LAB EC free now?"
- "Where can I get a bonafide certificate form?"
- "Explain the difference between CRN and URN"
- "Find previous year papers for Data Structures" / "papers for BSC101" → "papers for it"
- "What classes do I have today and when is my next exam?" (compound)
- "What is today's date?" / "What can you do?"

---

## Project layout

```
temp/gndec-pulse/
├─ package.json
├─ README.md
├─ public/
│  ├─ index.html, manifest.webmanifest, sw.js
│  ├─ css/app.css
│  ├─ icons/
│  ├─ js/               # app shell, router, store, search, brain, data loaders,
│  │                    # deterministic language normaliser + academic calculators
│  │  └─ views/         # home, welcome, timetable, rooms, exams, notices, syllabus,
│  │                    # papers, faculty, teachers, locations, directory, downloads,
│  │                    # ask, settings
│  └─ data/             # prebuilt compact JSON snapshots (including locations.json,
│                       # college.json and exam-notices.json)
└─ scripts/
   ├─ serve.mjs         # zero-dependency local static server (path-traversal guarded)
   ├─ build-data.mjs    # data builder (repo sources read-only)
   ├─ locations-data.mjs # curated source-cited campus locations snapshot builder
   ├─ college-data.mjs  # curated dated college-knowledge snapshot builder
   ├─ test-app.mjs      # static/data/Brain/search/server checks
   └─ _cache/           # rebuild cache only (NextLecture archive + tRPC cache + verified urn-map.json; no raw PDFs/PII/marks)
```

## Testing notes

- `npm test` in this folder runs 2,128 checks covering static/PWA/offline-precache integrity, data invariants (including verified URN map integrity, unmatched URNs never guessed, official mentor/contact fields, no student PII/marks fields, all-year/all-branch syllabus + first-year unit/experiment data, verified blocks/library layout and no guessed campus routes, official Academic Calendar periods/source, aggregated room exports/conflicts/zero-class rooms, 2026/2027 holiday circular provenance and Even Semester 2026–27 `APS/05/2494` dates), merged timetable/cohort/mentoring semantics, teacher/mentor directory merging, strict name matching and ambiguity handling, published teacher profile detail fields, free/live bell-period calculations, official role conflicts, source-cited campus locations/wayfinding and unpublished-location honesty (library sections/stairs/no-lift, same-floor vs cross-floor guidance, block floor facts, unknown routes/starts, teacher office), dated college-knowledge facts with official sources, transcribed MSE-II/ESE-centre notice provenance, bounded calculator and language-helper semantics, a Compass Brain evaluation suite (intents, college/exam-notice/academic-calendar/calculator/Hinglish/Indic queries, teacher/location/syllabus queries and follow-ups, context follow-ups, compounds, typo tolerance, guest/privacy and malformed inputs), view contracts (holiday not-held classes, academic calendar tab, home semester rhythm, settings start-page/backup/restore/cache freshness and auto-refresh status, notices freshness status, faculty photos/phones/contacts, teachers/syllabus/locations views, modal focus trap and responsive/accessibility/print rules), polish contracts (palette ARIA/actions/recents/focus, loop-proof automatic update reload (cache-confirmed snapshot, session guard, manual fallback pill), inert sidebar/visibility, escaped router errors, Ask answer copy, PNG touch icon, manifest display_override/shortcuts, CSS compatibility fallbacks), experience pass 2 contracts (inline boot splash/critical CSS, pre-first-paint saved theme/accent/motion restore, modulepreload, dual theme-color metas, reading progress + back-to-top + route announcer, wrapping exam programme chips, profile-aware Ask starters, glass/reduced-transparency fallbacks, motion-safe stagger and the single-scroll Ask chat with pinned composer), backup parser edge cases, search, command/data contracts and the local server.
- From the repository root, run `npm run lint` and `npm test` to confirm lint and the existing suite are unaffected.
- Browser flows were exercised with headless Chromium at desktop, mobile 390px, 200% zoom-equivalent (640px) and narrow 320px widths: onboarding, guest/manual/edit profile, every route, command palette, theme toggle, merged Monday/ECBM1 timetable and holiday not-held view, faculty/teacher photo fallback and all published phone links, Teachers & mentors directory/modal/day selector/free periods/published profile details, Campus locations search/categories/evidence/limits/map links, Ask Pulse teacher/location/college/calculator/course/language answers with multi-turn context, keyboard modal Escape/focus restore, offline reload and service-worker precache (including full archive access offline). The polish pass was re-checked in-browser: guest official semester rhythm (all 3 periods + calendar link), settings default start page, offline cache refresh acknowledgement (59 files) with last-refresh timestamp, backup file validation/preview/restore with modal and applied theme/preferences, palette combobox/listbox ARIA + focus restore + recents/quick actions, malformed not-found route escaped with no inline handlers and escaped XSS probe, Ask answer copy button with graceful fallback, no horizontal overflow and clean console/network on the tested routes. The experience pass was also verified in-browser: accent palette and Auto/Reduce motion persistence with rendered CSS, update-check status, OS-aware install guidance modal, Ask voice mic progressive enhancement and share/copy action row, topbar depth on scroll, top-bar IST date/time clock, light/dark palettes and desktop/mobile overflow checks. Experience pass 2 was verified in a real Chromium session at 385px: instant boot splash/skeleton, early theme/accent/motion restore from `gndec-pulse:v1`, all 16 routes rendering with zero console errors/warnings and zero horizontal overflow (including the previously overflowing long-programme Date sheets chips), route live-region announcements, reading-progress scale + scrolled topbar, back-to-top visibility after scrolling, smooth scroll back to 0 with content focus, reduced-motion scroll behavior, profile-aware Ask “Suggested for you” starters/tip, and command-palette accent cycling with toast + persisted preference. The Ask scroll fix was then verified in-browser: `.chat-log` no longer has its own scrollbar (`overflow: visible`, no max-height), the page scrolls normally up/down from anywhere over the chat, each reply pins the composer + latest message into view (scrollY 306 with6 messages, form bottom flush to the viewport), the welcome state stays reachable with 22 starters, back-to-top stays hidden while the composer is visible (no overlap with the send button even at scrollY 1869), and there are no console errors or horizontal overflow.
- Data is a point-in-time snapshot that auto-refreshes from official sources through the production Worker cron (`src/pulse-refresh.js`) and the repository build/deploy workflow; always re-check official GNDEC/IKGPTU notices for definitive dates. MSE-II/ESE-centre sittings are transcribed from user-supplied notices and must be verified against official notice boards.
