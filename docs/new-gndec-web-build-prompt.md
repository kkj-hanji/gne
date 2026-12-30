# MASTER BUILD PROMPT — Build a new GNDEC academic companion from scratch

**Status:** Ready to paste into a coding agent  
**Last updated:** 12 December 2026  
**Scope:** A brand-new web project. Do not modify the existing Compass Next repo.

Before pasting, replace these placeholders:

- `PROJECT_NAME`: **[your product name]**
- `PROJECT_SLUG`: **[repo-name]**
- `PRODUCTION_DOMAIN`: **[e.g. compass.example.com]**
- `CONTACT_EMAIL`: **[your email]**
- `GITHUB_ORG`: **[your GitHub username/org]**

---

## 0. Role and mission

You are a senior full-stack engineer, product designer, and technical writer. Build a complete, production-ready web application from scratch in a **new repository**. Do not modify any existing project. Do not copy code from other GNDEC apps. Use them only as behavioural references.

The product is a **privacy-first, source-verified academic companion for Guru Nanak Dev Engineering College (GNDEC), Ludhiana**. It must work on a mid-range Android phone, on slow campus Wi-Fi, and offline after first load.

---

## 1. Non-negotiable product principles

These are hard requirements. If a feature conflicts with any of them, stop and choose the privacy-safe option.

1. **No fabricated facts. Ever.**
   - Never invent a timetable slot, teacher, room, subject, syllabus unit, exam date, notice, holiday, paper, or form.
   - If an official source does not state something, render **“Not published”**, not a guess.
   - If two sources conflict, show the official source and visibly flag the conflict.

2. **No public student PII.**
   - Do not ingest, store, index, log, or expose student names, CRNs, registration numbers, parent names, mentor phone numbers, or student directories.
   - Do not build a public “find student by name/CRN” feature.
   - Personalization is by **branch + semester + timetable group**, not by identity.
   - A user may optionally save a display name **on their own device only**. It must never be sent to the server.

3. **Core works without AI and without login.**
   - Timetable, syllabus, exams, rooms, notices, papers and search must work with AI disabled.
   - No LLM in the critical path.
   - If an AI feature exists, it is optional, clearly labelled, source-grounded, rate-limited, and always falls back to deterministic content.

4. **Every fact has provenance.**
   - Every rendered fact must carry a `source_id`, `source_url`, `retrieved_at`, and, where available, `source_generated_at`.
   - Public pages must show “Source” and “Last checked”.
   - Provide a `/sources` page listing every source, what it is used for, and its last successful check.

5. **Freshness labels must be honest.**
   - “Updated 2 hours ago” must refer to the **official source generation time**, not the cache fetch time.
   - If serving a stale snapshot, show a visible **Stale** badge with the source timestamp.

6. **Official source first.**
   - Prefer GNDEC official pages and PDFs.
   - Community mirrors are fallback only, clearly labelled, attributed, and removable on request.
   - Never scrape behind a login. Never bypass robots.txt or rate limits.

7. **No secrets in the browser.**
   - No API keys, service-role keys, shared passwords, or admin secrets in client code.
   - No hard-coded shared passwords anywhere.

8. **Accessible and fast by default.**
   - WCAG 2.2 AA.
   - Mobile-first, keyboard-complete, reduced-motion aware.
   - Performance budgets are acceptance criteria, not aspirations.

9. **Bounded, testable parsers.**
   - Parsers must have fixtures and golden tests.
   - A parser failure must produce an empty/error state, not a partial guess.

10. **The app must be useful on day one.**
    - Implement real ingestion, real pages, real tests, real error states, and real deployment instructions.
    - Do not deliver a scaffold with “TODO” screens.

---

## 2. Product definition

### 2.1 One-line description

A fast, installable web app that tells a GNDEC student **what class is next, where it is, what is free right now, what the official syllabus says, when the exam is, and where the official paper/form is** — without guessing and without exposing student data.

### 2.2 Target users

- GNDEC B.Tech students, all years and branches.
- Diploma, BCA, BBA, B.Com, B.Voc, MCA and B.Arch students where official data exists.
- Students checking a room or timetable on a phone between classes.
- Students revising from the official syllabus or previous papers.
- Faculty and staff who need a public, accurate reference (read-only in v1).

### 2.3 Product shape

- Mobile-first PWA.
- Public read-only content.
- Optional local-only profile.
- No student accounts.
- Admin-only editorial backend.
- No social feed, no chat, no leaderboard by default.

