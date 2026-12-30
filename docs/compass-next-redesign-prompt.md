# GNDEC Compass Next — Full UI/UX Redesign Prompt

> Copy everything below the line into the other AI agent. It is self-contained: it explains the product, the current UI, the constraints, and exactly what to deliver.

---

## 0. Your role

You are a senior product designer and front-end design engineer. Your job is to redesign the **UI, UX, visual design and interaction design** of **GNDEC Compass Next**, a mobile-first, installable, offline-capable college companion web app for students of Guru Nanak Dev Engineering College (GNDEC), Ludhiana.

You are not writing marketing copy and you are not inventing college data. You are redesigning how verified data is presented, navigated, and acted on.

Deliver a complete, implementation-ready redesign:

1. A short design brief and principles.
2. A design-token system (themes, colour, type, spacing, radius, elevation, motion).
3. A component library with all variants and states.
4. Screen-by-screen specs for every route, at mobile / tablet / desktop widths.
5. A state matrix (loading, empty, error, offline, stale, unverified, success).
6. Accessibility and performance annotations.
7. Handoff notes that a vanilla HTML/CSS/JS implementer can follow.

Where the tool allows, produce high-fidelity mockups or a clickable prototype in addition to the written spec. Do not stop at a mood board.

---

## 1. Product summary — what this app is

**GNDEC Compass Next** is a public, per-device timetable and campus companion for GNDEC students.

It combines:

- A personal timetable and student profile.
- Read-only student and faculty lookup.
- A chat-style question box ("Ask Compass").
- Free-room finding, teacher timetables, notices, previous papers, syllabus, academic calendar, exam datesheets, section comparison and settings.
- A deterministic answer engine that runs locally in the browser.
- A Cloudflare Worker backend that discovers, validates and serves changing official college sources.
- An installable PWA with an offline shell and cached verified data.

**Critical product truth:** Compass is not a general-purpose AI chatbot and must never look like one that guesses. It answers many questions from local rules and verified college data, shows where a fact came from, and explicitly says when data is missing, stale, unpublished or unavailable. It falls back safely instead of fabricating.

**Personal** means personal to the browser on that device. There is no student login and no cross-device account. One student's selection never changes another student's app.

**The single most important UX outcome:** a student opens the app and within about five seconds knows: *which class is next, where it is, who teaches it, and what else matters today* — and trusts that answer because the app shows its source and freshness.

---

## 2. Target users and contexts

Design for these real conditions:

- **Primary:** 17–22-year-old Indian engineering students on mid-range and low-end Android phones, often on slow or intermittent mobile data, one-handed, outdoors, between classes.
- **Secondary:** the same students on laptops/desktops for timetable browsing, syllabus and exam planning.
- **Tertiary:** class representatives, CRs, faculty and a small number of admins who publish notices, datesheets, papers and seating plans.
- **Edge users:** students using screen readers, 200% zoom, high-contrast/forced-colours mode, reduced motion, or an old Android WebView.
- **Mixed language behaviour:** users type English, Hinglish, Hindi-in-Latin and Punjabi-in-Latin ("meri agli class kadon hai", "aaj ka timetable"). The interface itself is English; the question input accepts mixed language.

Design for **interruption**: a student checks the app for 10 seconds while walking. The next-class answer must survive that context.

---

## 3. Non-negotiable constraints

These are product and engineering constraints, not preferences.

### 3.1 Trust and data rules

- Never fabricate timetable, teacher, room, profile, syllabus, notice or exam facts.
- Every factual answer must be traceable to a verified source or an explicitly user-supplied selection.
- Absent or unverified data must be shown as absent — never filled with a plausible guess.
- Freshness must be visible where it matters: source revision, "last verified" time, stale/offline state.
- Distinguish clearly between: official published data, admin-transcribed data, user-supplied data, and locally computed results.
- "Free room" means no published class overlaps the chosen window. "Free period" means no class is listed in an official bell slot. These are not the same as "the room is empty" or "the teacher is available". The UI must not overclaim.
- Personalised answers use the active device profile and timetable selection. There is no default student.

### 3.2 Technical context

