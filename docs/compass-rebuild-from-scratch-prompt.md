# GNDEC Compass — Greenfield Rebuild Prompt (Full Project, From Scratch)

> Copy everything below the line into the AI agent that will build the new project. It is self-contained. It includes the product definition, the complete current capability inventory, official data sources, API/data contracts, architecture, security, design, testing, deployment and acceptance criteria.

---

## 0. Your role and mission

You are the **principal product engineer, product designer and technical lead** for a greenfield rebuild of **GNDEC Compass**, a mobile-first, installable, offline-capable college companion for students of **Guru Nanak Dev Engineering College (GNDEC), Ludhiana, Punjab, India**.

Build the **entire project from scratch**: new repository, new frontend, new backend, new design system, new data ingestion and validation pipeline, new tests and new deployment. You are not patching the old app. You may reuse its *ideas and verified data contracts*, but you must write new code and a new UI.

The result must be a production-quality, maintainable, accessible web application that:

- Tells a student what class is next, where it is, who teaches it, and what else matters today.
- Answers factual questions from **verified official college data**, never from guesses.
- Works on a low-end Android phone, on slow data, one-handed.
- Installs as a PWA and keeps working offline for cached data.
- Shows the source and freshness of every important fact.
- Protects student privacy and never ships secrets to the browser.
- Is pleasant, fast and distinctive, not a generic dashboard.

Working title: **GNDEC Compass**. You may propose a new visual identity, but keep the product name unless the owner says otherwise. Do not present the app as an official GNDEC service; it is an independent companion that links to official sources.

---

## 1. Product definition

### 1.1 What it is

GNDEC Compass combines:

1. **Personal timetable** — choose a branch/section/subsection once; Today and Ask use that selection.
2. **Student profile** — find your official roster record by name, CRN, registration number or serial; keep it on the device.
3. **Today dashboard** — current class, next class, day timeline, free rooms, next exam, notices.
4. **Timetable** — day, week and agenda views for the selected section/subsection.
5. **Free rooms** — which published rooms are free for a chosen window, by block.
6. **Teachers** — every FET teacher merged with the public faculty directory, week grid, free bell periods, teaching rooms and mentoring venues.
7. **Ask Compass** — a chat-style interface over a deterministic, multilingual, local answer engine with safe fallback and optional external AI for open-ended study help only.
8. **Notices** — official college notices and admin updates, with categories, pinning and attachments.
9. **Papers** — official subject question-bank PDFs, grouped by department.
10. **Syllabus** — current branch/semester syllabus, indexed courses, credits, marks and official PDFs.
11. **Calendar** — academic periods, holidays, exam datesheets, PTU holiday references.
12. **Directory** — faculty, students, mentoring groups and first-year syllabus search.
13. **Compare** — two sections side by side, shared free windows and shared subjects/teachers.
14. **Settings** — profile, appearance, behaviour, data/offline, notifications, privacy, accessibility and labs.
15. **Admin** — publish notices, datesheets, holidays, papers, syllabus links, announcements, official links and seating plans, with audit and undo.

### 1.2 What it is not

- It is **not** an official GNDEC product.
- It is **not** a general-purpose chatbot.
- It does **not** measure attendance, predict grades, rank students, or know whether a room is physically empty.
- It does **not** have student login, cross-device sync or cloud conversation history.
- It does **not** invent timetable, teacher, room, profile, syllabus, notice or exam facts.
- It does **not** use an LLM, neural embeddings or an external inference API for its core timetable intelligence. The deterministic engine must be able to run fully offline.

### 1.3 The five-second promise

On a 360 × 640 phone, above the fold, a student must immediately understand:

- Which class is current or next.
- The time window.
- The room.
- The teacher.
- Whether this is personalized to their section/subsection.
- How fresh and trustworthy the data is.

If the design fails this, it fails the product.

---

## 2. Non-negotiable product rules

1. **No fabrication.** Every factual answer comes from verified official data, an admin-published transcription, or an explicit user-entered selection. Missing data is shown as missing.
2. **Provenance is visible.** Show source, revision/hash marker, "last verified" time, or an explicit "unverified/admin-transcribed/offline copy" label where appropriate.
3. **Personalization is explicit.** Show the active branch/section/subsection on every personalized surface. There is no default student.
4. **Deterministic core.** Timetable, room, teacher, profile, syllabus, calendar and exam answers are computed locally with bounded rules. No model is required.
5. **Safe fallback.** Uncertain, ambiguous, oversized, malformed, unsafe or failed results fall back to a simpler deterministic answer or an honest "I could not verify that" response.
6. **Privacy by default.** Profile, settings, chat history, snapshots and searches stay on the device. No full roster or personal profile is uploaded or stored server-side.
7. **No secrets in the client.** API keys, admin tokens and service credentials live only in server environment variables.
8. **Offline honesty.** Cached data is labelled as cached; a missing dataset is not replaced by a guess.
9. **Bounded work.** No unbounded loops, huge strings, blocking parsing or memory blowups in the browser or Worker.
10. **Accessible by default.** Keyboard, screen reader, zoom, high contrast, reduced motion and touch targets are requirements, not polish.
11. **Respect the upstream.** Fetch politely, cache aggressively, back off on failure, keep attribution, link to official documents, and never republish content you should not host.
12. **No dark patterns.** No fake urgency, inflated counts, invented achievements or "AI magic" claims.

---

## 3. Users and contexts

- **Primary:** 17–22-year-old GNDEC B.Tech students on mid-range/low-end Android phones, one-handed, between classes, often on intermittent mobile data.
- **Secondary:** the same students on laptops for timetable, syllabus and exam planning.
- **Tertiary:** CRs, faculty and a small admin/editor group publishing verified updates.
- **Edge:** users on 320 px screens, 200% zoom, screen readers, forced-colours mode, reduced motion, old Android WebView, and first-time visitors with no profile or no loaded timetable.
- **Language:** interface in English; question input accepts English, Hinglish, Hindi-in-Latin and Punjabi-in-Latin. Do not machine-translate college facts.

---

## 4. Recommended technical architecture

You may choose the exact stack, but these are the hard requirements.

### 4.1 Recommended baseline