### 2.4 Non-goals for v1

Do **not** build in v1:

- A public student directory.
- A faculty attendance portal.
- An LMS with video hosting.
- A student login system.
- A leaderboard based on self-reported attendance.
- A generic AI chatbot with no source grounding.
- A “friends’ free periods” social feature.
- Scraping of any page that requires login.

These can be separate products later. Keeping them out protects privacy and keeps v1 shippable.

---

## 3. Recommended stack

Use this unless there is a strong technical reason not to. Document any deviation.

- **Framework:** Next.js 15+ App Router, React 19, TypeScript strict.
- **Styling:** Tailwind CSS v4, shadcn/ui primitives, CSS variables for theme tokens.
- **State:** local React state + Zustand for small global UI state. No Redux.
- **Database:** PostgreSQL (Neon or Supabase) with Drizzle ORM and migrations.
- **Object storage:** Vercel Blob, Cloudflare R2, or S3-compatible storage for raw source snapshots.
- **Validation:** Zod at every boundary.
- **PDF extraction:** `unpdf` or `pdfjs-dist` server-side. Keep page numbers.
- **HTML parsing:** `cheerio`.
- **Search:** PostgreSQL full-text search + `pg_trgm`; add Meilisearch/Typesense only if needed.
- **PWA:** Serwist or a hand-written service worker. Cache app shell, timetable snapshot, syllabus index, and last-viewed pages.
- **Testing:** Vitest, Testing Library, Playwright, axe-core.
- **Observability:** Sentry, structured JSON logs, ingestion run table, `/api/health`.
- **Deployment:** Vercel + Postgres + object storage + Vercel Cron. If deploying to Cloudflare, preserve the same boundaries.
- **Package manager:** pnpm.
- **Node:** current LTS.

Do not use a client-side database or localStorage as the primary source of truth for public data. localStorage is only for preferences and offline cache.

---

## 4. Information architecture and routes

Implement these routes. Use human-readable URLs and SSR/SSG for public content.

### Public routes

- `/` — Today dashboard: next class, free rooms now, latest notice, exam countdown, quick search.
- `/timetable` — Group picker + today/week views.
- `/timetable/[group]` — Deep link to a timetable group.
- `/rooms` — Free-room finder by day and time.
- `/syllabus` — Programme/semester picker and course search.
- `/syllabus/[program]/[semester]` — Courses for a programme and semester.
- `/syllabus/course/[code]` — Canonical course page with units, topics, credits, source PDF and page numbers.
- `/papers` — Official question banks and previous papers.
- `/exams` — Exam datesheet by programme, mode and semester.
- `/notices` — Official notices.
- `/calendar` — Academic calendar, holidays and working days.
- `/downloads` — Official college forms.
- `/faculty` — Faculty directory, professional information only.
- `/search` — Universal search.
- `/settings` — Theme, programme, semester, group, offline data, privacy.
- `/about` — What this is, who it is for, how it works.
- `/sources` — Every data source, purpose, last check, status.
- `/privacy` — Privacy policy.
- `/terms` — Terms of use.
- `/offline` — Offline fallback.
- `/404` — Friendly not-found page.

### Admin routes

- `/admin` — Dashboard: ingestion health, stale sources, failed parsers.
- `/admin/sources` — Add/edit sources, run ingestion, view snapshots.
- `/admin/content` — Review notices, exams, papers, downloads.
- `/admin/audit` — Audit log.
- `/admin/login` — Admin-only auth. No public signup.

### API routes

Use route handlers with Zod validation:

- `GET /api/health`
- `GET /api/sources`
- `GET /api/timetable/groups`
- `GET /api/timetable/[group]`
- `GET /api/rooms?day=&time=`
- `GET /api/syllabus/programmes`
- `GET /api/syllabus/[program]/[semester]`
- `GET /api/syllabus/course/[code]`
- `GET /api/exams?programme=&semester=`
- `GET /api/notices`
- `GET /api/calendar`
- `GET /api/papers?q=`
- `GET /api/downloads`
- `GET /api/search?q=`
- `POST /api/admin/ingest` (admin only)
- `POST /api/admin/publish` (admin only)

All public endpoints are read-only. No public mutation endpoints.

---

## 5. Official source registry

These links were verified around December 2026. Re-check every link before ingestion. If a link 404s, search the official department site for the replacement and record the change in the source registry. Never substitute a random PDF.

### 5.1 Timetable

