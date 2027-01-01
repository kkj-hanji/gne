#!/usr/bin/env node
/* GNDEC Pulse self-tests — static integrity, data invariants, Compass Brain
   behaviour (deterministic, profile-aware, safe fallback) and local server. */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const PUB = join(ROOT, "public");
let passed = 0, failed = 0;
const failures = [];
function ok(cond, name, detail = "") {
  if (cond) { passed++; }
  else { failed++; failures.push(`${name}${detail ? ` — ${detail}` : ""}`); console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
function readJSON(rel) { return JSON.parse(readFileSync(join(PUB, rel), "utf8")); }
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out); else out.push(full);
  }
  return out;
}

console.log("\nGNDEC Pulse — verification\n");

/* ---------- 1. Files & constraints ---------- */
const REQUIRED = [
  "public/index.html", "public/css/app.css", "public/manifest.webmanifest", "public/sw.js",
  "public/icons/icon.svg", "public/icons/icon-192.png", "public/icons/icon-512.png",
  "public/js/app.js", "public/js/store.js", "public/js/ui.js", "public/js/data.js", "public/js/router.js",
  "public/js/search.js", "public/js/brain.js",
  "public/js/views/home.js", "public/js/views/welcome.js", "public/js/views/timetable.js", "public/js/views/rooms.js",
  "public/js/views/exams.js", "public/js/views/notices.js", "public/js/views/syllabus.js", "public/js/views/papers.js",
  "public/js/views/faculty.js", "public/js/views/teachers.js", "public/js/views/locations.js",
  "public/js/views/directory.js", "public/js/views/downloads.js", "public/js/views/ask.js",
  "public/js/views/settings.js", "public/js/views/entry-modal.js",
  "public/data/meta.json", "public/data/timetable.json", "public/data/notices.json", "public/data/campus.json",
  "public/data/datesheet.json", "public/data/syllabus.json", "public/data/first-year.json", "public/data/faculty.json",
  "public/data/papers-official.json", "public/data/paper-archive.json", "public/data/roster.json",
  "public/data/locations.json", "public/data/college.json", "public/data/exam-notices.json",
  "public/data/room-timetables.json",
  "public/js/language.js", "public/js/calculators.js", "public/js/study.js", "public/js/views/tools.js",
  "scripts/serve.mjs", "scripts/build-data.mjs", "scripts/rooms-data.mjs"
];
for (const f of REQUIRED) ok(existsSync(join(ROOT, f)), `exists: ${f}`);

const publicFiles = walk(PUB);
const textFiles = publicFiles.filter((f) => !f.endsWith(".png"));
const cloudflareHits = textFiles.filter((f) => /cloudflare|workers\.dev|pages\.dev|wrangler/i.test(readFileSync(f, "utf8")));
ok(cloudflareHits.length === 0, "no Cloudflare/Workers references in app", cloudflareHits.map((f) => f.replace(ROOT, "")).join(", "));