- The app is currently a **static-first, dependency-free vanilla HTML/CSS/JS app** served by Cloudflare Workers, with ES modules, no React/Vue, no Tailwind build, no npm runtime.
- It is an **installable PWA**: app shell cached, data cached network-first with offline fallback, update banner, install prompt.
- It must work **offline after first load** for cached data, and must degrade honestly when a route or dataset is not cached.
- No external CDN fonts, icon packs or UI libraries that break offline or add blocking requests.
- Must support **320 px to ultrawide**, 90–200% browser zoom, portrait and landscape, notches and gesture bars (`safe-area-inset`), and dynamic mobile browser chrome (`dvh`/`svh`).
- Minimum **44 × 44 px** touch targets.
- No horizontal page scroll at any supported width; long identifiers and dense tables must scroll inside their own container.
- Must work in Chrome, Edge, Firefox, Safari (iOS/macOS), Samsung Internet and an Android WebView shell.
- Keep the design implementable without a build step. If you propose a framework or component library, isolate it and explain the offline, bundle-size and migration cost.

### 3.3 Accessibility

- WCAG 2.2 AA minimum; target AAA for core text where practical.
- Keyboard-complete: every action reachable and operable without a mouse.
- Visible focus, logical focus order, focus trapping and restoration for dialogs and the command palette.
- Real semantics: landmarks, headings, lists, tables with headers, tabs with `aria-selected`, switches, dialogs with `aria-modal`, live regions for chat and toasts.
- Respect `prefers-reduced-motion`, `prefers-contrast`, forced-colours mode and print.
- Never rely on colour alone to convey status; pair it with text, icon and shape.
- Screen-reader-friendly descriptions for icons, charts and status changes.
- Text must remain readable and reflow at 200% zoom and 320 px.

### 3.4 Performance

- Mobile-first; assume a slow 3G/4G connection and a low-end device.
- No layout shift when data arrives; reserve space for cards, avatars, grids and chat messages.
- Prefer CSS and system fonts; no heavy animation on scroll.
- Budget: initial route should feel interactive quickly; skeletons should appear immediately; heavy datasets and images load progressively.
- Avoid designs that require huge background images or dozens of simultaneous animated surfaces.

### 3.5 Privacy

- Profile, settings, chat history and snapshots stay in local storage.
- Directory and student searches run on the device.
- The optional external AI path is opt-in and must never visually imply that personal identifiers or timetable facts are sent to it.
- Admin-gated surfaces must be visually distinct from student surfaces and must not leak privileged controls to ordinary users.

---

## 4. Complete inventory of the current UI

This is what exists today. The redesign must account for all of it. You may reorganise, merge or progressively disclose it, but you must not silently drop a capability. If you remove or relocate something, say why.

### 4.1 Global app shell

**Desktop / tablet**

- A persistent **left sidebar** with brand mark ("Compass" / "GNDEC") and primary navigation.
- Sidebar routes: **Today, Timetable, Rooms, Teachers, Ask, Notices, Papers, Syllabus, Calendar, Directory, Compare, Settings**.
- Sidebar footer: a "Legacy build" card (opens the frozen classic app in a separate origin), an "Install Compass" card when installable, and a build/version line (e.g. "v2.0.0 · stable").
- Sidebar order is user-configurable.

**Top bar**

- Mobile menu button (opens the sidebar as a drawer with scrim).
- Eyebrow line (e.g. "Verified college data") and page title.
- Live **India date and time** clock.
- Install button (when available).
- Search/command button with a `Ctrl/Cmd+K` hint.
- Avatar button showing the profile initial; opens profile/Settings.

**Mobile**

- A **bottom navigation bar** with a user-configurable subset of destinations.
- The same top bar with a condensed layout.
- Sidebar becomes an off-canvas drawer.
- Safe-area padding for notches and gesture bars.

**Overlays and global elements**

- **Command palette** (`Ctrl/Cmd+K`): search pages, settings and actions; arrow-key navigation; Enter to open; Esc to close.
- **Toast root**: transient success/error/info messages.
- **Update banner**: "A newer Compass build is ready." with Reload and Dismiss.
- **Offline banner** when the network drops.
- **Skip-to-content link**.
- **Boot skeleton**: hero, three small cards, one large card, shown before first render.
- **Noscript fallback** with links to static timetable/datesheet pages.
- Scrim behind drawers/dialogs.

### 4.2 Route: Today (`/today`)

The home dashboard. Should answer "what now?" instantly.

Current content and behaviour:

- **Greeting hero** — time-of-day greeting plus the student's first name when known.
- **Hero state variants:** current class ("In class now"), next class, no class/next study day, loading timetable, exam period.
- Hero shows: section/subsection selection, current/next subject, time window, room, teacher, and actions such as opening the timetable or asking Compass.
- Optional **seat/exam inline info** when a seating plan matches the active profile and an exam is near/today.
- **Holiday banner** for holiday, restricted holiday, half-day or a working-day override, with the official source note.
- **Announcement stack** for admin messages (`info`, `warning`, `critical`).
- **Stat grid:** classes today, free rooms now (next hour), next exam date/title (links to the datesheet).
- **Day progress** indicator across the day's classes.
- **Today timeline:** chronological class cards plus "Free period" slots for official bell periods with no class; current class highlighted; automatic look-ahead to the next study day after 5:00 PM.
- **Free rooms card:** up to six free rooms with zone and free-until window, plus an "All rooms" link, or an honest "no room data" empty state.
- **Next exam card:** date, title, time/session, category, source link, seating info when matched.
- **Latest notices card:** up to four notices with category, New/Pinned badges, date, title, summary, attachments and privacy note.
- **Exam-day mode:** replaces the normal timetable with the exam datesheet for the student's selection and today's papers.

### 4.3 Route: Timetable (`/timetable`)

- Page header with official release version and a one-line explanation that Today and Ask follow the selection.
- **Branch selector** and **section/subsection selector** (whole section vs. subgroup, with parallel practicals supported).
- **View switcher:** Day / Week / Agenda.
- **Day tabs** with per-day class counts; today is marked; weekends appear only if enabled in Settings.
- **Day view:** chronological class cards, highlighted current class, break/free-time cards between classes, optional free bell-slot chips, empty state when no class is published.
- **Week view:** responsive grid/table with time rows and day columns, subject + room per cell, break cells, horizontally contained on small screens.
- **Agenda view:** all study days with class cards.
- Loading, "timetable not loaded", and refresh actions.
- Class cards expose subject, time, room, teacher, and type (lecture/lab/tutorial) where available.

### 4.4 Route: Rooms (`/rooms`)

- **Toolbar:** day, start time, "keep free for" duration (30/60/90/120 min), "Use current time".
- **Live note:** current time, custom-time state, "updates every 30 seconds while this page is open".
- **Zone chips:** All areas, F block, G block, S block, A block, Labs and named rooms, Other published rooms.
- **Result summary:** count of rooms free for the whole window.
- **Room cards grouped by block/area:** room name, zone, free-until window, optional next class.
- **Next free slot** card for later in the day, or an honest "no later free slot" state.
- **Optional hour-by-hour heatmap** (free room counts per hour, computed locally).
- Empty, loading, error and "no free room in this window" states.
- Explicit wording that a room is free only when no published class overlaps the full chosen window.

### 4.5 Route: Teachers (`/teachers`)

- Header stats: total teachers, with classes, directory-only.
- **Search** by name, department, email or designation.
- **Filters:** All / With classes / Directory only, plus a department dropdown.
- **Teacher cards** with avatar/initials, name, designation/department, class count, email, "View details".
- **Selected teacher profile card:** name, designation, department, live-ish status derived from the timetable ("in class now", next class, free), class/section/room counts, email link, "View full profile".
- **Verified teaching rooms & campus locations:** rooms with period counts and sections, plus mentoring venues.
- **Two timetable views:** Week grid and Day & free slots (per-day class chips plus bell periods with no class listed).
- **Explicit caveat:** an empty bell period means no class is listed, not confirmed physical availability.
- **Faculty profile dialog:** avatar, department, name, designation, email, qualifications, experience, journal/conference publications, memberships, research interests, source link, and a "Timetable & free slots" action.
- "Show more" pagination.

### 4.6 Route: Ask Compass (`/ask`)

- Chat shell with brand mark, title "Ask Compass", admin-only engine badge, Clear chat.
- **Conversation window** with assistant/user messages, timestamps, engine/source badges, copy-answer action, contextual follow-up chips.
- **Welcome message** explaining capabilities: timetable and next class, free rooms, faculty, exams/datesheets, syllabus, holidays.
- **Quick-question chips** before the conversation starts (e.g. today's schedule, free rooms, tomorrow's classes, attendance rule, CGPA conversion, how many classes can I miss).
- **Composer:** auto-growing textarea, Enter to send, Shift+Enter for newline, optional voice/mic button, send button.
- Hints: "Use a follow-up like 'unit 2' or 'what about tomorrow?'".
- Local chat history persists on the device.
- Deterministic answers; optional configured AI path for open-ended study help only.
- Admin-only diagnostic/engine controls must stay visually separate from the student experience.

### 4.7 Route: Notices (`/notices`)

- Header stats: total published, new count; Calendar link.
- Announcement stack.
- Next published holiday teaser.
- **Search** and **category chips** with counts.
- **Notice cards:** category badge, New/Pinned state, date, title (external official link when available), summary/body, attachments, privacy note.
- Newest first; pins can expire automatically.
- Empty, loading, and source-unavailable states with an official notice-board link.
- Footer explaining sources and that nothing is generated.