- Official index: `https://appsc.gndec.ac.in/time_tables`
- Current official snapshot example: `https://appsc.gndec.ac.in/sites/default/files/2026-09/17_09_2026_subgroups_days_horizontal.html`
- Room timetable index: `https://appsc.gndec.ac.in/time_tables`
- CSE room/timetable page: `https://cse.gndec.ac.in/?q=node/5`

**Rules:**

- Discover the latest links from the official index.
- Do not hardcode the dated snapshot as the only source.
- Preserve the raw HTML and its FET generation stamp.
- Parse all 96 groups if present.
- Support combined groups and co-teachers.
- If a cell is blank or says “---”, render “Not published”.
- If a lecture has no teacher or room in the source, render “Not published” — do not infer.

### 5.2 Syllabus sources — 19 official PDFs

Ingest these as the seed registry. For every programme/semester not listed, search the official department site and add a source only if an official PDF exists.

| Programme | Semesters | Official page | Official PDF |
|---|---|---|---|
| B.Arch. | 1–2 | `https://architecture.gndec.ac.in/website1/node/4` | `https://ptu.ac.in/wp-content/uploads/2022/03/Syllabus-of-B.Arch_.-1st-2nd-Sem.-Batch-2021-onwards.pdf` |
| B.Tech Civil | 3–6 | `https://ce.gndec.ac.in/?q=node/2` | `https://ce.gndec.ac.in/sites/default/files/3_4_5_6_syllabus_draft_8_3_26_Print_website%206th%20sem.pdf` |
| B.Tech CSE | full scheme | `https://cse.gndec.ac.in/?q=node/16` | `https://cse.gndec.ac.in/sites/default/files/Syllabus_2024.pdf` |
| B.Tech CSE | 3 | `https://cse.gndec.ac.in/?q=node/16` | `https://cse.gndec.ac.in/sites/default/files/Syllabus%20Sem3_Scheme%202024.pdf` |
| B.Tech ECE | 3 | `https://ece.gndec.ac.in/?q=node/9` | `https://ece.gndec.ac.in/sites/default/files/Final%203rd%20sem%20syllabus.pdf` |
| B.Tech ECE | 4 | `https://ece.gndec.ac.in/?q=node/9` | `https://ece.gndec.ac.in/sites/default/files/Final%204th%20sem%20syllabus.pdf` |
| B.Tech ECE | 5 | `https://ece.gndec.ac.in/?q=node/9` | `https://ece.gndec.ac.in/sites/default/files/05th_Sem%20syllabus%2C%20BTech%202024%20scheme.pdf` |
| B.Tech ECE | 6 | `https://ece.gndec.ac.in/?q=node/9` | `https://ece.gndec.ac.in/sites/default/files/6th%20sem%20syllebus%2C%20BTech%202024%20scheme.pdf` |
| B.Tech EE | 3–4 | `https://ee.gndec.ac.in/?q=node/2` | `https://ee.gndec.ac.in/sites/default/files/Signed%20Scheme%20and%20Syllabus%203rdand%204th%20sem%202024%20scheme%20%281%29.pdf` |
| B.Tech EE | 5 | `https://ee.gndec.ac.in/?q=node/2` | `https://ee.gndec.ac.in/sites/default/files/Signed%20study%20scheme%202024%20and%20Syllabus_5th%20sem_compressed.pdf` |
| B.Tech EE | 6 | `https://ee.gndec.ac.in/?q=node/2` | `https://ee.gndec.ac.in/sites/default/files/Signed%20Scheme%202024%20and%20sylabus_6th%20sem_compressed.pdf` |
| B.Tech IT | 3–4 | `https://it.gndec.ac.in/?q=node/19` | `https://it.gndec.ac.in/sites/default/files/Syllabus.pdf` |
| B.Tech IT | 5 | `https://it.gndec.ac.in/?q=node/19` | `https://it.gndec.ac.in/sites/default/files/B.Tech_.%20Syllabus%20of%205th%20Semester%20%28Batch%202024%20Onwards%29.pdf` |
| B.Tech ME | full scheme | `https://me.gndec.ac.in/?q=node/21` | `https://me.gndec.ac.in/sites/default/files/B.%20Tech.%20ME%20Syllabus%202024%20R1.pdf` |
| B.Tech RAI | 3–8 | `https://me.gndec.ac.in/?q=node/21` | `https://me.gndec.ac.in/sites/default/files/B.%20Tech.%20RAI%20Syllabus%202024_0.pdf` |
| BBA | 1–6 | `https://mba.gndec.ac.in/?q=node/11` | `https://mba.gndec.ac.in/sites/default/files/BBA%20syllabus%20.pdf` |
| B.Com. Entrepreneurship | 1–6 | `https://mba.gndec.ac.in/?q=node/11` | `https://mba.gndec.ac.in/sites/default/files/BCom_0.pdf` |
| BCA | 1–6 | `https://ca.gndec.ac.in/` | `https://ca.gndec.ac.in/sites/default/files/BCA_2025Sylsch.pdf` |
| MCA | 1–4 | `https://ca.gndec.ac.in/` | `https://ca.gndec.ac.in/sites/default/files/MCA%202022.pdf` |