- **Frontend:** TypeScript + React (current stable) + Vite, or a dependency-light TypeScript/Web Components build if you prefer. Either is acceptable. Do not use a UI framework that cannot be tree-shaken or that breaks offline.
- **Routing:** real URL routes (`/today`, `/timetable`, …) with a client-side router that also supports static pre-rendering.
- **Styling:** CSS custom properties plus a utility or component layer of your choice. Tokens must be portable and themeable at runtime.
- **Data fetching:** typed API client with schema validation (Zod or equivalent), request timeouts, retries with backoff, and explicit cache/offline states.
- **Local state:** device profile, selection, settings, chat and snapshots in `localStorage`/IndexedDB. No account system.
- **PWA:** service worker with versioned caches, offline shell, cached verified data, update flow and install prompt. Workbox is allowed.
- **Backend / edge:** Cloudflare Workers (recommended, because the current data pipeline runs there) or an equivalent serverless platform. TypeScript. KV/D1/R2 as needed.
- **Validation:** schema validation at every boundary (upstream HTML/PDF-derived JSON, API responses, admin input, settings).
- **Testing:** Vitest/Node test runner for units and contracts; Playwright for end-to-end, visual, offline and accessibility checks.
- **CI/CD:** GitHub Actions: lint, typecheck, unit tests, build, SEO generation, Worker dry-run, e2e, deploy. Never commit secrets.

### 4.2 Hard architecture rules

- The browser never calls a third-party AI or college site directly for privileged operations. Use a server-side proxy with an allowlist.
- The server exposes **only** public, validated data. There is no arbitrary URL proxy.
- All mutations are same-origin, authenticated, validated, bounded and audited.
- Every upstream fetch has: allowlisted host, timeout, size limit, content-type check, validation, cache, and a verified fallback.
- The app must function with JavaScript disabled at least to the extent of linking to static timetable/datesheet pages. Provide a `<noscript>` fallback.
- Static pre-rendering is required for public facts (section, subject, teacher, room, exam datesheet) for SEO and no-JS access.

### 4.3 Reference deployment

- One Worker for the app + API (e.g. `compass-web`), static assets from `dist/`.
- One KV namespace for public source metadata, content publications, hashed AI-limit counters and seating publications.
- Optional D1 for larger relational data; optional R2 for uploaded assets.
- Cron triggers for source discovery/validation and content refresh.
- Separate preview and production environments.
- Custom domain optional; HTTPS only.

---

## 5. Official data sources (verified discovery seeds — never hard-code as truth)

**Important:** these are the official links observed in the current verified deployment. Treat them as **seeds for discovery**, not as permanent filenames. GNDEC changes FET filenames and sometimes URLs. Always re-discover from the canonical index, validate, hash and keep the last verified release.

### 5.1 Timetable (the primary source)

- Canonical index: **https://appsc.gndec.ac.in/time_tables**
- Academic index used for syllabus discovery: **https://appsc.gndec.ac.in/node/27**
- GNDEC academics portal: **https://academics.gndec.ac.in/**
- Programme catalogue: **https://academics.gndec.ac.in/programs/**

The index publishes six FET HTML views. The app needs all six:

| ID | View | What it powers |
|---|---|---|
| `groups` | Section-wise timetable | Personal section timetable, Today, Compare |
| `subgroups` | Subsection-wise timetable | Parallel practicals, subgroup selection |
| `teachers` | Faculty timetable | Teacher week grid and free periods |
| `rooms` | Room timetable | Free-room finder, room status |
| `subjects` | Subject-wise timetable | Subject catalogues and cross-section queries |
| `years` | Programme/year timetable | Programme-level views |

Example verified bootstrap URLs (do **not** hard-code; use as fallback seeds only):

- `https://appsc.gndec.ac.in/sites/default/files/2026-08/31_08_2026%20FINAL_FILE_groups_days_horizontal.html`
- `.../31_08_2026%20FINAL_FILE_teachers_days_horizontal.html`
- `.../31_08_2026%20FINAL_FILE_rooms_days_horizontal.html`
- `.../31_08_2026%20FINAL_FILE_subjects_days_horizontal.html`
- `.../31_08_2026%20FINAL_FILE_years_days_horizontal.html`
- `.../31_08_2026%20FINAL_FILE_subgroups_days_horizontal.html`

A previous verified release is retained for recovery, e.g. `09_08_2026%20FINAL_FILE%20R4_*`. The UI release label must come from runtime metadata, not from the bundle.

**Validation requirements for a timetable candidate:**

- Host is `appsc.gndec.ac.in`.
- HTTPS.
- 200 response, reasonable size, HTML.
- Contains FET markers (e.g. `FET`, a generator/footer string), weekday headers and a timetable grid.
- Contains the expected view's rows/cells.
- Parse succeeds and produces a non-empty schedule.
- Content hash is computed. A changed hash means a revised release even if the URL and displayed date are unchanged.
- A failed candidate never overwrites the active registry.

### 5.2 Student rosters / profiles

Official **Permanent Sections** PDFs (2026 cohort), one per branch:

- CE: `https://appsc.gndec.ac.in/sites/default/files/2026-08/CE%20Permanent%20Sections%202026_0.pdf`
- CS: `.../CS%20Permanent%20Sections%202026_0.pdf`
- EC: `.../EC%20Permanent%20Sections%202026_1.pdf`
- EE: `.../EE%20Permanent%20Sections%202026_0.pdf`
- IT: `.../IT%20Permanent%20Sections%202026_0.pdf`
- ME: `.../ME%20Permanent%20Sections%202026_0.pdf`
- RAI: `.../RAI%20Permanent%20Sections%202026_1.pdf`

2025 cohort second-semester rosters:

- `.../2026-02/CE%20Sections%20sem-2%202025.pdf`
- `.../2026-02/CS%20Sections%20sem-2%202025.pdf`
- `.../2026-02/EC%20Sections%20sem-2%202025.pdf`
- `.../2026-02/EE%20Sections%20sem-2%202025.pdf`
- `.../2026-02/IT%20Sections%20sem-2%202025.pdf`
- `.../2026-02/ME%20Sections%20sem-2%202025.pdf`
- `.../2026-02/RAI%20Sections%20sem-2%202025.pdf`

Archived temporary-section PDFs from 2026-08 retain earlier identifiers (e.g. `.../2026-08/<BRANCH>%20Branch%20Temporary%20Sections%202026_0.pdf`). Use only when a stable identifier genuinely needs history. Older cohorts without a public roster must not be invented.

**PDF columns to parse:** `S.No.`, `CRN`, student name, branch, section, subsection, mentoring group, mentor, mentor phone, mentor venue. **Do not retain parent names.** Parse by column, not by naive text splitting.

**Profile matching rules:** match by exact CRN or registration number first; allow name search with ambiguity handling; never auto-apply an ambiguous match; reconcile later roster revisions by stable CRN/registration, not by name or serial alone; retain old serials locally as history.

### 5.3 Faculty directory

- Directory root: **https://gndec.ac.in/faculty/**
- Department filter examples: `https://gndec.ac.in/faculty/?deptt=14` (Civil), `15` (CSE), `16` (EE), `17` (ECE), `21` (IT), `30` (ME)
- Individual profile: `https://gndec.ac.in/faculty/?id=<id>`