### 4.8 Route: Papers (`/papers`)

- Header stats: paper count and department count.
- **Search** by subject, code or semester; **department filter**.
- Papers grouped by department, shown as official-PDF link cards with subject, code and "Open official PDF".
- Loading, error (with retry) and empty states.
- Note that only official `*.gndec.ac.in` PDFs are indexed and that Compass never hosts or rewrites a paper.

### 4.9 Route: Syllabus (`/syllabus`)

- Provisional ESE notice card with an official link.
- **Branch/programme selector** with "Frequently used" and "All branches" groups; profile branch preselected.
- **Semester selector** with published/not-published status.
- **Search** across subjects, codes and topics.
- **Indexed course catalogue** for the selected branch/semester: course title, code, credits, marks breakdown (continuous assessment / end-semester / total), units, source PDFs.
- **First-year common scheme** tables for semesters 1–2, including course groups and credits.
- "Found in another semester" suggestions when a search has no match in the current semester.
- Official source cards/links; explicit "older schemes are never used as substitutes".
- Loading, unpublished, unavailable and no-match states.

### 4.10 Route: Calendar (`/calendar`)

- **Coming up:** next published off days as date/day/name pills.
- **Exam datesheet for your selection:** personalised by section/year; MSE-II and ESE in separate sections; other published exams collapsed; seating info when available; empty state.
- **Provisional ESE panel:** programme and semester selectors, search, filtered rows.
- **Exam centre card.**
- **Published date sheets:** admin-transcribed datesheets with official link, scope, department, date and summary.
- **Academic periods:** semester start, preparatory leave, examinations start, with the official PDF link.
- **Holidays by month:** date, weekday, name, type (holiday/restricted/half-day/working) and an "Admin override" badge.
- **PTU holiday references:** gazetted and restricted lists in collapsible sections, official 2026/2027 PDF links, and an alert when the PTU document changed and the transcription is hidden.
- Clear distinction between GNDEC working days and PTU/Punjab references.

### 4.11 Route: Directory (`/directory`)

- Tabs with counts: **Faculty, Students, Mentoring, Syllabus**.
- **Search** changes placeholder and rules per tab; searches run on-device.
- **Faculty:** cards with avatar/initials, name, designation/department, qualifications excerpt, email, experience, most-used room; "View details" opens the full profile dialog; "Timetable & free slots" jumps to Teachers. "Show more" pagination.
- **Students:** requires at least 2 characters; table of name + CRN/registration, section/subsection, branch, mentor (+ venue), and a "Use" action to apply the record to the device profile. Maximum 50 rows.
- **Mentoring:** one row per mentoring group with group name, section/branch, mentor, contact/venue and student count.
- **Syllabus:** searches extracted first-year syllabus PDF text; shows page number and excerpt; requires at least 3 characters.
- Loading, error, empty and "type more characters" states.
- Privacy copy: student records stay in the browser and are never uploaded.

### 4.12 Route: Compare (`/compare`)

- **Section A / Section B** selectors, **day** selector, **Swap**.
- Two side-by-side (or stacked) class lists with times, subjects, teachers and rooms, each with an "Open" link to that section's timetable.
- **Both free:** shared free windows of at least 20 minutes between 8:00 AM and 5:00 PM.
- **Shared on <day>:** subjects and teachers published for both sections.
- Empty state when the timetable is not loaded; explanatory state when both selectors are the same section.

### 4.13 Route: Settings (`/settings`)

Large, searchable settings surface.

**Overview**

- **Profile card:** "Find your student profile" lookup by name, CRN, registration number or serial; roster suggestions; recent profiles; verified roster badge; manual fields for name, CRN, registration, read-only serial, section, semester, subgroup, mentor, mentor phone, mentoring venue, mentoring group; "Save profile" and "Use profile section".
- **Everyday preferences:** theme, accent, palette, background, density, timetable view, clock format, Ask language.
- **More settings** disclosure with presets and category navigation.
- **App versions & backups:** current build, previous build, classic app, check for updates, export/import data, admin link, technical details grid (build date, timetable revision, last verified, shared content, admin service), offline timetable snapshots with Restore/Delete.
- **Profile, versions, storage, and danger-zone cards.**

**Category layout**