**Acceptance target:** at least **312 courses** across **19 official sources**, with every course linked to its programme, semester, source PDF and page number.

If a programme/semester has no official PDF, render:

> “This syllabus has not been published by the department yet. Check the official department page.”

Never fill that gap with an older scheme, an AI answer, or a guessed subject list.

### 5.3 Examinations

- Official academics datesheet: `https://academics.gndec.ac.in/datesheet/`
- As of 28 Nov 2026, the provisional Dec 2026 datesheet had **39 programmes, 78 programme-modes, 854 sittings**.
- Treat these numbers as a **coverage target**, not hardcoded data.
- Preserve the “Provisional” label.
- Link to the official page on every exam view.

### 5.4 Notices and calendar

- GNDEC ERP notices: `https://erp.gndec.ac.in/notice`
- GNDEC homepage: `https://gndec.ac.in/`
- GNDEC Academics: `https://academics.gndec.ac.in/`
- Optional convenience feed: `https://gndec-pyq-rag-api.vercel.app/api/notices`
- Optional convenience feed: `https://gndec-pyq-rag-api.vercel.app/api/holidays`
- Optional convenience feed: `https://gndec-pyq-rag-api-lsgzts-projects.vercel.app/api/holidays`

**Rules:** These convenience feeds are not official. Keep the official source link, label the feed as a mirror, and fall back to the last verified snapshot. Never present a third-party API as the college’s official notice system.

### 5.5 Downloads and forms

- Official college downloads: `https://gndec.ac.in/?q=node/85`

Only link to files published by GNDEC. Do not mirror files unless the college explicitly permits it.

### 5.6 Previous papers / question banks

- Official IT question bank example: `https://it.gndec.ac.in/?q=sqb`
- Search other official department pages for “question bank”, “previous papers”, “PYQ”.
- Optional community archive, only as a clearly labelled fallback: `https://drive.google.com/drive/folders/11ywkOKyeixCPihsCzqZDyzy2msLXxx6w`

**Rules:**

- Official department PDFs first.
- If you link to a community archive, show “Community archive — not an official GNDEC source”.
- Do not host copyrighted papers without permission.
- Provide a takedown/contact link.

### 5.7 Rooms

Use official room timetables from:

- `https://appsc.gndec.ac.in/time_tables`
- `https://cse.gndec.ac.in/?q=node/5`
- The equivalent timetable pages of ECE, EE, IT, ME, CE and other departments.

**Rules:**

- Canonicalize room names across sources.
- A room is “free” only when no listed class overlaps the selected window.
- If a room is missing from the source, say “coverage unknown” — do not call it free.
- Show the number of rooms covered and the source.

### 5.8 Faculty directory

Use official department pages only. Show professional information:

- Name
- Designation
- Department
- Official profile link
- Research/interests if officially published

Do **not** publish:

- Personal mobile numbers
- Personal email addresses unless the college already publishes them for directory purposes
- Dates of birth or ages
- Home addresses
- Family details

If the official page already publishes an email, show it only with a clear “Official directory” label and an opt-out contact.

### 5.9 Reference only — do not copy

- NextLecture: `https://github.com/lsgzt/nextlecture-webapp`
- NextLecture Android: `https://github.com/lsgzt/nextlecture-android`
- Compass Next production: `https://gndec-compass-next.koush3069.workers.dev`

Use these for behaviour comparison only. Do not copy their code, branding, student data, or auth patterns. In particular, do **not** copy:

- Public student-directory endpoints.
- CRN-based profile lookup.
- Shared-password LMS login.
- Public birthday/age lists.
- Any endpoint that returns student PII without authentication.

---

## 6. Feature specification

### 6.1 Today dashboard

Show:

- Current or next class for the selected group.
- Time, subject, teacher, room, lecture type.
- “Free rooms right now” — only if room coverage is sufficient.
- Next exam countdown.
- Latest 2–3 notices.
- A single primary action: “Open timetable” or “Choose your group”.
- A visible source/freshness line.