Public fields to parse: name, designation, department, email, qualifications, experience, journal publications, conference publications, memberships, research interests, photo URL, profile URL, Vidwan URL. Preserve "N/A"/"Nil" as missing, never as invented text. Cache photos and profiles with a long TTL; validate content type and size.

### 5.4 Notices

- ERP notice board: **https://erp.gndec.ac.in/noticeboard**
- Alternate ERP notice path: **https://erp.gndec.ac.in/notice**
- ERP home: **https://erp.gndec.ac.in/**
- GNDEC main site: **https://gndec.ac.in/**
- GNDEC news/notice nodes: `https://gndec.ac.in/?q=node/23`, `https://gndec.ac.in/?q=node/6`, `https://gndec.ac.in/?q=node/58`
- Admission: **https://admission.gndec.ac.in/admission/**

Notice fields: id/slug, title, official URL, author, published date, category, source page, attachments. Never rewrite a notice. Always link the original.

### 5.5 Academic calendar and holidays

- Academic calendar index: **https://www.gndec.ac.in/?q=node/23**
- Verified calendar PDF seed: `https://www.gndec.ac.in/sites/default/files/acjul-dec26.pdf`
- Holiday list: **https://gndec.ac.in/?q=holidays**
- Information brochure: `https://gndec.ac.in/sites/default/files/infobroch.pdf`

Parse academic periods (semester start, preparatory leave, exams start) and holiday rows (date, name, type). Keep the official PDF link. Never infer a holiday.

### 5.6 Exam datesheets

- GNDEC Academics datesheet page: **https://academics.gndec.ac.in/datesheet/**
- The page publishes provisional End Semester Examination datesheets, typically with programme/semester selectors and session windows.
- Verified timing note from the current page: **Morning 9:00 AM–12:00 Noon; Evening 1:00 PM–4:00 PM** for theory examinations.
- Current provisional datesheet JSON seed (repository snapshot): `next/data/ese-provisional-dec-2026.json`, titled “Provisional Datesheet for End Semester Examination Dec, 2026”.
- Do not infer dates, papers or sessions. If a programme/semester row is missing, show missing.

Each datesheet entry should carry: date, session code/name, start/end minutes, raw session string, semester, subject, subject code, paper ID, mCode, scheme code, programme code/label, study mode, source URL and provenance note.

### 5.7 PTU / IKGPTU holiday references

- PTU holidays page: **https://ptu.ac.in/holidays/**
- PTU main: **https://ptu.ac.in/**
- PTU notice board: **https://ptu.ac.in/noticeboard-main/**
- 2027 gazetted/restricted holiday PDF seed: `https://ptu.ac.in/wp-content/uploads/2026/10/2490-2494-Gazetted-and-Restricted-Holiday-Year-2027.pdf`

Label these clearly as **PTU/Punjab references**, not GNDEC working days. If a PDF changes, hide the transcription and link the official PDF until re-verified.

### 5.8 Syllabus and question banks

Canonical first-year syllabus source: **https://appsc.gndec.ac.in/sites/default/files/2026-03/ss%20and%20Syllabus%20sem1%2C2%20Dec%202025%20unsigned.pdf** (Study Scheme & Syllabus, B.Tech first year 2024, semesters 1–2).

Department sites (homepage / academics page / example syllabus or question-bank page):

| Department | Homepage | Academics / syllabus page | Example document |
|---|---|---|---|
| Applied Sciences / first year | https://appsc.gndec.ac.in/ | https://appsc.gndec.ac.in/node/27 | first-year scheme PDF above |
| Civil Engineering | https://ce.gndec.ac.in/ | https://ce.gndec.ac.in/?q=node/2 | `https://ce.gndec.ac.in/sites/default/files/3_4_5_6_syllabus_draft_8_3_26_Print_website%206th%20sem.pdf` |
| Computer Science & Engg. | https://cse.gndec.ac.in/ | https://cse.gndec.ac.in/?q=node/2 | `https://cse.gndec.ac.in/sites/default/files/Syllabus_2024.pdf` |
| Electronics & Comm. Engg. | https://ece.gndec.ac.in/ | https://ece.gndec.ac.in/?q=node/2 | `https://ece.gndec.ac.in/sites/default/files/Final%203rd%20sem%20syllabus.pdf` |
| Electrical Engineering | https://ee.gndec.ac.in/ | https://ee.gndec.ac.in/?q=node/2 | `https://ee.gndec.ac.in/sites/default/files/Signed%20Scheme%20and%20Syllabus%203rdand%204th%20sem%202024%20scheme%20%281%29.pdf` |
| Information Technology | https://it.gndec.ac.in/ | https://it.gndec.ac.in/?q=node/2 | `https://it.gndec.ac.in/sites/default/files/B.Tech_.%20Syllabus%20of%205th%20Semester%20%28Batch%202024%20Onwards%29.pdf` |
| Mechanical Engineering | https://me.gndec.ac.in/ | https://me.gndec.ac.in/?q=node/2 | `https://me.gndec.ac.in/sites/default/files/B.%20Tech.%20ME%20Syllabus%202024%20R1.pdf` |
| School of Architecture | https://architecture.gndec.ac.in/website1/ | https://architecture.gndec.ac.in/website1/node/4 | `https://ptu.ac.in/wp-content/uploads/2022/03/Syllabus-of-B.Arch_.-1st-2nd-Sem.-Batch-2021-onwards.pdf` |
| Business Administration | https://mba.gndec.ac.in/ | https://mba.gndec.ac.in/?q=node/2 | `https://mba.gndec.ac.in/sites/default/files/BBA%20syllabus%20.pdf` |
| Computer Applications | https://mca.gndec.ac.in/ | https://mca.gndec.ac.in/?q=node/2 | `https://mca.gndec.ac.in/sites/default/files/MCA%202022.pdf` |
| CA / BCA | https://ca.gndec.ac.in/ | — | `https://ca.gndec.ac.in/sites/default/files/BCA_2025Sylsch.pdf` |

Question banks: department pages, e.g. **https://it.gndec.ac.in/?q=sqb** (81 found, 75 retained in the snapshot). Only index official `*.gndec.ac.in` PDFs, link them, and never host or rewrite the paper.

**Syllabus parsing rules:**

- Parse current scheme only. Never use an older scheme to fill a missing semester.
- First-year semesters 1–2 use the common Applied Sciences scheme.
- Course fields: title, code, credits, L/T/P, CA/internal marks, ESE/external marks, total, course type, theory/practical, ESE duration, minimum numerical marks, prerequisites, additional material, assessment note, semesters, groups, source.
- The published document may not include an MSE-1/MSE-2 split. Do not infer one.
- Index the extracted text for search, but always link the authoritative PDF.