- Left settings nav + right content on desktop; stacked on mobile.
- Search across all settings.
- Per-section reset.
- Category list (12): Experience & rollback, Appearance, Navigation, Today, Timetable, Rooms, Ask Compass, Data & offline, Notifications, Privacy, Accessibility, Advanced & Labs.
- **104 typed flags** in total: booleans, selects, ranges, ordered lists and action buttons; dependencies disable unavailable controls; some flags carry "Restart", "Experimental" or risk badges.
- **6 presets:** Balanced, Battery saver, Data saver, Accessibility, Exam week, Developer. Presets are one-click and reversible.
- Theme/colour controls: Dark, OLED, Light; palettes such as Ocean, Sand, Graphite, Lavender, Slate; a dozen accent colours (emerald, azure, amber, rose, violet, teal, indigo, coral, lime, cyan, plum, orange); density and font scale.
- **Navigation order editors:** reorder side menu and mobile bottom destinations with up/down controls.
- **Storage card:** persistent storage, clear app cache, download offline data.
- **Flag inspector and danger zone** in Labs (admin-gated): effective value/source table, delete everything, reset all settings.
- **Admin gating:** Data & offline, Privacy and Advanced & Labs are hidden until the verified owner unlocks admin mode in Ask; publishing still needs a separate admin token.
- **Version card** also exposes the legacy app and previous build.

### 4.14 Route: Admin (`/admin`)

- Token sign-in screen (token kept only in the browser tab).
- KPI cards for notices, datesheets, papers, syllabus, holidays and seating plans.
- Tabs: Notices, Date sheets, Calendar overrides, Question banks, Syllabus links, Announcements, Official links, Sitting plans, Editors (owner only), Audit.
- Create/edit forms with typed fields, validation, required fields, wide fields, checkboxes, selects, textareas.
- Published item lists with edit/delete/pin/toggle and undo/restore.
- File upload (images/PDF/text up to 1.5 MB) with status.
- Seating-plan publishing: upload seating PDF/CSV, review, publish, delete, individual corrections.
- Audit and editors surfaces.
- Clear messaging that published content appears on the site and in Ask immediately.

---

## 5. Cross-cutting UI patterns that already exist

Your redesign must provide equivalents for all of these.

- **Cards** as the primary content container, with header/title/subtitle/actions and optional footer.
- **Stat cards** and KPI cards.
- **Chips** for filters, quick questions, zones, times, metadata and actions.
- **Badges** for status (New, Pinned, Verified, Provisional, Admin override, Experimental, Restart, Published, Store connected).
- **Segmented controls** and **tabs**.
- **Search inputs** with per-surface placeholders and instant filtering.
- **Selects** including grouped options and compact selects.
- **Tables** with sticky/contained horizontal scroll, row actions, and mobile reflow.
- **Timeline** with current-item highlight and free periods.
- **Week grid** with time rows, day columns, and break cells.
- **Dialogs/modals** (faculty profile) and a **command palette**.
- **Toasts**, banners, announcements, alerts and inline status notes.
- **Empty states** with icon, title, explanation and a primary action.
- **Loading skeletons and loading cards.**
- **Error states** with retry and an explicit "nothing was guessed" message.
- **Offline and stale states.**
- **List pagination / "Show more".**
- **Copy-answer**, clear-chat, install, update, share/source links.
- **Icon system** currently inline SVG, 22–24 px, 1.8 px strokes.
- **Avatar/initials fallback** for faculty photos.
- **Print styles** for timetable/datesheet-type content.
- **Theme switching at runtime** via `data-theme`, `data-palette`, `data-accent`, density and font-scale attributes.

---

## 6. What the redesign must achieve

### 6.1 Product goals

1. **Five-second clarity.** Next class, room, teacher, time, and what's next must be unmistakable on the Today screen, on a phone, one-handed.
2. **Trust by design.** Show provenance and freshness without turning the UI into a legal disclaimer. A student should be able to tell: is this official, when was it verified, and is it personalized to my section?
3. **Honest emptiness.** Missing, unpublished, stale, offline and unverified data must look deliberately designed, not broken.
4. **Calm density.** This app has a lot of capability. Use hierarchy, progressive disclosure, and clear grouping so the default view is calm and advanced detail is available on demand.
5. **One-hand mobile use.** Primary actions in thumb reach; bottom navigation, sticky composer, large targets, no tiny controls.
6. **Fast, resilient feel.** Immediate skeletons, no layout shift, obvious offline behaviour, no spinner-only screens.
7. **Consistency.** The same class card, room card, notice card, person card and status vocabulary should feel like one system everywhere.
8. **Accessible by default.** The design must not depend on colour, hover, tiny text or motion.
9. **Admin clarity.** Publishing must feel safe and consequential, clearly separated from the student experience, with validation and undo visible.
10. **Delight without noise.** A distinctive, modern identity that still feels like a serious college utility. Avoid generic SaaS dashboard sameness and avoid childish gamification.