Empty state:

> “Choose your timetable group to see your day.”

Do not show a fake schedule when no group is selected.

### 6.2 Timetable

- Group picker with search.
- 96 groups when available.
- Today / Tomorrow / Full week.
- Current, next and past lecture states.
- Free gaps.
- Shareable URL for a group.
- Show teacher and room only when published.
- Show source-generated timestamp.
- Offline: last successful snapshot with a stale badge.

Do not infer a teacher from another section. Do not merge two groups silently.

### 6.3 Free rooms

- Day and time selector.
- “Vacant only” toggle.
- Show “X vacant of Y rooms covered”.
- Explain coverage: “Based on official room timetables for these departments.”
- If the selected day is a weekend, show the next working day or let the user choose a weekday explicitly.
- Do not show a room as free if its timetable is missing.

### 6.4 Syllabus

- Programme and semester selector.
- Course search by title, code, unit or topic.
- Course cards with code, title, credits, L-T-P, source.
- Course page with:
  - Units in original order.
  - Topics and subtopics.
  - Practicals.
  - Outcomes.
  - Marks/assessment.
  - Source PDF link and page numbers.
- “Not published yet” state with official department link.
- Deterministic Q&A:
  - “CSE sem 3 syllabus”
  - “DBMS unit 2”
  - “credits for Operating Systems”
  - Follow-ups such as “unit 2” or “what about practicals?”
- If ambiguous, ask a clarifying question with options.
- If not found, say “Not stated in the official syllabus” and link the source.

No LLM required for any of the above.

### 6.5 Exams

- Programme/mode/semester selector.
- Personalised list using the locally saved programme/semester.
- Provisional badge.
- Date, time, subject, paper code if published.
- Source link.
- Empty state: “No matching published exam found.”

Do not infer an exam date from a notice title. Do not merge different programmes.

### 6.6 Notices and calendar

- Official notices with date, source, and link.
- Holidays and working days.
- Expired notices hidden or clearly marked.
- No rewriting of official notice text.
- Calendar export `.ics` is optional but useful.

### 6.7 Papers

- Search by subject, code, year, session.
- Official question banks first.
- Community archive clearly labelled.
- Every item links to its source.
- No fake “paper” entries.

### 6.8 Downloads

- Official forms grouped by student need: bus pass, ID card, bonafide, scholarship, hostel, migration, etc.
- Direct official link.
- Last checked date.
- File size/type if available.

### 6.9 Faculty

- Department filter.
- Name/designation search.
- Official profile link.
- No birthdays, ages, personal phones, or family data.

### 6.10 Universal search

- Keyboard shortcut `/` or `Ctrl/Cmd+K`.
- Search across:
  - Timetable groups
  - Courses
  - Papers
  - Notices
  - Rooms
  - Pages
- Show result type and source.
- No search query containing a student name or CRN should be sent to analytics.
- If query looks like a CRN, do not search student records — there are none.

### 6.11 Local profile and settings

Store locally only:

- Programme
- Semester
- Timetable group
- Optional display name
- Theme
- Attendance target (if local attendance is included)

Provide:

- Export settings as JSON.
- Delete all local data.
- “Nothing is sent to the server” explanation.

### 6.12 Attendance — local only in v1

- Mark present/absent per lecture.
- Subject-wise summary.
- Target percentage and “can miss” calculation.
- All data in IndexedDB/localStorage.
- No account, no server sync, no leaderboard.
- If the user clears site data, attendance is lost — say so clearly.
- Optional later: anonymous opt-in sync with no name and no CRN.

### 6.13 Admin and ingestion

Admin can:

- Add/edit sources.
- Trigger ingestion.
- View raw snapshots.
- See parser status and stale sources.
- Publish/unpublish notices, exams, papers, downloads.
- View audit log.

Admin cannot:

- Edit student data (none exists).
- Override a source fact without an audit note.
- Publish an unverified parser output as official.

---

## 7. Data model

Design migrations for at least these tables.

### Source and ingestion

- `sources`: id, name, department, kind, url, official, active, notes.
- `source_snapshots`: id, source_id, url, fetched_at, http_status, content_hash, storage_key, generated_at, parser_version.
- `ingestion_runs`: id, source_id, started_at, finished_at, status, rows_in, rows_out, warnings, error.
- `parser_fixtures`: id, source_id, fixture_path, expected_hash.