### 5.9 General GNDEC links

- Main: **https://gndec.ac.in/**
- Courses: `https://gndec.ac.in/?q=courses`
- Faculty: **https://gndec.ac.in/faculty/**
- Admission: **https://admission.gndec.ac.in/admission/**
- Placements/training and other official pages: discover from the main site; do not invent.

### 5.10 Source policy

- Discover from the canonical index; don't trust filenames.
- Validate every candidate before publishing.
- Hash content; compare hashes to detect revised files.
- Keep the previous verified release for fallback.
- Show a runtime release label in the UI.
- Never let a failed refresh replace good data.
- Attribute and deep-link every official document.
- Cache politely; use conditional requests where possible; back off on errors.
- Do not crawl aggressively or bypass access controls.

---

## 6. Data contracts

These are reference shapes from the existing verified implementation. You may refine them, but preserve the semantics. Validate every response at the client boundary.

### 6.1 Timetable entry

```json
{
  "day": "Monday",
  "start": 510,
  "end": 570,
  "group": "CEA",
  "subgroup": "CEA1",
  "subject": "Physics",
  "teacher": "Dr. Example",
  "room": "S-101",
  "type": "Lecture"
}
```

Rules:
- `start`/`end` are minutes from midnight (e.g. 510 = 08:30).
- A cell may contain co-teachers separated by commas; split only when the following text looks like another titled name.
- A cell may have no teacher/room; keep placeholders explicit (`Teacher not listed`, `Room not listed`) and never infer.
- Parallel practicals: one section can split into subgroups; both subgroup rows and whole-section rows may exist.
- Class type may be Lecture / Lab / Tutorial / Activity; keep the published value.

### 6.2 Source registry (`GET /api/sources`)

```json
{
  "version": "01-09-2026 (verified release label)",
  "mode": "live | fallback",
  "checkedAt": "2026-12-01T00:00:00.000Z",
  "updatedAt": "2026-12-01T00:00:00.000Z",
  "sources": [
    {
      "id": "groups",
      "label": "Section-wise timetable",
      "url": "https://appsc.gndec.ac.in/...",
      "verified": true,
      "contentHash": "sha256…",
      "sourceGenerator": "FET 7.6.4",
      "sourceFooter": "..."
    }
  ],
  "studentSectionSources": [
    { "branch": "CE", "url": "https://...", "verified": true, "contentHash": "..." }
  ],
  "studentBatchSources": {
    "2026": [{ "batch": "2026", "branch": "CE", "url": "...", "verified": true, "contentHash": "..." }]
  },
  "studentBatches": ["2026", "2025"],
  "studentHistorySources": [
    { "branch": "CE", "id": "temporary-sections-2026-08-11", "version": "11-08-2026", "url": "...", "verified": true, "contentHash": "..." }
  ],
  "syllabusSource": { "label": "...", "url": "...", "verified": true },
  "academicCalendarSource": { "label": "...", "url": "...", "verified": true, "contentHash": "..." },
  "datesheet": { },
  "campus": { },
  "extraLinks": [],
  "cacheSeconds": 21600
}
```

### 6.3 Student roster record

```json
{
  "serialNo": "1",
  "currentSerialNo": "1",
  "newSerialNo": "",
  "oldSerialNos": [],
  "crn": "2614001",
  "name": "Abhiraj Sharma",
  "registrationNo": "26012961",
  "branch": "CE",
  "section": "CEA",
  "subsection": "CEA1",
  "mentor": "Dr. Yuvraj Singh",
  "mentorPhone": "9815830889",
  "academicGroup": "CEAM1",
  "mentorVenue": "Geotech Lab",
  "venue": "Geotech Lab",
  "rosterVersion": "",
  "rosterRevision": "",
  "rosterSchemaVersion": 4
}
```

Never store or display parent names. Student search is read-only; applying a profile is an explicit user action.

### 6.4 Faculty record

```json
{
  "name": "DR. HARPREET KAUR GREWAL",
  "designation": "Professor and Head",
  "email": "hkgrewal@gndec.ac.in",
  "department": "Applied Science",
  "departmentId": "1",
  "profileId": "71",
  "profileUrl": "https://gndec.ac.in/faculty/?id=71",
  "vidwanUrl": "https://vidwan.inflibnet.ac.in/profile/…",
  "photoUrl": "https://gndec.ac.in/images/…",
  "experience": "25 Years",
  "qualifications": "…",
  "journalPublications": "8",
  "conferencePublications": "Nil",
  "memberships": "…",
  "researchInterests": "…",
  "profileCheckedAt": "2026-11-29T01:35:53.640Z"
}
```

### 6.5 Notice record (campus)

```json
{
  "id": "open-elective-ii-choice-notice-with-syllabus-for-session-jan-june-2027",
  "title": "Open elective-II choice notice with Syllabus for session Jan-June 2027",
  "url": "https://erp.gndec.ac.in/noticeboard/…",
  "author": "administrator",
  "publishedAt": "2026-12-04",
  "category": "Notice",
  "source": "https://erp.gndec.ac.in/noticeboard"
}
```

Admin-published notices add: body, attachments, pinned, pinnedUntil, privacyNote, published.

### 6.6 Syllabus source and course

```json
{
  "id": "ce-b-tech-batch-2024-onwards",
  "label": "B.Tech (Batch 2024 & Onwards)",
  "url": "https://ce.gndec.ac.in/sites/default/files/…pdf",
  "department": "Civil Engineering",
  "departmentId": "ce",
  "sourcePage": "https://ce.gndec.ac.in/?q=node/2",
  "external": false
}
```

Course catalogue:

```json
{
  "department": "Applied Science",
  "program": "B.Tech First Year",
  "semester": "1",
  "code": "BSC101",
  "title": "Physics",
  "credits": 5,
  "lectureHours": 3,
  "tutorialHours": 1,
  "practicalHours": 2,
  "internalMarks": 90,
  "externalMarks": 60,
  "totalMarks": 150,
  "caMarks": 90,
  "eseMarks": 60,
  "courseType": "Core",
  "theoryPractical": "Theory + Practical",
  "eseDurationHours": 3,
  "minNumericalPercent": 30,
  "prerequisites": "NIL",
  "additionalMaterial": "Scientific Calculator",
  "assessmentNote": "",
  "semesters": [1, 2],
  "groups": ["Physics"],
  "sourceUrl": "https://…pdf"
}
```

### 6.7 Exam datesheet entry