### 6.2 What to preserve

- The information architecture and route set, unless you present a strong, explicit case for a change.
- The trust model: verified sources, no fabrication, safe fallback, explicit absence.
- The per-device personalization model and the profile/section/subsection concept.
- The settings power and reversibility (you may simplify the presentation, not remove capability).
- Offline/PWA behaviour and installability.
- Multilingual question input.
- The existing data contracts and endpoints; the redesign must not require new backend data.

### 6.3 What to improve (design opportunities)

- Make the **next-class answer** the visual anchor of the whole app, with a clear "now / next / later" language.
- Replace flat card piles with a stronger **information hierarchy**: today's essentials first, secondary modules progressively disclosed.
- Give **verified / provisional / stale / offline** a coherent visual language (icon + label + timestamp + source), reused everywhere.
- Make **free rooms** genuinely glanceable: "free now, for how long, where" in a scannable pattern, with a strong empty state.
- Make **week grids** legible on phones (horizontal containment, sticky time column, compact subject blocks, a clear "now" marker).
- Make **Ask Compass** feel like a focused assistant with evidence, not a generic chat skin. Answer cards should show what was answered, from where, and what to do next.
- Make **settings** discoverable and searchable without overwhelming: everyday controls first, presets as shortcuts, advanced controls behind disclosure.
- Make **notices, papers, syllabus and calendar** feel like one coherent "college information" family with consistent metadata and source treatment.
- Improve **empty/error/offline** states with specific, actionable copy — not jokes, not fake data.
- Improve **mobile navigation** clarity: distinguish the 5-ish primary destinations from the rest, and make the "more" path obvious.
- Improve **admin** forms and lists for speed: validation, clear publish state, previews, undo, and audit visibility.
- Reduce the current heavy reliance on inline styles and repeated one-off card layouts in favour of a documented component system.

---

## 7. Design direction brief

You may choose the visual direction, but it must satisfy these qualities:

- **Distinctive, not trendy-for-its-own-sake.** A recognizable identity for a trustworthy campus tool.
- **Dark-first is welcome** (the current default is a deep green-black with an emerald accent, glassy surfaces, 16–30 px radii and soft shadows), but you must deliver light and high-contrast variants that are equally polished.
- **Editorial clarity:** strong type hierarchy, generous spacing, restrained colour, meaningful use of accent colour.
- **Data-dense but breathable:** tables and grids must remain readable; cards must not all look identically important.
- **Motion with purpose:** state transitions, list reveals, dialog entry, chat message arrival. No ambient animation; respect reduced motion.
- **Iconography:** consistent stroke icons that read at 16–24 px; no emoji as the only status carrier (emoji may be used sparingly in empty states or quick-question chips, as today).
- **Imagery:** faculty avatars/photos only; no decorative stock photography that suggests features or data the app does not have.
- **No dark patterns:** no fake urgency, no invented counts, no gamified streaks, no "AI magic" claims.

Avoid these failure modes:

- A generic admin-dashboard look with a sidebar of identical cards.
- A chat-first app that hides the timetable behind a conversation.
- Oversized hero art that pushes today's class below the fold.
- Tiny grey metadata that fails contrast.
- Glassmorphism everywhere at the cost of legibility.
- Colour-only status systems.
- Mobile layouts that simply stack desktop cards without re-prioritising.
- Decorative charts or progress rings that imply data the app does not measure.

---

## 8. Required deliverables

Produce the following, in this order.

### 8.1 Design brief (1 page)

- The core problem and the intended emotional response.
- Design principles (5–7, each with a "therefore" design consequence).
- The primary visual direction and one or two alternates, with rationale.
- What you deliberately changed from the current UI and why.
- Assumptions and open questions.

### 8.2 Design tokens

Define tokens as CSS custom properties (and document usage), including:

- **Colour:** semantic surfaces, text, borders, accent, success, warning, danger, info; verified/provisional/stale/offline states. Provide Dark, OLED, Light and high-contrast values, plus at least 4 palette families and 8–12 accent options. Ensure AA contrast pairs are documented.
- **Typography:** family (system stack or one self-hosted variable font), scale, weights, line heights, letter spacing, numeric/tabular figures for times and tables.
- **Spacing:** a 4/8 px-based scale.
- **Radius, border, elevation/shadow.**
- **Motion:** durations, easings, reduced-motion fallbacks.
- **Layout:** breakpoints, container widths, grid gaps, sidebar/topbar/bottom-nav dimensions, safe-area handling.
- **Z-index** layers.
- **Icon sizes and stroke.**