### Academic

- `programmes`: id, name, department, level, duration_semesters.
- `semesters`: id, programme_id, number, published, source_id.
- `courses`: id, programme_id, semester, code, title, credits, ltp, source_id, source_page, source_pdf_page.
- `course_units`: id, course_id, number, title, order.
- `course_topics`: id, unit_id, text, order.
- `course_outcomes`: id, course_id, text, order.
- `course_assessments`: id, course_id, type, weight, notes.

### Timetable and rooms

- `timetable_groups`: id, code, source_year, source_id.
- `timetable_slots`: id, group_id, day, start_time, end_time, subject, teacher, room, lecture_type, raw_text, confidence, source_id.
- `rooms`: id, canonical_name, building, source_id.
- `room_slots`: id, room_id, day, start_time, end_time, group_code, subject, source_id.

### Exams

- `exam_programmes`: id, programme, mode, semester, source_id.
- `exam_sittings`: id, exam_programme_id, date, start_time, end_time, subject, paper_code, provisional, source_id.

### Campus content

- `notices`: id, title, published_at, source, url, body_text, expires_at, source_id.
- `holidays`: id, date, name, type, source_id.
- `papers`: id, title, subject, code, year, session, department, url, official, source_id.
- `downloads`: id, title, category, url, file_type, file_size, source_id.
- `faculty_members`: id, name, designation, department, profile_url, official_email_opt_in, source_id.

### Search

- `search_documents`: id, kind, ref_id, title, body, url, source_id, updated_at, tsv.

### Local-only (not in Postgres)

- Profile
- Theme
- Attendance records
- Recent searches
- Cached timetable snapshot
- Cached syllabus index

---

## 8. Parsing and ingestion rules

### 8.1 General

- Ingestion runs on a schedule, not on every user request.
- Store the raw response before parsing.
- Hash the response. If unchanged, skip re-parsing.
- Record the parser version.
- Parse with bounded memory and timeouts.
- Never execute JavaScript from a source page.
- Never fetch arbitrary user-supplied URLs (SSRF risk).
- Allowlist source hosts.

### 8.2 Timetable parser

- Read the official group index.
- Extract group codes and the group-to-year mapping.
- Parse the weekly grid.
- Handle `---`, blank cells, combined groups, co-teachers, and lab rooms.
- Preserve the raw cell text.
- Mark `confidence: "structured"` only when all fields are present; otherwise `"partial"`.
- Do not guess a missing teacher or room from another group.
- Generate a fixture for every group.

### 8.3 Syllabus parser

- Extract text page by page.
- Identify course code, title, credits, L-T-P, units, topics, outcomes, marks, practicals, references.
- Preserve order.
- Store page numbers.
- If a field is missing, leave it null and show “Not stated”.
- Do not use OCR unless the PDF is image-only; if OCR is used, mark `confidence: "ocr"` and require review.

### 8.4 Exam parser

- Read the official datesheet form for each programme and mode.
- Do not infer missing dates.
- Keep the “Provisional” flag.
- Store the official source URL.

### 8.5 Room parser

- Canonicalize room names (case, spacing, aliases).
- Merge duplicate room entries from multiple departments only when names match after normalization.
- Keep a source per slot.
- If coverage is incomplete, expose that in the UI.

---

## 9. UX and visual design

### 9.1 Design direction

- Clean, academic, trustworthy.
- Avoid looking like a generic AI startup.
- Use a strong display face for headings and a highly readable sans for body.
- Light and dark themes.
- Accent colour used sparingly for actions and status.
- Cards with clear hierarchy, not endless gradients.
- Icons from one consistent set.

### 9.2 Mobile navigation

Bottom dock with five items:

- Home
- Timetable
- Rooms
- Syllabus
- More

“More” contains Exams, Papers, Notices, Calendar, Downloads, Faculty, Settings, About, Sources.

Desktop uses a left sidebar with the same information architecture.

### 9.3 States

Every page must implement:

- Loading skeleton.
- Empty state with a useful next action.
- Error state with retry.
- Stale state with timestamp.
- Offline state.
- “Not published” state.

No blank white screens.

### 9.4 Accessibility

- Semantic landmarks.
- Visible focus.
- Keyboard-operable dialogs and menus.
- `aria-current` on navigation.
- Colour contrast AA.
- Reduced motion.
- Touch targets at least 44×44 px.
- No text in images.

### 9.5 Performance budgets

On a mid-range Android phone over 4G:

- LCP ≤ 2.5 s.
- INP ≤ 200 ms.
- CLS ≤ 0.1.
- Initial JS ≤ 180 KB gzip for the public shell.
- Syllabus index lazy-loaded and cached.
- No client-side parsing of full PDFs.

---

## 10. Security and privacy requirements

### 10.1 Threat model

Address these explicitly:

- Public PII leakage.
- Scraping and enumeration.
- SSRF through source URLs.
- PDF parser denial of service.
- XSS through notice titles or raw source text.
- SQL injection.
- Admin account takeover.
- Secret leakage in client bundles.
- Analytics leaking search queries.
- Supply-chain compromise.

### 10.2 Controls

- No student PII endpoints.
- Zod validation on every route.
- Parameterized queries via Drizzle.
- Allowlisted outbound hosts.
- Max response size and timeout for ingestion.
- Sanitize all rendered source text.
- CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Admin auth with MFA/passkey or email OTP; allowlist only.
- CSRF protection on admin mutations.
- Rate limiting on search and admin login.
- Audit log for admin actions.
- No secrets in `NEXT_PUBLIC_*`.
- Redact CRN-like strings from analytics.
- Dependency audit in CI.

### 10.3 Privacy policy must state

- What is stored locally.
- What is sent to the server.
- That no student directory is collected.
- Which third-party services are used.
- How to delete local data.
- Contact for corrections/takedowns.

---

## 11. Testing strategy

### 11.1 Unit tests

- Timetable parser: all 96 groups, blank cells, combined groups, co-teachers, labs.
- Syllabus parser: each of the 19 PDFs; course code, units, credits, page numbers.
- Exam parser: programme/mode combinations, provisional flag.
- Room parser: duplicate names, missing coverage.
- Search ranking and query parsing.
- Deterministic syllabus Q&A: course, unit, follow-up, ambiguity, not-found.
- Date/time helpers with Asia/Kolkata timezone.

### 11.2 Contract tests

- API response schemas.
- Empty states.
- Error states.
- Stale snapshot behaviour.

### 11.3 E2E tests

- Choose a group → see today’s classes.
- Search a course → open course → see units and source link.
- Choose programme/semester → see exams.
- Find a free room.
- Go offline → see cached timetable with stale badge.
- Admin login → run ingestion → see health.
- Mobile viewport: no horizontal scroll, dock works.