```json
{
  "date": "2026-12-07",
  "sessionCode": "E",
  "session": "Evening",
  "sessionStart": 780,
  "sessionEnd": 960,
  "sessionRaw": "1:00 PM to 4:00 PM (Evening)",
  "semester": 1,
  "semesterNumber": 1,
  "subject": "English",
  "subjectCode": "HSMC-101",
  "paperId": "15938",
  "mCode": "15938",
  "schemeCode": "2018 Onwards",
  "programmeCode": "CE",
  "programmeLabel": "B.Tech.(Civil Engineering)",
  "studyMode": "Full Time"
}
```

### 6.8 Seating plan and seat lookup

Published plan:

```json
{
  "id": "plan-id",
  "revision": 3,
  "publishedAt": "…",
  "title": "…",
  "examDate": "2026-12-07",
  "session": "Evening",
  "sourceUrl": "https://…pdf",
  "seats": [
    { "crn": "2614001", "eventId": "event-id", "room": "S-101", "row": "R2", "seatNo": "14" }
  ]
}
```

Lookup is an exact CRN + exam/plan ID POST, same-origin, rate-limited, and returns only that student's seat. Never expose the full seating table publicly.

### 6.9 Settings flag

```json
{
  "id": "timetable.view",
  "category": "timetable",
  "title": "Default timetable view",
  "description": "…",
  "type": "select",
  "values": [
    { "value": "day", "label": "Day" },
    { "value": "week", "label": "Week" },
    { "value": "agenda", "label": "Agenda" }
  ],
  "default": "day",
  "keywords": "…",
  "requiresRestart": false,
  "risk": "low"
}
```

Resolve precedence: **URL parameter → admin override → device setting → registry default**. Validate on read. Never send settings to a server.

---

## 7. API surface

Public, read-only (with cache semantics):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | App/legacy/engine health |
| GET | `/api/version` | App version, engine version, content store state |
| GET | `/api/sources` | Verified source registry, release label, hashes |
| GET | `/api/timetable?source=groups\|teachers\|rooms\|subjects\|years\|subgroups` | Verified FET HTML |
| GET | `/api/section-list?branch=CE&batch=2026&history=<id>` | Verified roster PDF |
| GET | `/api/syllabus` | First-year syllabus PDF |
| GET | `/api/faculty` | Faculty directory index |
| GET | `/api/faculty/profile?id=<id>` | Public faculty profile |
| GET | `/api/faculty/photo?id=<id>` | Cached faculty photo |
| GET | `/api/official-notices` | Live official notice feed |
| GET | `/api/ptu-holidays` | PTU holiday source metadata |
| GET | `/api/content` | Admin-published public content |
| GET | `/api/content/file/:id` | Admin-uploaded public file |
| GET | `/api/seatings` | Published seating plan metadata |
| POST | `/api/seatings/lookup` | Exact CRN seat lookup for a plan/exam |

Optional external AI (server-side only):

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/chat` | Bounded, redacted study-help proxy; rate-limited; never the only answer path |

Admin (auth required):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/session` | Token/role check |
| GET | `/api/admin/content` | Full draft/published content |
| POST | `/api/admin/content` | Create/update/delete/restore a collection item |
| POST | `/api/admin/upload` | Validated image/PDF/text upload (≤ 1.5 MB) |
| GET/POST/DELETE | `/api/admin/editors` | Owner-only editor management |
| GET | `/api/admin/audit` | Recent audit entries |
| GET/POST | `/api/admin/seatings` | List/save/delete seating plans |
| POST | `/api/admin/ai/unlock` | Optional owner-mode enrollment (server-verified) |

Rules:
- Public routes are GET-only except seat lookup and chat.
- Mutations are same-origin, require auth, validate content type/size, and write an audit entry.
- Proxy only allowlisted upstream paths; reject traversal and encoded traversal; never forward cookies or hop-by-hop headers.
- Return 304 untouched; use explicit cache headers.
- Use consistent error JSON (`{ error, code?, detail? }`) without leaking internals.

---

## 8. Complete UI/UX inventory to rebuild

Recreate all of this in the new design. You may reorganise, merge or progressively disclose it, but do not silently drop a capability. If you remove or relocate something, document why.

### 8.1 Global shell

**Desktop/tablet**
- Persistent left sidebar: brand, primary nav, footer card(s) for install/legacy build/version.
- Top bar: menu (mobile), eyebrow + page title, live India date/time, install, command/search (Ctrl/Cmd+K), avatar/profile.
- Main content region with skip link and focus management.

**Mobile**
- Top bar condensed.
- Off-canvas sidebar drawer with scrim.
- Bottom navigation with a user-configurable subset of destinations.
- Safe-area padding; thumb-reach primary actions.

**Routes:** Today, Timetable, Rooms, Teachers, Ask, Notices, Papers, Syllabus, Calendar, Directory, Compare, Settings, Admin (admin route not in student nav).

**Global overlays**
- Command palette: pages, settings, actions; arrow keys, Enter, Esc; recent/empty states.
- Toasts (success/error/info).
- Update banner: reload/dismiss.
- Offline banner.
- Boot skeleton.
- Noscript fallback.

### 8.2 Today

- Greeting hero with name when known.
- Current class / next class / no class / loading / exam-day variants.
- Selection label, time window, subject, room, teacher.
- Holiday/working-day banner.
- Admin announcement stack.
- Stat grid: classes today, free rooms now, next exam.
- Day progress.
- Timeline: classes + free bell periods; current highlight; after-5 PM look-ahead.
- Free rooms card (up to 6) with zone and free-until.
- Next exam card with source/seating.
- Latest notices (up to 4) with category, New/Pinned, date, summary, attachments.
- Exam-day mode replaces the timetable with today's papers/datesheet.

### 8.3 Timetable

- Branch selector.
- Section/subsection selector (whole section vs subgroup).
- Day / Week / Agenda switcher.
- Day tabs with class counts; today marked; optional weekends.
- Day view: class cards, current highlight, breaks, free bell chips, empty state.
- Week view: contained horizontal grid, sticky time column, subject + room cells, breaks.
- Agenda view: all days with cards.
- Loading, not-loaded, refresh, error states.

### 8.4 Rooms

- Day, start time, duration selector (30/60/90/120), "use current time".
- Live-update note.
- Zone chips.
- Count summary.
- Free rooms grouped by block with free-until and optional next class.
- Next free slot card or honest "none later".
- Optional hourly heatmap.
- Empty/error/loading states.
- Wording: "free only when no published class overlaps the full chosen window".

### 8.5 Teachers