### 8.3 Component library

Specify each component with anatomy, variants, sizes, states, content rules, responsive behaviour and accessibility notes. At minimum:

- App shell: sidebar, top bar, bottom nav, drawer, scrim, skip link.
- Brand lockup, page header (title/eyebrow/subtitle/actions).
- Buttons (primary, secondary, ghost, danger, icon, small), link buttons.
- Inputs: text, search, select, grouped select, textarea, time, date, file, checkbox, switch, range/slider, ordered-list editor.
- Chips, badges, status pills, avatars/initials, source tags.
- Cards: base, stat, class, room, notice, paper, faculty, subject, exam, holiday, mentoring, setting row, KPI.
- Tables: standard, dense, responsive/reflow, contained-scroll.
- Tabs, segmented control, filter bar, search bar.
- Timeline (class/free/now), day tabs, week grid, agenda list, exam datesheet rows.
- Progress indicator for the day.
- Dialog/modal, command palette, toast, banner/announcement, alert, update banner, offline banner.
- Chat: message bubble (user/assistant), evidence/source row, follow-up chips, composer, voice button, typing/loading state, error state.
- Empty state, error state, skeleton, "show more", pagination.
- Admin: sign-in, KPI, form, list row, upload, publish/undo, audit row.
- Settings: category nav, flag row, preset row, theme picker, order editor, storage card, danger zone.

For every component, include **all relevant states**: default, hover, focus-visible, active, disabled, loading, error, selected, read-only, offline/stale.

### 8.4 Screen specs

For **every route** (Today, Timetable, Rooms, Teachers, Ask, Notices, Papers, Syllabus, Calendar, Directory, Compare, Settings, Admin) plus the global shell, provide:

- Purpose and primary user question.
- Content hierarchy (what appears first, second, third).
- Layout at 320–430 px, 768 px, 1024 px, 1440 px+.
- Sticky/fixed regions and scroll behaviour.
- All interactive elements and their outcomes.
- All states (loading, empty, error, offline, stale, partial data, permission denied).
- Microcopy for key moments.
- Accessibility annotations (landmarks, headings, focus order, announcements).
- What is above the fold on a 360 × 640 phone.
- What is progressively disclosed and why.

### 8.5 State matrix

A table crossing surfaces × states with the designed treatment, copy and primary action. Cover at least:

- First visit, no profile, no timetable.
- Timetable loading, loaded, stale, offline, failed.
- Profile found, ambiguous match, not found, roster changed.
- Exam day, no exam, provisional datesheet, datesheet unavailable.
- Room data loading, no free rooms, free rooms, no later slot.
- Ask: welcome, answering, answered with source, low-confidence/fallback, external-AI unavailable, chat cleared.
- Notices/papers/syllabus/calendar: loading, empty, filtered-empty, source error, offline cache.
- Admin: signed out, invalid token, loading, store not configured, publishing, success, undo.
- PWA: installable, installed, update available, offline.

### 8.6 Motion and interaction spec

- Page/route transition.
- Card and list reveal.
- Dialog/palette open/close and focus.
- Drawer/bottom-nav behaviour.
- Chat message arrival, typing indicator, scroll behaviour.
- Skeleton-to-content transition.
- Toast and banner timing.
- Reduced-motion variants for every motion.

### 8.7 Content and copy guidelines

- Voice: calm, precise, student-friendly, never salesy.
- Always name the source and the freshness for factual content.
- Prefer concrete time language ("in 20 minutes", "starts 10:30", "free until 12:00") over vague language.
- Say "not published", "not loaded", "could not verify", "offline copy" instead of implying absence of the real-world thing.
- Distinguish "no class listed" from "free", "free room" from "empty room", "no published exam" from "no exam".
- Keep microcopy short enough for 320 px.
- Use sentence case; avoid ALL CAPS except tiny eyebrow labels if the system supports them.
- No emoji-only statuses; no jokes in error states.

### 8.8 Handoff / implementation notes

- Map each component and screen to the existing route structure and renderer boundaries (`next/app.js` routes and render functions, `next/styles.css`, `next/settings-registry.js`, `next/index.html`).
- Recommend a token/class naming convention that can replace the current one incrementally.
- Flag anything that would require JavaScript logic changes (not just CSS/HTML), and anything that would change the data contract.
- Call out the highest-risk screens for regressions: Today, Timetable week grid, Ask chat scroll, Settings flags, Admin forms.
- Provide a migration order (shell → tokens → shared components → high-traffic routes → long-tail routes → admin).
- Provide a QA checklist for 320 px, 200% zoom, keyboard-only, screen reader, forced colours, offline and slow network.