const html = readFileSync(join(PUB, "index.html"), "utf8");
ok(!/https?:\/\//i.test(html), "index.html loads no remote scripts/fonts/styles");
ok(!/fonts\.googleapis|cdn\./i.test(textFiles.map((f) => readFileSync(f, "utf8")).join("\n")), "no external CDN/font dependencies anywhere");
ok(html.includes('rel="manifest"'), "index.html links manifest");
ok(html.includes('src="js/app.js"'), "index.html loads js/app.js");
const css = readFileSync(join(PUB, "css/app.css"), "utf8");
ok(css.length > 20000 && css.includes("@media"), "app.css has responsive design system");
ok(css.includes("prefers-reduced-motion"), "app.css respects reduced motion");
ok(css.includes(":focus-visible") || css.includes("focus-visible"), "app.css has visible focus styles");

// offline completeness: every bundled asset (except sw.js itself) must be in the SW precache list
const swSrc = readFileSync(join(PUB, "sw.js"), "utf8");
const coreMatch = swSrc.match(/const CORE = \[([\s\S]*?)\];/);
const CORE = coreMatch ? [...coreMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
const relPublic = publicFiles.map((f) => f.slice(PUB.length + 1).replace(/\\/g, "/"));
const notCached = relPublic.filter((f) => f !== "sw.js" && !CORE.includes(f));
ok(CORE.includes("data/paper-archive.json"), "paper archive (11,001 titles) is pre-cached for offline use");
ok(notCached.length === 0 && CORE.length >= 39, "service worker precaches every shell asset, icon and data snapshot", `not cached: ${notCached.join(", ")}`);
ok(/const VERSION = "gndec-pulse-v\d+";/.test(swSrc), "service worker cache is versioned");
const askViewSrc = readFileSync(join(PUB, "js/views/ask.js"), "utf8");
ok(askViewSrc.includes("context: chat.context") && askViewSrc.includes("chat.context = result.context") && askViewSrc.includes("chat.context = null"),
  "Ask view passes, keeps and resets conversation context");
ok(/pre-cached/i.test(readFileSync(join(PUB, "js/views/settings.js"), "utf8")), "settings copy reflects the fully pre-cached snapshot");

// syntax check every JS/MJS file (ESM)
const jsFiles = [...walk(join(PUB, "js")), join(PUB, "sw.js"), join(ROOT, "scripts", "serve.mjs"), join(ROOT, "scripts", "rooms-data.mjs")];
for (const f of jsFiles) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  ok(r.status === 0, `syntax: ${f.replace(ROOT + "\\", "").replace(ROOT + "/", "")}`, r.stderr?.split("\n")[0]);
}

/* ---------- 2. Data invariants ---------- */
const meta = readJSON("data/meta.json");
const tt = readJSON("data/timetable.json");
const notices = readJSON("data/notices.json");
const campus = readJSON("data/campus.json");
const ds = readJSON("data/datesheet.json");
const syl = readJSON("data/syllabus.json");
const fy = readJSON("data/first-year.json");
const fac = readJSON("data/faculty.json");
const po = readJSON("data/papers-official.json");
const arc = readJSON("data/paper-archive.json");
const roster = readJSON("data/roster.json");

ok(Object.keys(tt.subGroups).length === meta.counts.timetableGroups, "meta timetableGroups matches data");
ok(Object.keys(tt.classGroups).length === meta.counts.timetableClasses, "meta timetableClasses matches data");
ok(Object.keys(tt.rooms).length === meta.counts.timetableRooms && tt.rooms && Object.keys(tt.rooms).length === 79,
  "meta timetableRooms matches timetable snapshot (79 room groups)");
const rt = readJSON("data/room-timetables.json");
ok(notices.notices.length === meta.counts.notices, "meta notices matches data");
ok(campus.holidays.length === meta.counts.holidays, "meta holidays matches data");
const campusCal = campus.academicCalendar;
const calPeriods = campusCal?.periods || [];
ok(meta.counts.academicPeriods === 3 && calPeriods.length === 3 &&
  campusCal.source.url === "https://gndec.ac.in/sites/default/files/acjul-dec26.pdf" &&
  campusCal.source.reference === "AS/81/2745" && campusCal.source.checked === "2026-09-15" &&
  calPeriods[0].kind === "first" && calPeriods[0].start === "2026-08-10" && calPeriods[0].prepStart === "2026-11-26" && calPeriods[0].prepEnd === "2026-12-01" && calPeriods[0].examsStart === "2026-12-02" &&
  calPeriods[1].kind === "leet" && calPeriods[1].start === "2026-08-03" && calPeriods[1].examsStart === "2026-12-02" &&
  calPeriods[2].kind === "continuing" && calPeriods[2].start === "2026-07-27" && calPeriods[2].prepStart === "2026-11-21" && calPeriods[2].prepEnd === "2026-11-26" && calPeriods[2].examsStart === "2026-11-27" &&
  /not individual exam sittings or a date sheet/i.test(campusCal.note) &&
  meta.sources.some((s) => /Academic Calendar Jul–Dec 2026/i.test(s)),
  "official GNDEC Academic Calendar Jul–Dec 2026 snapshot has 3 verified periods, reference AS/81/2745 and an exam-sitting caveat");
const evSemData = campusCal?.evenSemester2027;
ok(evSemData?.reference === "APS/05/2494" && evSemData?.dated === "2026-12-10" && evSemData?.start === "2027-01-07" &&
  evSemData?.lastClassDay === "2027-05-13" && evSemData?.teachingDays === 71.5 &&
  evSemData?.prepStart === "2027-05-22" && evSemData?.prepEnd === "2027-05-30" &&
  evSemData?.examsStart === "2027-05-31" && evSemData?.examsEnd === "2027-06-11" &&
  evSemData?.mse1Start === "2027-03-15" && evSemData?.mse2Start === "2027-05-14" &&
  /B\. Tech Semester 2/.test(evSemData?.scope || "") && /Applied Sciences/.test(evSemData?.department || ""),
  "bundled campus data includes Even Semester 2026–27 B.Tech Sem 2 dept calendar APS/05/2494 (07 Jan 2027 start, 13 May last day, ESE 31 May–11 Jun)");
ok(ds.tentative.tabs.length === meta.counts.datesheetTabs, "meta datesheetTabs matches data");
ok(ds.provisional.programmes.length === meta.counts.provisionalProgrammes, "meta provisionalProgrammes matches data");
ok(syl.courses.length === meta.counts.syllabusCourses, "meta syllabusCourses matches data");
ok(fy.courses.length === meta.counts.firstYearCourses, "meta firstYearCourses matches data");
ok(fac.records.length === meta.counts.faculty, "meta faculty matches data");
ok(po.papers.length === meta.counts.officialPapers, "meta officialPapers matches data");
ok(roster.students.length === meta.counts.rosterStudents, "meta rosterStudents matches data");
ok(roster.sections.length === meta.counts.rosterSections, "meta rosterSections matches data");
ok(arc.total === 11001 && arc.sessions.length === 33, "archive total/sessions match 11,001 / 33");
ok(arc.sessions.reduce((n, s) => n + s.items.length, 0) === arc.total, "archive session items sum to total");

// timetable sanity: every entry parses to day/start/end/subject/teacher/room
let badTT = 0, totalEntries = 0;
for (const g of [...Object.values(tt.subGroups), ...Object.values(tt.classGroups)]) {
  for (const e of g.entries) {
    totalEntries++;
    if (!e.day || !Number.isFinite(e.start) || !Number.isFinite(e.end) || !(e.end > e.start) || !e.subject || !e.teacher || !e.room) badTT++;
  }
}
ok(badTT === 0, "timetable entries complete (0 unparsed)", `${badTT} bad of ${totalEntries}`);
ok(Boolean(tt.subGroups.ECB1) && tt.subGroups.ECB1.entries.length > 10, "ECB1 subgroup timetable present");
ok(tt.rooms && Object.keys(tt.rooms).length >= 70, "room timetable present");

// aggregated official room timetables (8 departmental room exports)
const rtNames = Object.keys(rt.rooms || {});
const rtSources = rt.sources || [];
const rtSourceIds = ["appsc", "cse", "ece", "ee", "me", "ce", "it", "mca"];
const rtEntryCount = rtNames.reduce((n, k) => n + (rt.rooms[k].entries || []).length, 0);
const rtZeroRooms = rtNames.filter((k) => (rt.rooms[k].entries || []).length === 0);
ok(rtNames.length === 159 && meta.counts.rooms === 159 && rt.stats.uniqueRooms === 159,
  "aggregated room timetables keep 159 canonical rooms and meta.counts.rooms matches");
ok(rtSources.length === 8 && meta.counts.roomSources === 8 &&
  rtSourceIds.every((id) => rtSources.some((s) => s.id === id && s.url && s.page && s.fetVersion && s.generatedAt && s.generatedLabel && s.department)) &&
  rtSources.every((s) => /^https:\/\/(?:[a-z0-9-]+\.)*gndec\.ac\.in\//i.test(s.url) &&
    /^https:\/\/(?:[a-z0-9-]+\.)*gndec\.ac\.in\//i.test(s.page) && s.fetchStatus && s.tables > 0 && s.entries > 0) &&
  !rtSources.some((s) => /MBA/i.test(`${s.label} ${s.department}`) || /mba/i.test(s.id)),
  "room exports record all 8 official departments with HTTPS official export/page links, FET version and export date; no MBA export is invented");
ok(rt.stats.rawTables === 329 && rt.stats.rawRooms === 220 && rt.stats.rawEntries === 2902 &&
  rt.stats.entries === 2521 && rtEntryCount === 2521 && meta.counts.roomEntries === 2521 &&
  rt.stats.mergedEntries === 381 && (rt.duplicates || []).length === 381 &&
  rt.stats.unparsedCells === 0 && rtSources.every((s) => s.unparsedCells === 0),
  "room parser keeps 2,521 entries from 2,902 raw cells (329 tables/220 raw labels), merges 381 duplicate matches and leaves 0 unparsed cells");
ok(rt.stats.conflicts === 14 && meta.counts.roomConflicts === 14 && (rt.conflicts || []).length === 14 &&
  rt.conflicts.every((c) => c.id && c.room && c.day && Number.isFinite(c.start) && c.end > c.start &&
    c.entries.length >= 2 && new Set(c.entries.map((e) => e.sourceId)).size >= 2) &&
  rt.conflicts.some((c) => c.room === "F101" && c.day === "Tuesday" && c.start === 870 && c.id === "conflict-1") &&
  rt.rooms.F102.conflictIds.length === 2 && rt.rooms.F101.conflictIds.includes("conflict-1") &&
  rt.conflicts.every((c) => rt.rooms[c.room]?.conflictIds.includes(c.id) &&
    c.entries.every((e) => rt.rooms[c.room].entries.some((x) => x.conflictId === c.id && x.sourceId === e.sourceId && x.subject === e.subject))),
  "all 14 genuine source conflicts stay visible and are cross-linked from their room records");
let rtBadEntries = 0, rtBadSources = 0, rtBadDays = 0, rtAliasCount = 0;
for (const key of rtNames) {
  const room = rt.rooms[key];
  if (room.name !== key || !Array.isArray(room.entries) || !Array.isArray(room.rawNames) || !Array.isArray(room.aliases)) rtBadEntries++;
  if (!room.sourceIds?.length || !room.sourceIds.every((id) => rtSources.some((s) => s.id === id))) rtBadSources++;
  if (room.entries.some((e) => !["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].includes(e.day) ||
    !Number.isFinite(e.start) || !Number.isFinite(e.end) || !(e.end > e.start) ||
    !e.subject || typeof e.teacher !== "string" || !e.sourceId || e.room !== key)) rtBadEntries++;
  if (room.aliases.some((a) => a === key)) rtAliasCount++;
}
ok(rtBadEntries === 0 && rtBadSources === 0 && rtBadDays === 0 && rtAliasCount === 0,
  "every aggregated room entry is complete, day-bounded, source-linked and canonical (blank teachers preserved as published)", JSON.stringify({ rtBadEntries, rtBadSources, rtBadDays, rtAliasCount }));
ok(rtNames.every((k) => rt.rooms[k].sourceIds.every((id) => rt.rooms[k].rawBySource?.[id]?.length)),
  "every room keeps its per-source official raw labels");
ok(rt.rooms["A9 (AUTOMOBILE BLOCK)"]?.entries.length === 18 &&
  rt.rooms["A9 (AUTOMOBILE BLOCK)"].rawBySource.appsc.includes("A9 (AUTOMOBILE BLOCK)") &&
  rt.rooms["A9 (AUTOMOBILE BLOCK)"].rawBySource.ece.includes("A9(AUTOMOBILE BLOCK)") &&
  rt.rooms["A9 (AUTOMOBILE BLOCK)"].aliases.includes("A9(AUTOMOBILE BLOCK)"),
  "cross-department room label variants collapse into one canonical A9 record with raw labels preserved");
ok(rt.rooms["CAD LAB (MCA)"]?.sourceIds.join() === "mca" && rt.rooms["CAD LAB (ME)"]?.sourceIds.join() === "me" &&
  rt.rooms["CAD LAB (MCA)"].rawBySource.mca.includes("CAD LAB") && rt.rooms["CAD LAB (ME)"].rawBySource.me.includes("CAD LAB") &&
  rt.rooms["CG LAB (CSE)"] && rt.rooms["CG LAB (MCA)"] && rt.rooms["CG LAB (ME)"] &&
  rt.rooms["SOM LAB (CE)"] && rt.rooms["SOM LAB (ME)"],
  "generic lab labels stay scoped by source department instead of being merged into one room");
ok(rtZeroRooms.length === 11 && rt.stats.emptyRooms === 11 &&
  ["BEEE/L", "Central Library", "DEPTT LIB", "DOMS LAB", "F102 (AUTOMOBILE BLOCK)", "F103 AE BLOCK", "F104 AE BLOCK", "F115", "F117", "G9", "R&D/L"]
    .every((n) => rtZeroRooms.includes(n)),
  "all 11 zero-entry official room labels are retained rather than dropped");
ok(/MBA room schedules are not published/i.test(rt.note) && /not invented/i.test(rt.note),
  "room snapshot explicitly states MBA room schedules are not published and not invented");
ok(Array.isArray(rt.daySlots) && rt.daySlots.length === 9 &&
  rt.daySlots.every((s, i) => s.start === 510 + i * 60 && s.end === s.start + 60) &&
  JSON.stringify([...rt.stats.days].sort()) === JSON.stringify(["Friday", "Monday", "Thursday", "Tuesday", "Wednesday"]),
  "room snapshot exposes the nine 08:30–17:30 day slots and Monday–Friday export days");

// roster record Kaushik Jain (used for URN lookup test, no fabrication)
const kaushik = roster.students.find((s) => s.crn === "2617070");
ok(Boolean(kaushik), "roster contains CRN 2617070");
if (kaushik) {
  ok(kaushik.name === "Kaushik Jain" && kaushik.reg === "26011000" && kaushik.sub === "ECB1" && kaushik.group === "ECBM1" && kaushik.mentor === "Dr. Chahat Jain" && kaushik.venue === "G6",
    "roster record fields match official PDF values", JSON.stringify(kaushik));
  ok(kaushik.academicGroup === "ECBM1" && kaushik.mentorPhone === "7837005620" && kaushik.mentorVenue === "G6",
    "roster preserves mentoring group, mentor phone and mentor venue from raw PDF data", JSON.stringify(kaushik));
}
ok(roster.students.every((s) => !("urn" in s) && s.academicGroup && s.mentorPhone && s.mentorVenue), "every roster record carries its published academic group and mentor contact fields");
const ecb1Section = roster.sections.find((s) => s.key === "ECB1");
ok(Boolean(ecb1Section) && ecb1Section.mentorPhones.includes("7837005620") && ecb1Section.academicGroups.includes("ECBM1") && ecb1Section.mentorPhones.length === ecb1Section.mentors.length,
  "roster section summaries carry mentor phones and academic groups");
const urnEntries = Object.entries(roster.urnMap);
const rosterCrnSet = new Set(roster.students.map((s) => s.crn));
ok(urnEntries.length === 65 && roster.urnMap["2617070"] === "2603798" && roster.urnMap["2615231"] === "2603422" &&
  urnEntries.every(([crn, urn]) => rosterCrnSet.has(crn) && /^\d{7}$/.test(urn) && crn !== urn) &&
  new Set(urnEntries.map(([, urn]) => urn)).size === urnEntries.length,
  "verified URN map has exactly 65 unique CRN-to-URN pairs, all matched to roster CRNs and never overlapping identifiers");
ok(!("urn" in (kaushik || {})) && roster.students.every((s) => !("urn" in s)),
  "verified URNs live only in urnMap, never fabricated on roster records");
ok(roster.students.every((s) => !("phone" in s) && !("dob" in s) && !("mobile" in s)), "roster strips sensitive fields");
ok(fy.courses.some((c) => c.code === "BSC101" && c.title === "Physics" && c.credits === 5), "first-year scheme BSC101 Physics 5 credits present");
const fyByCode = new Map(fy.courses.map((c) => [c.code, c]));
ok(fy.courses.length === 12 && fy.syllabusPages.length === 33 &&
  fyByCode.get("BSC101")?.units?.length === 6 && fyByCode.get("BSC102")?.units?.length === 4 &&
  fyByCode.get("ESC103")?.units?.length === 7 && fyByCode.get("HSMC102")?.units?.length === 7 &&
  fyByCode.get("LESC104")?.experiments?.length === 7 && fyByCode.get("MPD101")?.syllabusContentType === "not-indexed" &&
  (fyByCode.get("MPD101")?.units?.length || 0) === 0,
  "first-year scheme has all 12 official courses with 33 cleaned syllabus pages, indexed units, 7 lab experiments and honest MPD101 not-indexed status");
const sylIndexed = syl.courses.filter((c) => Array.isArray(c.units) && c.units.length);
ok(syl.courses.length === 312 && sylIndexed.length === 127 &&
  sylIndexed.reduce((n, c) => n + c.units.length, 0) === 714 && syl.sources.length === 19 &&
  syl.courses.find((c) => c.code === "CCS104")?.units?.length === 7 &&
  new Set(syl.courses.map((c) => c.program)).size === 9 &&
  ["3", "4", "5", "6", "7", "8"].every((sem) => syl.courses.some((c) => String(c.semester) === sem)),
  "all-year/all-branch syllabus snapshot has 312 courses across 9 programmes, 127 indexed courses with 714 units and 19 official sources");
ok(ds.provisional.programmes.some((p) => p.code === "ECE" && p.entries.length > 0), "ECE provisional date sheet present");
ok(fac.records.every((r) => r.name && r.department), "faculty records have name + department");
ok(fac.records.filter((r) => r.photoUrl).length === 276 && fac.records.every((r) => !r.photoUrl || /^https:\/\/[^/]*gndec\.ac\.in\//i.test(r.photoUrl)),
  "official faculty photo URLs are preserved and restricted to HTTPS GNDEC hosts");
const facultyWithPhone = fac.records.filter((r) => r.phone);
ok(facultyWithPhone.length === 33 && facultyWithPhone.every((r) => r.phoneSource && /^https:\/\//.test(r.phoneSource) && r.phoneLabel),
  "all published faculty/mentor phones carry an official source and label");
const officialPhones = new Set();
for (const r of campus.contacts?.roles || []) { if (r.landline) officialPhones.add(r.landline); if (r.phone) officialPhones.add(r.phone); }
for (const p of campus.contacts?.people || []) { if (p.phone) officialPhones.add(p.phone); }
ok(facultyWithPhone.every((r) => officialPhones.has(r.phone)), "every faculty phone is backed by an official contact record");
ok((campus.contacts?.roles || []).length === 20 && (campus.contacts?.people || []).length === 34,
  "campus contacts include all 20 role contacts and 34 office contacts");

// verified campus locations snapshot
const loc = readJSON("data/locations.json");
ok(loc.places.length === 27 && loc.departments.length === 10 && loc.rooms.length === 36 && loc.notPublished.length === 7 && loc.sources.length === 25,
  "locations snapshot has 27 places, 10 departments, 36 rooms, 7 not-published limits and 25 sources",
  JSON.stringify({ places: loc.places.length, departments: loc.departments.length, rooms: loc.rooms.length, limits: loc.notPublished.length, sources: loc.sources.length }));
ok(meta.counts.locations === loc.places.length && meta.counts.locationRooms === loc.rooms.length, "meta counts match locations snapshot");
const locItems = [...loc.places, ...loc.departments, ...loc.rooms];
const gndecUrl = /^https:\/\/([a-z0-9-]+\.)*gndec\.ac\.in\//i;
ok(loc.sources.every((s) => gndecUrl.test(s.url)) && locItems.every((item) => item.status && (item.evidence || []).length > 0 && item.evidence.every((e) => gndecUrl.test(e.url))),
  "every location item carries official GNDEC source evidence only");
ok(locItems.every((item) => !item.source || loc.sources.some((s) => s.id === item.source)) &&
  locItems.every((item) => (item.evidence || []).every((e) => !e.source || loc.sources.some((s) => s.id === e.source))),
  "all location source references resolve to the source list");
const admissionPlace = loc.places.find((p) => p.id === "admission-cell");
const admissionPhones = ["89685-53073", "98159-03230", "98767-00810", "76965-21055", "99142-55011", "73472-00448"];
const admissionContactText = (admissionPlace?.contacts || []).map((c) => c.value).join(" | ");
ok(Boolean(admissionPlace) && admissionPlace.status === "not-published" && admissionPlace.locationPublished === false && admissionPlace.location === "" &&
  /no official room, floor or block/i.test(admissionPlace.summary) &&
  admissionPhones.every((p) => admissionContactText.includes(p)) && admissionContactText.includes("0161 5064704"),
  "Admission Cell publishes contacts but keeps room/floor/block honestly unpublished");
ok(loc.notPublished.some((n) => n.relatedId === "admission-cell" && /room, floor or block/i.test(`${n.topic} ${n.summary}`)),
  "Admission Cell location gap is listed in notPublished limits");
const libraryPlace = loc.places.find((p) => p.id === "central-library");
const libraryHoursText = (libraryPlace?.hours || []).map((h) => `${h.label} ${h.value} ${h.source}`).join(" | ");
ok(libraryPlace?.status === "partial" && libraryPlace.hours.length >= 3 &&
  /live library page/i.test(libraryHoursText) && /IB26 prospectus/i.test(libraryHoursText) &&
  /07:30 AM to 06:00 PM/.test(libraryHoursText) && /8:00 AM to 8:00 PM/.test(libraryHoursText),
  "Central Library preserves both conflicting official hours sources instead of merging them");
const libGround = libraryPlace?.levels?.find((l) => l.name === "Ground Floor");
const libFirst = libraryPlace?.levels?.find((l) => l.name === "First Floor");
ok(libraryPlace?.levels?.length === 2 && libGround?.areas?.length === 10 && libFirst?.areas?.length === 7 &&
  libGround.areas.some((a) => /OPAC/.test(a.name)) && libFirst.areas.some((a) => /Reference Section/.test(a.name)) &&
  /Stair symbols are marked on both the Ground Floor and First Floor/.test(libraryPlace.stairs?.value || "") &&
  /not mark a lift, ramp or step-free route/.test(libraryPlace.stairs?.value || "") &&
  loc.sources.some((s) => s.id === "libraryLayout") && loc.sources.some((s) => s.id === "libraryFloors"),
  "Central Library has official Ground/First Floor section layout, marked stairs and no-lift/ramp limits");
const blockPlaces = loc.places.filter((p) => p.category === "block");
ok(blockPlaces.length === 4 && ["admin-block", "electronics-block", "block-2", "block-3"].every((id) => blockPlaces.some((p) => p.id === id && p.status === "partial")) &&
  (blockPlaces.find((p) => p.id === "block-3")?.facts || []).some((f) => /G-12/.test(f.value) && /Block-3/.test(f.label)) &&
  (blockPlaces.find((p) => p.id === "block-2")?.facts || []).some((f) => /S-201/.test(f.value)),
  "verified block entries publish only official floor/room selections (Block-2, Block-3, Admin Block, Electronics Block)");
ok(loc.notPublished.some((n) => n.id === "campus-routes") && loc.notPublished.some((n) => n.id === "teacher-individual-offices") &&
  !/front main gate|Training & Placement|Seminar Hall|PG Block/i.test(`${admissionPlace.summary} ${admissionPlace.note} ${(admissionPlace.facts || []).map((f) => f.value).join(" ")}`),
  "location limits cover unpublished campus routes/lifts and teacher cabins; Admission Cell never publishes unverified gate/poster leads");
const appliedDept = loc.departments.find((d) => d.id === "applied");
const eceDept = loc.departments.find((d) => d.id === "ece");
const cseDept = loc.departments.find((d) => d.id === "cse");
const g12Room = loc.rooms.find((r) => r.room === "G-12");
const f107Room = loc.rooms.find((r) => r.room === "F107");
ok(appliedDept?.status === "published" && appliedDept.address.includes("First Floor, Admin Block") &&
  eceDept?.status === "published" && eceDept.address.includes("Ground Floor, Electronics Block"),
  "Applied Sciences and ECE published locations match official department pages");
ok(cseDept?.status === "partial" && !cseDept.floor && !cseDept.block && (cseDept.contacts || []).some((c) => c.value === "cse@gndec.ac.in"),
  "CSE department keeps its floor/block unpublished and does not guess");
ok(g12Room?.status === "published" && g12Room.location === "Ground Floor, Block-3" && g12Room.floor === "Ground Floor" && g12Room.block === "Block-3",
  "room G-12 published location is Ground Floor, Block-3");
ok(f107Room?.status === "partial" && !f107Room.floor && !f107Room.block && /does not print a floor or block/i.test(f107Room.note || ""),
  "room F107 stays partial when the official PDF does not print floor/block");
ok(loc.rooms.filter((r) => r.status === "published").every((r) => r.floor && r.block && r.location),
  "every published room carries floor, block and location");
ok(loc.college?.address?.includes("Gill Park, Gill Road, Ludhiana 141006") &&
  (loc.college.mapLinks || []).length === 2 &&
  loc.college.mapLinks.some((m) => /maps\.google\.com/.test(m.url)) && loc.college.mapLinks.some((m) => /openstreetmap\.org/.test(m.url)),
  "college address and both official Google/OSM map links are preserved");
ok((libraryPlace?.facts || []).some((f) => /Ground Floor/.test(f.value)) &&
  (loc.places.find((p) => p.id === "training-placement-cell")?.summary || "").length > 0,
  "library inside location and T&P cell facts are present");

// curated dated college facts and transcribed exam notices
const college = readJSON("data/college.json");
const examN = readJSON("data/exam-notices.json");
ok(college.checkedAt === "2026-11-24" && Object.keys(college.sources || {}).length === 9 &&
  Object.values(college.sources).every((s) => gndecUrl.test(s.url) && s.url.startsWith("https://")),
  "college knowledge snapshot is dated 2026-11-24 and all 9 sources are official HTTPS GNDEC pages");
ok(college.programs.btech.length === 7 && college.programs.mtech.length === 7 && college.programs.other.length === 7 &&
  meta.counts.collegePrograms === 21 &&
  college.programs.btech.some((p) => p.name === "Computer Science and Engineering" && p.intake === 300) &&
  college.programs.btech.some((p) => p.name === "Civil Engineering" && p.intake === 120) &&
  college.programs.other.some((p) => /B\.Arch/.test(p.name) && p.intake === 40),
  "college snapshot carries 7 B.Tech, 7 M.Tech and 7 other programmes with published intakes");
ok(college.identity.establishedYear === 1956 && college.identity.trust === "Nankana Sahib Education Trust" &&
  college.identity.foundationStone?.dateText === "8 April 1956" &&
  /Autonomous Status in 2012/.test(college.identity.autonomousStatus || "") &&
  /I\.K\. Gujral Punjab Technical University/.test(college.identity.affiliatingUniversity || ""),
  "college identity facts match the official history/UGC disclosure snapshot");
ok(college.hostel.boysHostels === 3 && college.hostel.girlsHostels === 1 &&
  /availability/i.test(college.hostel.availabilityNote || "") && /do not include current vacancy/i.test(college.hostel.liveNote || ""),
  "hostel snapshot preserves 3 boys + 1 girls hostels and honest availability limits");
ok(college.facilities.items.includes("Swimming pool") && college.facilities.items.includes("Gurdwara Sahib") &&
  /dated/i.test(college.facilities.datedNote || ""),
  "facilities snapshot is source-dated and does not claim live status");
ok(examN.mse.sessions.length === 20 && meta.counts.mseSessions === 20 &&
  /transcribed/i.test(examN.mse.sourceLabel) && /verify/i.test(examN.mse.provenanceNote) &&
  examN.mse.sessions.every((s) => s.date && Number.isFinite(s.start) && s.end > s.start && s.title && s.sections?.length && s.sourceNote),
  "MSE-II snapshot keeps 20 transcribed sittings with explicit provenance and timing validation");
ok(examN.eseCentres.allocations.length === 3 && meta.counts.eseCentres === 3 &&
  examN.eseCentres.notice.sourceNumber === "COE/111/977" && examN.eseCentres.notice.date === "2026-11-30" &&
  /does not give an individual student's exact room or seat/i.test(examN.eseCentres.notice.scopeNote) &&
  /transcribed/i.test(examN.eseCentres.notice.sourceLabel) &&
  examN.eseCentres.allocations.every((a) => a.number && a.name && a.rooms.length && a.programmes.length && a.aliases.length),
  "ESE centre snapshot keeps 3 transcribed programme/room allocations and never claims individual seats");

// no personal mobile label leaks from faculty phoneSource? directory phone is allowed only when published
ok(po.papers.every((p) => /^https:\/\//.test(p.url)), "official question bank URLs are https");

/* ---------- 3. Compass Brain behaviour (Node harness with local fetch stub) ---------- */
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const path = join(PUB, String(url).replace(/^https?:\/\/[^/]+\//, "").replace(/^\/+/, ""));
  const txt = readFileSync(path, "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(txt) };
};
const {
  loadCore, data, MENTORING_SUBJECT, applyMentoringOverride, effectiveSchedule, getGroupSchedule, scheduleForGroup, allGroups,
  BELL_PERIODS, teacherDirectory, officialRoleContacts, teacherByKey, searchTeachers, teacherDepartments, findTeacherRowsByName,
  teacherEntriesOn, teacherFreeBellPeriods, teacherLiveStatus,
  locationDataset, findLocationPlace, findLocationDepartment, findLocationRoom, findLocationByTimetableRoom, roomLocationSummary, searchLocations,
  urnForStudent, findRosterByQuery, academicCalendar, academicPeriods, academicPeriodForProfile, evenSemesterCalendar,
  isFirstYear, examsForProfile, examStatusForProfile, examNextSteps, postExamBreak, guestBreakState,
  roomList, roomInfo, resolveRoomName, roomAliases, roomConflicts, roomSources, roomDaySlots, roomStateAt, roomEntrySources
} = await import("../public/js/data.js");
const brain = await import("../public/js/brain.js");
const { store } = await import("../public/js/store.js");
await loadCore();

// aggregated room selectors
ok(roomList().length === 159 && roomList().includes("A9 (AUTOMOBILE BLOCK)") && roomList().includes("Central Library") &&
  roomSources().length === 8 && roomDaySlots().length === 9 && roomConflicts().length === 14,
  "room selectors expose 159 rooms, 8 official sources, 9 slots and 14 conflicts");
ok(resolveRoomName("A9(AUTOMOBILE BLOCK)") === "A9 (AUTOMOBILE BLOCK)" &&
  resolveRoomName("G-1") === "G1" && resolveRoomName("F-103") === "F103" &&
  resolveRoomName("COMP/L(EC)") === "COMP LAB EC" &&
  resolveRoomName("F102 AUTO BLK") === "F102 (AUTOMOBILE BLOCK)" &&
  resolveRoomName("CAD LAB") === null && resolveRoomName("CG LAB") === null && resolveRoomName("SOM LAB") === null &&
  resolveRoomName("ZZ999") === null,
  "room alias resolution maps official punctuation variants but refuses ambiguous shared lab labels");
const a9Info = roomInfo("A9(AUTOMOBILE BLOCK)");
ok(a9Info?.name === "A9 (AUTOMOBILE BLOCK)" && a9Info.entries.length === 18 &&
  roomAliases("A9 (AUTOMOBILE BLOCK)").includes("A9(AUTOMOBILE BLOCK)") &&
  a9Info.rawBySource.appsc.includes("A9 (AUTOMOBILE BLOCK)") && a9Info.rawBySource.ece.includes("A9(AUTOMOBILE BLOCK)"),
  "roomInfo resolves aliases and preserves raw per-source labels");
const f101Tue = roomStateAt("F101", "Tuesday", 870);
const f101Tue2 = roomStateAt("F-101", "Tuesday", 885);
ok(f101Tue.busy && f101Tue2.busy && f101Tue.busy.day === "Tuesday" && f101Tue2.room === "F101" &&
  f101Tue.conflicts.includes("conflict-1") && roomEntrySources(f101Tue.busy).length >= 1,
  "room state at a future day/time marks the slot busy and resolves aliases");
const f101Mon = roomStateAt("F101", "Monday", 570);
ok(f101Mon.busy && f101Mon.busy.subject && f101Mon.nextToday && f101Mon.nextToday.start > 570 &&
  roomEntrySources(f101Mon.busy).length >= 1,
  "room state returns current and next class with entry sources");
const centralLib = roomStateAt("Central Library", "Monday", 570);
ok(centralLib.today.length === 0 && centralLib.busy === null && centralLib.entries.length === 0,
  "zero-entry official room resolves with no classes and stays available");
ok(roomInfo("F101").conflictIds.includes("conflict-1") && roomInfo("F102").conflictIds.length === 2 &&
  roomInfo("F102").entries.some((e) => e.conflictId === "conflict-2"),
  "conflict flags surface through roomInfo and room entries");
ok(academicCalendar()?.periods?.length === 3 && academicPeriods().length === 3 && academicCalendar().source.reference === "AS/81/2745",
  "data selectors expose the official academic calendar periods and reference");
const evSemSel = evenSemesterCalendar();
ok(evSemSel?.start === "2027-01-07" && evSemSel?.reference === "APS/05/2494" && evSemSel?.dated === "2026-12-10" &&
  evSemSel?.lastClassDay === "2027-05-13" && evSemSel?.teachingDays === 71.5 &&
  evSemSel?.prepStart === "2027-05-22" && evSemSel?.prepEnd === "2027-05-30" &&
  evSemSel?.examsStart === "2027-05-31" && evSemSel?.examsEnd === "2027-06-11" &&
  /B\. Tech Semester 2/.test(evSemSel.scope || ""),
  "evenSemesterCalendar selector exposes B.Tech Semester 2 dept calendar APS/05/2494 with Jan–Jun 2027 key dates");
const calFirstProf = academicPeriodForProfile({ branch: "CSE", semester: "1", year: "first" }, new Date(2026, 10, 27));
const calContProf = academicPeriodForProfile({ branch: "ME", semester: "5" }, new Date(2026, 10, 20));
const calLeetProf = academicPeriodForProfile({ branch: "BVOC", semester: "1" }, new Date(2026, 11, 10));
const calGuest = academicPeriodForProfile(null, new Date(2026, 11, 24));
ok(calFirstProf?.period?.kind === "first" && calFirstProf.stage?.id === "prep" &&
  calContProf?.period?.kind === "continuing" && calContProf.stage?.id === "classes" &&
  calLeetProf?.period?.kind === "leet" && calLeetProf.stage?.id === "exams" &&
  calGuest?.period === null && calGuest?.periods?.length === 3 && calFirstProf.source?.reference === "AS/81/2745",
  "academicPeriodForProfile selects first-year / continuing / LEET periods and stages deterministically");

ok(brain.brainMeta.usesLLM === false && brain.brainMeta.usesEmbeddings === false && brain.brainMeta.usesExternalInference === false, "Compass Brain declares no LLM/embeddings/external inference");
const brainSrc = readFileSync(join(PUB, "js/brain.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/usesEmbeddings\s*:\s*false/g, "");
ok(!/openai|anthropic|gemini|fetch\(|XMLHttpRequest|WebSocket|embedding/i.test(brainSrc), "brain.js contains no inference/network client code");
const kaushikUrn = urnForStudent({ crn: "2617070", reg: "26011000" });
const mohitUrn = urnForStudent({ crn: "2615231", reg: "26012797" });
const unmatchedRosterStudent = roster.students.find((s) => !roster.urnMap[s.crn]);
ok(kaushikUrn === "2603798" && mohitUrn === "2603422" && unmatchedRosterStudent && urnForStudent(unmatchedRosterStudent) === "",
  "urnForStudent resolves verified Kaushik/Mohitveer pairs and leaves unmatched students blank");
ok(findRosterByQuery("2603798").some((s) => s.crn === "2617070") && findRosterByQuery("2603422").some((s) => s.crn === "2615231") &&
  findRosterByQuery("2617070").some((s) => s.urn === "2603798"),
  "roster search finds students by verified URN and returns the mapped URN with CRN matches");

/* deterministic calculator + language helpers */
const calcMod = await import("../public/js/calculators.js");
const langMod = await import("../public/js/language.js");
ok(calcMod.evaluateExpression("2+3*4").value === 14 && calcMod.evaluateExpression("(10+5)/3").value === 5 &&
  calcMod.evaluateExpression("2^10").value === 1024 && calcMod.percentageOf(20, 150).value === 30,
  "bounded calculator evaluates precedence, parentheses, powers and percentages without eval");
ok(!calcMod.evaluateExpression("1/0").ok && !calcMod.evaluateExpression("9^99999").ok &&
  !calcMod.evaluateExpression("2+").ok && !calcMod.evaluateExpression("alert(1)").ok &&
  !calcMod.evaluateExpression("1+".repeat(80) + "1").ok,
  "calculator rejects division by zero, huge exponents, malformed or non-arithmetic input");
ok(calcMod.cgpaToPercentage(8.2, "9.5").formatted === "77.9" &&
  calcMod.cgpaToPercentage(8.5, "ten").formatted === "85" &&
  calcMod.percentageToCgpa(82, "aicte").formatted === "8.7" &&
  /No official GNDEC\/PTU conversion rule is bundled/.test(calcMod.cgpaToPercentage(8.2).note),
  "CGPA conversions support explicit arithmetic rules with official-rule disclaimer");
ok(calcMod.sgpaFromCredits([{ credits: 4, gradePoints: 9 }, { credits: 3, gradePoints: 8 }, { credits: 2, gradePoints: 7 }]).formatted === "8.22" &&
  !calcMod.sgpaFromCredits([{ credits: 4, gradePoints: 11 }]).ok && !calcMod.sgpaFromCredits([]).ok,
  "SGPA calculator uses credit-weighted grade points and validates the 10-point scale");
ok(calcMod.attendanceStats(30, 40, 75).meets === true && calcMod.attendanceStats(20, 40, 75).attendNeeded === 40 &&
  calcMod.attendanceStats(35, 40, 75).skipAllowed === 6 && !calcMod.attendanceStats(40, 30, 75).ok &&
  !calcMod.attendanceStats(0, 0, 75).ok,
  "attendance calculator computes percentage, target gap and skippable classes with validation");

/* study tools: free-window maths, attendance helpers, offline .ics export */
const studyMod = await import("../public/js/study.js");
const sampleBounds = { start: 510, end: 980 };
const mondayRows = [
  { day: "Monday", start: 570, end: 630, subject: "MATH I", room: "A9", teacher: "Teacher A", type: "L" },
  { day: "Monday", start: 750, end: 810, subject: "PHYSICS", room: "A6", teacher: "Teacher B", type: "L" }
];
const freeMon = studyMod.freeWindows(mondayRows, "Monday", sampleBounds);
ok(freeMon.length === 3 && freeMon[0].start === 510 && freeMon[0].end === 570 && freeMon[1].start === 630 && freeMon[1].end === 750 && freeMon[2].start === 810 && freeMon[2].end === 980 &&
  studyMod.isFreeAt(mondayRows, "Monday", 600) === false && studyMod.isFreeAt(mondayRows, "Monday", 700) === true &&
  studyMod.dayBounds(mondayRows, "Monday")?.start === 570,
  "free windows merge busy classes and expose gaps inside expected college timings");
const sharedMon = studyMod.sharedFreeWindows(mondayRows, [{ day: "Monday", start: 600, end: 700, subject: "OTHER" }], "Monday", sampleBounds);
ok(sharedMon.some((w) => w.start === 510 && w.end === 570) && sharedMon.some((w) => w.start === 700 && w.end === 750) &&
  sharedMon.some((w) => w.start === 810 && w.end === 980) && !sharedMon.some((w) => w.start >= 600 && w.end <= 650),
  "shared free windows intersect two groups' free periods without inventing slots");
ok(studyMod.parseAttendanceInput(" Physics ", "12", "20").ok && !studyMod.parseAttendanceInput("", "1", "2").ok &&
  !studyMod.parseAttendanceInput("Maths", "25", "20").ok && !studyMod.parseAttendanceInput("Maths", "1.5", "20").ok &&
  !studyMod.parseAttendanceInput("Maths", "-1", "20").ok && !studyMod.parseAttendanceInput("x".repeat(61), "1", "2").ok,
  "attendance input validation rejects empty, fractional, out-of-range and overlong entries");
ok(studyMod.markAttendanceSubject({ id: "s1", name: "PHYSICS", attended: 3, total: 5 }, "present").attended === 4 &&
  studyMod.markAttendanceSubject({ id: "s1", name: "PHYSICS", attended: 3, total: 5 }, "absent").total === 6 &&
  studyMod.attendanceOverall([{ attended: 30, total: 40 }, { attended: 10, total: 20 }], 75).currentFormatted === "66.67" &&
  studyMod.normalizeLeadMinutes(15) === 15 && studyMod.normalizeLeadMinutes(999) === 10 && studyMod.normalizeWeeks(4) === 4 && studyMod.normalizeWeeks(3) === 8,
  "attendance marking and overall sums stay bounded and deterministic");
const testIcs = studyMod.buildTimetableIcs(mondayRows, {
  group: "ECB1", weeks: 4, leadMinutes: 10, startDate: new Date(2026, 11, 28), now: new Date(Date.UTC(2026, 11, 28, 6, 0, 0)),
  holidays: [{ date: "2026-12-28", name: "Test Holiday", category: "Public holiday" }, { date: "2027-01-04", name: "Half Day", category: "Half-day holiday" }]
});
ok(testIcs.ok && testIcs.eventCount === 6 && testIcs.skippedHolidays === 1 &&
  /BEGIN:VCALENDAR/.test(testIcs.ics) && /X-WR-TIMEZONE:Asia\/Kolkata/.test(testIcs.ics) &&
  /DTSTART;TZID=Asia\/Kolkata:20270104T093000/.test(testIcs.ics) && !/DTSTART;TZID=Asia\/Kolkata:20261228/.test(testIcs.ics) &&
  /BEGIN:VALARM/.test(testIcs.ics) && /TRIGGER:-PT10M/.test(testIcs.ics) && /END:VCALENDAR/.test(testIcs.ics),
  "calendar export creates timed events, skips public holidays but keeps half-days, and adds alarms");
ok(studyMod.buildTimetableIcs([], { group: "ECB1" }).ok === false &&
  studyMod.icsEscape("A, B; C\\D\nE") === "A\\, B\\; C\\\\D\\nE",
  "calendar export returns no empty calendar and escapes ICS text safely");
ok(langMod.normalizeCampusQuery("mera timetable dikhao") === "my timetable show" &&
  langMod.normalizeCampusQuery("where is addmission cell") === "where is admission cell" &&
  langMod.normalizeCampusQuery("time table") === "timetable" &&
  langMod.hasIndicScript("\u092E\u0947\u0930\u093E") && langMod.hasIndicScript("\u0A2E\u0A47\u0A30\u0A3E") &&
  !langMod.hasIndicScript("mera timetable") &&
  langMod.editDistance("admission", "addmission", 2) === 1 &&
  langMod.diceSimilarity("timetable", "timetabel") > 0.7 &&
  langMod.replaceWordNumbers("attend twenty of thirty classes") === "attend 20 of 30 classes",
  "deterministic language helper handles Hinglish, typos, Indic scripts and bounded fuzzy helpers");

/* ---------- 3a0. Teacher directory + location helpers ---------- */
const NOW = new Date(2026, 11, 16, 10, 5, 0); // Wed 16 Dec 2026, 10:05 local
const td = teacherDirectory();
ok(td.length === 314 && td.filter((r) => r.hasTimetable).length === 99 && td.filter((r) => r.hasDirectory).length === 277 &&
  td.filter((r) => r.hasMentoring).length === 45 &&
  td.filter((r) => r.hasMentoring && !r.hasTimetable && !r.hasDirectory).length === 10 &&
  td.filter((r) => r.hasDirectory && !r.hasTimetable && !r.hasMentoring).length === 195,
  "teacher directory merges 314 records: 99 timetable, 277 directory, 45 mentoring (10 mentor-only, 195 directory-only)",
  JSON.stringify({ rows: td.length, timetable: td.filter((r) => r.hasTimetable).length, directory: td.filter((r) => r.hasDirectory).length, mentoring: td.filter((r) => r.hasMentoring).length }));
ok(new Set(td.map((r) => r.key)).size === td.length && td.every((r) => r.key && r.name && Array.isArray(r.entries) && Array.isArray(r.mentoring)),
  "teacher directory keys are unique and rows carry complete shapes");
const mentoringAssignments = td.flatMap((r) => (r.mentoring || []).map((m) => `${r.key}|${m.academicGroup}|${m.venue}|${m.phone}|${(m.sections || []).join(",")}|${(m.subsections || []).join(",")}`));
ok(mentoringAssignments.length === 50 && new Set(mentoringAssignments).size === 50,
  "teacher directory has all 50 distinct published mentoring assignments", String(mentoringAssignments.length));
const chahatRow = td.find((r) => (r.mentorGroups || []).includes("ECBM1"));
ok(Boolean(chahatRow) && /CHAHAT JAIN/i.test(chahatRow.name) && chahatRow.mentorPhones.includes("7837005620") && chahatRow.mentorVenues.includes("G6"),
  "mentoring group ECBM1 maps to Dr. Chahat Jain at venue G6 with published phone");
const tdPhones = td.filter((r) => r.phone);
ok(tdPhones.length > 0 && tdPhones.every((r) => (r.phones || []).length > 0 &&
  r.phones.every((p) => p.value && p.label && gndecUrl.test(p.source))),
  "every teacher phone carries an official label and GNDEC source");
const roles = officialRoleContacts();
ok(roles.length === 20 && roles.filter((r) => r.teacherKey).length === 15,
  "official role contacts include 20 roles with 15 linked to teacher directory records",
  JSON.stringify({ roles: roles.length, linked: roles.filter((r) => r.teacherKey).length }));
const roleConflicts = roles.filter((r) => r.conflict);
ok(roleConflicts.length === 2 && roleConflicts.some((r) => r.role === "Dean (Alumni)") && roleConflicts.some((r) => r.role === "Chief Warden") &&
  roleConflicts.every((r) => /different holders/i.test(r.conflict) && /^https:\/\//.test(r.conflictSource || "")),
  "conflicting official role pages are preserved for Dean (Alumni) and Chief Warden");
const principalRole = roles.find((r) => r.role === "Principal");
ok(principalRole?.name === "Dr. Sehijpal Singh" && principalRole.landline === "0161-5064501" &&
  principalRole.email === "principal@gndec.ac.in" && principalRole.teacherKey === "fac:7",
  "Principal official role contacts are linked to directory record fac:7");
const tpoRole = roles.find((r) => r.role === "Training & Placement Officer");
ok(tpoRole?.name === "Pf. Gagandeep Singh Sodhi" && tpoRole.landline === "0161-2501106" && tpoRole.email === "tpo@gndec.ac.in",
  "TPO official role contact is present");
ok(findTeacherRowsByName("Dr. Rajbir Kaur").length === 2 && findTeacherRowsByName("Mandeep Kaur").length === 5 &&
  findTeacherRowsByName("Er. Gurleen Kaur").length === 3,
  "ambiguous teacher names return all separate published records without merging");
const nishaRow = findTeacherRowsByName("Nisha")[0];
ok(nishaRow?.key === "fac:377" && nishaRow.name === "NISHA MASSON", "unique partial name Nisha resolves to NISHA MASSON");
const jasRows = findTeacherRowsByName("Dr. Jasmeet Kaur");
const jasRow = jasRows[0];
ok(jasRows.length === 1 && jasRow?.key === "fac:469" && jasRow.name === "DR. JASMEET KAUR DAYAL",
  "Jasmeet Kaur resolves to one directory-linked timetable record");
ok(BELL_PERIODS.length === 8 && teacherEntriesOn(jasRow.entries, "Monday").length === 3 &&
  teacherFreeBellPeriods(jasRow.entries, "Monday").length === 5 &&
  teacherEntriesOn(jasRow.entries, "Thursday").length === 4 && teacherFreeBellPeriods(jasRow.entries, "Thursday").length === 4,
  "official 8 bell periods compute 3/5 Monday and 4/4 Thursday for Jasmeet Kaur");
const liveNow = teacherLiveStatus(jasRow.entries, NOW);
ok(liveNow.state === "next" && /No class listed now/.test(liveNow.label) && liveNow.next?.subject === "PHYSICS" &&
  liveNow.next?.start === 690 && liveNow.next?.room === "F107",
  "teacher live status uses only the published timetable");
const liveHoliday = teacherLiveStatus(jasRow.entries, new Date(2026, 11, 25, 10, 0, 0));
ok(liveHoliday.state === "holiday" && /Holiday/.test(liveHoliday.label), "teacher live status respects official holidays");
ok(teacherDepartments().includes("Information Technology") && teacherDepartments().includes("Applied Science") &&
  searchTeachers("", { filter: "mentoring" }).length === 45 && searchTeachers("", { department: "Information Technology" }).length === 24,
  "teacher department filters and mentor filter return expected counts");
ok(locationDataset().places.length === 27 && locationDataset().sources.length === 25 &&
  findLocationPlace("admission cell")?.id === "admission-cell" && findLocationPlace("library")?.id === "central-library" &&
  findLocationPlace("not a real place") === null,
  "location place lookup matches verified places and rejects unknown ones");
ok(findLocationDepartment("Applied Sciences")?.id === "applied" && findLocationDepartment("ECE")?.id === "ece" &&
  findLocationDepartment("CSE")?.id === "cse" && findLocationDepartment("Astrology") === null,
  "location department lookup handles full names, abbreviations and unknown departments");
ok(findLocationRoom("G-12")?.room === "G-12" && findLocationByTimetableRoom("PL1 LAB IT DEPT")?.id === "room-it-pl-lab" &&
  findLocationByTimetableRoom("A9") === null,
  "location room lookup resolves published rooms and leaves A9 to honest timetable-room handling");
const g12Summary = roomLocationSummary("G-12");
ok(g12Summary?.published === true && g12Summary.location === "Ground Floor, Block-3" &&
  roomLocationSummary("F107")?.published === false && roomLocationSummary("A9") === null,
  "room location summaries distinguish published, partial and unpublished rooms");
const admissionHits = searchLocations("admission");
const jasmeetHits = searchTeachers("Jasmeet Kaur");
ok(admissionHits[0]?.id === "admission-cell" && admissionHits.some((h) => h.kind === "place") &&
  jasmeetHits.some((r) => r.key === "fac:469"),
  "teacher and location searches return verified records");

const profile = kaushik ? {
  name: kaushik.name, branch: kaushik.branch, section: kaushik.section, subsection: kaushik.sub,
  group: kaushik.group, academicGroup: kaushik.academicGroup, semester: "1", year: "first", crn: kaushik.crn, reg: kaushik.reg,
  urn: "", mentor: kaushik.mentor, mentorPhone: kaushik.mentorPhone, venue: kaushik.venue, mentorVenue: kaushik.mentorVenue, source: "official roster"
} : null;
/* ---------- 3a. Merged timetable + roster mentoring semantics ---------- */
const merged = effectiveSchedule(profile);
ok(data.timetable.classGroups.ECB.entries.length === 40 && getGroupSchedule("ECB1").entries.length === 24 && getGroupSchedule("ECBM1").entries.length === 11,
  "raw timetable counts: ECB class 40, ECB1 filtered 24, ECBM1 overlay source 11");
ok(merged.kind === "profile" && merged.baseGroup === "ECB" && merged.subgroup === "ECB1" && merged.academicGroup === "ECBM1" &&
  merged.baseCount === 24 && merged.overlayCount === 1 && merged.entries.length === 25,
  "profile timetable merges ECB1 base 24 with 1 ECBM1 mentoring row", JSON.stringify({ base: merged.baseCount, overlay: merged.overlayCount, total: merged.entries.length }));
const mergedDayCounts = Object.fromEntries(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => [d, merged.entries.filter((e) => e.day === d).length]));
ok(mergedDayCounts.Monday === 6 && mergedDayCounts.Tuesday === 5 && mergedDayCounts.Wednesday === 3 && mergedDayCounts.Thursday === 6 && mergedDayCounts.Friday === 5,
  "merged ECBM1 schedule has 6/5/3/6/5 classes Mon-Fri", JSON.stringify(mergedDayCounts));
const mentoringRows = merged.entries.filter((e) => e.subject === MENTORING_SUBJECT);
ok(mentoringRows.length === 1 && mentoringRows[0].day === "Monday" && mentoringRows[0].start === 810 && mentoringRows[0].end === 870 &&
  mentoringRows[0].teacher === "Dr. Chahat Jain" && mentoringRows[0].room === "G6" && mentoringRows[0].mentoringOverlay === true &&
  /ECBM1/.test(mentoringRows[0].cohorts || "") && /ECBM2/.test(mentoringRows[0].cohorts || ""),
  "Monday mentoring row is appended once and filled with official mentor + venue", JSON.stringify(mentoringRows));
ok(merged.entries.filter((e) => e.mentoringOverlay).length === 1, "only appended mentoring overlay rows are marked overridden");
const printedRow = { day: "Monday", start: 810, end: 870, subject: MENTORING_SUBJECT, teacher: "Printed Teacher", room: "Printed Room" };
ok(applyMentoringOverride(printedRow, profile) === printedRow && !applyMentoringOverride(printedRow, profile).mentoringOverlay,
  "printed mentoring teacher/venue are never replaced");
const blankRow = { day: "Monday", start: 810, end: 870, subject: MENTORING_SUBJECT, teacher: "Teacher not listed", room: "Room not listed" };
const filledRow = applyMentoringOverride(blankRow, profile);
ok(filledRow.teacher === "Dr. Chahat Jain" && filledRow.room === "G6" && filledRow.mentoringOverlay === true &&
  blankRow.teacher === "Teacher not listed" && blankRow.room === "Room not listed",
  "missing mentoring teacher/room are filled on a copy without mutating source data");
ok(applyMentoringOverride({ ...blankRow, subject: "MATH I" }, profile).teacher === "Teacher not listed", "non-mentoring rows are never overridden");
ok(scheduleForGroup("ECB1", profile).entries.length === 25 && scheduleForGroup("ECBM1", profile).entries.length === 25 &&
  scheduleForGroup("ECB1", null).entries.length === 24 && scheduleForGroup("ECB", profile).entries.length === 40 &&
  !scheduleForGroup("ECB", profile).entries.some((e) => e.mentoringOverlay),
  "profile-selected groups show merged schedule; explicit class-group browsing stays raw");
const groupList = allGroups();
ok(groupList.subs.find((x) => x.group === "ECB1")?.count === 24 && groupList.subs.find((x) => x.group === "ECBM1")?.count === 11,
  "group browser counts use effective cohort-filtered counts");
let rosterMergedOk = true, rosterOverlayCount = 0;
for (const s of roster.students) {
  const eff = effectiveSchedule({ section: s.section, subsection: s.sub, academicGroup: s.academicGroup, group: s.academicGroup, mentor: s.mentor, mentorPhone: s.mentorPhone, mentorVenue: s.mentorVenue, venue: s.mentorVenue });
  if (!eff.entries.length || eff.entries.length > 200) rosterMergedOk = false;
  if (eff.overlayCount > 0) rosterOverlayCount++;
}
ok(rosterMergedOk && rosterOverlayCount === 61, "all 1,146 roster profiles resolve to bounded merged schedules (61 with an overlay row)", String(rosterOverlayCount));

async function ask(q, p = profile, now = NOW) {
  return brain.answer(q, { profile: p, now });
}
function assertAnswer(res, intent, label, { mustSources = true } = {}) {
  ok(res && res.ok === true, `${label}: ok flag`);
  if (intent) ok(res.intent === intent, `${label}: intent ${intent} (got ${res.intent})`, res.text?.slice(0, 120));
  ok(typeof res.text === "string" && res.text.length > 10 && !/undefined|NaN|\[object/.test(res.text), `${label}: text sane`, res.text?.slice(0, 80));
  if (mustSources) ok(Array.isArray(res.sources) && res.sources.length > 0, `${label}: cites sources`);
  ok(Array.isArray(res.facts) && Array.isArray(res.actions) && Array.isArray(res.followups), `${label}: answer shape`);
}

let r;
r = await ask("When is my next class?");
assertAnswer(r, "timetable", "next class");
ok(/\b(ECB1|ECB|class|Today|Tomorrow|next)\b/i.test(r.text), "next class mentions timetable context");

r = await ask("What classes do I have today?");
assertAnswer(r, "timetable", "today classes");
ok(r.facts.length >= 1, "today classes lists facts");

r = await ask("Where is MATH I class on Monday?");
assertAnswer(r, "timetable", "subject day");
ok(/MATH I/i.test(r.text + JSON.stringify(r.facts)), "MATH I Monday listed");

r = await ask("Which rooms are free now?");
assertAnswer(r, "rooms", "free rooms");
ok(r.facts.length >= 1, "free rooms lists rooms");

r = await ask("Is A9 (AUTOMOBILE BLOCK) free?");
assertAnswer(r, "rooms", "specific room");
ok(/A9/i.test(r.text), "room answer names the room");

r = await ask("When is my next exam?");
assertAnswer(r, "exams", "next exam");
ok(/Basic Electrical and Electronics Engineering/i.test(r.text + JSON.stringify(r.facts)), "ECE sem1 exam returned from latest published scheme");

r = await ask("When is my next holiday?");
assertAnswer(r, "holidays", "next holiday");

/* ---------- Academic calendar (official Jul–Dec 2026 periods) ---------- */
r = await ask("What is the academic calendar?", null);
assertAnswer(r, "calendar", "academic calendar overview");
ok(/AS\/81\/2745/.test(r.text) && /10 Aug,? 2026/.test(JSON.stringify(r.facts)) && /27 Jul,? 2026/.test(JSON.stringify(r.facts)) &&
  /not individual exam sittings/i.test(r.text) && r.facts.filter((f) => /Semester starts/.test(f.value)).length === 3 &&
  /already past/i.test(r.text) && /other semesters is not included/i.test(r.text) && /0?7 Jan,? 2027/.test(r.text) && /APS\/05\/2494/.test(r.text) &&
  r.sources.some((s) => /acjul-dec26\.pdf/.test(s.url)) && r.actions.some((a) => a.href === "#/notices?tab=calendar"),
  "academic calendar answer cites the official PDF, marks published planning dates as past and cites the exam-sitting caveat");
let calFirst = await ask("When do first-year classes start?", null);
assertAnswer(calFirst, "calendar", "first-year calendar start");
ok(/First year · 2026 admission batch/.test(calFirst.text) && /10 Aug,? 2026/.test(calFirst.text) && /2 Dec,? 2026/.test(calFirst.text) &&
  !/27 Jul,? 2026/.test(calFirst.text) && calFirst.context?.calendarKind === "first",
  "first-year calendar question selects only the 2026 first-year period");
let calCont = await ask("When do second year exams start?", null);
assertAnswer(calCont, "calendar", "second-year calendar exams");
ok(/Second year onwards · all programmes/.test(calCont.text) && /27 Nov,? 2026/.test(calCont.text) && /21 Nov/.test(calCont.text) &&
  !/10 Aug,? 2026/.test(calCont.text) && calCont.context?.calendarKind === "continuing",
  "second-year calendar question selects the continuing period with Nov dates");
let calLeet = await ask("When do LEET exams start?", null);
assertAnswer(calLeet, "calendar", "LEET calendar exams");
ok(/LEET \/ B\.Voc\. \/ B\.Com\. \(Entrepreneurship\)/.test(calLeet.text) && /3 Aug,? 2026/.test(calLeet.text) && /2 Dec,? 2026/.test(calLeet.text) &&
  calLeet.context?.calendarKind === "leet",
  "LEET/Voc/Entrepreneurship calendar question selects the 2026 admission-batch period");
let calProf = await ask("When do my exams start?", profile);
assertAnswer(calProf, "calendar", "profile-selected calendar");
ok(/First year · 2026 admission batch/.test(calProf.text) && /2 Dec,? 2026/.test(calProf.text) && calProf.context?.calendarKind === "first",
  "first-year saved profile personalises the academic calendar period");
let calProfCont = await ask("When do my exams start?", { ...profile, branch: "CS", section: "CSE", subsection: "CSE1", group: "CSEM1", academicGroup: "CSEM1", semester: "3", year: "second" });
assertAnswer(calProfCont, "calendar", "continuing profile calendar");
ok(/Second year onwards · all programmes/.test(calProfCont.text) && /27 Nov,? 2026/.test(calProfCont.text) && calProfCont.context?.calendarKind === "continuing",
  "saved profile Semester 3 selects the second-year-onwards period");
let calNext = await ask("When is my next exam?", profile);
assertAnswer(calNext, "exams", "next exam not hijacked by calendar");
ok(!/Academic Calendar/.test(calNext.text) && /provisional ESE/.test(calNext.text), "individual next-exam query still uses the date sheet");
let calFollow = await brain.answer("and second year?", { profile: null, now: NOW, context: calFirst.context });
assertAnswer(calFollow, "calendar", "calendar scope follow-up");
ok(/Second year onwards · all programmes/.test(calFollow.text) && /27 Nov,? 2026/.test(calFollow.text) && calFollow.context?.calendarKind === "continuing",
  "calendar follow-up 'and second year?' switches verified period");
let calFollow2 = await brain.answer("and its exams?", { profile: null, now: NOW, context: calFollow.context });
assertAnswer(calFollow2, "calendar", "calendar period follow-up");
ok(/Second year onwards/.test(calFollow2.text) && /27 Nov,? 2026/.test(calFollow2.text) && calFollow2.context?.calendarKind === "continuing",
  "calendar follow-up keeps the selected period and answers exams start");
let calVac = await ask("Is there a winter vacation?", null);
assertAnswer(calVac, "calendar", "winter vacation honesty");
ok(/does not list a winter\/summer vacation/i.test(calVac.text) && /preparatory leave/i.test(calVac.text) && /not individual exam sittings/i.test(calVac.text),
  "winter/summer vacation query is answered honestly from the academic calendar without inventing a vacation");
let calVacProfile = await ask("Is there a winter vacation?", profile);
assertAnswer(calVacProfile, "calendar", "profile winter vacation honesty");
ok(/does not list a winter\/summer vacation/i.test(calVacProfile.text) && /First year · 2026 admission batch/.test(calVacProfile.text) &&
  /2 Dec,? 2026/.test(calVacProfile.text) && calVacProfile.context?.calendarKind === "first",
  "profile winter-vacation query still states no vacation is listed while showing the profile's published period");
r = await ask("When is my next holiday?");

r = await ask("latest notices");
assertAnswer(r, "notices", "notices");
ok(r.facts.length > 0, "notices listed");

r = await ask("Syllabus of BSC101");
assertAnswer(r, "syllabus", "syllabus BSC101");
ok(/Physics/i.test(r.text) && r.facts.some((f) => /credits/i.test(f.label) && /5/.test(f.value)), "BSC101 Physics credits 5");

r = await ask("What are the credits for BSC102?");
assertAnswer(r, "syllabus", "syllabus BSC102");
ok(/Chemistry/i.test(r.text + JSON.stringify(r.facts)), "BSC102 Chemistry");

r = await ask("Who is my mentor?");
assertAnswer(r, "mentor", "mentor");
ok(/Chahat Jain/i.test(r.text) && /7837005620/.test(r.text) && r.facts.some((f) => f.label === "Mentor phone" && f.value === "7837005620") &&
  r.facts.some((f) => f.label === "Mentoring group" && f.value === "ECBM1"),
  "mentor answer shows official roster mentor phone and mentoring group");
r = await ask("What is my profile?");
assertAnswer(r, "profile", "profile");
ok(r.facts.some((f) => f.label === "Mentor phone" && f.value === "7837005620") && r.facts.some((f) => f.value === "ECBM1"),
  "profile answer exposes saved mentor phone and academic group");
r = await ask("Which day is lightest this week?");
assertAnswer(r, "timetable", "lightest day");
ok(/Group ECBM1 has 25 classes across 5 days/.test(r.text) && /Lightest scheduled day: Wednesday \(3\)/.test(r.text), "lightest day uses merged 25-class ECBM1 schedule");
r = await ask("Which day is busiest this week?");
assertAnswer(r, "timetable", "busiest day");
ok(/Busiest: Monday \(6\), Thursday \(6\)/.test(r.text) && /No classes listed on Saturday/.test(r.text), "busiest day uses merged schedule and lists Saturday off");
r = await ask("Which day is busiest this week?");
ok(r.facts.length >= 5 && r.facts.some((f) => f.label === "Monday" && /MENTORING CLASS/.test(f.value)), "weekly stats include merged Monday mentoring row");
r = await ask("What classes do I have today?");
const nextDay = await brain.answer("and Thursday?", { profile, now: NOW, context: r.context });
assertAnswer(nextDay, "timetable", "day follow-up Thursday");
ok(/6 classes on Thursday/.test(nextDay.text) && nextDay.facts.length === 6 && /PROGRAMMING FOR PROBLEM SOLVING/.test(JSON.stringify(nextDay.facts)),
  "day follow-up uses merged profile timetable (Thursday has 6 classes)");

r = await ask("When is my next exam?", null);
assertAnswer(r, "exams", "exam guest");
ok(/profile/i.test(r.text), "guest exam answer asks for profile setup");

r = await ask("When is my next class?", null);
assertAnswer(r, "timetable", "class guest");
ok(/profile|group/i.test(r.text), "guest class answer asks for profile/group");

r = await ask("Papers for BSC101");
assertAnswer(r, "papers", "papers BSC101");
ok(r.facts.length > 0 && !/No question-bank/.test(r.text), "archive matches BSC101");

r = await ask("Syllabus of XYZZY999");
ok(r.ok === true && typeof r.text === "string" && !/undefined/.test(r.text), "unknown course falls back safely", r.text);

const sylA = await ask("BSC101 assessment");
assertAnswer(sylA, "syllabus", "BSC101 assessment split");
ok(/Continuous Assessment \(CA\/internal\): 90 marks/.test(sylA.text) && /End Semester Examination \(ESE\/external\): 60 marks/.test(sylA.text) &&
  /Total maximum: 150 marks/.test(sylA.text), "BSC101 answer gives verified CA/ESE/total marks");
ok(/\n\nIndexed official outline \(6 units\):\n• Unit 1: Basics of electromagnetic theory\n• Unit 2: Laser/.test(sylA.text) &&
  !/; Unit 1:/.test(sylA.text),
  "first-year syllabus answer uses readable paragraphs and one bullet per unit instead of one dense line");
const sylUnit = await ask("ESC102 unit 5");
assertAnswer(sylUnit, "syllabus", "ESC102 unit 5");
ok(/Unit 5: Overview of Computer Graphics/.test(sylUnit.text) && /CAD/.test(sylUnit.text), "ESC102 unit 5 topic is indexed from first-year PDF");
const sylLab = await ask("LESC104 experiments");
assertAnswer(sylLab, "syllabus", "LESC104 experiments");
ok(/Manufacturing Practices/.test(sylLab.text) && /Experiment/i.test(sylLab.text) &&
  sylLab.facts.some((f) => /Credits/.test(f.label) && /2/.test(f.value)),
  "LESC104 exposes indexed lab experiments rather than empty units");
const sylMentor = await ask("MPD101 syllabus");
assertAnswer(sylMentor, "syllabus", "MPD101 not-indexed honesty");
ok(/Mentoring and Professional Development/.test(sylMentor.text) && /not indexed|not print|not published/i.test(sylMentor.text) &&
  sylMentor.sources.some((s) => /appsc|gndec/i.test(s.url)),
  "MPD101 stays honest about unindexed unit text and links official source");
const sylFy = await ask("First-year Semester 1 subjects");
assertAnswer(sylFy, "syllabus", "first-year semester 1 subjects");
ok(/Semester 1 Chemistry group: 20 credits across 5 courses/.test(sylFy.text) &&
  /Semester 1 Physics group: 20 credits across 6 courses/.test(sylFy.text) &&
  JSON.stringify(sylFy.context?.firstYearCourseOptions) === JSON.stringify(["BSC102", "BSC103", "ESC101", "ESC103", "HSMC101", "BSC101", "ESC102", "HSMC102", "LESC104"]),
  "first-year semester 1 overview lists Chemistry/Physics groups, credits and ordered course choices");
const sylChoice = await askWith("Subject 1", sylFy.context);
assertAnswer(sylChoice, "syllabus", "first-year numbered choice follow-up");
ok(/BSC102/.test(sylChoice.text) && /Mathematics-I/.test(sylChoice.text),
  "first-year follow-up selects the numbered course from the previous overview");
const sylChem = await ask("First-year Semester 1 Chemistry group subjects");
assertAnswer(sylChem, "syllabus", "first-year Chemistry group");
ok(/Chemistry group: 20 credits across 5 courses/.test(sylChem.text) && !/Physics group/.test(sylChem.text) &&
  sylChem.facts.length === 2, "explicit Chemistry group narrows first-year subjects");
const sylEE = await ask("What is the syllabus of Electrical Engineering semester 1?");
assertAnswer(sylEE, "syllabus", "shared first-year fallback for Electrical Engineering");
ok(/first two B.Tech semesters follow the shared GNDEC first-year scheme/.test(sylEE.text) && /Semester 1 Physics group/.test(sylEE.text),
  "B.Tech branch Semester 1 resolves to verified shared first-year scheme");
const sylCse = await ask("CSE semester 3 subjects");
assertAnswer(sylCse, "syllabus", "CSE semester 3 subjects");
ok(/Semester 3 \(matched your selected branch and semester\): 6 listed/.test(sylCse.text) && /CCS102/.test(JSON.stringify(sylCse.facts)),
  "CSE semester 3 returns all indexed subjects for the active branch/semester");
const sylNum = await askWith("Subject 1", sylCse.context);
assertAnswer(sylNum, "syllabus", "CSE numbered subject follow-up");
ok(/BSCS101/.test(sylNum.text) && /Applied Mathematics/.test(sylNum.text) && /Unit 1: Laplace Transforms/.test(sylNum.text),
  "CSE numbered subject follow-up resolves and cites indexed units");
const sylCseProfile = { name: "CSE Student", branch: "CS", section: "CSE", subsection: "CSE1", group: "CSEM1", academicGroup: "CSEM1", semester: "3", year: "second", crn: "", reg: "" };
const sylDbmsAmbig = await ask("DBMS syllabus");
assertAnswer(sylDbmsAmbig, "syllabus", "DBMS ambiguous course list");
ok(/More than one subject matches that name/.test(sylDbmsAmbig.text) && /CCS104/.test(sylDbmsAmbig.text) && /PGCA2203/.test(sylDbmsAmbig.text),
  "DBMS without a branch lists all published matching courses instead of guessing one");
const sylMismatch = await ask("DBMS syllabus", sylCseProfile);
assertAnswer(sylMismatch, "syllabus", "DBMS semester mismatch honesty");
ok(/Database Management Systems · CCS104/.test(sylMismatch.text) && /listed for Semester 4/.test(sylMismatch.text) &&
  /not relabelled/.test(sylMismatch.text) && /Data/.test(sylMismatch.text),
  "DBMS resolves to CCS104 Semester 4 and explicitly does not relabel it to active Semester 3");
const sylOther = await ask("CSE semester 3 DBMS");
assertAnswer(sylOther, "syllabus", "other-semester no-match");
ok(/No subject or topic matched/i.test(sylOther.text) && /listed for another semester/.test(sylOther.text) && /CCS104/.test(JSON.stringify(sylOther.facts)),
  "CSE semester 3 DBMS reports no Sem 3 match and points to verified Sem 4 course");
const sylCount = await ask("CSE semester 3 units");
assertAnswer(sylCount, "syllabus", "CSE semester 3 unit count");
ok(/32 indexed units\/chapters/.test(sylCount.text) && /across 6 indexed subjects/.test(sylCount.text),
  "CSE semester 3 unit count totals only indexed verified units");
const sylBBA = await ask("BBA semester 1 subjects");
assertAnswer(sylBBA, "syllabus", "BBA unindexed honest source");
ok(/No indexed subject outline was found in BBA · Semester 1/.test(sylBBA.text) && /not indexed/.test(sylBBA.text) &&
  /will not invent/.test(sylBBA.text) && sylBBA.sources.some((s) => /gndec/i.test(s.url)),
  "BBA Semester 1 links official source and never invents subject text");
const sylAmbig = await ask("What is the syllabus of CSE and mechanical?");
assertAnswer(sylAmbig, "syllabus", "multi-branch syllabus clarification");
ok(/more than one branch or programme/.test(sylAmbig.text) && /will not mix or guess/.test(sylAmbig.text) &&
  /B\.Tech\. Mechanical Engineering/.test(sylAmbig.text) && /B\.Tech\. Computer Science and Engineering/.test(sylAmbig.text),
  "multi-branch syllabus question asks for one branch rather than mixing data");
const sylMath = await ask("What are the credits for math 11?");
assertAnswer(sylMath, "syllabus", "malformed math course disambiguation");
ok(/couldn't tell which Mathematics course/.test(sylMath.text) && /BSC102/.test(sylMath.text) && /BSC104/.test(sylMath.text) &&
  !/MATHS11|math 11\)/.test(JSON.stringify(sylMath.facts)),
  "malformed math code does not fabricate a course; offers verified BSC102/BSC104");

const barePhysics = await ask("physics");
assertAnswer(barePhysics, "syllabus", "bare physics topic");
ok(/BSC101/.test(barePhysics.text + JSON.stringify(barePhysics.facts)) && /Physics/i.test(barePhysics.text), "bare 'physics' resolves to verified BSC101");
const bareChem = await ask("chemistry");
assertAnswer(bareChem, "syllabus", "bare chemistry topic");
ok(/BSC103/.test(bareChem.text + JSON.stringify(bareChem.facts)) && /Chemistry/i.test(bareChem.text), "bare 'chemistry' resolves to verified BSC103");
const bareMaths = await ask("maths");
assertAnswer(bareMaths, "syllabus", "bare maths topic");
ok(/BSC102/.test(bareMaths.text) && /Mathematics-I/i.test(bareMaths.text), "bare 'maths' follows the profile's first semester to BSC102");
const bareEnglish = await ask("english syllabus");
assertAnswer(bareEnglish, "syllabus", "english first-year preference");
ok(/HSMC101/.test(bareEnglish.text) && /Professional English Communication/i.test(bareEnglish.text) && !/BCA105/.test(bareEnglish.text), "first-year 'english syllabus' prefers HSMC101 over BCA General English");
const bareGraphics = await ask("engineering graphics syllabus");
assertAnswer(bareGraphics, "syllabus", "engineering graphics alias");
ok(/ESC102/.test(bareGraphics.text) && /Engineering Drawing and Graphics/i.test(bareGraphics.text), "'engineering graphics' resolves to verified ESC102");
const bareDbms = await ask("dbms", null);
assertAnswer(bareDbms, "syllabus", "bare dbms topic");
ok(/More than one subject matches/.test(bareDbms.text) && /CCS104/.test(bareDbms.text) && /PGCA2203/.test(bareDbms.text), "bare 'dbms' lists verified DBMS courses instead of generic fallback");
const cse4Profile = { name: "CSE Sem4", branch: "CSE", section: "CSE", subsection: "CSE4", group: "CSE4", academicGroup: "CSE4", semester: "4", year: "second", crn: "", reg: "" };
const scopedDbms = await ask("dbms", cse4Profile);
assertAnswer(scopedDbms, "syllabus", "profile-scoped dbms topic");
ok(/CCS104/.test(scopedDbms.text) && /Database Management Systems/i.test(scopedDbms.text), "CSE Semester 4 bare 'dbms' resolves to CCS104");
const scopedNetworks = await ask("computer networks", cse4Profile);
assertAnswer(scopedNetworks, "syllabus", "profile-scoped computer networks topic");
ok(/CCS106/.test(scopedNetworks.text) && /Computer Networks/i.test(scopedNetworks.text), "CSE Semester 4 bare 'computer networks' resolves to CCS106");
const bareOs = await ask("os", null);
assertAnswer(bareOs, "syllabus", "bare os topic");
ok(/CCS105|BCA117/.test(bareOs.text) && /Operating/i.test(bareOs.text), "bare 'os' resolves to verified Operating System courses");
const bcaTopicProfile = { name: "BCA Sem1", branch: "BCA", section: "BCA", subsection: "BCA1", group: "BCA1", academicGroup: "BCA1", semester: "1", year: "first", crn: "", reg: "" };
const bcaEnglish = await ask("english", bcaTopicProfile);
assertAnswer(bcaEnglish, "syllabus", "BCA bare english topic");
ok(/BCA105/.test(bcaEnglish.text) && /General English/i.test(bcaEnglish.text), "BCA profile bare 'english' resolves to BCA105, not B.Tech HSMC101");
const bareWorkshop = await ask("workshop");
ok(bareWorkshop.intent === "locations" && /Central Workshop/i.test(bareWorkshop.text), "bare 'workshop' still resolves to the verified campus location");

/* ---------- Subject launchpad clarification (bare subject → verified options) ---------- */
ok(/Chemistry · BSC103 · Semester 1/.test(bareChem.text) &&
  /What would you like to know\? Choose a verified option below\./.test(bareChem.text) &&
  JSON.stringify(bareChem.followups) === JSON.stringify([
    "Chemistry semester 1 marks",
    "Chemistry semester 1 syllabus",
    "Who teaches Chemistry in my timetable?",
    "All teachers for Chemistry"
  ]),
  "bare 'chemistry' shows verified subject clarification options like Next", JSON.stringify(bareChem.followups));
ok(/Physics · BSC101 · Semester 1/.test(barePhysics.text) &&
  /What would you like to know\?/.test(barePhysics.text) &&
  barePhysics.followups.length === 4 &&
  barePhysics.followups[2] === "Who teaches Physics in my timetable?" &&
  barePhysics.followups[3] === "All teachers for Physics",
  "bare 'physics' shows verified subject clarification options");

const chemMarks = await ask(bareChem.followups[0]);
assertAnswer(chemMarks, "syllabus", "chemistry marks follow-up");
ok(/90 marks/.test(chemMarks.text) && /60 marks/.test(chemMarks.text) && /150 marks/.test(chemMarks.text) &&
  !/What would you like to know\?/.test(chemMarks.text),
  "clicking Chemistry marks option returns the direct verified assessment breakdown");
const chemSyllabus = await ask(bareChem.followups[1]);
assertAnswer(chemSyllabus, "syllabus", "chemistry syllabus follow-up");
ok(/BSC103/.test(chemSyllabus.text) && /Unit 1: Water chemistry/.test(chemSyllabus.text) &&
  !/What would you like to know\?/.test(chemSyllabus.text),
  "clicking Chemistry syllabus option returns the direct verified outline");
const chemWho = await ask(bareChem.followups[2]);
assertAnswer(chemWho, "teachers", "chemistry who-teaches follow-up");
ok(/can't map “Chemistry” to a teacher with certainty in group ECBM1/.test(chemWho.text) &&
  !/MANDEEP KAUR/.test(chemWho.text + JSON.stringify(chemWho.facts)),
  "Chemistry who-teaches follow-up stays honest when ECBM1 timetable has no Chemistry class");
const chemAll = await ask(bareChem.followups[3]);
assertAnswer(chemAll, "teachers", "chemistry all-teachers follow-up");
ok(/All teachers listed for CHEMISTRY across published timetable sections/.test(chemAll.text) &&
  ["Ms. MANDEEP KAUR", "KARAN BHALLA", "DR AMANDEEP KAUR", "DR ISHA DUDEJA", "DR RAJVIR KAUR", "DR APK SODHI"].every((n) => chemAll.text.includes(n)) &&
  /ECBM1 has no CHEMISTRY class listed/.test(chemAll.text) &&
  !/CHAHAT JAIN|KULVINDER SINGH MANN/.test(chemAll.text + JSON.stringify(chemAll.facts)),
  "All teachers for Chemistry lists only verified timetable Chemistry teachers");

const physicsWho = await ask(barePhysics.followups[2]);
assertAnswer(physicsWho, "teachers", "physics who-teaches follow-up");
ok(/PHYSICS for ECBM1 is taught by/.test(physicsWho.text) && /DR JASMEET KAUR/.test(physicsWho.text),
  "Physics who-teaches follow-up uses the active ECBM1 timetable");
const physicsAll = await ask(barePhysics.followups[3]);
assertAnswer(physicsAll, "teachers", "physics all-teachers follow-up");
ok(/Your timetable for ECBM1 lists/.test(physicsAll.text) &&
  physicsAll.facts.some((f) => /in your timetable/.test(f.value)) &&
  /DR HARPREET KAUR GREWAL/.test(physicsAll.text),
  "All teachers for Physics puts active-timetable teachers first and lists published Physics teachers");

const explicitChemMarks = await ask("Chemistry semester 1 marks");
ok(!/What would you like to know\?/.test(explicitChemMarks.text) && /150 marks/.test(explicitChemMarks.text),
  "explicit Chemistry marks query keeps its direct detailed answer");
ok(!/What would you like to know\?/.test(bareEnglish.text) && /HSMC101/.test(bareEnglish.text) &&
  /Professional English Communication/.test(bareEnglish.text),
  "explicit 'english syllabus' keeps direct first-year syllabus answer");

ok(/General English · BCA105 · Semester 1/.test(bcaEnglish.text) &&
  /What would you like to know\?/.test(bcaEnglish.text) &&
  bcaEnglish.followups[0] === "General English semester 1 marks" &&
  !/HSMC101/.test(bcaEnglish.text + JSON.stringify(bcaEnglish.facts)),
  "BCA bare 'english' opens BCA105 clarification options without leaking B.Tech HSMC101");
const bcaAllTeachers = await ask(bcaEnglish.followups[3], bcaTopicProfile);
assertAnswer(bcaAllTeachers, "teachers", "BCA General English all-teachers follow-up");
ok(/No published timetable teacher row matched “general english”/i.test(bcaAllTeachers.text) &&
  /will not substitute unrelated faculty/.test(bcaAllTeachers.text),
  "BCA General English all-teachers follow-up refuses unrelated faculty matches");

ok(/Database Management Systems · CCS104 · Semester 4/.test(scopedDbms.text) &&
  /What would you like to know\?/.test(scopedDbms.text) &&
  scopedDbms.followups[1] === "Database Management Systems semester 4 syllabus" &&
  scopedDbms.followups[3] === "All teachers for Database Management Systems",
  "CSE Sem 4 bare 'dbms' opens verified indexed-course clarification options");
const scopedDbmsSyllabus = await ask(scopedDbms.followups[1], cse4Profile);
assertAnswer(scopedDbmsSyllabus, "syllabus", "scoped dbms syllabus follow-up");
ok(/CCS104/.test(scopedDbmsSyllabus.text) && /Unit/.test(scopedDbmsSyllabus.text) &&
  !/What would you like to know\?/.test(scopedDbmsSyllabus.text),
  "clicking DBMS syllabus option returns the direct verified outline");
ok(/Computer Networks · CCS106 · Semester 4/.test(scopedNetworks.text) &&
  /What would you like to know\?/.test(scopedNetworks.text) &&
  scopedNetworks.followups[2] === "Who teaches Computer Networks in my timetable?",
  "CSE Sem 4 bare 'computer networks' opens verified clarification options");
ok(/More than one subject matches/.test(bareDbms.text) && !/What would you like to know\?/.test(bareDbms.text),
  "ambiguous guest 'dbms' still lists verified candidate courses instead of guessing");
ok(/More than one subject matches/.test(bareOs.text) && !/What would you like to know\?/.test(bareOs.text),
  "ambiguous guest 'os' still lists verified candidate courses instead of guessing");

const fb1 = await ask("zxqjv nonsense question about quantum bananas");
assertAnswer(fb1, "fallback", "gibberish fallback");
ok(/won't guess|couldn't match/i.test(fb1.text), "fallback is explicit about not guessing");

const detA = await ask("When is my next class?");
const detB = await ask("When is my next class?");
ok(JSON.stringify(detA) === JSON.stringify(detB), "brain answers are deterministic");

// profile switch changes answer (active profile rule)
const other = roster.students.find((s) => s.sub === "CEA1");
if (other) {
  const alt = { name: other.name, branch: other.branch, section: other.section, subsection: other.sub, group: other.group, academicGroup: other.academicGroup, semester: "1", year: "first", mentor: other.mentor, mentorPhone: other.mentorPhone, venue: other.venue, mentorVenue: other.mentorVenue, urn: "" };
  const a1 = await ask("What is my timetable group?", profile);
  const a2 = await ask("What is my timetable group?", alt);
  ok(a1.facts.some((f) => f.value === "ECBM1") && a2.facts.some((f) => f.value === other.group), "answers follow active device profile");
}

/* ---------- 3b. Deeper Compass Brain evaluation (new intents, context, offline archive) ---------- */
async function askWith(question, context, p = profile, now = NOW) {
  return brain.answer(question, { profile: p, now, context });
}

let d;
d = await ask("Brief me for today");
assertAnswer(d, "briefing", "daily briefing");
ok(/Next up|No classes|finished/i.test(d.text) && /provisional exam|Next exam/i.test(d.text + JSON.stringify(d.facts)), "briefing covers classes and exam");
ok(/Christmas/i.test(d.text) && d.sources.length >= 3, "briefing covers next holiday with multiple sources");
ok(/notice/i.test(d.text + JSON.stringify(d.facts)), "briefing covers latest notice");

d = await ask("Do I have free periods today?");
assertAnswer(d, "timetable", "free periods");
ok(d.facts.some((f) => /^Free/.test(f.label)) && /\b60 min\b/.test(JSON.stringify(d.facts)) && /gap/i.test(d.text), "free gap computed between classes with duration");
ok(/10 minutes or more/i.test(d.text) && /before the first class/i.test(d.text), "free-gap answer bounded with explicit assumptions");

d = await ask("Which day is lightest this week?");
assertAnswer(d, "timetable", "lightest day");
ok(/Lightest scheduled day: Wednesday \(3\)/.test(d.text) && !/Lightest[^.]*:\s*\./.test(d.text), "lightest day computed correctly from merged schedule");
d = await ask("Which day is busiest this week?");
assertAnswer(d, "timetable", "busiest day");
ok(/Busiest: Monday \(6\), Thursday \(6\)/.test(d.text), "busiest day computed correctly from merged schedule");
ok(d.facts.length >= 5 && /No classes listed on Saturday/.test(d.text), "weekly stats list class days and off days");

d = await ask("What classes are in A9 today?");
assertAnswer(d, "rooms", "room code A9 day schedule");
ok(/A9 \(AUTOMOBILE BLOCK\)/.test(d.text) && /Wednesday/.test(d.text) && d.facts.length >= 3, "room code resolves to exact room and day schedule");
ok(/ECONOMICS|MATH I/i.test(JSON.stringify(d.facts)) && !/undefined/i.test(d.text), "room schedule facts come from official room timetable");
d = await ask("What classes are in A9 this week?");
assertAnswer(d, "rooms", "room code weekly schedule");
ok(/18 classes/.test(d.text) && d.facts.some((f) => /Monday/.test(f.label)), "room weekly schedule computed");
d = await ask("Is room ZZ999 free now?");
assertAnswer(d, "rooms", "unknown room safe handling");
ok(/couldn't match/i.test(d.text) && /won't guess/i.test(d.text), "unknown room code is not guessed");
d = await ask("What classes are in G-1 today?");
assertAnswer(d, "rooms", "room alias schedule");
ok(/G1/.test(d.text) && /Wednesday/.test(d.text) && d.facts.length >= 3, "official alias G-1 resolves to canonical G1 room schedule");
d = await ask("What classes are in COMP/L(EC) today?");
assertAnswer(d, "rooms", "room alias punctuation schedule");
ok(/COMP LAB EC/.test(d.text) && /Wednesday/.test(d.text), "official ECE room label COMP/L(EC) resolves to canonical COMP LAB EC");

d = await ask("First-year Semester 1 subjects");
assertAnswer(d, "syllabus", "first-year sem1 overview");
ok(/Semester 1 Chemistry group: 20 credits/.test(d.text) && /Semester 1 Physics group: 20 credits/.test(d.text), "first-year sem1 groups and credits from scheme");
d = await ask("Show my Semester 2 first-year subjects");
assertAnswer(d, "syllabus", "first-year sem2 overview with profile");
ok(/Semester 2 Physics group: 21 credits/.test(d.text) && /Semester 2 Chemistry group: 21 credits/.test(d.text) && !/Semester 1/.test(d.text), "sem2 overview uses requested semester and scheme");
d = await ask("What subjects do I have this semester?");
assertAnswer(d, "syllabus", "profile semester subjects");
ok(/Semester 1 Chemistry group: 20 credits/.test(d.text), "profile semester drives subjects overview");

d = await ask("Is there an exam tomorrow?");
assertAnswer(d, "exams", "exam tomorrow");
ok(/17 December 2026/.test(d.text) && /Basic Electrical and Electronics Engineering/i.test(d.text) && /provisional/i.test(d.text), "exam tomorrow from latest-scheme date sheet");
d = await ask("Do I have an exam today?");
assertAnswer(d, "exams", "exam today");
ok(/No provisional ESE Dec 2026 exam/.test(d.text) && /16 December 2026/.test(d.text) && /Basic Electrical and Electronics Engineering/i.test(d.text),
  "no exam today in latest scheme; next sitting is disclosed from the same verified scheme");
d = await ask("Is there an exam on 31 December 2026?");
assertAnswer(d, "exams", "exam explicit date none");
ok(/No provisional ESE Dec 2026 exam/.test(d.text) && /31 December 2026/.test(d.text), "explicit date without exam is disclosed, not guessed");
d = await ask("Is there an exam on 17/12/2026?");
assertAnswer(d, "exams", "exam numeric date");
ok(/Yes/.test(d.text) && /17 December 2026/.test(d.text), "numeric date resolves in exam query");
d = await ask("Is there an exam on 17/12/2026?");
assertAnswer(d, "exams", "exam numeric date latest scheme");
ok(/^Yes/.test(d.text) && /Basic Electrical and Electronics Engineering/i.test(d.text) && !/Engineering Graphics/i.test(d.text),
  "numeric date matches latest-scheme exam and excludes older-scheme row");

// Exam relevance and upcoming-only enforcement across profiles.
const bcaExamProfile = { name: "BCA Student", branch: "BCA", section: "BCA", subsection: "BCA1", group: "BCA1", academicGroup: "BCA1", semester: "1", year: "first", crn: "", reg: "" };
const bcaEx = examsForProfile(bcaExamProfile);
ok(!isFirstYear(bcaExamProfile) && bcaEx.programme?.code === "BCA" && bcaEx.tab?.id === "bca" &&
  bcaEx.provisional.length > 0 && bcaEx.provisional.every((e) => e.semester === 1) &&
  bcaEx.tentative.length > 0 && bcaEx.tentative.every((e) => e.semester === 1),
  "BCA Semester 1 profile gets only BCA Semester 1 provisional/tentative entries, not B.Tech applied-sciences");
const eceEx = examsForProfile(profile);
ok(isFirstYear(profile) && eceEx.programme?.code === "ECE" && eceEx.tab?.id === "applied-sciences" &&
  eceEx.provisional.length > 0 && eceEx.provisional.every((e) => e.semester === 1) &&
  eceEx.provisional.every((e) => e.scheme === "2024 Onwards") &&
  eceEx.provisional.every((e) => e.date <= "2026-12-21") &&
  !eceEx.provisional.some((e) => e.date === "2027-01-01" || e.scheme === "2018 Onwards") &&
  eceEx.tentative.length > 0 && eceEx.tentative.every((e) => e.semester === 1),
  "first-year ECE profile gets only Semester 1 entries from the newest published scheme and excludes older-scheme Jan 2027 rows");
const dec25Now = new Date(2026, 11, 25, 10, 0, 0);
const dec26Now = new Date(2026, 11, 26, 10, 0, 0);
const dec25Status = examStatusForProfile(profile, dec25Now);
const dec26Status = examStatusForProfile(profile, dec26Now);
const dec25Steps = examNextSteps(profile, dec25Now);
ok(dec25Status?.status === "over" && dec26Status?.status === "over" &&
  dec25Status.upcoming.length === 0 && dec26Status.upcoming.length === 0 &&
  dec25Status.lastExam?.date === "2026-12-21" && dec25Status.lastExam?.subject === "Engineering Drawing and Graphics" &&
  dec25Steps?.lastExam?.date === "2026-12-21" && dec25Steps?.nextTerm?.semester === 2 &&
  !dec25Status.provisional.some((e) => e.date === "2027-01-01" || e.scheme === "2018 Onwards"),
  "Kaushik EC Semester 1 profile is marked exams-over on 25 and 26 Dec 2026 with no Jan 2027 provisional row");
const brkDec29Now = new Date(2026, 11, 29, 10, 0, 0);
const brkJan7Now = new Date(2027, 0, 7, 10, 0, 0);
const brkJan8Now = new Date(2027, 0, 8, 10, 0, 0);
const brkDec29 = postExamBreak(profile, brkDec29Now);
ok(brkDec29?.active === true && brkDec29.mode === "between" && brkDec29.startIso === "2027-01-07" &&
  brkDec29.startKnown === true && brkDec29.daysToStart === 9 && brkDec29.evSem?.reference === "APS/05/2494" &&
  /7 Jan,? 2027/.test(brkDec29.startShort) && /7 January 2027/.test(brkDec29.startLong) &&
  !/vacation/i.test(JSON.stringify(brkDec29)),
  "postExamBreak puts Kaushik in verified between-semesters mode on 29 Dec 2026 with College opens 07 Jan 2027 (no invented vacation)");
ok(postExamBreak(profile, NOW) === null && postExamBreak(null, brkDec29Now) === null &&
  postExamBreak(profile, brkJan7Now)?.mode === "new-term" && postExamBreak(profile, brkJan7Now)?.daysToStart === 0 &&
  postExamBreak(profile, brkJan8Now)?.mode === "new-term" && postExamBreak(profile, brkJan8Now)?.daysToStart === -1,
  "postExamBreak stays inactive while exams are ongoing or for guests, and switches to new-term on/after 07 Jan 2027");
const guestBrk = guestBreakState(brkDec29Now);
ok(guestBrk?.active === true && guestBrk.guest === true && guestBrk.mode === "between" && guestBrk.startIso === "2027-01-07" &&
  guestBrk.daysToStart === 9 && /7 Jan,? 2027/.test(guestBrk.startShort) && !/vacation/i.test(JSON.stringify(guestBrk)),
  "guestBreakState puts the shared snapshot in honest between-semesters reference mode on 29 Dec 2026 without inventing a vacation");
ok(guestBreakState(new Date(2026, 11, 1, 10, 0, 0)) === null &&
  guestBreakState(brkJan7Now)?.mode === "new-term" && guestBreakState(brkJan7Now)?.daysToStart === 0,
  "guestBreakState stays inactive before the published exams start and switches to new-term on/after 07 Jan 2027");
const brkLateNow = new Date(2027, 0, 20, 10, 5, 0);
const brkBca = postExamBreak(bcaExamProfile, brkLateNow);
const brkFinal = postExamBreak({ ...profile, branch: "CSE", semester: "8", year: "fourth" }, brkLateNow);
ok(brkBca?.active === true && brkBca.mode === "post-exam" && brkBca.startKnown === false && brkBca.startIso === "" &&
  brkBca.evSem === null && brkFinal?.mode === "post-exam" && brkFinal.evSem === null,
  "postExamBreak keeps non-B.Tech and final-semester next-term dates unpublished instead of borrowing B.Tech Sem 2 dates");
const sem2Ex = examsForProfile({ ...profile, semester: "2" });
ok(isFirstYear({ ...profile, semester: "2" }) && sem2Ex.provisional.length > 0 && sem2Ex.provisional.every((e) => e.semester === 2) &&
  sem2Ex.tentative.every((e) => e.semester === 2),
  "first-year Semester 2 profile gets only Semester 2 entries and never Semester 1 entries");
const bcaNext = await ask("When is my next exam?", bcaExamProfile);
assertAnswer(bcaNext, "exams", "BCA next exam");
ok(/BCA101|Mathematics Foundations/i.test(bcaNext.text) && !/Basic Electrical Engineering|Engineering Graphics/i.test(bcaNext.text),
  "BCA exam answer uses BCA Semester 1 sittings, never ECE first-year sittings");
const midExamStatus = examStatusForProfile(profile, NOW);
ok(midExamStatus?.status === "ongoing" && midExamStatus.upcoming.length > 0 && examNextSteps(profile, NOW) === null,
  "profile with upcoming sittings is ongoing and gets no post-exam wrap-up");
const lateNow = new Date(2027, 0, 20, 10, 5, 0);
const lateStatus = examStatusForProfile(profile, lateNow);
const lateSteps = examNextSteps(profile, lateNow);
ok(lateStatus?.status === "over" && lateStatus.upcoming.length === 0 && lateStatus.lastExam?.date < "2027-01-20" &&
  lateSteps?.nextTerm?.semester === 2 && /Semester 2/.test(lateSteps.nextTerm.label) &&
  /0?7 Jan,? 2027/.test(lateSteps.nextTerm.startNote) && /APS\/05\/2494/.test(lateSteps.nextTerm.startNote) &&
  !/not published/i.test(lateSteps.nextTerm.startNote) && lateSteps.nextTerm.evenSemester2027?.start === "2027-01-07" &&
  lateSteps.nextTerm.notices.some((n) => /Open elective/i.test(n.title)) &&
  lateSteps.nextTerm.notices.some((n) => /Fee Notice Jan/i.test(n.title)) &&
  lateSteps.results.portals.some((p) => /exam\.gndec\.ac\.in/.test(p.url)) &&
  lateSteps.results.portals.some((p) => /academics\.gndec\.ac\.in/.test(p.url)),
  "post-exam helper exposes verified last sitting, result portals, next semester and Jan–Jun 2027 notices without inventing dates");
const finalStatus = examStatusForProfile({ ...profile, branch: "CSE", semester: "8", year: "fourth" }, lateNow);
const finalSteps = examNextSteps({ ...profile, branch: "CSE", semester: "8", year: "fourth" }, lateNow);
ok(finalStatus?.status === "over" && finalSteps?.nextTerm?.finalSemester === true && finalSteps.nextTerm.semester === null,
  "final-semester profile is not told to enrol in a non-existent next semester");
const lateAll = await ask("All my exams", profile, lateNow);
assertAnswer(lateAll, "exams", "past exam list hidden");
ok(/No upcoming provisional ESE Dec 2026 exams remain/.test(lateAll.text) && /past sittings are hidden/i.test(lateAll.text) &&
  /No result date is announced in the bundled notices snapshot/i.test(lateAll.text) && /Next semester: Semester 2/.test(lateAll.text) &&
  /Open elective/i.test(lateAll.text) && !/Basic Electrical Engineering|Engineering Graphics/i.test(lateAll.text) &&
  lateAll.facts.some((f) => /^Last provisional exam$/.test(f.label)) &&
  lateAll.facts.some((f) => /^Results$/.test(f.label) && /not published/i.test(f.value)) &&
  lateAll.facts.some((f) => /^Next semester$/.test(f.label) && /Semester 2/.test(f.value)) &&
  lateAll.sources.some((s) => /exam portal/i.test(s.label)) && lateAll.sources.some((s) => /academic portal/i.test(s.label)),
  "all-exams answer hides completed papers and shows result portals plus next-semester guidance");
const lateNext = await ask("When is my next exam?", profile, lateNow);
assertAnswer(lateNext, "exams", "past next exam hidden");
ok(/No upcoming provisional ESE Dec 2026 exams remain/.test(lateNext.text) && /past sittings are hidden/i.test(lateNext.text) &&
  !/Basic Electrical Engineering|Engineering Graphics/i.test(lateNext.text) &&
  lateNext.facts.some((f) => /^Results$/.test(f.label)) && lateNext.facts.some((f) => /^Next semester$/.test(f.label)) &&
  lateNext.actions.some((a) => /Check result/i.test(a.label) && /exam\.gndec\.ac\.in/.test(a.href)),
  "next-exam answer hides past sittings and switches to result and next-semester next steps");
const nextSemAns = await ask("When does next semester start?", profile, NOW);
assertAnswer(nextSemAns, "calendar", "next semester start dept calendar");
ok(/Jan–Jun 2027/.test(nextSemAns.text) && /0?7 Jan,? 2027/.test(nextSemAns.text) && /APS\/05\/2494/.test(nextSemAns.text) &&
  /13 May,? 2027/.test(nextSemAns.text) && /other semesters is not in this snapshot/i.test(nextSemAns.text) &&
  nextSemAns.facts.some((f) => /^B\.Tech Semester 2 start$/.test(f.label) && /0?7 Jan,? 2027/.test(f.value)) &&
  !/27 July 2026|2 December 2026/.test(nextSemAns.text), "B.Tech Sem 1 profile next-semester answer gives Sem 2 start 07 Jan 2027 from dept calendar without reusing past Jul–Dec dates");
const guestNextSem = await ask("When does next semester start?", null, NOW);
assertAnswer(guestNextSem, "calendar", "guest next semester Sem 2 note");
ok(/no profile/i.test(guestNextSem.text) && /0?7 Jan,? 2027/.test(guestNextSem.text) && /B\.Tech Semester 2/.test(guestNextSem.text),
  "guest next-semester answer scopes the 07 Jan 2027 date to B.Tech Semester 2 only");
const bcaNextSem = await ask("When does next semester start?", bcaExamProfile, NOW);
assertAnswer(bcaNextSem, "calendar", "BCA next semester honesty");
ok(/not published in this snapshot/i.test(bcaNextSem.text) && !/B\.Tech Semester 2.*classes begin/i.test(bcaNextSem.text),
  "non-B.Tech profile next-semester answer does not borrow the B.Tech Sem 2 dept start date");
const lateResult = await ask("How do I check my result?", profile, lateNow);
assertAnswer(lateResult, "college", "post-exam result guidance");
ok(/cannot access/i.test(lateResult.text) && /listed provisional ESE Dec 2026 exams are over/i.test(lateResult.text) &&
  /No result date is announced/i.test(lateResult.text) && /Next semester: Semester 2/.test(lateResult.text) &&
  lateResult.actions.some((a) => /exam\.gndec\.ac\.in/.test(a.href)) &&
  lateResult.actions.some((a) => /academics\.gndec\.ac\.in/.test(a.href)) &&
  lateResult.facts.some((f) => /^Result date$/.test(f.label) && /Not published/i.test(f.value)),
  "post-exam result answer gives official result portals, honest date status and next-semester context");
const lateDate = await ask("Is there an exam on 10 December 2026?", profile, NOW);
assertAnswer(lateDate, "exams", "explicit past date hidden");
ok(/in the past/i.test(lateDate.text) && /past exam sittings are hidden/i.test(lateDate.text) &&
  !lateDate.facts.some((f) => /^2026-12-10$/.test(f.label)), "explicit past-date query discloses past sittings are hidden without listing them");
const dec25Next = await ask("When is my next exam?", profile, dec25Now);
assertAnswer(dec25Next, "exams", "Kaushik 25 Dec next exam post-exam");
ok(/No upcoming provisional ESE Dec 2026 exams remain/.test(dec25Next.text) && /listed exams are over/i.test(dec25Next.text) &&
  /Engineering Drawing and Graphics/.test(dec25Next.text) && !/Mathematics-I|1 Jan|2027-01-01/i.test(dec25Next.text + JSON.stringify(dec25Next.facts)) &&
  dec25Next.facts.some((f) => /^Next semester$/.test(f.label) && /Semester 2/.test(f.value)),
  "Kaushik 25 Dec next-exam answer reports completed exams, not the older-scheme Mathematics-I 2027 row");
const dec26Next = await ask("When is my next exam?", profile, dec26Now);
assertAnswer(dec26Next, "exams", "Kaushik 26 Dec next exam post-exam");
ok(/No upcoming provisional ESE Dec 2026 exams remain/.test(dec26Next.text) && /listed exams are over/i.test(dec26Next.text) &&
  !/Mathematics-I|1 Jan|2027-01-01/i.test(dec26Next.text + JSON.stringify(dec26Next.facts)),
  "Kaushik 26 Dec next-exam answer stays post-exam with no stale 2027 sitting");
const dec28NextSem = await ask("When does next semester start?", profile, new Date(2026, 11, 28, 10, 0, 0));
assertAnswer(dec28NextSem, "calendar", "Kaushik 28 Dec next semester start");
ok(/0?7 Jan,? 2027/.test(dec28NextSem.text) && /APS\/05\/2494/.test(dec28NextSem.text) && /31 May/.test(dec28NextSem.text) &&
  !/not published in this snapshot/i.test(dec28NextSem.text) &&
  dec28NextSem.facts.some((f) => /^End Semester Examinations$/.test(f.label) && /31 May/.test(f.value) && /11 Jun/.test(f.value)),
  "Kaushik 28 Dec next-semester answer gives B.Tech Sem 2 start 07 Jan 2027 and ESE window from dept calendar");
const dec25Cal = await ask("When do my exams start?", profile, dec25Now);
assertAnswer(dec25Cal, "calendar", "Kaushik 25 Dec calendar post-exam");
ok(/are over/i.test(dec25Cal.text) && /not reused as current/i.test(dec25Cal.text) &&
  !/Preparatory leave|Examinations from|Semester starts/.test(dec25Cal.text) &&
  dec25Cal.actions.some((a) => /Check result/i.test(a.label) && /exam\.gndec\.ac\.in/.test(a.href)) &&
  dec25Cal.facts.some((f) => /^Next semester$/.test(f.label) && /Semester 2/.test(f.value)),
  "Kaushik 25 Dec calendar answer switches to completed exams, results and next term instead of old planning milestones");
const brkClass = await ask("When is my next class?", profile, brkDec29Now);
assertAnswer(brkClass, "timetable", "post-exam next class honesty");
ok(/listed provisional ESE Dec 2026 exams are over/i.test(brkClass.text) && /classes are not in session/i.test(brkClass.text) &&
  /7 January 2027/i.test(brkClass.text) && /reference only/i.test(brkClass.text) &&
  !/You're in|Next up|Your next class for|is on now|Next class ·/i.test(brkClass.text + JSON.stringify(brkClass.facts)) &&
  brkClass.facts.some((f) => /^Classes$/.test(f.label) && /Not in session/i.test(f.value)) &&
  brkClass.facts.some((f) => /^College opens$/.test(f.label) && /7 Jan,? 2027/.test(f.value)),
  "post-exam next-class question reports semester break and College opens instead of a live class");
const brkToday = await ask("What classes do I have today?", profile, brkDec29Now);
assertAnswer(brkToday, "timetable", "post-exam today classes honesty");
ok(/Classes are not in session today/i.test(brkToday.text) && /reference only/i.test(brkToday.text) &&
  !/You're in|Next up|today's full/i.test(brkToday.text),
  "post-exam classes-today question does not present the old timetable as live");
const brkFree = await ask("Do I have free periods today?", profile, brkDec29Now);
assertAnswer(brkFree, "timetable", "post-exam free periods honesty");
ok(/Classes are not in session/i.test(brkFree.text) && /no live between-class gaps/i.test(brkFree.text),
  "post-exam free-period question refuses to compute live gaps during the break");
const brkRoom = await ask("Is F101 free now?", profile, brkDec29Now);
assertAnswer(brkRoom, "rooms", "post-exam room status honesty");
ok(/classes are not in session/i.test(brkRoom.text) && /reference only/i.test(brkRoom.text) && !/is in use right now/i.test(brkRoom.text),
  "post-exam room status is framed as published-timetable reference rather than live occupancy");
const brkBrief = await ask("Brief me for today", profile, brkDec29Now);
assertAnswer(brkBrief, "briefing", "post-exam briefing honesty");
ok(/not in session/i.test(brkBrief.text) && /College opens Thursday, 7 January 2027/i.test(brkBrief.text) &&
  !/You're in|Next up/i.test(brkBrief.text),
  "post-exam daily brief reports the break and College opens date without live classes");
const brkOpen = await ask("When does college open?", profile, brkDec29Now);
assertAnswer(brkOpen, "calendar", "college opens question");
ok(/APS\/05\/2494/.test(brkOpen.text) && /7 Jan,? 2027/.test(brkOpen.text) &&
  brkOpen.facts.some((f) => /^College opens$/.test(f.label) && /7 Jan,? 2027/.test(f.value)),
  "When does college open? returns the verified B.Tech Semester 2 start date and source");
const brkGuestOpen = await ask("When does college open?", null, brkDec29Now);
assertAnswer(brkGuestOpen, "calendar", "guest college opens question");
ok(/no profile/i.test(brkGuestOpen.text) && /B\.Tech Semester 2/.test(brkGuestOpen.text) && /7 Jan,? 2027/.test(brkGuestOpen.text),
  "guest college-opens question scopes the date to B.Tech Semester 2 without inventing other programmes");
const brkUnpublished = await ask("When is my next class?", bcaExamProfile, brkLateNow);
assertAnswer(brkUnpublished, "timetable", "post-exam unpublished next term honesty");
ok(/next-term dates are not published in this snapshot/i.test(brkUnpublished.text) &&
  !/7 January 2027|APS\/05\/2494/.test(brkUnpublished.text + JSON.stringify(brkUnpublished.facts)) &&
  /reference only/i.test(brkUnpublished.text),
  "non-B.Tech profile in post-exam mode keeps the next-term date explicitly unpublished");
const brkNewTerm = await ask("When is my next class?", profile, brkJan8Now);
assertAnswer(brkNewTerm, "timetable", "post-exam new-term passed honesty");
ok(/next-term date \(Thursday, 7 January 2027\) has passed/i.test(brkNewTerm.text) && /no live class/i.test(brkNewTerm.text) &&
  /Jul–Dec 2026 timetable/i.test(brkNewTerm.text),
  "after the verified next-term date, Brain still refuses to present the Jul–Dec 2026 snapshot as live classes");

d = await ask("What is today's date?");
ok(d.ok === true && d.intent === "date" && /Wednesday, 16 December 2026/.test(d.text) && /device clock/i.test(d.text), "date query answered from device clock explicitly", d.text);

d = await ask("What is my URN?");
assertAnswer(d, "identifiers", "URN verified lookup");
ok(/2603798/.test(d.text) && /verified/i.test(d.text), "URN returns the verified mapping for the saved CRN");
const urnFact = d.facts.find((f) => /^URN/.test(f.label));
ok(Boolean(urnFact) && urnFact.value === roster.urnMap["2617070"] && urnFact.value !== kaushik.reg && urnFact.value !== kaushik.crn,
  "URN fact matches the verified map and stays distinct from CRN and registration number");
const unmatched = roster.students.find((s) => !roster.urnMap[s.crn]);
const unmatchedAns = await ask("What is my URN?", { ...profile, name: unmatched.name, crn: unmatched.crn, reg: unmatched.reg, urn: "" });
assertAnswer(unmatchedAns, "identifiers", "URN unmatched honesty");
ok(/not published/i.test(unmatchedAns.text) && /left blank|not guessed/i.test(unmatchedAns.text), "unmatched URN is reported as not published, never guessed");
const unmatchedFact = unmatchedAns.facts.find((f) => /^URN/.test(f.label));
ok(Boolean(unmatchedFact) && !/^\d+$/.test(unmatchedFact.value), "unmatched URN fact contains no fabricated number");
d = await ask("What is the difference between CRN and URN?");
assertAnswer(d, "identifiers", "identifier explainer");
ok(/three different identifiers/.test(d.text) && /never derives one from another/.test(d.text), "CRN/URN/registration distinctions explained");

d = await ask("Who is the HoD of IT?");
assertAnswer(d, "department", "IT HoD");
ok(/Kulvinder Singh Mann/.test(d.text) && /Information Technology/.test(d.text) && d.facts.some((f) => f.label === "Email" && f.value === "it@gndec.ac.in"), "IT HoD and official email from campus data");
d = await ask("Who is HoD of CSE?");
assertAnswer(d, "department", "CSE HoD");
ok(/Kiran Jyoti/.test(d.text), "CSE HoD from campus data");
d = await ask("Who is HoD of Astrology?");
assertAnswer(d, "fallback", "unknown department fallback");
ok(/won't guess/i.test(d.text), "unknown department is not guessed");
d = await ask("IT department contact");
assertAnswer(d, "department", "department contact details");
ok(/it@gndec\.ac\.in/.test(d.text) && /it\.gndec\.ac\.in/.test(JSON.stringify(d.facts)), "department contact includes official email and website");
d = await ask("List all departments");
assertAnswer(d, "department", "departments list");
ok(d.facts.length === 10, "all 10 departments listed");

d = await ask("Where can I get bonafide certificate form?");
assertAnswer(d, "downloads", "download search bonafide");
ok(d.facts.length >= 1 && d.facts.some((f) => /Bonafide/i.test(f.value)), "official bonafide download found");
ok(d.actions.some((a) => a.external && /^https:\/\//.test(a.href)), "official download links open official source");
d = await ask("Where is the quantum banana form?");
assertAnswer(d, "downloads", "unknown download search");
ok(/No official download title matched/i.test(d.text), "unknown form is reported, not invented");

d = await ask("What classes do I have today and when is my next exam?");
assertAnswer(d, "combined", "compound classes+exam");
ok(/ECONOMICS/.test(d.text) && /Basic Electrical/i.test(d.text) && d.sources.length >= 2, "compound question answers both parts with sources");
ok(d.context && d.context.group === "ECBM1", "compound answer keeps conversation context");
const compA = await ask("When is my next class and what is my URN?");
assertAnswer(compA, "combined", "compound class+URN");
ok(/ECONOMICS/.test(compA.text) && /2603798/.test(compA.text) && /verified/i.test(compA.text), "compound combines class and verified URN safely");

const typo = await ask("whats the sylabus for bsc-101");
assertAnswer(typo, "syllabus", "typo and hyphenated code");
ok(/BSC101/.test(typo.text) && /Physics/.test(typo.text) && typo.facts.some((f) => /Credits/.test(f.label) && /5/.test(f.value)), "typo tolerance and BSC-101 code");
const typo2 = await ask("show my timetble");
assertAnswer(typo2, "timetable", "typo timetable");
ok(/ECBM1/.test(typo2.text) && typo2.facts.length >= 3, "timetable typo resolves to profile timetable");
const typo3 = await ask("who is my menter");
assertAnswer(typo3, "mentor", "typo mentor");
ok(/Chahat Jain/.test(typo3.text), "mentor typo resolves from profile");

d = await ask("Papers for BSC 101");
assertAnswer(d, "papers", "spaced course code papers");
ok(d.facts.length >= 1 && d.facts.every((f) => /BSC101/.test(f.value)), "spaced code matches exact BSC101 archive labels");
ok(!d.facts.some((f) => /BSCE101|BSCS101/.test(f.value)), "course codes are not conflated in archive results");
d = await ask("pappers for BSC101");
assertAnswer(d, "papers", "typo papers");
ok(d.facts.length >= 1 && /BSC101/.test(JSON.stringify(d.facts)), "paper typo resolves");
d = await ask("Official question bank for programming");
assertAnswer(d, "papers", "official question bank");
ok(d.facts.length >= 1 && d.sources.some((s) => /question banks/i.test(s.label)), "official question bank results cite IT dept source");

// Follow-ups and conversation context
let s1, s2, s3, e1, e2, sy1, sy2, sy3, r1, r2, r3, h1, h2, t1, t2, day1, day2;
s1 = await askWith("When is my next class?", null); assertAnswer(s1, "timetable", "follow-up base next class");
s2 = await askWith("where is it?", s1.context); assertAnswer(s2, "timetable", "follow-up where is it");
ok(/ECONOMICS/.test(s2.text) && /A9/.test(JSON.stringify(s2.facts)), "pronoun follow-up resolves last class and room");
s3 = await askWith("and tomorrow?", s2.context); assertAnswer(s3, "timetable", "follow-up and tomorrow after subject");
ok(/ECONOMICS/.test(s3.text) && /Thursday/.test(s3.text), "follow-up keeps subject and switches day");

e1 = await askWith("When is my next exam?", null); assertAnswer(e1, "exams", "follow-up exam base");
e2 = await askWith("and tomorrow?", e1.context); assertAnswer(e2, "exams", "follow-up exam tomorrow");
ok(/17 December 2026/.test(e2.text) && /Engineering Graphics|Basic Electrical/i.test(e2.text), "exam follow-up resolves tomorrow's exams");

sy1 = await askWith("Syllabus of BSC101", null); assertAnswer(sy1, "syllabus", "follow-up syllabus base");
sy2 = await askWith("papers for it", sy1.context); assertAnswer(sy2, "papers", "follow-up papers for it");
ok(/BSC101/.test(sy2.text) && sy2.facts.every((f) => /BSC101/.test(f.value)), "pronoun 'it' carries course code into papers");
sy3 = await askWith("its credits?", sy1.context); assertAnswer(sy3, "syllabus", "follow-up credits for it");
ok(sy3.facts.some((f) => /Credits/.test(f.label) && /5/.test(f.value)), "follow-up credits reuses course code");

r1 = await askWith("What classes are in A9 today?", null); assertAnswer(r1, "rooms", "follow-up room base");
r2 = await askWith("and tomorrow?", r1.context); assertAnswer(r2, "rooms", "follow-up room tomorrow");
ok(/A9 \(AUTOMOBILE BLOCK\)/.test(r2.text) && /Thursday/.test(r2.text), "room follow-up keeps room and shifts to tomorrow");
r3 = await askWith("this week", r2.context); assertAnswer(r3, "rooms", "follow-up room this week");
ok(/18 classes/.test(r3.text), "room follow-up this week returns weekly schedule");

h1 = await askWith("Who is the HoD of CSE?", null); assertAnswer(h1, "department", "follow-up department base");
h2 = await askWith("and IT?", h1.context); assertAnswer(h2, "department", "follow-up department and IT");
ok(/Kulvinder Singh Mann/.test(h2.text), "department follow-up switches department");

t1 = await askWith("Who teaches BSC101?", null); assertAnswer(t1, "teachers", "code teacher lookup");
ok(/PHYSICS/.test(t1.text) && /JASMEET KAUR/.test(t1.text), "course code maps to timetable subject teacher");
t2 = await askWith("where is it?", t1.context); assertAnswer(t2, "timetable", "teacher follow-up where");
ok(/PHYSICS/.test(t2.text) && /A9|A6/.test(JSON.stringify(t2.facts)), "teacher follow-up lists physics rooms");
const t3 = await ask("Who teaches ESC101?");
assertAnswer(t3, "teachers", "teacher not in group timetable");
ok(/no class listed under ESC101/i.test(t3.text), "course outside timetable group does not invent a teacher");
const t4 = await ask("Who teaches Chemistry?");
assertAnswer(t4, "teachers", "teacher unmatched subject");
ok(/can't map/i.test(t4.text) && /faculty directory/i.test(t4.text), "unmatched subject gives safe teacher fallback");

day1 = await askWith("What classes do I have today?", null); assertAnswer(day1, "timetable", "day follow-up base");
day2 = await askWith("and Thursday?", day1.context); assertAnswer(day2, "timetable", "day follow-up Thursday");
ok(/Thursday/.test(day2.text) && /6 classes/.test(day2.text) && day2.facts.length === 6, "day follow-up uses merged profile timetable");
const day3 = await askWith("and Saturday?", day1.context); assertAnswer(day3, "timetable", "day follow-up Saturday");
ok(/Saturday/.test(day3.text) && /(Nothing|No classes)/i.test(day3.text), "off-day follow-up still reports nothing scheduled");

/* ---------- 3b2. Teachers, official roles and verified campus locations ---------- */
let tchA, tchB, locA, locB;
tchA = await ask("Who is Dr. Munish Rattan?");
assertAnswer(tchA, "teachers", "teacher summary Munish Rattan");
ok(/DR\. MUNISH RATTAN/.test(tchA.text) && /rattanmunish@gndec\.ac\.in/.test(tchA.text) && /HoD - Electronics and Communication Engineering/.test(tchA.text),
  "teacher summary includes directory profile, email and official role");
ok(tchA.facts.filter((f) => f.label === "Designation").length === 1 && tchA.facts.filter((f) => f.label === "Department").length === 1,
  "teacher summary does not duplicate designation/department facts");

tchA = await ask("Who is Nisha?");
assertAnswer(tchA, "teachers", "teacher Nisha");
ok(/NISHA MASSON/.test(tchA.text) && /14 periods per week/.test(tchA.text) &&
  tchA.facts.filter((f) => f.label === "Designation").length === 1 && tchA.facts.filter((f) => f.label === "Department").length === 1,
  "unique partial teacher name resolves and summary facts stay deduplicated");

tchA = await ask("Who is Dr. Harnam Singh Farwaha?");
assertAnswer(tchA, "teachers", "teacher role contact Harnam");
ok(/9988332600/.test(tchA.text) && /AR Accounts/.test(tchA.text) && /harnam@gndec\.ac\.in/.test(tchA.text) &&
  tchA.facts.some((f) => /Published phone/.test(f.label) && /AR Accounts contact number/.test(f.value)),
  "teacher summary includes published official-role phone and email");

tchA = await ask("What is Dr. Jasmeet Kaur phone number?");
assertAnswer(tchA, "teachers", "teacher phone unpublished");
ok(/No phone number is published/.test(tchA.text) && /Pulse does not guess phone numbers/.test(tchA.text) &&
  /as_jasmeet10435@gndec\.ac\.in/.test(tchA.text) && !/\b\d{10}\b/.test(tchA.facts.map((f) => f.value).join(" ")),
  "teacher phone lookup refuses to guess and shows published email");

tchA = await ask("Who is Dr. Rajbir Kaur?");
assertAnswer(tchA, "teachers", "ambiguous teacher Rajbir");
ok(/matches 2 separate published records/.test(tchA.text) && /did not merge/.test(tchA.text) && tchA.facts.length === 2,
  "ambiguous teacher records stay separate with candidates listed");
tchA = await ask("Who is Mandeep Kaur?");
assertAnswer(tchA, "teachers", "ambiguous teacher Mandeep");
ok(/matches 5 separate published records/.test(tchA.text) && tchA.facts.length === 5,
  "all 5 Mandeep Kaur records are listed separately");
tchA = await ask("Who is Er. Gurleen Kaur?");
assertAnswer(tchA, "teachers", "ambiguous teacher Gurleen");
ok(/matches 3 separate published records/.test(tchA.text) && tchA.facts.length === 3,
  "all 3 Gurleen Kaur records are listed separately");

tchA = await ask("Who is the Principal?");
assertAnswer(tchA, "roles", "Principal official role");
ok(/Dr\. Sehijpal Singh/.test(tchA.text) && /0161-5064501/.test(tchA.text) && /principal@gndec\.ac\.in/.test(tchA.text) &&
  /DR\. SEHIJPAL SINGH KHANGURA/.test(tchA.text),
  "Principal role answer includes office contact and linked directory record");
tchA = await ask("Who is the TPO?");
assertAnswer(tchA, "roles", "TPO official role");
ok(/Training & Placement Officer/.test(tchA.text) && /Pf\. Gagandeep Singh Sodhi/.test(tchA.text) && /tpo@gndec\.ac\.in/.test(tchA.text),
  "TPO role answer includes official name and contact");
tchA = await ask("Who is the Dean Alumni?");
assertAnswer(tchA, "roles", "Dean Alumni role conflict");
ok(/Er\. Rupinderjit Singh/.test(tchA.text) && /different holders/.test(tchA.text) &&
  tchA.sources.some((s) => /erp\.gndec\.ac\.in/.test(s.url)),
  "Dean (Alumni) role preserves the official-page conflict note");
tchA = await ask("Who is the Chief Warden?");
assertAnswer(tchA, "roles", "Chief Warden role conflict");
ok(/Dr\. Shehbaaz Singh Brar/.test(tchA.text) && /different holders/.test(tchA.text) &&
  tchA.sources.some((s) => /erp\.gndec\.ac\.in/.test(s.url)),
  "Chief Warden role preserves the official-page conflict note");
tchA = await ask("List official roles");
assertAnswer(tchA, "roles", "official roles list");
ok(tchA.facts.length === 20 && /Principal/.test(tchA.facts.map((f) => f.label).join(" ")),
  "all 20 official roles listed without truncation");

tchA = await ask("Who is the mentor of ECBM1?");
assertAnswer(tchA, "mentor", "mentor group ECBM1");
ok(/DR\. CHAHAT JAIN/.test(tchA.text) && /venue G6/.test(tchA.text) && /7837005620/.test(tchA.text),
  "mentor group answer comes from official roster");
tchA = await ask("Who is Dr. Chahat Jain?");
assertAnswer(tchA, "teachers", "mentor teacher profile");
ok(/DR\. CHAHAT JAIN/.test(tchA.text) && /7837005620/.test(tchA.text) && /Mentors ECBM1 \(venue G6\)/.test(tchA.text),
  "mentor teacher profile links roster phone and group");

tchA = await ask("When is Dr. Jasmeet Kaur free on Monday?");
assertAnswer(tchA, "teachers", "teacher free Monday");
ok(/3 classes listed on Monday/.test(tchA.text) && /5 of 8 official bell periods have no class listed/.test(tchA.text) &&
  /not a claim that the teacher is physically available/.test(tchA.text) && tchA.facts.length === 10,
  "teacher free-period answer uses official 8 periods with availability disclaimer");
tchB = await askWith("and tomorrow?", tchA.context);
assertAnswer(tchB, "teachers", "teacher free follow-up tomorrow");
ok(/4 classes listed on Thursday/.test(tchB.text) && /4 of 8 official bell periods/.test(tchB.text),
  "teacher free-period follow-up switches day");
const tchWhere = await askWith("where is it?", tchA.context);
assertAnswer(tchWhere, "teachers", "teacher where follow-up rooms");
ok(/6 room\/labs listed/.test(tchWhere.text) && /A9/.test(JSON.stringify(tchWhere.facts)) && /PHY LAB/.test(JSON.stringify(tchWhere.facts)),
  "teacher follow-up where is it resolves teaching rooms");
const ownMentor = await askWith("Who is my mentor?", tchA.context);
assertAnswer(ownMentor, "mentor", "my mentor is not hijacked by teacher context");
ok(/Chahat Jain/i.test(ownMentor.text) && /7837005620/.test(ownMentor.text) &&
  ownMentor.facts.some((f) => f.label === "Mentor phone" && f.value === "7837005620"),
  "personal my mentor question uses active device profile even after a teacher follow-up");

tchA = await ask("Dr. Jasmeet Kaur timetable");
assertAnswer(tchA, "teachers", "teacher timetable");
ok(/17 periods listed per week/.test(tchA.text) && /CEA, CEB, ECA, ECB, MEA, RAI/.test(tchA.text) &&
  /FIRST YEAR PHYSICS GROUP/.test(tchA.text) && tchA.facts.some((f) => f.label === "Monday") &&
  tchA.facts.some((f) => f.label === "Saturday" && /No class listed/.test(f.value)),
  "teacher timetable uses published periods, class groups and year label");
tchA = await ask("What subjects does Dr. Jasmeet Kaur teach?");
assertAnswer(tchA, "teachers", "teacher subjects");
ok(/teaches 1 subject/.test(tchA.text) && /PHYSICS/.test(tchA.text) &&
  tchA.facts.some((f) => f.label === "PHYSICS" && /CEA, CEB/.test(f.value) && /PHY LAB/.test(f.value)),
  "teacher subjects include groups and rooms");
tchA = await ask("When is Dr. Jasmeet Kaur busy now?");
assertAnswer(tchA, "teachers", "teacher live status");
ok(/No class listed now/.test(tchA.text) && /PHYSICS \(MEA\) at 11:30 AM in F107/.test(tchA.text) &&
  /not a claim that the teacher is physically available/.test(tchA.text),
  "teacher live status reports published timetable only");
tchA = await ask("Where is Dr. Jasmeet Kaur office?");
assertAnswer(tchA, "teachers", "teacher office unpublished");
ok(/No individual office address is published/.test(tchA.text) && /won't guess a cabin/.test(tchA.text) &&
  /Applied Sciences department address is First Floor, Admin Block/.test(tchA.text),
  "teacher office answer refuses to guess and shows official department address");

tchA = await ask("List teachers in IT");
assertAnswer(tchA, "teachers", "teacher list IT");
ok(/24 verified teacher\/mentor records for Information Technology/.test(tchA.text) && tchA.facts.length === 12 &&
  tchA.actions.some((a) => a.href === `#/teachers?dept=${encodeURIComponent("Information Technology")}`),
  "list teachers in IT returns filtered department and action");
tchA = await ask("List teachers in CSE");
assertAnswer(tchA, "teachers", "teacher list CSE");
ok(/40 verified teacher\/mentor records for Computer Science/.test(tchA.text) && /KIRAN JYOTI/.test(JSON.stringify(tchA.facts)),
  "list teachers in CSE returns CSE records");
tchA = await ask("List all mentors");
assertAnswer(tchA, "teachers", "mentor list");
ok(/45 verified teacher\/mentor records for mentoring/.test(tchA.text), "list all mentors returns all 45 mentoring records");
tchA = await ask("Who is Dr. Nobody?");
assertAnswer(tchA, "teachers", "unknown teacher safe fallback");
ok(/No verified teacher\/mentor record matched/.test(tchA.text) && /won't guess/.test(tchA.text) && tchA.facts.length === 1,
  "unknown explicit teacher is reported safely without guessing");

locA = await ask("Where is the admission cell?");
assertAnswer(locA, "locations", "Admission Cell location");
const admissionAnswerText = `${locA.text} ${locA.facts.map((f) => `${f.label} ${f.value}`).join(" ")}`;
ok(admissionPhones.every((p) => admissionAnswerText.includes(p)) && admissionAnswerText.includes("0161 5064704") &&
  /no official (published )?room, floor or block/.test(locA.text) && /will not guess/.test(locA.text),
  "Admission Cell answer gives all phones/address but never invents room/floor/block");
ok(locA.actions.some((a) => a.href === "#/locations?place=admission-cell") &&
  locA.actions.some((a) => /maps\.google\.com/.test(a.href)) && locA.actions.some((a) => /openstreetmap\.org/.test(a.href)),
  "Admission Cell answer links to locations and both official map links");
locB = await askWith("phone number?", locA.context);
assertAnswer(locB, "locations", "Admission Cell phone follow-up");
ok(/89685-53073/.test(locB.text) && /73472-00448/.test(locB.text) && locB.context?.locationId === "admission-cell",
  "location follow-up keeps Admission Cell context");
locB = await askWith("where is it?", locA.context);
assertAnswer(locB, "locations", "Admission Cell where follow-up");
ok(/no official (published )?room, floor or block/.test(locB.text) && locB.context?.locationId === "admission-cell",
  "where follow-up repeats verified Admission Cell answer");

locA = await ask("Where is the library?");
assertAnswer(locA, "locations", "library location");
ok(/Central Library/.test(locA.text) && /Ground Floor/.test(locA.text) && /different opening hours/.test(locA.text) &&
  /Live library page hours/.test(JSON.stringify(locA.facts)) && /IB26 prospectus hours/.test(JSON.stringify(locA.facts)) &&
  locA.sources.some((s) => /library/i.test(s.label)) && locA.sources.some((s) => /IB26/.test(s.label)),
  "library answer cites Ground Floor desk and both conflicting official hours");

locA = await ask("Where is CSE department?");
assertAnswer(locA, "locations", "CSE department location");
ok(/do not publish an office room, floor or block/.test(locA.text) && /does not guess a floor or block/.test(locA.text) &&
  /cse@gndec\.ac\.in/.test(locA.text),
  "CSE department answer keeps floor/block unpublished");
locA = await ask("Where is Applied Sciences department?");
assertAnswer(locA, "locations", "Applied Sciences department location");
ok(/First Floor, Admin Block/.test(locA.text) && /0161-5064531/.test(locA.text) && /applied@gndec\.ac\.in/.test(locA.text),
  "Applied Sciences department answer cites First Floor, Admin Block and contacts");
locA = await ask("Where is ECE department?");
assertAnswer(locA, "locations", "ECE department location");
ok(/Ground Floor, Electronics Block/.test(locA.text) && /0161 5064571/.test(locA.text) && /0161-5064570/.test(locA.text),
  "ECE department answer cites Ground Floor, Electronics Block and both official phone sources");

locA = await ask("Where is room G-12?");
assertAnswer(locA, "locations", "room G-12 location");
ok(/Ground Floor, Block-3/.test(locA.text) && /IT Department Infrastructure PDF/.test(locA.text) &&
  locA.facts.some((f) => f.label === "Block" && f.value === "Block-3"),
  "room G-12 answer uses published Ground Floor, Block-3 evidence");
locA = await ask("Where is F107?");
assertAnswer(locA, "locations", "room F107 partial location");
ok(/Floor\/block not published/.test(locA.text) && /does not print a floor or block/.test(locA.text) &&
  locA.facts.some((f) => f.label === "Complete floor / block position" && /Not published/.test(f.value)),
  "room F107 stays partial without guessing floor/block");
locA = await ask("Where is PL1 LAB IT DEPT?");
assertAnswer(locA, "locations", "IT project lab location");
ok(/Project Lab \(PL Lab\)/.test(locA.text) && /1st Floor, Block-3/.test(locA.text) && /PL LAB CSE DEPT/.test(locA.text),
  "IT project lab answer gives published location and disambiguates CSE label");
locA = await ask("Where is A9?");
assertAnswer(locA, "locations", "A9 honest unpublished floor");
ok(/A9 \(AUTOMOBILE BLOCK\)/.test(locA.text) && /not published/.test(locA.text) && /will not guess/.test(locA.text) &&
  !/Ground Floor|First Floor|Block-3/.test(locA.text),
  "A9 answer discloses unpublished floor/block without guessing");

locA = await ask("How do I reach GNDEC?");
assertAnswer(locA, "locations", "how to reach GNDEC");
ok(/Gill Road/.test(locA.text) && /7 km from the Railway Station/.test(locA.text) && /6 km from the Main Bus Stand/.test(locA.text) &&
  locA.actions.some((a) => /maps\.google\.com/.test(a.href)) && locA.actions.some((a) => /openstreetmap\.org/.test(a.href)),
  "how-to-reach answer uses official address, distances and both map links");
locA = await ask("What is the college address?");
assertAnswer(locA, "locations", "college address");
ok(/Gill Park, Gill Road, Ludhiana 141006/.test(locA.text) && /0161 5064501/.test(locA.text) &&
  /principal@gndec\.ac\.in/.test(locA.text) &&
  locA.facts.some((f) => /Google Maps marker/.test(f.label)) && locA.facts.some((f) => /OpenStreetMap marker/.test(f.label)),
  "college address answer includes official phones, email and both map coordinates");
locA = await ask("Where is the main gate?");
assertAnswer(locA, "locations", "unknown location safe fallback");
ok(/don't have a verified published location/.test(locA.text) && /won't guess/.test(locA.text) &&
  /Gill Park, Gill Road, Ludhiana 141006/.test(locA.text) && !/Gate No|main gate is at/i.test(locA.text),
  "unknown location is explicit about being unpublished and not guessed");
locA = await ask("Where is the canteen?");
assertAnswer(locA, "locations", "canteen partial location");
ok(/No exact canteen building\/block is published/.test(locA.text) && /0161 5064706/.test(locA.text),
  "canteen answer gives mess phone but no invented exact building");
locA = await ask("Where is training and placement cell?");
assertAnswer(locA, "locations", "T&P Cell full name not split");
ok(/Training & Placement Cell \(T&P\)/.test(locA.text) && /Exact building\/floor\/coordinates are not published/.test(locA.text) &&
  /0161 5064511/.test(locA.text),
  "training and placement cell phrase is not split and keeps unpublished location honest");

locA = await ask("What is on the first floor of the library?");
assertAnswer(locA, "locations", "library first floor overview");
ok(/Central Library First Floor \(official layout plan\)/.test(locA.text) && /Periodical Section/.test(locA.text) &&
  /Reference Section/.test(locA.text) && /E-Library Center/.test(locA.text) &&
  /Stair symbols are marked on both the Ground Floor and First Floor/.test(locA.text) &&
  locA.sources.some((s) => /Layout Plan/.test(s.label)),
  "library first floor lists verified sections from the official layout plan and stairs");
locA = await ask("Where is the Reference Section?");
assertAnswer(locA, "locations", "library reference section location");
ok(/Reference Section is shown on the First Floor of Central Library/.test(locA.text) &&
  /does not mark a lift, ramp or step-free route/.test(locA.text) &&
  /building\/block number and coordinates are not published/.test(locA.text),
  "Reference Section answers First Floor directly with no guessed building/lift");
locA = await ask("Where is the OPAC?");
assertAnswer(locA, "locations", "library OPAC location");
ok(/OPAC \/ Reprographic Section is shown on the Ground Floor of Central Library/.test(locA.text) &&
  locA.actions.some((a) => /layout\.pdf$/.test(a.href) && a.external),
  "OPAC answers Ground Floor with official layout plan action");
locA = await ask("Is there a lift in the library?");
assertAnswer(locA, "locations", "library lift unpublished");
ok(/does not show a lift or escalator/.test(locA.text) && /won't guess a specific stair or direction/.test(locA.text) &&
  locA.facts.some((f) => /Lift \/ ramp \/ step-free route/.test(f.label) && /Not shown/.test(f.value)),
  "library lift question states the official plan shows no lift rather than guessing");
locA = await ask("Is the library wheelchair accessible?");
assertAnswer(locA, "locations", "library accessible route unpublished");
ok(/No accessible, wheelchair or step-free route is published/.test(locA.text) && /plan marks no ramp/.test(locA.text),
  "library accessibility answer refuses to invent a ramp or step-free route");
locA = await ask("How do I get to the Reference Section?");
assertAnswer(locA, "locations", "library route to reference section");
ok(/To reach Reference Section: it is on the First Floor of Central Library/.test(locA.text) &&
  /use a marked stair/.test(locA.text) && /won't guess which stair is shortest/.test(locA.text) &&
  /Tell me your current labelled library area or floor/.test(locA.text),
  "library destination route gives verified floor, asks current labelled area/floor and does not rank stairs");
locA = await ask("How do I get to the Reference Section from here?");
assertAnswer(locA, "locations", "library route from unknown current position");
ok(/To choose whether you need the stairs or are already on the right floor, tell me your current labelled library area or floor/.test(locA.text) &&
  /won't guess a route from an unknown position/.test(locA.text),
  "library route from here asks current landmark/floor only to choose stairs vs same floor");
locA = await ask("How do I get from the Reference Section to the Periodical Section?");
assertAnswer(locA, "locations", "library same-floor route");
ok(/Start: Reference Section — First Floor/.test(locA.text) &&
  /Destination: Periodical Section \(Current Journals & Magazines\) — First Floor/.test(locA.text) &&
  /Both are on the First Floor, so no stairs are needed/.test(locA.text) &&
  locA.facts.some((f) => /Stairs needed/.test(f.label) && /No — both are on the First Floor/.test(f.value)),
  "same-floor library move needs no stairs and still does not invent step counts");
locA = await ask("How do I get from the Library Entrance to the Reference Section?");
assertAnswer(locA, "locations", "library cross-floor route");
ok(/Start: Library Entrance — Ground Floor/.test(locA.text) &&
  /Destination: Reference Section — First Floor/.test(locA.text) &&
  /Stair symbols are marked on both floors, so use a marked stair to change floors/.test(locA.text) &&
  /does not rank multiple stairs/.test(locA.text),
  "cross-floor library route marks stairs but refuses to guess the shortest staircase");
locA = await ask("How do I get to the library from the main gate?");
assertAnswer(locA, "locations", "library route with unknown start");
ok(/“main gate” is not a verified published campus location/.test(locA.text) &&
  /do not publish a campus route graph or turn-by-turn directions/.test(locA.text) &&
  locA.facts.some((f) => /^Start$/.test(f.label) && /not matched/.test(f.value)),
  "unverified main gate start is disclosed and no route from it is invented");

locA = await ask("Where is Block-3?");
assertAnswer(locA, "locations", "Block-3 verified block location");
const block3All = `${locA.text} ${JSON.stringify(locA.facts)}`;
ok(/Class Room G-12, Class Room G-13, Hardware Lab/.test(block3All) &&
  locA.facts.some((f) => f.label === "Ground Floor, Block-3" && /G-12/.test(f.value)) &&
  locA.facts.some((f) => f.label === "First Floor, Block-3" && /Business Administration \(MBA\)/.test(f.value)) &&
  locA.facts.some((f) => f.label === "2nd Floor, Block-3" && /S-213/.test(f.value)),
  "Block-3 answers published rooms/departments by floor from official PDFs/pages");
locA = await ask("Where is Block-2?");
assertAnswer(locA, "locations", "Block-2 verified block location");
ok(/Class Room S-201, Operating System Lab/.test(locA.text) && /2nd Floor, Block-2/.test(locA.text) &&
  locA.facts.some((f) => f.label === "Other floors / rooms" && /Not published/.test(f.value)),
  "Block-2 gives published 2nd-floor rooms and marks other floors unpublished");
locA = await ask("Where is Admin Block?");
assertAnswer(locA, "locations", "Admin Block verified listing");
ok(JSON.stringify(locA.facts).includes("Applied Sciences department — First Floor, Admin Block") &&
  locA.facts.some((f) => f.label === "Other published floors / rooms" && /Not published/.test(f.value)),
  "Admin Block cites only published Applied Sciences First Floor listing");
locA = await ask("Where is Electronics Block?");
assertAnswer(locA, "locations", "Electronics Block verified listing");
ok(JSON.stringify(locA.facts).includes("Electronics & Communication Engineering department — Ground Floor, Electronics Block") &&
  /no floor\/block (?:is )?printed for these rooms/i.test(JSON.stringify(locA.facts)),
  "Electronics Block cites published ECE Ground Floor and does not assign ECE room floors");
locA = await ask("How do I get from G-12 to S-201?");
assertAnswer(locA, "locations", "campus route between published rooms");
ok(/Start: Class Room G-12 — Ground Floor, Block-3/.test(locA.text) &&
  /Destination: Class Room S-201 — 2nd Floor, Block-2/.test(locA.text) &&
  /do not publish a surveyed campus route graph, turn-by-turn directions/.test(locA.text) &&
  /Pulse won't guess a direction or shortest route/.test(locA.text) &&
  locA.actions.some((a) => a.href === "#/locations?room=room-s201"),
  "campus route answers verified start/destination floors but honestly refuses to invent a path");
locA = await ask("How do I get to the main gate?");
assertAnswer(locA, "locations", "unknown route destination");
ok(/can't compute a route to “main gate”/.test(locA.text) && /do not publish a verified location for it/.test(locA.text) &&
  /won't guess a block, floor or direction/.test(locA.text) &&
  /Gill Park, Gill Road, Ludhiana 141006/.test(locA.text),
  "unknown route destination is reported not published with official campus address");
locA = await ask("Where is Dr. Munish Rattan's office?");
assertAnswer(locA, "teachers", "teacher office published in faculty directory");
ok(/Ground Floor, Electronics Block/.test(locA.text) && /DR\. MUNISH RATTAN/.test(locA.text) &&
  locA.context?.teacherFocus === "office" && locA.sources.some((s) => /faculty/i.test(s.label)),
  "possessive teacher office query resolves Dr. Munish Rattan published office from official faculty directory");

// Guest and privacy behaviour on new intents
d = await ask("Do I have free periods today?", null);
assertAnswer(d, "timetable", "guest free periods");
ok(/profile|group/i.test(d.text) && d.actions.some((a) => a.href === "#/welcome"), "guest free-period answer asks for profile");
d = await ask("Brief me for today", null);
assertAnswer(d, "briefing", "guest briefing");
ok(/Set up your profile/i.test(d.text) && !/ECBM1|ECONOMICS|Basic Electrical Engineering/i.test(d.text), "guest briefing avoids personalised timetable/exam facts");
d = await ask("Who is the HoD of IT?", null);
assertAnswer(d, "department", "guest department public info");
ok(/Kulvinder Singh Mann/.test(d.text), "public department info works for guests");
d = await ask("What is my URN?", null);
assertAnswer(d, "identifiers", "guest URN");
ok(/not published|no verified URN/i.test(d.text) && /65/.test(d.facts.map((f) => f.value).join(" ")) && !/\b\d{6,}\b/.test(d.facts.map((f) => f.value).join(" ")), "guest URN answer exposes only the verified count, no invented identifiers");
d = await ask("Where is the admission cell?", null);
assertAnswer(d, "locations", "guest location public info");
ok(/89685-53073/.test(d.text) && /no official (published )?room, floor or block/.test(d.text), "guest can read published campus location and contact info");
d = await ask("Who is Dr. Munish Rattan?", null);
assertAnswer(d, "teachers", "guest teacher public info");
ok(/DR\. MUNISH RATTAN/.test(d.text) && /rattanmunish@gndec\.ac\.in/.test(d.text), "guest can read published teacher directory info");

/* ---------- 3b3. College knowledge, exam notices, calculators and language ---------- */
let cA, examA, calcA, nluA, profA;
cA = await ask("What is GNDEC history?");
assertAnswer(cA, "college", "college history");
ok(/established in 1956/.test(cA.text) && /Nankana Sahib Education Trust/.test(cA.text) &&
  /8 April 1956/.test(cA.text) && /Dr\. Rajendra Prasad/.test(cA.text) &&
  /Autonomous Status in 2012/.test(cA.text) && /I\.K\. Gujral Punjab Technical University/.test(cA.text) &&
  /Removal of Economic Backwardness through Technology/.test(cA.text) &&
  cA.sources.every((s) => /^https:\/\//.test(s.url) && /gndec\.ac\.in/.test(s.url)),
  "history answer uses verified 1956 foundation, trust, autonomy, affiliation and official sources");
cA = await ask("When was GNDEC established?");
assertAnswer(cA, "college", "GNDEC established");
ok(/1956/.test(cA.text) && /foundation stone/.test(cA.text), "established question answers from the same dated snapshot");
cA = await ask("Is GNDEC autonomous?");
assertAnswer(cA, "college", "GNDEC autonomous");
ok(/Autonomous Status in 2012/.test(cA.text), "autonomy is stated from the official history snapshot");
cA = await ask("Which university is GNDEC affiliated to?");
assertAnswer(cA, "college", "GNDEC affiliation");
ok(/I\.K\. Gujral Punjab Technical University/.test(cA.text) && /UGC self-disclosure/.test(cA.text),
  "affiliating university is cited from the public UGC self-disclosure");
cA = await ask("What courses does GNDEC offer?");
assertAnswer(cA, "college", "GNDEC courses");
ok(/Civil Engineering \(120\)/.test(cA.text) && /Computer Science and Engineering \(300\)/.test(cA.text) &&
  /B\.Arch/.test(cA.text) && cA.facts.some((f) => /B\.Tech programmes/.test(f.label)) &&
  cA.facts.some((f) => /M\.Tech programmes/.test(f.label)) && /snapshot/i.test(cA.text),
  "courses answer lists all published programmes and intakes with snapshot wording");
cA = await ask("How many seats in CSE?");
assertAnswer(cA, "college", "GNDEC CSE intake");
ok(/B\.Tech Computer Science and Engineering: 300 seats/.test(cA.text) && /snapshot/i.test(cA.text),
  "CSE intake answer reports the published 300 B.Tech seats with snapshot caveat");
cA = await ask("What is the fee structure?");
assertAnswer(cA, "college", "GNDEC fees guidance");
ok(/does not guess college fees/i.test(cA.text) && /0161 5064705/.test(cA.text) &&
  cA.actions.some((a) => a.external && /admission\.gndec\.ac\.in/.test(a.href)) && !/₹|INR|tuition is/i.test(cA.text),
  "fee answer refuses to invent amounts and points to official admissions/Accounts");
cA = await ask("What scholarships are available?");
assertAnswer(cA, "college", "GNDEC scholarships guidance");
ok(/does not guess/i.test(cA.text) && /scholarship/i.test(JSON.stringify(cA.facts)) &&
  cA.actions.some((a) => a.external && /admission\.gndec\.ac\.in/.test(a.href)),
  "scholarship answer gives official guidance and links existing scholarship downloads");
cA = await ask("What are the placement statistics?");
assertAnswer(cA, "college", "GNDEC placements guidance");
ok(/not bundled/i.test(cA.text) && /0161 5064511/.test(cA.text) && !/\d+(\.\d+)?\s*(lpa|lakh|crore)/i.test(cA.text),
  "placement answer does not invent salary/package statistics");
cA = await ask("How do I check my result?");
assertAnswer(cA, "college", "GNDEC result guidance");
ok(/cannot access/i.test(cA.text) && /academic portal/i.test(cA.text) &&
  cA.actions.some((a) => a.external && /academics\.gndec\.ac\.in/.test(a.href)),
  "result guidance points to the official academic portal without personal data");
cA = await ask("How do I get an admit card?");
assertAnswer(cA, "college", "GNDEC admit card guidance");
ok(/admit-card/i.test(cA.text) && cA.actions.some((a) => /academics\.gndec\.ac\.in/.test(a.href)),
  "admit-card guidance points to official portals");
cA = await ask("How many hostels are there?");
assertAnswer(cA, "college", "GNDEC hostels");
ok(/3 boys' hostels and 1 girls' hostel/.test(cA.text) && /subject to availability/i.test(cA.text) &&
  /do not include current vacancy/i.test(cA.text),
  "hostel answer uses the 2024 brochure with explicit vacancy/mess limits");
cA = await ask("What facilities are on campus?");
assertAnswer(cA, "college", "GNDEC facilities");
ok(/Swimming pool/.test(cA.text) && /Canteen in the Day Scholar Club/.test(cA.text) &&
  /dated/i.test(cA.text) && cA.facts.length >= 9,
  "facilities answer lists all brochure items and labels the listing dated");
cA = await ask("What blocks are there?");
assertAnswer(cA, "college", "GNDEC blocks");
ok(/A Block, F Block, G Block, S Block, Workshops/.test(cA.text), "blocks answer uses the published timetable references");
cA = await ask("When are admissions open?");
assertAnswer(cA, "college", "GNDEC admissions timing guidance");
ok(/official GNDEC admissions page/i.test(cA.text) && /0161 5064704/.test(cA.text) &&
  cA.actions.some((a) => a.external && /admission\.gndec\.ac\.in/.test(a.href)) &&
  !/admission cell/i.test(cA.text) && !/opens on|closes on|last date is|deadline is/i.test(cA.text),
  "admissions timing question gives official guidance instead of matching Admission Cell place or guessing dates");
cA = await ask("How do I apply for admission?");
assertAnswer(cA, "college", "GNDEC admission process");
ok(/admission/i.test(cA.text) && cA.facts.some((f) => /Official admissions page/.test(f.label)),
  "admission process points to the official admissions page");
cA = await ask("What is the college email?");
assertAnswer(cA, "locations", "GNDEC public email");
ok(/principal@gndec\.ac\.in/.test(cA.text + JSON.stringify(cA.facts)) && /0161 5064501/.test(cA.text + JSON.stringify(cA.facts)),
  "college email/contact answer uses the official contact snapshot");

// transcribed MSE-II sittings
examA = await ask("MSE-II dates for ECA");
assertAnswer(examA, "exams", "MSE-II ECA dates");
ok(/Transcribed MSE-II sittings for section ECA/.test(examA.text) && /6 rows/.test(examA.text) &&
  /19 November 2026/.test(examA.text) && /26 November 2026/.test(examA.text) &&
  /in the past relative to the current date/i.test(examA.text) && /transcribed/i.test(examA.text),
  "MSE-II ECA answer lists transcribed sittings and discloses they are past/transcribed");
ok(examA.actions.some((a) => /erp\.gndec\.ac\.in\/notice/.test(a.href)) &&
  examA.sources.some((s) => /exam|transcribed|notice/i.test(s.label)),
  "MSE-II answer cites the transcribed source and official notice board link");
examA = await ask("Workshop MSE schedule for ECA");
assertAnswer(examA, "exams", "MSE-II workshop ECA");
ok(/section ECA \(1 row\)/.test(examA.text) && /MP \(Workshop\)/.test(examA.text) && /19 November 2026/.test(examA.text),
  "workshop MSE query filters to the workshop sitting only");
examA = await ask("MSE-II exam dates");
assertAnswer(examA, "exams", "MSE-II profile section");
ok(/section ECB/.test(examA.text) && /6 rows/.test(examA.text) && /Physics on Thursday, 26 November 2026/.test(examA.text),
  "MSE-II query without a section uses the active profile's ECB section");
examA = await ask("MSE-II dates for ZZZ", null);
assertAnswer(examA, "exams", "MSE-II unknown section guest");
ok(/no section was recognised/i.test(examA.text) && /Transcribed sections: /.test(examA.text) &&
  /Set up your profile/i.test(examA.text) && /verify/i.test(examA.text),
  "MSE-II with no recognised section/profile lists available sections instead of guessing");

// transcribed ESE Nov 2026 centre allocations
examA = await ask("ESE exam centre for CSE");
assertAnswer(examA, "exams", "ESE centre CSE");
ok(/centre 1: MBA Block/.test(examA.text) && /G-12 to G-18/.test(examA.text) &&
  /COE\/111\/977/.test(examA.text) && /2026-11-30/.test(examA.text) &&
  /does not give an individual student's exact room or seat/i.test(examA.text) &&
  /transcribed/i.test(examA.text) && /F-118, F-119, S-220, S-221/.test(examA.text),
  "CSE ESE centre answer cites MBA Block rooms, notice COE/111/977 and individual-seat limit");
examA = await ask("Which exam centre for IT?");
assertAnswer(examA, "exams", "ESE centre IT");
ok(/centre 2: Block-I \(Admin Block\)/.test(examA.text) && /F-101 to F-107/.test(examA.text) && /B\.Tech IT/.test(examA.text),
  "IT ESE centre resolves to Block-I Admin Block with rooms");
examA = await ask("exam centre for M.Tech Computer Science & IT");
assertAnswer(examA, "exams", "ESE centre longest programme alias");
ok(/centre 2: Block-I \(Admin Block\)/.test(examA.text) && /M\.Tech Computer Science & IT/.test(examA.text),
  "longest programme alias wins over the shorter M.Tech Computer Science match");
examA = await ask("Where is my ESE exam centre?");
assertAnswer(examA, "exams", "ESE centre from profile");
ok(/centre 1: MBA Block/.test(examA.text) && /matched via your saved profile/.test(examA.text),
  "profile branch EC resolves to its published ESE centre");
examA = await ask("exam centre for my branch");
assertAnswer(examA, "exams", "ESE centre profile branch phrasing");
ok(/centre 1: MBA Block/.test(examA.text) && /matched via your saved profile/.test(examA.text),
  "profile phrase 'my branch' is not hijacked by the profile summary intent");
examA = await ask("exam centre for Astrology");
assertAnswer(examA, "exams", "ESE centre unmatched programme");
ok(/No ESE Nov 2026 centre allocation matched the programme\/branch in your question/.test(examA.text) &&
  /Published allocations cover:/.test(examA.text) && !/matched via your saved profile/.test(examA.text),
  "unknown programme does not silently fall back to the saved profile centre");
examA = await ask("exam centre for M.Tech");
assertAnswer(examA, "exams", "ESE centre ambiguous/partial programme");
ok(/No ESE Nov 2026 centre allocation matched/.test(examA.text) && /M\.Tech Electronics Engineering/.test(examA.text),
  "partial programme name lists published allocations instead of guessing");

// deterministic calculators
calcA = await ask("What is 20% of 150?");
assertAnswer(calcA, "calculator", "percentage of number");
ok(/= 30/.test(calcA.text) && calcA.facts.some((f) => f.label === "Result" && f.value === "30"),
  "percentage-of calculator returns 30 for 20% of 150");
calcA = await ask("2+3*4");
assertAnswer(calcA, "calculator", "arithmetic precedence");
ok(/= 14/.test(calcA.text), "arithmetic calculator honors operator precedence");
calcA = await ask("calculate (10+5)/3");
assertAnswer(calcA, "calculator", "arithmetic parentheses");
ok(/= 5/.test(calcA.text), "arithmetic calculator honors parentheses");
calcA = await ask("30 is what percent of 40");
assertAnswer(calcA, "calculator", "what percent of");
ok(/75%/.test(calcA.text), "what-percent-of calculator returns 75%");
calcA = await ask("CGPA 8.2 to percentage");
assertAnswer(calcA, "calculator", "CGPA to percentage");
ok(/77\.9/.test(calcA.text) && /CGPA × 9\.5/.test(calcA.text) &&
  /No official GNDEC\/PTU conversion rule is bundled/.test(calcA.text),
  "CGPA conversion uses default ×9.5 arithmetic rule with official-rule disclaimer");
calcA = await ask("82% to CGPA using AICTE rule");
assertAnswer(calcA, "calculator", "percentage to CGPA AICTE");
ok(/8\.7/.test(calcA.text) && /\(CGPA − 0\.5\) × 10/.test(calcA.text),
  "percentage-to-CGPA uses explicit AICTE arithmetic rule");
calcA = await ask("SGPA with credits 4, 3, 2 and grades 9, 8, 7");
assertAnswer(calcA, "calculator", "SGPA credits and grades");
ok(/8\.22/.test(calcA.text) && /9 credits/.test(calcA.text) && /74/.test(calcA.text) && /not an official result/.test(calcA.text),
  "SGPA calculator computes credit-weighted 8.22 from supplied pairs");
calcA = await ask("4 credits grade 9, 3 credits grade 8");
assertAnswer(calcA, "calculator", "SGPA credit-grade pairs");
ok(/8\.57/.test(calcA.text) && /7 credits/.test(calcA.text), "SGPA accepts explicit credit/grade pairs");
calcA = await ask("Attendance 30 out of 40");
assertAnswer(calcA, "calculator", "attendance 30/40");
ok(/75%/.test(calcA.text) && /meet it/.test(calcA.text) && /no margin/.test(calcA.text) &&
  /official attendance record/.test(calcA.text),
  "attendance calculator reports 75%, met target and zero skip margin");
calcA = await ask("I attended 20 out of 40 classes for 75% attendance");
assertAnswer(calcA, "calculator", "attendance target gap");
ok(/50%/.test(calcA.text) && /need to attend 40 more/.test(calcA.text), "attendance calculator computes classes needed for target");
calcA = await ask("How many classes can I skip if attended 35 out of 40?");
assertAnswer(calcA, "calculator", "attendance skip margin");
ok(/87\.5%/.test(calcA.text) && /miss up to 6 more classes/.test(calcA.text), "attendance calculator computes skippable classes");
calcA = await ask("meri attendance 30/40 hai");
assertAnswer(calcA, "calculator", "Hinglish attendance slash format");
ok(/75%/.test(calcA.text), "attendance accepts Hinglish slash format");
calcA = await ask("attendance 45 out of 40");
assertAnswer(calcA, "calculator", "attendance invalid input");
ok(/can't compute that attendance/i.test(calcA.text) && /between 0 and total/i.test(calcA.text),
  "invalid attendance numbers are explained, not computed");
calcA = await ask("CGPA certificate download");
assertAnswer(calcA, "downloads", "CGPA certificate download not hijacked");
ok(/official downloads/i.test(calcA.text) && /cgpa certificate/i.test(calcA.text),
  "CGPA certificate download query still reaches official downloads");
calcA = await ask("Is there an exam on 17/12/2026?");
assertAnswer(calcA, "exams", "date slash query not hijacked by calculator");
ok(/Yes/.test(calcA.text) && /17 December 2026/.test(calcA.text), "slash date exam query remains an exam query");

// deterministic language handling in Brain
nluA = await ask("mera timetable dikhao");
assertAnswer(nluA, "timetable", "Hinglish timetable");
ok(/ECBM1/.test(nluA.text), "Hinglish timetable query uses active profile timetable");
nluA = await ask("mera mentor kaun hai");
assertAnswer(nluA, "mentor", "Hinglish mentor");
ok(/Chahat Jain/i.test(nluA.text) && /7837005620/.test(nluA.text), "Hinglish mentor query uses saved profile mentor");
nluA = await ask("kya aaj holiday hai");
assertAnswer(nluA, "holidays", "Hinglish holiday");
ok(/No holiday is listed for today/.test(nluA.text), "Hinglish holiday query checks today's official calendar");
nluA = await ask("kitne seats hai CSE me");
assertAnswer(nluA, "college", "Hinglish seats");
ok(/300 seats/.test(nluA.text), "Hinglish seats query returns published CSE intake");
nluA = await ask("kitni fees hai");
assertAnswer(nluA, "college", "Hinglish fees");
ok(/does not guess college fees/i.test(nluA.text), "Hinglish fees query returns honest official guidance");
nluA = await ask("hostel hai kya");
assertAnswer(nluA, "college", "Hinglish hostel");
ok(/3 boys' hostels/.test(nluA.text), "Hinglish hostel query returns brochure snapshot");
nluA = await ask("where is addmission cell");
assertAnswer(nluA, "locations", "typo admission cell");
ok(/Admission Cell/.test(nluA.text) && /89685-53073/.test(nluA.text), "typo admission query resolves to verified Admission Cell location");
const DEV_TIMETABLE = "\u092E\u0947\u0930\u093E \u091F\u093E\u0907\u092E\u091F\u0947\u092C\u0932 \u0926\u093F\u0916\u093E\u0913";
const GUR_TIMETABLE = "\u0A2E\u0A47\u0A30\u0A3E \u0A1F\u0A3E\u0A08\u0A2E\u0A1F\u0A47\u0A2C\u0A32 \u0A26\u0A3F\u0A16\u0A3E\u0A13";
nluA = await ask(DEV_TIMETABLE);
assertAnswer(nluA, "timetable", "Devanagari timetable");
ok(/ECBM1/.test(nluA.text), "Devanagari timetable query works through fixed transliteration");
nluA = await ask(GUR_TIMETABLE);
assertAnswer(nluA, "timetable", "Gurmukhi timetable");
ok(/ECBM1/.test(nluA.text), "Gurmukhi timetable query works through fixed transliteration");

// published faculty directory detail fields
profA = await ask("What are the qualifications of Dr. Munish Rattan?");
assertAnswer(profA, "teachers", "teacher qualifications");
ok(/Published qualifications for DR\. MUNISH RATTAN/.test(profA.text) && /Ph\.D\. Engineering/.test(profA.text) &&
  profA.facts.some((f) => /^Qualification/.test(f.label) && /Ph\.D\. Engineering/.test(f.value)),
  "teacher qualifications query surfaces published directory qualifications");
profA = await ask("Experience of Dr. Munish Rattan");
assertAnswer(profA, "teachers", "teacher experience");
ok(/Published experience for DR\. MUNISH RATTAN/.test(profA.text) && /Associate Professor/.test(profA.text),
  "teacher experience query surfaces published directory experience");
profA = await ask("What are the research interests of Dr. Munish Rattan?");
assertAnswer(profA, "teachers", "teacher research interests");
ok(/Nature Inspired Computing/.test(profA.text) && profA.facts.some((f) => f.label === "Research interests"),
  "teacher research query surfaces directory research interests");
profA = await ask("What are the publications of Dr. Munish Rattan?");
assertAnswer(profA, "teachers", "teacher publications");
ok(/journal publications 32/.test(profA.text) && /conference publications 38/.test(profA.text) &&
  profA.facts.some((f) => f.label === "Journal publications" && f.value === "32") &&
  profA.facts.some((f) => f.label === "Conference publications" && f.value === "38"),
  "teacher publications query surfaces exact published counts");
profA = await ask("Memberships of Dr. Munish Rattan");
assertAnswer(profA, "teachers", "teacher memberships");
ok(/LM-IETE, LM-ISTE, LM-IE\(India\)/.test(profA.text) && profA.facts.some((f) => f.label === "Memberships"),
  "teacher memberships query surfaces published professional bodies");
profA = await ask("Who is Dr. Munish Rattan?");
assertAnswer(profA, "teachers", "teacher summary detailed fields");
ok(profA.facts.some((f) => f.label === "Qualifications") && profA.facts.some((f) => f.label === "Experience") &&
  profA.facts.some((f) => f.label === "Research interests") && profA.facts.some((f) => f.label === "Publications") &&
  profA.facts.some((f) => f.label === "Vidwan profile"),
  "teacher summary surfaces published qualifications, experience, research, publications and Vidwan link");

// determinism including context
const seqA = await brain.answer("and tomorrow?", { profile, now: NOW, context: e1.context });
const seqB = await brain.answer("and tomorrow?", { profile, now: NOW, context: e1.context });
ok(JSON.stringify(seqA) === JSON.stringify(seqB), "contextual follow-up answers are deterministic");

// malformed and uncertain inputs stay safe
for (const weird of ["???", "Syllabus of BSC101??? //////", "<script>alert(1)</script> next class", "exam???", "papers for XYZZY999", "What is my URN 1234567890?", "<script>alert(1)</script> Who is Dr. Nobody?", "Where is <img src=x onerror=alert(1)> lab?", "Who is Dr. Jasmeet Kaur??? ////", "Where is the admission cell??? ////"]) {
  const wr = await ask(weird);
  ok(wr && wr.ok === true && typeof wr.text === "string" && !/undefined|NaN|\[object/.test(wr.text) && Array.isArray(wr.sources) && wr.sources.length > 0 && !/<script|<img/i.test(wr.text),
    `malformed input handled safely: ${weird.slice(0, 30)}`, wr?.text?.slice(0, 80));
}

// store profile persists in localStorage when available (mock)
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const [k1, k2] = await Promise.all([import("../public/js/store.js?fresh=1"), import("../public/js/store.js?fresh=2")]);
ok(typeof k1.store.setProfile === "function", "store module exposes setProfile");
k2.store.setProfile({ ...profile });
ok(k2.store.get().profile.crn === "2617070" && k2.store.get().onboarded === true, "store setProfile persists + marks onboarded");
ok(mem.size >= 1 && [...mem.keys()][0].startsWith("gndec-pulse"), "store persists under gndec-pulse localStorage key");
k2.store.setProfile({ name: "Legacy profile", branch: "EC", section: "ECB", subsection: "ECB1", group: "ECBM1", venue: "G6", semester: "1" });
const migrated = k2.store.get().profile;
ok(migrated.academicGroup === "ECBM1" && migrated.mentorVenue === "G6" && migrated.mentorPhone === "", "store normalizes older profiles with academicGroup/mentorVenue/mentorPhone fields");
k2.store.setProfile({ ...profile });

// backup export/restore contract (pure validation, local-only envelope)
const backupSnap = {
  profile: k2.store.get().profile,
  settings: { theme: "dark", startView: "timetable", compactTimetable: true, lastCacheRefresh: "2026-12-24T00:00:00.000Z" },
  recent: [{ type: "page", id: "home", title: "Home", href: "#/home" }]
};
const exp = k1.exportBackup(backupSnap);
ok(exp.app === "GNDEC Pulse" && exp.kind === "pulse-backup" && exp.version === 1 && exp.profile?.crn === "2617070" &&
  exp.settings.theme === "dark" && exp.settings.startView === "timetable" && exp.settings.compactTimetable === true &&
  !("recent" in exp) && !("lastCacheRefresh" in exp.settings),
  "exportBackup includes whitelisted profile/preferences only, never recents or cache metadata");
const round = k1.parseBackup(JSON.stringify(exp));
ok(round.ok === true && round.profile?.crn === "2617070" && round.settings.startView === "timetable" && round.settings.compactTimetable === true,
  "parseBackup accepts a valid exported backup");
const badBackups = [
  ["", /empty/i],
  ["not json", /valid JSON/i],
  [JSON.stringify({ app: "GNDEC Pulse", kind: "pulse-backup", version: 99, settings: { theme: "dark" } }), /version/i],
  [JSON.stringify({ app: "Other", kind: "pulse-backup", version: 1, settings: { theme: "dark" } }), /isn't a GNDEC Pulse backup/i],
  [JSON.stringify({ app: "GNDEC Pulse", kind: "pulse-backup", version: 1, profile: { semester: "9" } }), /Semester/i],
  [JSON.stringify({ app: "GNDEC Pulse", kind: "pulse-backup", version: 1, profile: { branch: "CSE<script>" } }), /Branch/i],
  [JSON.stringify({ app: "GNDEC Pulse", kind: "pulse-backup", version: 1, profile: { name: 42 } }), /invalid/i],
  [JSON.stringify({ app: "GNDEC Pulse", kind: "pulse-backup", version: 1, settings: { theme: "neon" } }), /didn't contain/i],
  ["x".repeat(100001), /too large/i]
];
let rejectedAll = true;
for (const [input, re] of badBackups) { const p = k1.parseBackup(input); if (p.ok !== false || !re.test(p.error || "")) rejectedAll = false; }
ok(rejectedAll, "parseBackup rejects malformed, oversized, wrong-version, invalid-profile and empty backups");
const recentsBefore = k2.store.get().recent.length;
const applied = k2.store.applyBackup(round);
ok(applied === true && k2.store.get().profile.crn === "2617070" && k2.store.get().settings.theme === "dark" &&
  k2.store.get().settings.startView === "timetable" && k2.store.get().settings.compactTimetable === true &&
  k2.store.get().recent.length === recentsBefore,
  "applyBackup restores profile/preferences without touching recents");
k2.store.update({ settings: { theme: "auto", startView: "home", compactTimetable: false } });
ok(k2.store.get().settings.startView === "home", "store updates startView setting");

/* ---------- 3c. View/source contracts (holiday, photos, contacts, responsiveness) ---------- */
const ttViewSrc = readFileSync(join(PUB, "js/views/timetable.js"), "utf8");
ok(/Not held/.test(ttViewSrc) && /not held on this holiday/.test(ttViewSrc) && /none held on this holiday/.test(ttViewSrc) &&
  /holiday-list/.test(ttViewSrc) && /Showing the regular/.test(ttViewSrc),
  "holiday day view keeps regular classes visible, marked not held, with consistent footer");
const facViewSrc = readFileSync(join(PUB, "js/views/faculty.js"), "utf8");
ok(/photoUrl/.test(facViewSrc) && /loading="lazy"/.test(facViewSrc) && /decoding="async"/.test(facViewSrc) &&
  /referrerpolicy="no-referrer"/.test(facViewSrc) && /onerror=/.test(facViewSrc) && /safeUrl\(/.test(facViewSrc) &&
  /avatar-fallback/.test(facViewSrc),
  "faculty view renders safe lazy official photos with initials fallback");
ok(/phoneChip\(f\.phone\)/.test(facViewSrc) && /telHref\(f\.phone\)/.test(facViewSrc) && /fac-contact-row/.test(facViewSrc),
  "faculty view shows published phone links on cards and in modal");
ok(/roles\.map\(/.test(facViewSrc) && /people\.map\(/.test(facViewSrc) && !/roles\.slice\(/.test(facViewSrc) && !/people\.slice\(/.test(facViewSrc),
  "faculty contacts card renders every role and office contact without truncation");
const cssSrc = readFileSync(join(PUB, "css/app.css"), "utf8");
ok(/\.fac-card \.chip[^}]*white-space:\s*normal/.test(cssSrc) && /overflow-wrap:\s*anywhere/.test(cssSrc) &&
  /\.class-card\.not-held/.test(cssSrc) && /\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(cssSrc),
  "styles wrap long contact text, keep hidden fallbacks hidden and dim not-held holiday classes");
ok(/env\(safe-area-inset-top/.test(cssSrc) && /100dvh/.test(cssSrc) && /@media \(pointer: coarse\)/.test(cssSrc) &&
  /@media \(prefers-contrast: more\)/.test(cssSrc) && /@media \(forced-colors: active\)/.test(cssSrc) &&
  /@media print/.test(cssSrc) && /touch-action:\s*manipulation/.test(cssSrc),
  "styles support notches, dynamic viewports, touch targets, high contrast, forced colors and print");
const uiSrc = readFileSync(join(PUB, "js/ui.js"), "utf8");
ok(/aria-modal="true"/.test(uiSrc) && /restoreFocus/.test(uiSrc) && /e\.key !== "Tab"/.test(uiSrc) && /e\.key === "Escape"/.test(uiSrc),
  "modal dialog traps Tab focus, closes on Escape and restores trigger focus");
const indexHtml = readFileSync(join(PUB, "index.html"), "utf8");
ok(/name="viewport"[^>]*width=device-width[^>]*viewport-fit=cover/.test(indexHtml), "index has mobile-safe viewport meta");
const viewFiles = walk(join(PUB, "js/views")).filter((f) => f.endsWith(".js"));
const staleCopy = viewFiles.filter((f) => /does not expose phone numbers|No phone numbers are included in the roster|doesn't list personal mobile numbers|no phone numbers/i.test(readFileSync(f, "utf8")));
ok(staleCopy.length === 0, "no stale copy claims roster/faculty phones are absent", staleCopy.map((f) => f.split(/[\\/]/).pop()).join(", "));
const responsiveCss = /@media \(max-width: 1120px\)[\s\S]*@media \(max-width: 640px\)[\s\S]*@media \(prefers-reduced-motion/.test(cssSrc);
ok(responsiveCss && /\.cols-3, \.cols-4 \{ grid-template-columns: minmax\(0, 1fr\)/.test(cssSrc), "responsive breakpoints collapse grids for small screens and high zoom");
const teachersViewSrc = readFileSync(join(PUB, "js/views/teachers.js"), "utf8");
const locationsViewSrc = readFileSync(join(PUB, "js/views/locations.js"), "utf8");
ok(/teacherDirectory/.test(teachersViewSrc) && /officialRoleContacts/.test(teachersViewSrc) && /teacherFreeBellPeriods/.test(teachersViewSrc) &&
  /teacherLiveStatus/.test(teachersViewSrc) && /openModal/.test(teachersViewSrc) && /phoneChip/.test(teachersViewSrc) &&
  /location\.hash = `#\/teachers\?q=/.test(teachersViewSrc) && /tch-conflict/.test(teachersViewSrc),
  "teachers view wires directory, roles, free periods, live status, modal and teacher search");
ok(/qualifications/.test(teachersViewSrc) && /experience/.test(teachersViewSrc) && /researchInterests/.test(teachersViewSrc) &&
  /memberships/.test(teachersViewSrc) && /journalPublications/.test(teachersViewSrc) && /conferencePublications/.test(teachersViewSrc) &&
  /linkifyEscaped/.test(teachersViewSrc) && /tch-detail-list/.test(teachersViewSrc),
  "teachers modal surfaces published qualifications, experience, research, memberships and publication counts");
const syllabusViewSrc = readFileSync(join(PUB, "js/views/syllabus.js"), "utf8");
ok(/firstYearCoursesFor/.test(syllabusViewSrc) && /data-sem="1"/.test(syllabusViewSrc) && /data-sem="2"/.test(syllabusViewSrc) &&
  /data-fygroup=/.test(syllabusViewSrc) && /data-stab="all"/.test(syllabusViewSrc) && /id="sylSearch"/.test(syllabusViewSrc) &&
  /data-toggle="all:/.test(syllabusViewSrc) && /unit text not indexed/.test(syllabusViewSrc) &&
  /No unit-wise breakdown is indexed/.test(syllabusViewSrc) && /id="sylMore"/.test(syllabusViewSrc) &&
  /sylSourcesToggle/.test(syllabusViewSrc) && /query\.code/.test(syllabusViewSrc) && /query\.dept/.test(syllabusViewSrc),
  "syllabus view exposes Sem 1/2 first-year groups, all-course search across indexed units, unindexed PDF honesty and deep-link query parsing");
ok(/mergedCourses\(\)/.test(syllabusViewSrc) && /first-year:/.test(syllabusViewSrc) &&
  /B\.Tech\. First Year \(Sem 1–2\)/.test(syllabusViewSrc) && /First-year scheme/.test(syllabusViewSrc) &&
  /data-semquick/.test(syllabusViewSrc) && /fyGroupForProfile/.test(syllabusViewSrc) &&
  /profileSelectionGroup/.test(syllabusViewSrc) && /semNum >= 3/.test(syllabusViewSrc) &&
  /Electronics & Communication/.test(syllabusViewSrc) && /state\._presetKey/.test(syllabusViewSrc),
  "syllabus view merges B.Tech Sem 1–2 into All courses, adds semester quick chips and profile-aware Sem 3+/Sem 1–2 landing");
ok(/locationDataset/.test(locationsViewSrc) && /searchLocations/.test(locationsViewSrc) && /telHref/.test(locationsViewSrc) &&
  /sourceLink/.test(locationsViewSrc) && /notPublished/.test(locationsViewSrc) && /mapLinks/.test(locationsViewSrc) &&
  /Exact room, floor, block or coordinates not published/.test(locationsViewSrc) && /data-loc-cat/.test(locationsViewSrc) &&
  /loc-levels/.test(locationsViewSrc) && /place\.stairs\?\.value/.test(locationsViewSrc) && /block: "building"/.test(locationsViewSrc),
  "locations view renders source-cited places, department rooms/labs, library floor levels, stairs and limits with map links");
const noticesViewSrc = readFileSync(join(PUB, "js/views/notices.js"), "utf8");
ok(/academicCalendar/.test(noticesViewSrc) && /data-ntab="calendar"/.test(noticesViewSrc) && /ctx\.query\.tab/.test(noticesViewSrc) &&
  /calendarPeriods/.test(noticesViewSrc) && /allPublishedPast/.test(noticesViewSrc) && /postExamHtml/.test(noticesViewSrc) &&
  /Jul–Dec 2026 planning dates are already past/.test(noticesViewSrc) && /Jan–Jun 2027 start date/.test(noticesViewSrc) &&
  /Not published in this snapshot/.test(noticesViewSrc) && !/Check result · Official exam portal|safeUrl\(examPortal\)|safeUrl\(academicPortal\)|safeUrl\(erpPortal\)/.test(noticesViewSrc) &&
  /College opens/.test(noticesViewSrc) &&
  /evenSemesterCalendar/.test(noticesViewSrc) && /Even Semester 2026–27/.test(noticesViewSrc) &&
  /other semesters not published centrally/.test(noticesViewSrc) && /B\.Tech Semester 2:/.test(noticesViewSrc) &&
  /not individual exam sittings/.test(noticesViewSrc) && !/Preparatory leave|Examinations from|Semester starts|cal-grid/.test(noticesViewSrc) &&
  /#\/notices\?tab=calendar/.test(readFileSync(join(PUB, "js/brain.js"), "utf8")) && /\.cal-grid/.test(cssSrc) && /\.cal-period/.test(cssSrc),
  "notices calendar tab replaces stale planning milestones with past-date honesty, result portals and Jan–Jun 2027 status");
ok(/academicCalendar/.test(noticesViewSrc) && /sourceMeta\.url/.test(noticesViewSrc) && /sourceMeta\.reference/.test(noticesViewSrc) &&
  /sourceMeta\.checked/.test(noticesViewSrc),
  "notices calendar view displays official source, reference and checked date");
const appSrc = readFileSync(join(PUB, "js/app.js"), "utf8");
ok(/import \* as teachers from "\.\/views\/teachers\.js"/.test(appSrc) && /import \* as locations from "\.\/views\/locations\.js"/.test(appSrc) &&
  /navItem\("locations"/.test(appSrc) && /navItem\("teachers"/.test(appSrc) && /"locations", "exams"/.test(appSrc) &&
  /"faculty", "teachers"/.test(appSrc) && /"roster", "locations"/.test(appSrc),
  "app shell registers Locations and Teachers routes, navigation, palette and core data loading");
ok(/menuBtn\.addEventListener\("click", openSidebar\)/.test(appSrc) &&
  /moreBtn"\)\.addEventListener\("click", openSidebar\)/.test(appSrc) &&
  /aria-expanded", "true"/.test(appSrc) && /aria-expanded", "false"/.test(appSrc) &&
  /aria-controls", "sidebar"/.test(appSrc) && /nav-open/.test(cssSrc),
  "topbar burger and bottom-nav More button both open the sidebar with aria state and scroll lock");
ok(/gndec-pulse-v[1-9]\d*/.test(swSrc) && CORE.includes("js/views/teachers.js") && CORE.includes("js/views/locations.js") &&
  CORE.includes("data/locations.json"),
  "service worker v4+ precaches teacher/location views and locations data");
ok(CORE.includes("js/language.js") && CORE.includes("js/calculators.js") && CORE.includes("data/college.json") &&
  CORE.includes("data/exam-notices.json"),
  "service worker precaches language, calculator, college knowledge and exam-notice modules");
ok(/\.tch-card/.test(cssSrc) && /\.tch-week/.test(cssSrc) && /\.loc-card/.test(cssSrc) && /\.loc-evidence/.test(cssSrc) &&
  /overflow-x:\s*auto/.test(cssSrc) && /overflow-wrap:\s*anywhere/.test(cssSrc) &&
  /\.tch-section \.chip, \.modal \.detail-row \.dv \.chip \{[^}]*white-space:\s*normal/.test(cssSrc) &&
  /@media \(max-width: 420px\) \{[\s\S]*\.modal \.detail-row \{ grid-template-columns: minmax\(0, 1fr\)/.test(cssSrc),
  "teacher and location views have responsive, wrapping styles for narrow screens and high zoom");

/* ---------- 3d. Polish-pass contracts (PWA UX, settings, palette, home rhythm, router, Ask copy) ---------- */
const homeViewSrc = readFileSync(join(PUB, "js/views/home.js"), "utf8");
ok(/academicPeriodForProfile/.test(homeViewSrc) && /rhythmCard/.test(homeViewSrc) && /Semester wrap-up/.test(homeViewSrc) &&
  /Exam status/.test(homeViewSrc) && /No provisional ESE Dec 2026 entries matched/.test(homeViewSrc) &&
  /Jul–Dec 2026 planning dates are already past/.test(homeViewSrc) && /#\/notices\?tab=calendar/.test(homeViewSrc) &&
  !/Official semester rhythm|Preparatory leave|Examinations from|All \$\{state\.periods\.length\} periods|\.rhythm-periods/.test(homeViewSrc) &&
  /\.rhythm-grid/.test(cssSrc) && /max-width: 860px\) \{\s*\.rhythm-grid/.test(cssSrc),
  "home view shows profile exam status or honest guest calendar state without stale Jul–Dec planning milestones");
const settingsViewSrc = readFileSync(join(PUB, "js/views/settings.js"), "utf8");
ok(/START_VIEWS/.test(settingsViewSrc) && /startViewSelect/.test(settingsViewSrc) && /Default start page/.test(settingsViewSrc) &&
  /exportBackup/.test(settingsViewSrc) && /parseBackup/.test(settingsViewSrc) && /importBackupInput/.test(settingsViewSrc) &&
  /lastCacheRefresh/.test(settingsViewSrc) && /refreshStatus/.test(settingsViewSrc) &&
  !/addEventListener\("online", syncNet(?!workChip)/.test(settingsViewSrc) && !/addEventListener\("offline", syncNet(?!workChip)/.test(settingsViewSrc) &&
  !/once: true/.test(settingsViewSrc) && /window\.addEventListener\("online", syncNetworkChip\)/.test(settingsViewSrc) &&
  /window\.addEventListener\("offline", syncNetworkChip\)/.test(settingsViewSrc) && /netListenersBound/.test(settingsViewSrc),
  "settings adds default start page, backup/restore, cache freshness and fixed persistent network listeners");
ok(/role="combobox"/.test(appSrc) && /aria-activedescendant/.test(appSrc) && /aria-selected/.test(appSrc) && /paletteClose/.test(appSrc) &&
  /e\.key !== "Tab"/.test(appSrc) && /palettePreviousFocus/.test(appSrc) && /paletteActions/.test(appSrc) && /Quick actions/.test(appSrc) &&
  /Recent/.test(appSrc) && /copyToClipboard/.test(appSrc) && /pulse:open-palette/.test(appSrc) && /pushRecent/.test(appSrc),
  "command palette has combobox/listbox ARIA, focus trap/restore, quick actions and recent pages");
ok(/updatePill/.test(appSrc) && /controllerchange/.test(appSrc) && /showUpdateReady/.test(appSrc) && /swUpdateNotified/.test(appSrc) &&
  /applyUpdate\(\{ auto: true \}\)/.test(appSrc) && /updateAutoReloadBlocked/.test(appSrc) && /revealUpdateFallback/.test(appSrc) &&
  /updateReloadTimer/.test(appSrc) && /location\.reload\(\)/.test(appSrc) &&
  /id="updatePill"[^>]*hidden/.test(indexHtml) && /\.update-pill/.test(cssSrc),
  "PWA updates reload automatically and only show the Reload pill when auto-reload is blocked or fails");
ok(/syncSidebarA11y/.test(appSrc) && /setAttribute\("inert"/.test(appSrc) && /aria-hidden/.test(appSrc) &&
  /\.sidebar \{[^}]*visibility: hidden;/.test(cssSrc) && /\.sidebar\.open \{ transform: none; visibility: visible;/.test(cssSrc),
  "mobile off-canvas sidebar is inert/aria-hidden and visibility-hidden when closed");
ok(/MessageChannel/.test(appSrc) && /REFRESH_CACHE/.test(appSrc) && /lastCacheRefresh/.test(appSrc) &&
  /CACHE_REFRESHED/.test(swSrc) && /event\.ports\?\.\[0\]\?\.postMessage/.test(swSrc) &&
  /const swOk = swResult \? swResult\.ok === true : !navigator\.serviceWorker\?\.controller;/.test(appSrc),
  "cache refresh uses service-worker port acknowledgement, records the last refresh time and never treats a missing acknowledgement as success");
ok(/UPDATE_GUARD_KEY/.test(appSrc) && /AUTO_RELOAD_COOLDOWN_MS/.test(appSrc) && /AUTO_RELOAD_TARGET_MS/.test(appSrc) &&
  /function readUpdateGuard/.test(appSrc) && /function markUpdateAttempt/.test(appSrc) && /function autoReloadAllowed/.test(appSrc) &&
  /sessionStorage/.test(appSrc) && /localStorage/.test(appSrc) &&
  /function cachedSnapshotBuiltAt/.test(appSrc) && /cache\.match\("data\/meta\.json"\)/.test(appSrc) &&
  /showUpdateReady\(dataNewer \? "data" : "sw", dataNewer \? \(remoteBuiltAt \|\| "data"\) : "sw"\)/.test(appSrc) &&
  /if \(!autoReloadAllowed\(resolvedTarget\)\)/.test(appSrc) && /markUpdateAttempt\(updateTarget \|\| \(dataUpdateAvailable \? "data" : "sw"\)\)/.test(appSrc) &&
  /const cachedMs = await cachedSnapshotBuiltAt\(\);[\s\S]*?return cachedMs >= wanted;/.test(appSrc),
  "automatic update reload is loop-proof: the refreshed snapshot must be confirmed in cache before reloading and a session guard blocks repeated auto-reloads of the same update");
const routerSrc = readFileSync(join(PUB, "js/router.js"), "utf8");
ok(/function escHtml/.test(routerSrc) && /escHtml\(parsed\.path\)/.test(routerSrc) && /escHtml\(message\)/.test(routerSrc) &&
  !/onclick=/.test(routerSrc) && /data-route-retry/.test(routerSrc) && /data-route-search/.test(routerSrc) && /decodeURIComponent\(/.test(routerSrc),
  "router escapes not-found/error text, removes inline handlers and offers retry/search actions");
const askViewSrcNow = askViewSrc;
ok(/answerPlainText/.test(askViewSrcNow) && /copyToClipboard/.test(askViewSrcNow) && /data-copy-msg/.test(askViewSrcNow) &&
  /navigator\.clipboard\?\.writeText/.test(askViewSrcNow) && /execCommand\("copy"\)/.test(askViewSrcNow) && /\.ans-tools/.test(cssSrc),
  "Ask Pulse copies complete answers with clipboard fallback and dedicated styles");
const welcomeViewSrcNow = readFileSync(join(PUB, "js/views/welcome.js"), "utf8");
ok(!/Kaushik Jain,\s*2617070|26011000/.test(welcomeViewSrcNow) && !/About URN lookup/.test(welcomeViewSrcNow),
  "welcome view removes personal placeholder and URN lookup banner copy");
ok(!/Compass Brain is a deterministic assistant|Using this device|What Compass Brain does|ask-side|capability-list/.test(askViewSrcNow) &&
  !/\.ask-side|\.capability-list/.test(cssSrc) && /\.ask-layout \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(cssSrc),
  "Ask Pulse removes subtitle/side cards and uses a single-column chat layout");
ok(!/function profileCard\(|profileCard\(profile\)|Saved only in this browser\. <a href="#\/settings">Edit or clear/.test(homeViewSrc) &&
  !/upcoming\.length \? upcoming : ex\.provisional\.slice/.test(homeViewSrc),
  "home view removes the profile card and never falls back to past exams");
ok(/examStatusForProfile/.test(homeViewSrc) && /examNextSteps/.test(homeViewSrc) && /postExamHtml/.test(homeViewSrc) &&
  /Semester wrap-up/.test(homeViewSrc) && /postExamHtml\(profile, now\)/.test(homeViewSrc) &&
  !/No upcoming exams left/.test(homeViewSrc),
  "home view replaces stale exam-complete and rhythm milestones with result, next-semester and notice next steps");
ok(/if \(isProfile && examState\?\.status === "over"\) return "";/.test(homeViewSrc) &&
  /profileExamOver \? noticesCard\(\) : `<div class="split">/.test(homeViewSrc) &&
  !/Exams completed<\/span><span class="tiny faint">\$\{esc\(ex\.programme/.test(homeViewSrc),
  "home view hides the duplicate Exams card when exams are over and shows one Semester wrap-up");
ok(/postExamBreak/.test(homeViewSrc) && /breakCardHtml/.test(homeViewSrc) && /breakState\?\.active/.test(homeViewSrc) &&
  /Semester break/.test(homeViewSrc) && /College opens/.test(homeViewSrc) && /Next-term dates are not published in this snapshot/.test(homeViewSrc) &&
  /No classes in session/.test(homeViewSrc) && /Preview only · classes resume/.test(homeViewSrc) &&
  /breakState\?\.active \? breakCardHtml\(profile, breakState, now\) : `<section class="card">/.test(homeViewSrc) &&
  /Between<br\/>semesters\./.test(homeViewSrc) && /Today's rhythm/.test(homeViewSrc) &&
  /\.break-card/.test(cssSrc) && /\.break-grid/.test(cssSrc) && /\.break-count/.test(cssSrc) &&
  /@media \(max-width: 860px\) \{[\s\S]*\.break-grid \{ grid-template-columns: minmax\(0, 1fr\)/.test(cssSrc),
  "home adapts to post-exam semester break with College opens countdown, reference-only timetable messaging and no live-class hero");
ok(/postExamBreak/.test(ttViewSrc) && /breakTimetableNote/.test(ttViewSrc) && /Timetable preview/.test(ttViewSrc) &&
  /Semester break/.test(ttViewSrc) && /weekViewHtml\(entries, info, days, paused\)/.test(ttViewSrc) &&
  /dayViewHtml\(entries, info, days, paused\)/.test(ttViewSrc) && /reference only \(semester break\)/.test(ttViewSrc),
  "timetable view adds an honest semester-break banner and suppresses live now/up-next markers during the break");
ok(/postExamBreak/.test(brainSrc) && /breakScheduleText/.test(brainSrc) && /no live class now or next/i.test(brainSrc) &&
  /classes are not in session/i.test(brainSrc) && /next-term dates are not published in this snapshot/i.test(brainSrc) &&
  /reference only/i.test(brainSrc),
  "Compass Brain refuses live-class claims during the break and keeps unpublished next-term dates honest");
const examsViewSrc = readFileSync(join(PUB, "js/views/exams.js"), "utf8");
ok(/profileProgrammeFor/.test(examsViewSrc) && /isFirstYear/.test(examsViewSrc) && /applied-sciences/.test(examsViewSrc) &&
  /e\.date >= todayIso/.test(examsViewSrc) && !/Past<\/span>|"Past"/.test(examsViewSrc),
  "exams view locks profiled users to their programme/semester, omits past sittings and scopes first-year tabs");
ok(/export function postExamHtml/.test(examsViewSrc) && /examNextSteps/.test(examsViewSrc) && /renderExamComplete/.test(examsViewSrc) &&
  !/Check result ·/.test(examsViewSrc) && /College opens/.test(examsViewSrc) && /Next-term notices in snapshot/.test(examsViewSrc) &&
  /nextTerm\.startNote/.test(examsViewSrc) && /Exams complete/.test(examsViewSrc),
  "exams view shows a post-exam completion panel with college-opening date, next-semester status and notices, without portal link buttons");
ok(/rel="apple-touch-icon" href="icons\/icon-192\.png"/.test(indexHtml) && /name="apple-mobile-web-app-capable"/.test(indexHtml) &&
  /name="theme-color"/.test(indexHtml) && /name="application-name"/.test(indexHtml) && /rel="icon"[^>]*icon-192\.png/.test(indexHtml),
  "index.html adds PNG apple-touch-icon, app/mobile meta and PNG icon fallback");
const manifest = readJSON("manifest.webmanifest");
ok(manifest.display === "standalone" && Array.isArray(manifest.display_override) && manifest.icons.some((i) => i.sizes === "512x512") &&
  manifest.shortcuts?.length === 4 && manifest.shortcuts.some((s) => /#\/notices\?tab=calendar/.test(s.url)) &&
  manifest.icons.every((i) => i.src.startsWith("icons/")),
  "manifest declares standalone display_override, icons and deep-linked shortcuts");
ok(/color-mix/.test(cssSrc) && /-webkit-backdrop-filter/.test(cssSrc) && /\.refresh-meta/.test(cssSrc) && /\.modal-list/.test(cssSrc) &&
  /\.danger-zone/.test(cssSrc) && /\.palette-close/.test(cssSrc),
  "styles add compatibility fallbacks/prefixes and polish primitives for settings, modal and palette");

/* ---------- 3d-2. Experience pass (accent palettes, motion, updates, voice/share) ---------- */
const accentCssOk = ["indigo", "ocean", "emerald", "sunset", "rose", "violet"].every((id) =>
  new RegExp(`html\\[data-accent="${id}"\\]`).test(cssSrc) &&
  new RegExp(`html\\[data-theme="dark"\\]\\[data-accent="${id}"\\]`).test(cssSrc));
ok(accentCssOk && /\.accent-opt/.test(cssSrc) && /\.accent-swatch/.test(cssSrc) && /--brand-2/.test(cssSrc),
  "light and dark accent palettes define brand tokens, chooser buttons and gradient companion color");
ok(/html\[data-motion="reduce"\] \*/.test(cssSrc) && /@view-transition/.test(cssSrc) &&
  /::view-transition-old\(root\)/.test(cssSrc) && /\.ask-mic/.test(cssSrc) && /is-listening/.test(cssSrc) &&
  /\.topbar\.is-scrolled/.test(cssSrc) && /@keyframes updateGlow/.test(cssSrc),
  "styles cover forced reduced motion, native view transitions, voice mic states, topbar depth and update glow");
ok(/html\[data-motion="reduce"\]::view-transition-old\(root\)/.test(cssSrc) && /@media \(prefers-reduced-motion: reduce\)[\s\S]*?::view-transition-old\(root\)/.test(cssSrc),
  "view transitions are disabled for OS and in-app reduced motion");

const storeUiMod = await import("../public/js/store.js?ui-features=1");
const uiStore = storeUiMod.store;
ok(Array.isArray(storeUiMod.ACCENTS) && storeUiMod.ACCENTS.join(",") === "indigo,ocean,emerald,sunset,rose,violet" &&
  Array.isArray(storeUiMod.MOTIONS) && storeUiMod.MOTIONS.join(",") === "auto,reduce",
  "store exports the six accent palettes and motion options");
ok(uiStore.get().settings.accent === "indigo" && uiStore.get().settings.motion === "auto",
  "store defaults to indigo accent and auto motion");
uiStore.update({ settings: { startView: "timetable", compactTimetable: true } });
uiStore.update({ settings: { accent: "emerald", motion: "reduce" } });
const uiBackup = storeUiMod.exportBackup(uiStore.get());
ok(uiStore.get().settings.accent === "emerald" && uiStore.get().settings.motion === "reduce" &&
  uiStore.get().settings.startView === "timetable" && uiStore.get().settings.compactTimetable === true &&
  uiBackup.settings.accent === "emerald" && uiBackup.settings.motion === "reduce",
  "accent and motion preferences persist without dropping other settings and are included in profile backups");
uiStore.update({ settings: { accent: "bogus", motion: "fast" } });
ok(uiStore.get().settings.accent === "indigo" && uiStore.get().settings.motion === "auto",
  "invalid accent or motion values safely fall back to defaults");
const restoredUi = storeUiMod.parseBackup(JSON.stringify({ ...uiBackup, settings: { ...uiBackup.settings, accent: "violet", motion: "reduce" } }));
ok(restoredUi.ok && restoredUi.settings?.accent === "violet" && restoredUi.settings?.motion === "reduce",
  "backup parser preserves valid accent and motion preferences");

ok(/ACCENTS/.test(settingsViewSrc) && /MOTIONS/.test(settingsViewSrc) && /data-accent-set/.test(settingsViewSrc) &&
  /data-motion-set/.test(settingsViewSrc) && /Accent palette/.test(settingsViewSrc) && /Motion &amp; animation/.test(settingsViewSrc) &&
  /checkUpdates/.test(settingsViewSrc) && /updateStatus/.test(settingsViewSrc) && /gndecPulseCheckUpdates/.test(settingsViewSrc) &&
  /reloads automatically/.test(settingsViewSrc) && /every 10 minutes/.test(settingsViewSrc) &&
  /installHelp/.test(settingsViewSrc) && /gndecPulseInstall/.test(settingsViewSrc) && /Add to Home Screen/.test(settingsViewSrc),
  "settings expose accent palette, motion control, auto-reload update checks and OS-aware install guidance buttons");
ok(/dataset\.accent/.test(appSrc) && /dataset\.motion/.test(appSrc) && /ACCENTS\.includes/.test(appSrc) && /MOTIONS\.includes/.test(appSrc),
  "app shell applies resolved accent and motion preferences to the document root");
ok(/startUpdateWatcher\(\)/.test(appSrc) && /function startUpdateWatcher/.test(appSrc) && /visibilitychange/.test(appSrc) &&
  /setInterval\(/.test(appSrc) && /reg\.update\(\)/.test(appSrc) && /gndecPulseCheckUpdates/.test(appSrc) &&
  /pulse-check=/.test(appSrc) && /gndecPulseApplyUpdate/.test(appSrc) && /dataNewer/.test(appSrc) &&
  /applyUpdate\(\{ auto: true \}\)/.test(appSrc) && /warmUpdateCache/.test(appSrc),
  "app checks app-shell and data updates on startup, reconnect, focus and a 10-minute timer, warms newer data and reloads automatically");
ok(/gndecPulseRefreshCache/.test(appSrc) && /"paper-archive"/.test(appSrc) && /"room-timetables"/.test(appSrc) &&
  /X-Pulse-Data-Source/.test(appSrc) && /remoteFreshness/.test(appSrc) && /remoteSource/.test(appSrc),
  "update checks cover every data snapshot file and record the served source and remote freshness");
const dataSrcForFreshness = readFileSync(join(PUB, "js/data.js"), "utf8");
ok(/dataFreshness/.test(dataSrcForFreshness) && /hasError/.test(dataSrcForFreshness) && /lastSuccessAt/.test(dataSrcForFreshness) &&
  /noticesCheckedAt/.test(dataSrcForFreshness) && /holidaySourcesCheckedAt/.test(dataSrcForFreshness),
  "data layer exposes honest freshness, last success and failure fields from the active snapshot");
ok(/Auto-refresh status/.test(settingsViewSrc) && /last automatic refresh reported an issue/.test(settingsViewSrc) &&
  /serverRefreshStatus/.test(settingsViewSrc) && /loadServerStatus/.test(settingsViewSrc) && /api\/pulse-status/.test(settingsViewSrc) &&
  /Showing the last verified|last verified snapshot/.test(settingsViewSrc) &&
  /noticeStatus/.test(noticesViewSrc) && /last automatic refresh reported an issue/.test(noticesViewSrc) &&
  /esc\(noticeStatus\)/.test(noticesViewSrc),
  "settings and notices surface honest auto-refresh freshness, server status and safe failure fallback");
ok(/startViewTransition/.test(appSrc) && /prefers-reduced-motion/.test(appSrc) && /hashchange/.test(appSrc),
  "hash navigation uses native view transitions when supported and respects reduced motion");
ok(/navigator\.share/.test(appSrc) && /Share this view/.test(appSrc) && /Check for updates/.test(appSrc) &&
  /Install GNDEC Pulse/.test(appSrc) && /gndecPulseInstall/.test(appSrc) && /deferredPrompt/.test(appSrc),
  "command palette adds share-sheet, update-check and install quick actions");
ok(/askMic/.test(askViewSrcNow) && /SpeechRecognition/.test(askViewSrcNow) && /activeMic/.test(askViewSrcNow) &&
  /is-listening/.test(askViewSrcNow) && /Voice captured/.test(askViewSrcNow) && /data-share-msg/.test(askViewSrcNow) &&
  /navigator\.share/.test(askViewSrcNow) && /Share answer, facts and sources/.test(askViewSrcNow),
  "Ask Pulse adds progressive voice input and share-answer actions alongside copy");
ok(/openManualCopy/.test(askViewSrcNow) && /manual-copy-text/.test(askViewSrcNow) && /manual-copy-text/.test(cssSrc) &&
  /Clipboard access is blocked/.test(askViewSrcNow) && /ta\.select\(\)/.test(askViewSrcNow) && /data-autofocus/.test(askViewSrcNow) &&
  /openManualCopy\(plain\)/.test(askViewSrcNow) && /openManualCopy\(text, "Share answer"\)/.test(askViewSrcNow),
  "blocked clipboard access falls back to a selectable answer modal for both copy and share");
ok(!/data-share-msg.*answerPlainText/.test(askViewSrcNow) || /const text = answerPlainText\(m\.result\)/.test(askViewSrcNow),
  "Ask share action uses the same clean plain-text answer as copy");
ok(manifest.launch_handler?.client_mode === "focus-existing" && manifest.prefer_related_applications === false,
  "manifest declares single-window launch handling and no related native apps");
ok(/skipCacheWrite/.test(swSrc) && /pulse-check/.test(swSrc) && /req\.cache === "no-store"/.test(swSrc),
  "service worker avoids caching update-check probe responses");
ok(/id="topClock"/.test(indexHtml) && /id="topDate"/.test(indexHtml) && /id="topHM"/.test(indexHtml) &&
  /startTopClock\(\)/.test(appSrc) && /function startTopClock/.test(appSrc) && /indiaClockParts/.test(appSrc) &&
  /visibilitychange/.test(appSrc) && /\.top-clock/.test(cssSrc) && /\.top-clock-date/.test(cssSrc) &&
  /\.top-clock-time/.test(cssSrc),
  "top bar shows a live India Standard Time date and time clock wired to app boot and visibility changes");
const { indiaClockParts } = await import("../public/js/data.js?clock-test=1");
const clockNoon = indiaClockParts(new Date("2026-12-30T06:27:09Z"));
const clockMidnight = indiaClockParts(new Date("2026-12-31T18:30:00Z"));
const clockBefore = indiaClockParts(new Date("2026-12-31T18:29:59Z"));
ok(clockNoon.weekday === "Wed" && clockNoon.date === "Wed, 30 Dec 2026" && clockNoon.hm === "11:57" &&
  clockNoon.seconds === ":09" && clockNoon.period === "AM" && clockNoon.iso === "2026-12-30T11:57:09+05:30" &&
  clockMidnight.date === "Fri, 1 Jan 2027" && clockMidnight.hm === "12:00" && clockMidnight.period === "AM" &&
  clockBefore.date === "Thu, 31 Dec 2026" && clockBefore.hm === "11:59" && clockBefore.period === "PM",
  "India clock helper handles IST offset, 12-hour labels, midnight and year rollover deterministically");
ok(/@media \(max-width: 640px\) \{[\s\S]*\.top-clock-year, \.top-clock-sec, \.top-clock-zone \{ display: none/.test(cssSrc) &&
  /@media \(max-width: 460px\) \{[\s\S]*\.top-clock-weekday \{ display: none/.test(cssSrc) &&
  /top-actions:has\(\.update-pill:not\(\[hidden\]\)/.test(cssSrc),
  "top clock stays compact on mobile and yields space only when offline/update pills appear");
ok(/<style>[\s\S]*\.boot-splash[\s\S]*<\/style>/.test(indexHtml) && /id="view"[\s\S]*class="boot-splash"/.test(indexHtml) &&
  /localStorage\.getItem\("gndec-pulse:v1"\)/.test(indexHtml) && /root\.dataset\.theme = dark \? "dark" : "light"/.test(indexHtml) &&
  /root\.dataset\.accent = st\.accent/.test(indexHtml) && /st\.motion === "reduce"/.test(indexHtml) &&
  /<link rel="modulepreload" href="js\/app\.js"/.test(indexHtml) && /media="\(prefers-color-scheme: dark\)"/.test(indexHtml),
  "shell paints an instant boot splash, restores saved theme/accent/motion before first paint and preloads the app module");
ok(/id="scrollProgress"/.test(indexHtml) && /id="toTop"/.test(indexHtml) && /id="routeAnnouncer"/.test(indexHtml) &&
  /scrollProgress/.test(appSrc) && /function updateScrollUI/.test(appSrc) && /requestAnimationFrame\(updateScrollUI\)/.test(appSrc) &&
  /window\.addEventListener\("resize", onScrollUI/.test(appSrc) && /toTop.*addEventListener\("click"/.test(appSrc) &&
  /if \(!view\.querySelector\("\.boot-splash"\)\)/.test(appSrc) && /routeAnnouncer/.test(appSrc) && /Cycle accent palette/.test(appSrc) &&
  /getElementById\("askForm"\)/.test(appSrc) &&
  /arrowUp:/.test(uiSrc),
  "app wires reading progress, back-to-top with reduced-motion scroll that hides while the Ask composer is visible, route announcements and accent cycling without replacing the boot splash");
ok(/\.scroll-progress \{/.test(cssSrc) && /\.to-top \{/.test(cssSrc) && /\.sr-only \{/.test(cssSrc) &&
  /\.card-title \{ flex-wrap: wrap; \}/.test(cssSrc) && /\.exam-chip \{/.test(cssSrc) &&
  /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(cssSrc) && /prefers-reduced-transparency: reduce/.test(cssSrc) &&
  /@keyframes heroFloat/.test(cssSrc) && /@keyframes staggerIn/.test(cssSrc) && /@keyframes gradShift/.test(cssSrc) &&
  /\.ask-for-you \{/.test(cssSrc) && /\.ask-tip \{/.test(cssSrc) && /text-wrap: balance/.test(cssSrc),
  "experience pass 2 adds scroll/to-top styles, wrapping chips, gradient motion, glass fallbacks and Ask starter polish");
ok(/class="[^"]*exam-chip/.test(examsViewSrc) && !/height:42px;padding:0 13px;display:inline-flex/.test(examsViewSrc) &&
  /ask-for-you/.test(askViewSrcNow) && /ask-tip/.test(askViewSrcNow) && /suggestedQuestions\(profile\)/.test(askViewSrcNow) &&
  /Suggested for you/.test(askViewSrcNow) && /enterkeyhint="send"/.test(askViewSrcNow) && /autocapitalize="sentences"/.test(askViewSrcNow),
  "exams programme/filter chips wrap safely on narrow screens and Ask Pulse adds profile-aware starters and keyboard hints");

/* ---------- 3e. Study tools integration (routes, UI contracts, store, offline) ---------- */
const toolsViewSrc = readFileSync(join(PUB, "js/views/tools.js"), "utf8");
const studySrc = readFileSync(join(PUB, "js/study.js"), "utf8");
ok(/Attendance tracker/.test(toolsViewSrc) && /data-mark="present"/.test(toolsViewSrc) && /data-mark="absent"/.test(toolsViewSrc) &&
  /attTarget/.test(toolsViewSrc) && /parseAttendanceInput/.test(toolsViewSrc) && /attendanceOverall/.test(toolsViewSrc) &&
  /local storage|localStorage|this browser/.test(toolsViewSrc) && /never uploaded/.test(toolsViewSrc) &&
  !/fetch\(|XMLHttpRequest|sendBeacon|indexedDB/i.test(toolsViewSrc + studySrc),
  "tools attendance tracker is local-only with present/absent marks, target and clear privacy copy");
ok(/Free sections/.test(toolsViewSrc) && /sharedFreeWindows/.test(toolsViewSrc) && /freeWindows/.test(toolsViewSrc) &&
  /data-free-day/.test(toolsViewSrc) && /data-free-group/.test(toolsViewSrc) && /holidayOn\(/.test(toolsViewSrc) &&
  /half-day/i.test(toolsViewSrc) && /official FET timetable snapshot/.test(toolsViewSrc),
  "free-section finder compares sections from the official timetable snapshot and handles holidays honestly");
ok(/Export timetable to your calendar/.test(toolsViewSrc) && /buildTimetableIcs/.test(toolsViewSrc) && /text\/calendar/.test(toolsViewSrc) &&
  /calDownload/.test(toolsViewSrc) && /calLead/.test(toolsViewSrc) && /public holiday/i.test(toolsViewSrc) &&
  /works offline/.test(toolsViewSrc) && /not an official calendar|not an official/i.test(studySrc),
  "calendar export downloads an offline .ics with configurable reminders and holiday caveats");
ok(/import \* as tools from "\.\/views\/tools\.js"/.test(appSrc) && /tools: "Study tools"/.test(appSrc) &&
  /navItem\("tools", "Study tools"/.test(appSrc) && /"notices", "tools"/.test(appSrc) &&
  CORE.includes("js/study.js") && CORE.includes("js/views/tools.js"),
  "app shell registers Study tools route, sidebar item, palette title, jump list and offline cache entries");
ok(/href: "tools"/.test(homeViewSrc) && /href: "locations"/.test(homeViewSrc) && /Study tools/.test(homeViewSrc) &&
  /\.att-card/.test(cssSrc) && /\.att-meter/.test(cssSrc) && /\.free-chip/.test(cssSrc) && /\.free-selects/.test(cssSrc) &&
  /\.cal-grid/.test(cssSrc) && /\.cal-steps/.test(cssSrc) &&
  /@media \(max-width: 760px\) \{[\s\S]*\.free-selects, \.cal-grid \{ grid-template-columns: minmax\(0, 1fr\)/.test(cssSrc) &&
  /forced-colors: active\) \{[\s\S]*\.att-meter span\.ok/.test(cssSrc),
  "home quick tiles include Study tools and Locations; tools styles stay responsive and high-contrast friendly");
const studyStore = (await import("../public/js/store.js?study-test=1")).store;
ok(studyStore.get().study?.attendance?.target === 75 && Array.isArray(studyStore.get().study?.attendance?.subjects) &&
  studyStore.get().study?.reminders?.leadMinutes === 10 && studyStore.get().study?.reminders?.weeks === 8,
  "store initializes local study-tool defaults (attendance target/subjects and reminder settings)");
studyStore.update({ study: { attendance: { target: 80, subjects: [{ id: "s1", name: "PHYSICS", attended: 12, total: 20 }] }, reminders: { leadMinutes: 15, weeks: 4 } } });
ok(studyStore.get().study.attendance.target === 80 && studyStore.get().study.attendance.subjects.length === 1 &&
  studyStore.get().study.reminders.leadMinutes === 15 && !("study" in exp),
  "study-tool data lives in the local store but is not exported in profile backups");
ok(k1.START_VIEWS.includes("tools") && /tools: "Study tools"/.test(readFileSync(join(PUB, "js/views/settings.js"), "utf8")),
  "Study tools can be chosen as the default start page with a readable label");

/* aggregated rooms UI + provenance contracts */
const roomsViewSrc = readFileSync(join(PUB, "js/views/rooms.js"), "utf8");
ok(/roomDaySlots/.test(roomsViewSrc) && /id="roomDay"/.test(roomsViewSrc) && /id="roomSlot"/.test(roomsViewSrc) &&
  /value="live"/.test(roomsViewSrc) && /data-filter="all"/.test(roomsViewSrc) && /data-filter="free"/.test(roomsViewSrc) &&
  /data-filter="busy"/.test(roomsViewSrc) && /data-filter="vacant"/.test(roomsViewSrc) &&
  /data-open-conflicts/.test(roomsViewSrc) && /roomConflicts/.test(roomsViewSrc) &&
  /room-week/.test(roomsViewSrc) && /room-src-row/.test(roomsViewSrc) &&
  /roomAliases/.test(roomsViewSrc) && /resolveRoomName/.test(roomsViewSrc) && /roomTimetableMeta/.test(roomsViewSrc) &&
  /holidayOn/.test(roomsViewSrc) && /data-room="/.test(roomsViewSrc) && /ctx\.query\.room/.test(roomsViewSrc),
  "rooms view wires day/time selectors, live status, All/Free/In class/Vacant filters, conflict modal, weekly room modal, aliases and official source links");
ok(/No classes|zero classes|official room label/i.test(roomsViewSrc) &&
  /MBA room schedules are not published/i.test(roomsViewSrc) &&
  /never invents occupancy, rooms or MBA schedules/i.test(roomsViewSrc) &&
  /ambiguous|shared lab|aliases/i.test(roomsViewSrc + readFileSync(join(PUB, "js/data.js"), "utf8")),
  "rooms UI explains zero-class rooms, ambiguity scoping and the MBA schedule limit honestly");
ok(/\.room-card/.test(cssSrc) && /\.room-week/.test(cssSrc) && /\.room-conflict-card/.test(cssSrc) &&
  /\.room-src-grid/.test(cssSrc) && /\.room-card\.is-busy/.test(cssSrc) &&
  /@media \(max-width: 640px\) \{[\s\S]*\.room-toolbar \.room-pick \{ flex: 1 1 100%/.test(cssSrc) &&
  /@media \(max-width: 420px\) \{[\s\S]*\.room-grid \{ grid-template-columns: minmax\(0, 1fr\)/.test(cssSrc) &&
  /@media \(forced-colors: active\) \{[\s\S]*\.room-card[\s\S]*\.room-week-col/.test(cssSrc) &&
  /@media print \{[\s\S]*\.room-week \{ overflow: visible !important; flex-wrap: wrap; \}/.test(cssSrc),
  "rooms styles cover cards, weekly grid, conflicts, sources, mobile, forced-colors and print");
ok(CORE.includes("data/room-timetables.json") && CORE.includes("data/paper-archive.json") && /const VERSION = "gndec-pulse-v29";/.test(swSrc),
  "service worker v29 precaches the aggregated room timetable and archive snapshots and refreshes stale assets");
const settingsRoomSrc = readFileSync(join(PUB, "js/views/settings.js"), "utf8");
ok(!/gndec\.ac\.in\/fet\//.test(settingsRoomSrc) && /appsc\.gndec\.ac\.in\/time_tables/.test(settingsRoomSrc) &&
  /roomSources\(\)/.test(settingsRoomSrc) && /Room timetable entries/.test(settingsRoomSrc) && /conflicts flagged/.test(settingsRoomSrc),
  "settings replaces the stale FET link, lists 8 department room exports and shows room counts/conflicts");
ok(!/gndec\.ac\.in\/fet\//.test(readFileSync(join(PUB, "data/timetable.json"), "utf8")) &&
  !/gndec\.ac\.in\/fet\//.test(readFileSync(join(PUB, "js/brain.js"), "utf8")),
  "stale gndec.ac.in/fet links are removed from timetable metadata and Brain sources");
ok(/postExamBreak/.test(roomsViewSrc) && /guestBreakState/.test(roomsViewSrc) && /classes are not in session/i.test(roomsViewSrc) && /reference only/i.test(roomsViewSrc) &&
  /Semester break/.test(toolsViewSrc) && /postExamBreak/.test(toolsViewSrc) && /guestBreakState/.test(toolsViewSrc) && /classes are not in session/i.test(toolsViewSrc),
  "rooms and study tools add honest reference-only notes during the post-exam break for profiles and guests");
ok(/guestBreakState/.test(ttViewSrc) && /guestBreakState/.test(homeViewSrc) && /Between semesters · no classes in session/.test(homeViewSrc) &&
  /Regular classes are not in session/.test(ttViewSrc) && /Regular classes are not in session/.test(roomsViewSrc) &&
  /Regular classes are not in session/.test(toolsViewSrc),
  "home, timetable, rooms and tools all apply the guest between-semesters reference mode instead of showing live classes");

/* ---------- 3f. Compass Brain all-data coverage and Ask page UX/copy ---------- */
const conflictAns = await ask("Which rooms have timetable conflicts?", null);
assertAnswer(conflictAns, "rooms", "room timetable conflicts");
ok(/14 official source conflicts/.test(conflictAns.text) && /8 rooms/.test(conflictAns.text) &&
  conflictAns.facts.length === 14 && conflictAns.sources.length >= 2 &&
  conflictAns.sources.every((s) => /gndec\.ac\.in/.test(s.url || "")) &&
  conflictAns.sources.some((s) => /appsc\.gndec\.ac\.in/.test(s.url)) &&
  conflictAns.actions.some((a) => a.href === "#/rooms"),
  "Brain room-conflicts answer lists all 14 conflicts, keeps both sides and links official export provenance");
const f101Conflict = await ask("Does F101 have a conflict?", null);
assertAnswer(f101Conflict, "rooms", "single room conflict");
ok(/F101 has 1 flagged official source conflict/.test(f101Conflict.text) &&
  f101Conflict.facts.length === 1 && /EE: RPS/.test(JSON.stringify(f101Conflict.facts)) && /APS: IC/.test(JSON.stringify(f101Conflict.facts)) &&
  f101Conflict.sources.some((s) => /appsc\.gndec\.ac\.in/.test(s.url)) && f101Conflict.sources.some((s) => /ee\.gndec\.ac\.in/.test(s.url)),
  "Brain explains a single room conflict with both departmental versions and their export links");
const zeroRoomAns = await ask("Which rooms have no classes?", null);
assertAnswer(zeroRoomAns, "rooms", "zero-class official rooms");
ok(/11 official room labels have zero listed classes/.test(zeroRoomAns.text) && /Central Library/.test(zeroRoomAns.text) &&
  /G9/.test(zeroRoomAns.text) && zeroRoomAns.facts.length === 11 &&
  zeroRoomAns.sources.length >= 5 && zeroRoomAns.sources.every((s) => /gndec\.ac\.in/.test(s.url || "")) &&
  /not a guarantee the room is unused/i.test(zeroRoomAns.text),
  "Brain keeps all 11 zero-class rooms visible with honest wording and export sources");
const roomSrcAns = await ask("What are the room timetable sources?", null);
assertAnswer(roomSrcAns, "rooms", "room timetable sources");
ok(/8 official departmental FET room exports/.test(roomSrcAns.text) && /159 room labels/.test(roomSrcAns.text) &&
  /2521 listed entries/.test(roomSrcAns.text) && /14 flagged source conflicts/.test(roomSrcAns.text) &&
  roomSrcAns.sources.length >= 8 &&
  ["appsc", "cse", "ece", "ee", "me", "ce", "it", "mca"].every((d) => roomSrcAns.sources.some((s) => new RegExp(`${d}\\.gndec\\.ac\\.in`).test(s.url || ""))),
  "Brain room-sources answer names all 8 official departmental exports with links");
const mbaAns = await ask("Is there a room timetable for MBA?", null);
assertAnswer(mbaAns, "rooms", "MBA room schedule honesty");
ok(/not published on the official MBA site/i.test(mbaAns.text) && /does not invent MBA rooms/i.test(mbaAns.text) &&
  mbaAns.sources.some((s) => /mba\.gndec\.ac\.in/.test(s.url || "")),
  "Brain never invents MBA room schedules and links the official MBA site");
const a9RoomAns = await ask("What classes are in A9 today?", null);
assertAnswer(a9RoomAns, "rooms", "room classes provenance");
ok(a9RoomAns.facts.length > 0 && a9RoomAns.sources.some((s) => /appsc\.gndec\.ac\.in/.test(s.url || "")) &&
  a9RoomAns.sources.some((s) => /ece\.gndec\.ac\.in/.test(s.url || "")) &&
  !a9RoomAns.sources.some((s) => /time_tables$/.test(s.url || "")),
  "Brain room-class answers cite that room's actual departmental room exports, not a generic timetable page");

const is26Ans = await ask("Is 26 January 2027 a holiday?", null);
assertAnswer(is26Ans, "holidays", "specific 2027 holiday date");
ok(/Republic Day/.test(is26Ans.text) && /Tuesday, 26 January 2027/.test(is26Ans.text) &&
  is26Ans.facts.some((f) => f.label === "2027-01-26" && /Republic Day/.test(f.value)) &&
  is26Ans.sources.some((s) => /RK-58\/14677/.test(s.label)) && is26Ans.sources.some((s) => /gndec\.ac\.in\/\?q=holidays/.test(s.url || "")),
  "Brain checks a specific 2027 holiday date and preserves the official circular provenance");
const is15Ans = await ask("Is 15 January 2027 a holiday?", null);
assertAnswer(is15Ans, "holidays", "specific 2027 holiday date January");
ok(/Parkash Gurpurab of Sri Guru Gobind Singh Ji/.test(is15Ans.text) && /2027-01-15/.test(JSON.stringify(is15Ans.facts)),
  "Brain date check resolves Parkash Gurpurab on 15 Jan 2027");
const noHolAns = await ask("Is 2 January 2027 a holiday?", null);
assertAnswer(noHolAns, "holidays", "non-holiday date honesty");
ok(/No holiday is listed on Saturday, 2 January 2027/.test(noHolAns.text) && /next listed holiday/i.test(noHolAns.text),
  "Brain does not invent a holiday on a non-listed 2027 date");
const list2027 = await ask("List all holidays in 2027", null);
assertAnswer(list2027, "holidays", "all 2027 holidays");
ok(/35 listed holiday entries for 2027/.test(list2027.text) && list2027.facts.length === 35 &&
  /Republic Day/.test(JSON.stringify(list2027.facts)) && /Christmas Day/.test(JSON.stringify(list2027.facts)) &&
  list2027.sources.some((s) => /RK-58\/14677/.test(s.label)),
  "Brain lists all 35 bundled 2027 holidays with their circular source");
const janHolAns = await ask("Holidays in January 2027", null);
assertAnswer(janHolAns, "holidays", "January 2027 holidays");
ok(/2 listed holiday entries for January 2027/.test(janHolAns.text) && janHolAns.facts.length === 2 &&
  /Republic Day/.test(JSON.stringify(janHolAns.facts)),
  "Brain filters bundled holidays by month and year");
const decHolAns = await ask("Holidays in December 2026", null);
assertAnswer(decHolAns, "holidays", "December 2026 holidays");
ok(/3 listed holiday entries for December 2026/.test(decHolAns.text) && /Christmas Day/.test(JSON.stringify(decHolAns.facts)) &&
  decHolAns.sources.some((s) => /LoH26\.pdf/.test(s.url || "")),
  "Brain December 2026 holiday list keeps the official LoH26 PDF source");
const holiAns = await ask("Holi holiday", null);
assertAnswer(holiAns, "holidays", "named holiday search");
ok(/Found 2 matching listed holiday entries/.test(holiAns.text) && holiAns.followups.length > 0,
  "Brain named-holiday search covers both bundled years and keeps follow-ups");
const holiPlain = await ask("When is Holi?", null);
assertAnswer(holiPlain, "holidays", "named holiday without the word holiday");
ok(/Found 2 matching listed holiday entries/.test(holiPlain.text) && /23 Mar, 2027/.test(JSON.stringify(holiPlain.facts)),
  "Brain routes a named festival question such as 'When is Holi?' to the holiday list");
const diwali2027 = await ask("When is Diwali 2027?", null);
assertAnswer(diwali2027, "holidays", "named holiday filtered by year");
ok(/Found 1 matching listed holiday entry/.test(diwali2027.text) && /29 Oct, 2027/.test(JSON.stringify(diwali2027.facts)) &&
  diwali2027.sources.some((s) => /RK-58\/14677/.test(s.label)),
  "Brain filters a named holiday by year and keeps the circular source");

const evenStart = await ask("When does B.Tech Semester 2 start?", null);
assertAnswer(evenStart, "calendar", "Even Semester 2026–27 start");
ok(/7 January 2027/.test(evenStart.text) && /APS\/05\/2494/.test(evenStart.text) &&
  evenStart.facts.some((f) => f.label === "College opens · classes begin" && /7 January 2027/.test(f.value)) &&
  evenStart.sources.some((s) => /Even Semester 2026–27/.test(s.label) && /APS\/05\/2494/.test(s.label)) &&
  !evenStart.sources.some((s) => /acjul-dec26\.pdf/.test(s.url || "")),
  "Brain Even Semester start answer uses the APS/05/2494 dept calendar source, not the past Jul–Dec PDF");
const evenExams = await ask("When are B.Tech Semester 2 exams?", null);
assertAnswer(evenExams, "calendar", "Even Semester 2026–27 exams");
ok(/Mon, 31 May – Fri, 11 Jun, 2027/.test(evenExams.text) && /Sat, 22 May – Sun, 30 May, 2027/.test(evenExams.text) &&
  evenExams.facts.some((f) => f.label === "End Semester Examinations" && /31 May/.test(f.value) && /11 Jun/.test(f.value)) &&
  evenExams.actions.some((a) => a.href === "#/notices?tab=calendar"),
  "Brain gives Even Semester B.Tech Sem 2 ESE and preparatory-holiday dates with calendar action");
const evenMse1 = await ask("When are B.Tech Semester 2 MSE-I exams?", null);
assertAnswer(evenMse1, "calendar", "Even Semester MSE-I dates");
ok(/MSE-I dates are: practicals Mon, 8 Mar – Fri, 12 Mar, 2027; theory Mon, 15 Mar – Fri, 19 Mar, 2027; absentee Mon, 22 Mar – Fri, 26 Mar, 2027/.test(evenMse1.text) &&
  !/I practicals/.test(evenMse1.text),
  "Brain MSE-I answer prints practical, theory and absentee windows cleanly");
const evenMse2 = await ask("When are B.Tech Semester 2 MSE-II exams?", null);
assertAnswer(evenMse2, "calendar", "Even Semester MSE-II dates");
ok(/MSE-II dates are: practicals Fri, 7 May – Thu, 13 May, 2027; theory Fri, 14 May – Fri, 21 May, 2027; absentee Mon, 24 May – Fri, 28 May, 2027/.test(evenMse2.text) &&
  !/II dates are: I /.test(evenMse2.text),
  "Brain MSE-II answer labels practicals, theory and absentee without the old regex glitch");
const evenPrep = await ask("When are preparatory holidays?", null);
assertAnswer(evenPrep, "calendar", "preparatory holidays calendar");
ok(/preparatory holidays Sat, 22 May – Sun, 30 May, 2027/.test(evenPrep.text) &&
  evenPrep.facts.some((f) => f.label === "Preparatory holidays" && /22 May/.test(f.value) && /30 May/.test(f.value)) &&
  /APS\/05\/2494/.test(evenPrep.text),
  "Brain routes 'preparatory holidays' to the Even Semester calendar rather than inventing a holiday");
const evenFeedback = await ask("What is the feedback window for B.Tech Semester 2?", null);
assertAnswer(evenFeedback, "calendar", "Even Semester feedback window");
ok(/Tue, 20 Apr – Fri, 30 Apr, 2027/.test(evenFeedback.text) && /feedback window/.test(evenFeedback.text),
  "Brain answers the Even Semester feedback window");
const evenEvaluation = await ask("When is evaluation for B.Tech Semester 2?", null);
assertAnswer(evenEvaluation, "calendar", "Even Semester evaluation window");
ok(/Tue, 1 Jun – Wed, 30 Jun, 2027/.test(evenEvaluation.text),
  "Brain answers the Even Semester evaluation window");
const evenTraining = await ask("When is training for B.Tech Semester 2?", null);
assertAnswer(evenTraining, "calendar", "Even Semester training window");
ok(/Sun, 13 Jun – Mon, 5 Jul, 2027/.test(evenTraining.text),
  "Brain answers the Even Semester training window");
const evenDays = await ask("How many teaching days in Even Semester 2026–27?", null);
assertAnswer(evenDays, "calendar", "Even Semester teaching days");
ok(/71\.5 teaching days/.test(evenDays.text) && /13 May 2027/.test(evenDays.text),
  "Brain gives the verified 71.5 teaching days and last class day");
const evenFull = await ask("What is the Even Semester 2026-27 calendar?", null);
assertAnswer(evenFull, "calendar", "Even Semester full calendar");
ok(/APS\/05\/2494/.test(evenFull.text) && /7 January 2027/.test(evenFull.text) && /13 May 2027/.test(evenFull.text) &&
  /31 May/.test(evenFull.text) && /Punjab Legislative Assembly Elections 2027/.test(evenFull.text) &&
  evenFull.facts.some((f) => f.label === "Scope" && /B\.Tech Semester 2 only/.test(f.value)) && evenFull.facts.length >= 12,
  "Brain full Even Semester answer covers teaching, MSE, feedback, exams, evaluation, training, scope and election caveat");

const { answerPlainText } = await import("../public/js/views/ask.js");
const copyOut = answerPlainText({
  text: "Main answer line one.\n\nMain answer line two.   ",
  facts: [{ label: "Date", value: "7 Jan 2027" }, { label: "Room", value: "G6" }],
  sources: [{ label: "Official calendar", url: "https://gndec.ac.in/calendar" }],
  actions: [{ label: "Open rooms view", href: "#/rooms" }],
  followups: ["What classes are in A9 today?"]
});
ok(copyOut === "Main answer line one.\n\nMain answer line two.\n\nFacts:\n- Date: 7 Jan 2027\n- Room: G6\n\nSources:\n- Official calendar — https://gndec.ac.in/calendar",
  "Ask copy text keeps main answer, facts and sources with clean spacing and line breaks");
ok(!/Open rooms view|What classes are in A9|Next steps|Ask next/i.test(copyOut) && !/[ \t]+\n/.test(copyOut) &&
  !/^[ \t]+|[ \t]+$/m.test(copyOut),
  "Ask copy text excludes actions, suggestions and follow-ups and trims line whitespace");
const copyOnly = answerPlainText({
  text: "Just the answer.",
  facts: [], sources: [],
  actions: [{ label: "Open timetable", href: "#/timetable" }],
  followups: ["When is my next class?"]
});
ok(copyOnly === "Just the answer.",
  "Ask copy falls back to the main answer alone when no facts or sources are present");

ok(/STARTER_GROUPS/.test(askViewSrcNow) && /Today & timetable/.test(askViewSrcNow) && /Rooms & conflicts/.test(askViewSrcNow) &&
  /Exams & results/.test(askViewSrcNow) && /Calendar & holidays/.test(askViewSrcNow) &&
  /Notices & academics/.test(askViewSrcNow) && /Campus & contacts/.test(askViewSrcNow) &&
  /ask-welcome/.test(askViewSrcNow) && /ask-groups/.test(askViewSrcNow) && /ask-prompt/.test(askViewSrcNow) &&
  /ans-facts/.test(askViewSrcNow) && /ans-links/.test(askViewSrcNow) && /ans-followups/.test(askViewSrcNow) &&
  /ans-sources/.test(askViewSrcNow) && /ans-tools/.test(askViewSrcNow) && /Ask next/.test(askViewSrcNow) &&
  /data-copy-msg/.test(askViewSrcNow) && /Copy answer/.test(askViewSrcNow),
  "Ask Pulse renders grouped starter prompts for every data domain and structured answer cards with separated links, follow-ups, sources and copy tool");
ok(/\.msg \{[^}]*font-size:\s*15px[^}]*line-height:\s*1\.6/.test(cssSrc) &&
  /\.msg\.bot \.ans-text \{[^}]*line-height:\s*1\.68[^}]*overflow-wrap:\s*anywhere/.test(cssSrc) &&
  /\.ans-fact \{[^}]*grid-template-columns:\s*minmax\(92px,\s*156px\)\s+minmax\(0,\s*1fr\)/.test(cssSrc) &&
  /\.ans-sources \{[^}]*border-top:\s*1px dashed/.test(cssSrc) &&
  /\.ask-groups \{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(cssSrc) &&
  /\.chat-card button:focus-visible[^}]*outline:\s*2px solid var\(--brand\)/.test(cssSrc) &&
  /@media \(max-width: 720px\) \{[\s\S]*?\.ans-fact \{ grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(cssSrc) &&
  /@media \(forced-colors: active\) \{[\s\S]*?\.msg\.bot[\s\S]*?\.ans-fact/.test(cssSrc) &&
  /@media print \{[\s\S]*?\.chat-input-row[\s\S]*?\.ans-tools[\s\S]*?\.chat-log \{ max-height:\s*none !important/.test(cssSrc),
  "Ask Pulse styles use readable 15px/1.6 type, aligned fact rows, grouped starters, focus rings, mobile, forced-colors and print rules");
ok(/\.chat-log \{[^}]*overflow: visible/.test(cssSrc) &&
  !/\.chat-log \{[^}]*overflow-y: auto/.test(cssSrc) &&
  !/\.chat-log \{[^}]*max-height: min\(/.test(cssSrc) &&
  /Single page scroll only/.test(cssSrc) &&
  /scrollIntoView\(\{ block: "nearest" \}\)/.test(askViewSrcNow) && /requestAnimationFrame\(pinToComposer\)/.test(askViewSrcNow) &&
  /root\.querySelector\("#askForm"\)/.test(askViewSrcNow),
  "Ask chat has no nested inner scrollbar (single page scroll) and pins the composer/latest reply into view after each render");

/* ---------- 4. Search helpers ---------- */
const search = await import("../public/js/search.js");
const sRes = search.searchAll("ECB1");
ok(sRes.some((x) => x.title === "ECB1" && x.href.includes("timetable")), "global search finds timetable group ECB1");
const sRes2 = search.searchAll("2617070");
ok(sRes2.some((x) => /Kaushik Jain/i.test(x.title)), "global search finds student by CRN");
const sRes3 = search.searchAll("BSC101");
ok(sRes3.some((x) => x.href.includes("syllabus")), "global search finds syllabus course BSC101");
const sLoc = search.searchAll("admission cell");
ok(sLoc.some((x) => x.href === "#/locations?place=admission-cell" && x.kind === "Place"),
  "global search finds verified Admission Cell location");
const sTeacher = search.searchAll("Jasmeet Kaur");
ok(sTeacher.some((x) => x.href.includes("#/teachers?") && /JASMEET/i.test(x.title) && x.href.includes("fac%3A469")),
  "global search finds teacher Jasmeet Kaur with focused profile link");
const sRoomLoc = search.searchAll("G-12");
ok(sRoomLoc.some((x) => x.href.includes("#/locations?room=room-g12")),
  "global search finds published G-12 room location");
const sCal = search.searchAll("academic calendar");
ok(sCal.some((x) => x.title === "Academic calendar" && x.href === "#/notices?tab=calendar"),
  "global search finds deep-linked official academic calendar");
const sTools = search.searchAll("attendance");
ok(sTools.some((x) => x.href === "#/tools?tab=attendance") && search.searchAll("free sections").some((x) => x.href === "#/tools?tab=free") &&
  search.searchAll("ics reminder").some((x) => x.href === "#/tools?tab=calendar"),
  "global search finds Study tools deep links for attendance, free sections and calendar export");
const sRoomA9 = search.searchAll("A9");
ok(sRoomA9.some((x) => x.kind === "Room" && x.title === "A9 (AUTOMOBILE BLOCK)") &&
  search.searchAll("COMP/L(EC)").some((x) => x.kind === "Room" && x.title === "COMP LAB EC") &&
  search.searchAll("G-1").some((x) => x.kind === "Room" && x.title === "G1"),
  "global search finds rooms through official aliases (A9, COMP/L(EC), G-1)");
const sRoomGeneric = search.searchAll("CAD LAB").filter((x) => x.kind === "Room").map((x) => x.title);
ok(sRoomGeneric.includes("CAD LAB (MCA)") && sRoomGeneric.includes("CAD LAB (ME)") &&
  !sRoomGeneric.includes("CAD LAB (CSE)"),
  "global search returns every department-scoped room for ambiguous shared lab labels");

/* ---------- 5. Local server ---------- */
globalThis.fetch = realFetch;
const PORT = 4391;
const child = spawn(process.execPath, [join(ROOT, "scripts", "serve.mjs"), String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
let serverOut = "";
child.stdout.on("data", (d) => { serverOut += d.toString(); });
let serverStarted = false;
for (let i = 0; i < 30; i++) {
  await new Promise((res) => setTimeout(res, 120));
  if (/running at/.test(serverOut)) { serverStarted = true; break; }
}
ok(serverStarted, "local server starts", serverOut);
if (serverStarted) {
  try {
    const base = `http://127.0.0.1:${PORT}/`;
    const checks = [
      ["", "text/html"], ["css/app.css", "text/css"], ["js/app.js", "text/javascript"],
      ["data/meta.json", "application/json"], ["manifest.webmanifest", "application/manifest+json"],
      ["sw.js", "text/javascript"], ["icons/icon-192.png", "image/png"],
      ["../package.json", null]
    ];
    for (const [path, type] of checks) {
      const res = await fetch(base + path);
      if (type === null) ok(res.status === 403 || res.status === 404, "server blocks path traversal", `status ${res.status}`);
      else {
        ok(res.status === 200 && (res.headers.get("content-type") || "").includes(type), `server serves ${path || "/"} (${type})`, `status ${res.status} type ${res.headers.get("content-type")}`);
      }
    }
    const head = await fetch(base + "index.html", { method: "HEAD" });
    ok(head.status === 200 && (head.headers.get("content-length") || "0") !== "0", "server supports HEAD");
  } catch (err) {
    ok(false, "server requests succeed", String(err));
  } finally {
    child.kill();
  }
}

/* ---------- Result ---------- */
console.log(`\n${passed} checks passed, ${failed} failed, ${passed + failed} total.`);
if (failed) {
  console.error("\nFailures:");
  failures.forEach((f) => console.error(" - " + f));
  process.exit(1);
}
console.log("GNDEC Pulse checks: OK\n");