- Stats: total, with classes, directory-only.
- Search and filters (all/with classes/directory-only/department).
- Teacher cards with avatar/initials, name, designation, department, class count, email, details.
- Selected profile with derived status, counts, rooms, mentoring venues.
- Week grid and day/free-slot views.
- Faculty profile dialog with public details and source.
- "No class listed" caveat.
- Show more.

### 8.6 Ask Compass

- Chat shell, clear chat, admin-only engine state.
- Welcome message and capability list.
- Quick-question chips.
- Message bubbles, timestamps, engine/source badges, copy answer, follow-up chips.
- Composer: auto-grow textarea, Enter send, Shift+Enter newline, optional voice input, send.
- Local history.
- Deterministic answers; explicit fallback; optional AI only for open-ended study help.
- Streaming optional; loading/typing state; error state.

### 8.7 Notices

- Stats, announcements, next-holiday teaser.
- Search + category chips with counts.
- Notice cards with source badge, New/Pinned, date, title/link, body, attachments, privacy note.
- Empty/loading/error with official board link.

### 8.8 Papers

- Search + department filter.
- Department-grouped official PDF cards.
- Loading/error/empty.
- Source/provenance note.

### 8.9 Syllabus

- Provisional ESE notice.
- Branch/programme selector with frequently used group.
- Semester selector with published/not-published status.
- Search.
- Course catalogue with credits/marks/units/source.
- First-year common scheme tables.
- Other-semester suggestions.
- Loading/unpublished/error/no-match.

### 8.10 Calendar

- Upcoming off days.
- Personalised exam datesheet (MSE-II/ESE separated, others collapsed).
- Provisional ESE panel (programme, semester, search).
- Exam centre card.
- Published/admin-transcribed datesheets.
- Academic periods.
- Holidays by month with type and override badge.
- PTU references with collapsible lists and change alerts.

### 8.11 Directory

- Faculty / Students / Mentoring / Syllabus tabs with counts.
- Per-tab search and rules.
- Faculty cards + full profile dialog.
- Student table (name/CRN, section, branch, mentor, use) max 50.
- Mentoring table.
- Syllabus PDF page search with excerpts.
- Loading/error/empty/type-more states.

### 8.12 Compare

- Section A/B + day + swap.
- Two class columns with open links.
- Both-free windows (≥ 20 min, 08:00–17:00).
- Shared subjects and teachers.
- Empty/same-section states.

### 8.13 Settings

- Overview: profile card, everyday preferences, more settings, versions/backups, storage, danger zone.
- Profile lookup: name/CRN/registration/serial, suggestions, recent, verified badge, manual fields, mentor fields, save/apply.
- 12 categories: Experience & rollback, Appearance, Navigation, Today, Timetable, Rooms, Ask Compass, Data & offline, Notifications, Privacy, Accessibility, Advanced & Labs.
- ~104 typed flags: boolean, select, range, ordered list, action; dependencies; restart/experimental/risk badges; per-section reset; search.
- 6 presets: Balanced, Battery saver, Data saver, Accessibility, Exam week, Developer.
- Theme: Dark / OLED / Light; palettes; 12 accents; density; font scale.
- Navigation order editors.
- Storage: persist, clear cache, download offline.
- Version/backup: current/previous/classic builds, check updates, export/import, snapshots restore/delete, technical details.
- Labs: flag inspector, danger zone.
- Admin gating for Data/Privacy/Labs and publishing.

### 8.14 Admin

- Token sign-in.
- KPI cards.
- Tabs: notices, datesheets, holidays, papers, syllabus, announcements, links, seating, editors, audit.
- Typed forms with validation.
- List with edit/delete/pin/toggle/undo.
- File upload.
- Seating upload/review/publish/delete/corrections.
- Audit/editors.
- Immediate public effect messaging.

### 8.15 Cross-cutting patterns

Cards, stat cards, chips, badges, segmented controls, tabs, search bars, selects, tables, timeline, week grid, dialogs, command palette, toasts, banners, announcements, alerts, empty states, error states, skeletons, pagination, avatars/initials, source tags, copy answer, install/update, print.

---

## 9. Design requirements

### 9.1 Direction

Propose one primary visual direction plus two alternates with rationale. Requirements:

- Distinctive but serious; a trustworthy campus utility, not generic SaaS.
- Dark-first is welcome, but Dark, OLED, Light and high-contrast must all be first-class.
- Strong type hierarchy, restrained colour, meaningful accent use.
- Data-dense but breathable; not every card has equal weight.
- Purposeful motion only; respect reduced motion.
- Consistent iconography (16–24 px strokes); no emoji-only status.
- Faculty photos only; no decorative stock imagery.
- No fake charts, invented metrics or gamification.

Avoid: identical card grids, chat-first hiding the timetable, oversized hero art, tiny low-contrast metadata, glass everywhere, colour-only status, desktop stacks on mobile.

### 9.2 Design system deliverables

- **Tokens:** colour, typography, spacing, radius, border, elevation, motion, layout, z-index, icon sizes. Document AA/AAA contrast pairs.
- **Components:** shell, nav, headers, buttons, inputs, chips, badges, avatars, cards, tables, tabs, timeline, week grid, dialogs, palette, toasts, banners, chat, empty/error/skeleton, settings rows, presets, admin forms, upload, audit.
- **States for every component:** default, hover, focus-visible, active, disabled, loading, error, selected, read-only, offline/stale.
- **Screen specs:** all 13 routes + shell, at 320–430 / 768 / 1024 / 1440+.
- **State matrix:** surfaces × first-visit, loading, loaded, stale, offline, failed, empty, filtered-empty, permission-denied, partial.
- **Motion spec** with reduced-motion variants.
- **Accessibility annotations:** landmarks, headings, focus order, live regions, announcements, keyboard map.
- **Handoff:** token CSS, component API notes, migration order, QA checklist.

### 9.3 Accessibility acceptance

- WCAG 2.2 AA minimum; AAA for core text where practical.
- Keyboard-complete; visible focus; focus trap/restore.
- Real semantics; tabs/switches/dialogs labelled correctly.
- 44 × 44 px targets.
- Reflow at 320 px and 200% zoom.
- Works in forced-colours and reduced-motion.
- Status conveyed by text/icon as well as colour.
- Screen-reader descriptions for charts/status changes.
- Print styles for timetable/datesheet views.

### 9.4 Performance acceptance

- Mobile-first, slow-network-first.
- No layout shift when data arrives; reserve space.
- System fonts or one self-hosted variable font; no blocking third-party requests.
- Skeleton immediately; progressive loading for large datasets.
- Keep the initial JS/CSS payload lean; code-split routes.
- Avoid heavy animation and huge images.
- Set budgets (e.g. LCP < 2.5 s on a mid-range phone over 4G for the Today route) and measure.