### 8.9 Acceptance criteria

Your design is acceptable only if:

- Every existing capability in Section 4 has a designed home.
- No screen requires horizontal page scroll at 320 px.
- All interactive targets are at least 44 × 44 px.
- Every status is conveyed by text/icon as well as colour.
- Every data surface has loading, empty, error and offline treatments.
- Every personalised surface clearly indicates the active section/subsection.
- Every factual surface shows provenance and freshness at an appropriate level of prominence.
- The Today screen communicates the next class within five seconds on a 360 × 640 viewport.
- The design works with reduced motion, high contrast and keyboard-only navigation.
- The design is implementable in the existing static, dependency-free stack without new backend data.
- The admin and student experiences are visually and permission-wise distinct.

---

## 9. Suggested working method

1. Restate the brief in your own words and list assumptions.
2. Propose the visual direction and tokens.
3. Build the shared component system.
4. Design the global shell and Today first (the trust anchor).
5. Design Timetable, Rooms, Teachers and Ask next (the daily loop).
6. Design Notices, Papers, Syllabus, Calendar and Directory (the information library).
7. Design Compare and Settings (the power tools).
8. Design Admin last (the publishing workflow).
9. Produce the state matrix, motion spec, accessibility annotations and handoff notes.
10. Self-review against the acceptance criteria and list any gaps.

If you must choose between a beautiful static mockup and a slightly less beautiful but fully specified system, choose the fully specified system. The output will be implemented, not framed.

---

## Appendix A — Route / capability matrix

| Route | Primary user question | Core content | Key actions |
|---|---|---|---|
| Today | What do I have now and next? | Hero, timeline, free rooms, next exam, notices | Open timetable, ask, open datesheet, refresh |
| Timetable | What is my weekly schedule? | Day/Week/Agenda, class cards, breaks | Change branch/section/subgroup, change view/day |
| Rooms | Where can I sit or study now? | Free rooms by block, next slot, heatmap | Change day/time/duration/zone, use current time |
| Teachers | Where is this teacher, and when are they free? | Teacher directory, profile, week grid, free slots | Search, filter, open profile, open timetable |
| Ask | Can I ask a question in my own words? | Chat, evidence, quick questions, follow-ups | Send, dictate, copy, clear, follow-up |
| Notices | What did the college announce? | Notice cards, categories, attachments | Search, filter, open official link |
| Papers | Where are previous papers? | Department-grouped PDF cards | Search, filter by department, open PDF |
| Syllabus | What is in my current syllabus? | Branch/semester picker, course catalogue, sources | Change branch/semester, search, open PDF |
| Calendar | What dates matter? | Holidays, academic periods, exam datesheet, PTU refs | Change exam selection, search, open source |
| Directory | Who is who on campus? | Faculty/students/mentoring/syllabus tabs | Search, open profile, apply student record |
| Compare | When are we both free? | Two section columns, shared free windows, shared subjects/teachers | Swap, change sections/day |
| Settings | How do I make this mine? | Profile, appearance, presets, 104 flags, backups | Search, change, reset, export/import |
| Admin | How do I publish verified updates? | Sign-in, KPIs, collections, forms, uploads, audit | Create, edit, publish, undo, sign out |

## Appendix B — Settings categories already present

Experience & rollback · Appearance · Navigation · Today · Timetable · Rooms · Ask Compass · Data & offline · Notifications · Privacy · Accessibility · Advanced & Labs.

Six presets: Balanced · Battery saver · Data saver · Accessibility · Exam week · Developer.

## Appendix C — Data sources the UI refers to

- Official FET timetable HTML releases (sections, subgroups, teachers, rooms, subjects).
- Official student roster / Permanent Sections PDFs (profile, section, subgroup, mentor, serial; no parent names).
- Official faculty directory (public profile, photo, qualifications, publications).
- Official syllabus PDFs and indexed course catalogues.
- Official notices, ERP notice board, transcribed datesheets and question-bank PDFs.
- Academic calendar, GNDEC holiday list, PTU holiday references.
- Exam seating publications and individual CRN seating assignments.
- Admin-published content (notices, datesheets, holidays, papers, syllabus links, announcements, official links).
- Source registry metadata: revision, last checked, release label, health.

All of these must be presented as **verified or explicitly labelled otherwise**. The redesign must never suggest that Compass measured attendance, predicted grades, ranked students, or knows a room is physically empty.

---

*End of prompt.*