### 11.4 Quality gates

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:e2e`
- `pnpm build`
- Lighthouse CI ≥ 90 for performance, accessibility, best practices, SEO on key pages.
- No high-severity dependency vulnerabilities.

Do not use live network calls in unit tests. Use fixtures.

---

## 12. Deployment and operations

### 12.1 Environments

- Local
- Preview
- Production

### 12.2 Environment variables

Document these in `.env.example`:

- `DATABASE_URL`
- `BLOB_READ_WRITE_TOKEN` or S3/R2 equivalents
- `ADMIN_EMAILS`
- `AUTH_SECRET`
- `SENTRY_DSN`
- `CRON_SECRET`
- Optional AI provider key, only if AI is enabled

No service-role key in the client.

### 12.3 Cron

- Timetable: every 30 minutes during college hours, every 6 hours otherwise.
- Syllabus: daily.
- Exams: every 6 hours.
- Notices: every 30 minutes.
- Rooms: every 6 hours.
- Papers/downloads: daily.

### 12.4 Health and alerts

- `/api/health` returns database, last ingestion per source, and stale sources.
- Alert when a source has failed twice.
- Alert when a parser returns zero rows unexpectedly.
- Keep the last good snapshot available.

### 12.5 Backups

- Daily database backup.
- Raw snapshots retained for 90 days.
- Restore procedure documented.

---

## 13. Build phases

Work in vertical slices. Do not build all pages before data works.

### Phase 0 — Discovery

- Create the repo.
- Write `README.md`, `.env.example`, architecture notes.
- Add CI, lint, typecheck, test scripts.
- Create the source registry table and seed data.

### Phase 1 — Foundation

- App shell, theme, navigation, layout.
- Source registry and `/sources`.
- Health endpoint.
- Empty pages with real loading/error states.

### Phase 2 — Timetable

- Ingest official timetable.
- Group picker.
- Today/week views.
- Offline cache.
- Parser tests and fixtures.

### Phase 3 — Syllabus

- Ingest 19 PDFs.
- Canonical course index.
- Programme/semester/course pages.
- Search.
- Deterministic Q&A.
- Source links and page numbers.

### Phase 4 — Exams, notices, calendar

- Ingest datesheet.
- Personalisation by programme/semester.
- Notices and holidays.
- Calendar export.

### Phase 5 — Rooms, papers, downloads

- Room ingestion and free-room finder.
- Question bank index.
- Official forms.

### Phase 6 — Search, PWA, accessibility

- Unified search.
- Service worker.
- Offline fallback.
- Keyboard shortcuts.
- Accessibility audit.

### Phase 7 — Admin and observability

- Admin auth.
- Ingestion dashboard.
- Audit log.
- Sentry and alerts.

### Phase 8 — Hardening

- Penetration checklist.
- Performance budget.
- SEO.
- Documentation.
- Final acceptance tests.

---

## 14. Acceptance criteria

The project is not done until all of these are true:

### Data

- [ ] At least 96 timetable groups load, or every missing group shows “Not published”.
- [ ] Every timetable slot has a source and null fields are shown as “Not published”.
- [ ] At least 312 syllabus courses across 19 official sources are indexed.
- [ ] Every course links to its official PDF and page number.
- [ ] Every programme/semester without a source shows an honest “Not published” state.
- [ ] At least 78 exam programme-modes and 854 sittings are covered, or the UI states what is unavailable.
- [ ] Every notice, paper and download links to an official source.
- [ ] “Updated X ago” uses the source generation time, not the cache fetch time.

### Privacy and security

- [ ] No endpoint returns student names, CRNs, registration numbers, parent names, mentor phones, or student directories.
- [ ] No student PII in the database, logs, analytics, fixtures, or repo.
- [ ] No shared passwords or hard-coded credentials.
- [ ] No secrets in client bundles.
- [ ] Admin routes require auth and are rate-limited.
- [ ] CSP and security headers are enabled.
- [ ] Privacy policy matches actual behaviour.

### UX

- [ ] Works at 360 px width without horizontal scroll.
- [ ] Bottom navigation works with keyboard and screen reader.
- [ ] Every page has loading, empty, error, stale, and offline states.
- [ ] Dark and light themes both pass contrast.
- [ ] Universal search works with `/` and `Ctrl/Cmd+K`.
- [ ] Offline timetable is available after first load.

### Quality

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build` all pass.
- [ ] Lighthouse ≥ 90 on `/`, `/timetable`, `/syllabus`, `/exams`.
- [ ] No high-severity dependency vulnerabilities.
- [ ] README explains setup, ingestion, deployment, and source policy.
- [ ] `/sources` lists every source and last check.

---

## 15. How you must work

Follow this working agreement:

1. **Start by restating the plan** in the repo as `docs/PLAN.md`.
2. **Build in vertical slices.** A working timetable page with real data is better than ten empty pages.
3. **Write tests with each parser.** Do not defer parser tests.
4. **Use fixtures when the network is unavailable.** Never let CI depend on a live GNDEC page.
5. **Do not invent URLs.** If a source link fails, record it as failed and show an empty state.
6. **Do not invent data to make a page look complete.**
7. **Do not ask for confirmation on every small decision.** Make reasonable choices and document them.
8. **Ask only blocking questions.** Examples: “Should v1 include a faculty portal?” or “Which deployment target?”
9. **Commit in small, reviewable steps.**
10. **Never commit secrets, student data, or downloaded PDFs unless licensing is clear.**
11. **If a requirement conflicts with privacy, stop and propose a privacy-safe alternative.**
12. **At the end, provide:**
    - A running local build.
    - A deployed preview.
    - Screenshots of mobile and desktop.
    - A source health report.
    - A list of known gaps and unsupported programmes.
    - Exact commands to reproduce the build.

---

## 16. Definition of done

Deliver a new repository containing:

- Production-ready Next.js app.
- Postgres schema and migrations.
- Ingestion jobs and parser fixtures.
- Seeded source registry with all official links above.
- Public pages and admin pages.
- PWA manifest and service worker.
- Tests and CI.
- `.env.example`.
- `README.md` with setup, ingestion, deployment, and privacy notes.
- `docs/SOURCES.md` listing every source and last check.
- `docs/PRIVACY.md` and `docs/SECURITY.md`.
- `docs/KNOWN_GAPS.md` listing every programme/semester/group that is not covered.

The app must be **useful with real data on first deploy**, not a demo with placeholders.

---

## 17. Final instruction

Build the product described above. Do not build a public student directory. Do not use AI as the source of truth. Do not guess. Make it fast, honest, accessible, and safe.