---

## 10. The Ask Compass engine

### 10.1 Requirements

- Runs locally in the browser with no model, no embeddings and no external inference for core answers.
- Understands English, Hinglish, Hindi-in-Latin, Punjabi-in-Latin, shortforms, subject codes, common typos.
- Uses fixed transliteration/synonym tables and bounded fuzzy matching (e.g. Levenshtein/Dice with caps).
- Answers timetable, next/current class, day schedule, room, teacher, subject, profile, free rooms, free periods, exams, syllabus, calendar, branch/programme and comparison questions.
- Supports bounded follow-ups ("unit 2", "what about tomorrow?", "and after that?").
- Uses the active device profile and timetable selection; no default student.
- Keeps a bounded conversation memory; clear chat works.
- Returns a structured answer contract: text/HTML, intent, confidence, engine, source, and optional actions/follow-ups.
- Falls back to a simpler deterministic engine on uncertainty, malformed input, oversized input, unsafe output, failed Brain result or missing data.
- Never reveals chain-of-thought, internal routing, model limitations or whether an external model was used.
- Optional external AI is explicitly opt-in, receives redacted text and no student identifiers, and is never the only source of an answer.

### 10.2 Suggested modules

`language` (normalise + transliterate + fuzzy match), `datetime` (India time, college day, holidays), `fet-parser`, `timetable` (query/comparison/planning), `free-rooms`, `people` (faculty/student matching), `syllabus`, `exams`, `calendar`, `answer` (planner/contract), `brain-bridge` (optional verified legacy engines), `storage`, `ics`, `reminders`.

### 10.3 Answer quality rules

- Personalised answers name the active section/subsection when relevant.
- Times are concrete ("starts at 10:30", "in 20 minutes", "free until 12:00").
- Distinguish: no class listed ≠ free; free room ≠ empty room; no published exam ≠ no exam.
- If a date is only a recurring weekly pattern, say so.
- If a historical date is outside the release, say so.
- If a source is stale/offline, say so.
- If profile lookup is ambiguous, ask the user to disambiguate; never pick silently.

---

## 11. Settings system

Rebuild the settings system as a typed registry:

- 12 categories, ~100+ flags, 6 presets.
- Stable dotted IDs.
- Types: boolean, select, range, order, action.
- Defaults, dependencies, risk levels, restart/experimental badges, search keywords.
- Precedence: URL → admin override → device → default.
- Device-only persistence; validated on read; migration from any previous schema if needed.
- Presets apply a documented subset and are reversible.
- Reset per setting/section and reset all.
- Labs are off by default and individually reversible.
- Admin-only categories hidden until server-verified owner mode; publishing still requires a separate token.

Suggested categories and representative flags:

- **Experience & rollback:** new/classic/legacy build switch, previous build.
- **Appearance:** theme (dark/oled/light), palette, accent, background, density, font scale, glass, motion, high contrast, timetable colours.
- **Navigation:** landing route, side order, bottom order, bottom count.
- **Today:** hero variant (full/minimal/timeline), free rooms card, notices card, exam countdown, holiday banner, progress.
- **Timetable:** default view, clock format, highlight now, show empty slots, show weekends, swapped axes, compact.
- **Rooms:** default duration, include labs, include lecture halls, show free-until, show next class, heatmap.
- **Ask Compass:** engine auto/local, language, suggestions, streaming, auto-scroll, confidence/why (admin).
- **Data & offline:** auto update, prefetch, background sync, offline pack, data saver.
- **Notifications:** class reminder, exam reminder, notice digest, sound, quiet hours.
- **Privacy:** local-only mode, diagnostics, clear conversation memory.
- **Accessibility:** large text, strong focus, screen-reader hints, reduce motion, high contrast.
- **Advanced & Labs:** flag inspector, danger zone, experimental features.

---

## 12. Offline / PWA requirements

- Installable manifest: name, short name, icons (192/512/maskable), theme/background colours, standalone display, shortcuts (Today/Timetable/Ask).
- Service worker strategies:
  - **Shell:** cache-first with background refresh for HTML/CSS/JS/icons/manifest.
  - **Data:** network-first with cached fallback for `/api/*`.
  - **Navigation:** network-first, then cached route/shell; never a fake offline error page.
- Versioned caches; delete old app caches on activate; update banner calls skip-waiting.
- Offline indicator and "cached copy" labels.
- First launch needs network; after that, cached shell and data work offline.
- Snapshots: save the last verified timetable locally; allow restore/delete.
- Persist storage where supported.
- Do not promise offline for uncached official documents, photos, live seatings or external AI.

---

## 13. Privacy, security and compliance

### 13.1 Privacy

- Device profile, settings, chat, snapshots and search history stay local.
- No full roster or profile server-side; no parent names.
- Student search runs on-device; server receives only an exact CRN for seat lookup.
- External AI receives no names, CRNs, registration numbers, serials, mentor details or timetable facts.
- Admin content is public by design; drafts are not public.
- Provide export/import and delete-everything.
- Document data flows in the UI and README.

### 13.2 Security

- HTTPS/HSTS; CSP; `X-Content-Type-Options: nosniff`; `Referrer-Policy`; `frame-ancestors`; `Permissions-Policy`.
- Strict upstream allowlist; reject path traversal and encoded traversal; no arbitrary proxy; no cookie forwarding.
- Validate content type, size, URL scheme (https only) and schema.
- Admin tokens hashed; constant-time compare; session in tab storage only; rate limiting; audit every mutation.
- Same-origin checks on mutations; CSRF-resistant design.
- No secrets in client bundles, logs or error messages.
- File upload: allowed MIME types, size cap, content sniffing, no executable content, served with safe headers.
- AI: server-side key, per-device+IP hashed limit (e.g. 8/day), payload cap, redaction, no prompt injection from data.

### 13.3 Legal/ethical

- State clearly that the app is independent and not official.
- Do not use GNDEC trademarks/logos without permission.
- Link to official documents; do not rehost copyrighted PDFs.
- Respect robots/terms; cache and rate-limit fetches.
- Minimize student data; do not enable broad roster extraction.
- Provide a takedown/contact path in the README or site footer.

---

## 14. SEO and static generation

- Per-route title, description, canonical, Open Graph, Twitter card and JSON-LD.
- Shared metadata source used by the app, server and static generator (single source of truth).
- Pre-render:
  - `/college/section/<slug>/`
  - `/college/subject/<slug>/`
  - `/college/teacher/<slug>/`
  - `/college/room/<slug>/`
  - `/college/exam-datesheet/`
- Generate `sitemap.xml`, `robots.txt`, OG image.
- Regenerate from the verified release; remove stale pages so the site cannot advertise a section/teacher that no longer exists.
- Refuse to publish a source containing replacement characters or truncated content.
- Canonical origin configurable by environment.
- Static pages must show the same facts a logged-in user sees, and link to the interactive route.

---

## 15. Testing and quality gates

### 15.1 Required test coverage

- **Unit:** timetable parsing (all six views), subgroup/parallel practicals, teacher splitting, room windows, date/time math, holiday overrides, profile matching, serial history, syllabus indexing, exam matching, settings validation.
- **Contract:** API shapes, source registry, 304 handling, proxy allowlist, error JSON, cache headers.
- **Integration:** Worker routes, admin auth, content store, upload validation, seating lookup.
- **Ask engine:** multilingual inputs, follow-ups, ambiguity, fallback, unsafe/oversized input, privacy redaction.
- **UI:** route rendering, filters, empty/error/loading, keyboard flows, dialog focus, command palette.
- **E2E:** Today → Timetable → Ask; profile lookup and apply; offline; install; admin publish and undo.
- **Accessibility:** axe scans on every route, keyboard-only flows, reduced-motion, forced-colours, 200% zoom.
- **Performance:** Lighthouse/WebPageTest budgets on mobile.
- **Security:** header checks, proxy traversal attempts, upload rejection, rate limits.
- **Data integrity:** every rendered fact traces to a source; no fallback to guessed data.

### 15.2 CI

- Typecheck, lint, unit tests, build, SEO generation, Worker dry-run, e2e, a11y.
- Scheduled source verification and live smoke tests.
- Open an issue or alert on failure.
- Never deploy with failing tests.

---

## 16. Acceptance criteria

The rebuild is acceptable only if:

1. Every capability in Section 8 has a designed, working home.
2. A new visitor can set a section/subsection or find a roster profile in under two minutes.
3. Today answers the five-second promise above the fold on 360 × 640.
4. No page scrolls horizontally at 320 px; tables/grids contain their own scroll.
5. All interactive targets ≥ 44 × 44 px.
6. Every status is conveyed by text/icon as well as colour.
7. Every data surface has loading, empty, error, offline and stale treatments.
8. Every personalized surface names the active section/subsection.
9. Every factual surface exposes provenance and freshness at the right prominence.
10. Ask Compass answers core questions with no network and no LLM, and falls back safely.
11. The app installs and works offline for cached shell/data.
12. No secret appears in the client; no arbitrary URL proxy; admin mutations are audited.
13. The full test suite and accessibility checks pass.
14. The build deploys cleanly to the chosen platform with documented env vars.
15. The README documents setup, data sources, privacy, deployment, rollback and limitations.

---

## 17. Delivery plan

Work in phases. At the end of each, provide a demo, a changelog, test results and open risks.

**Phase 0 — Discovery and brief**
- Restate the product, users, constraints and assumptions.
- Audit the existing public app and official sources.
- Produce the design brief, tokens and component plan.
- Confirm stack and deployment target.

**Phase 1 — Foundations**
- Repo, TypeScript, lint/format, test harness, CI.
- App shell, routing, design tokens, base components.
- PWA shell and offline skeleton.
- API client, error/empty/loading primitives.

**Phase 2 — Data pipeline**
- Source discovery, validation, hashing, fallback registry.
- FET parser for all six views.
- Roster, faculty, syllabus, notices, calendar, datesheet ingestion.
- Contract tests and fixtures.

**Phase 3 — Core student loop**
- Today, Timetable, Rooms, Teachers.
- Profile lookup and device selection.
- Deterministic Ask engine for timetable/rooms/people.
- Offline snapshots.

**Phase 4 — Information library**
- Notices, Papers, Syllabus, Calendar, Directory, Compare.
- Search, filters, static SEO pages.

**Phase 5 — Power and admin**
- Settings registry and presets.
- Admin auth, content store, uploads, seating, audit, undo.
- Optional external AI path with privacy controls.

**Phase 6 — Hardening**
- Accessibility, performance, security, offline edge cases.
- Cross-browser/mobile QA.
- Documentation, deploy, rollback, monitoring.

---

## 18. What to deliver to me

1. A confirmed brief and assumptions.
2. The chosen architecture and stack, with trade-offs.
3. The design system (tokens + components + states).
4. Screen specs for every route at mobile/tablet/desktop.
5. The state matrix.
6. The data-source and API contract documentation.
7. The implementation (new repo/codebase) with tests.
8. A seed dataset or fixture strategy for local development.
9. CI/CD and deployment instructions.
10. A README covering setup, sources, privacy, security, deployment, rollback and limitations.
11. An acceptance report against Section 16.

If you must choose between a prettier mockup and a fully specified, working system, choose the working system. The output will be run, not framed.

---

## 19. Explicit “do not” list

- Do not invent timetable, teacher, room, profile, syllabus, notice or exam facts.
- Do not use an LLM, embeddings or an external API for core timetable intelligence.
- Do not send student identifiers or timetable facts to an external AI.
- Do not ship API keys, admin tokens or service credentials to the browser.
- Do not expose a general-purpose URL proxy or a full roster dump.
- Do not auto-apply an ambiguous profile.
- Do not use older syllabus schemes to fill missing current semesters.
- Do not infer an MSE-1/MSE-2 split that the PDF does not publish.
- Do not present PTU references as GNDEC working days.
- Do not claim a room is empty or a teacher is available when the data only says no class is listed.
- Do not hard-code FET filenames as the only discovery path.
- Do not overwrite verified data after a failed refresh.
- Do not add dark patterns, fake urgency, fake counts or gamification.
- Do not hide the active section/subsection on personalized screens.
- Do not require a login for public information.
- Do not break offline, keyboard, screen-reader, zoom or high-contrast use.
- Do not copy GNDEC branding or imply official affiliation.
- Do not commit `.env`, `.dev.vars`, `.wrangler/` or any secret.

---

## 20. Working assumptions (confirm or override)

- Name: GNDEC Compass; independent, not official.
- Interface language: English; input supports Hinglish/Hindi-in-Latin/Punjabi-in-Latin.
- Primary platform: mobile web + installable PWA; desktop responsive.
- Deployment: Cloudflare Workers + KV (or equivalent), HTTPS only.
- No student accounts; device-local profile/settings/history.
- Core intelligence: deterministic local engine with safe fallback.
- External AI: optional, server-side, redacted, rate-limited, never the only answer source.
- Data: public official GNDEC sources only; no private data.
- Design: new visual identity, dark/light/OLED/high-contrast, accessible, distinctive.

If any assumption is wrong, say so before building and proceed with the closest safe interpretation.

---

*End of prompt.*
