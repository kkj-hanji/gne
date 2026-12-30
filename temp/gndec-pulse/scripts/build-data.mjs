/**
 * GNDEC Pulse — static data builder.
 *
 * Reads verified official sources already collected in this repository (read-only)
 * and writes compact, app-ready JSON into temp/gndec-pulse/public/data.
 * The existing app, legacy code, and `next` are never modified.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { parseFetTimetable, readVerifiedFetTimetable } from "../../../next/engine/fet-parser.js";
import { TRANSCRIBED_EXAMS } from "../../../next/engine/exams.js";
import { ESE_CENTRE_ALLOCATIONS, ESE_CENTRE_NOTICE } from "../../../next/engine/exam-centres.js";
import { buildLocations } from "./locations-data.mjs";
import { buildCollege } from "./college-data.mjs";
import { buildRoomTimetables } from "./rooms-data.mjs";
import { HOLIDAYS_2026, HOLIDAY_SOURCE, CALENDAR_SOURCE, ACADEMIC_PERIODS, EVEN_SEMESTER_2027_BTECH_SEM2 } from "../../../next/engine/calendar.js";
import { isSameContent, readJsonIfPresent } from "../../../scripts/lib/stable-json.mjs";
import { OFFICIAL_NOTICES_URL, parseOfficialNoticeIndex } from "../../../src/official-notices.js";
import { mergePulseNotices, normalizeOfficialPulseNotice } from "../../../src/pulse-refresh.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(__dirname, "..");
const REPO = path.resolve(APP, "..", "..");
const OUT = path.join(APP, "public", "data");
const CACHE = path.join(__dirname, "_cache");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO, rel), "utf8"));
let wroteAny = false;
const writeJson = (name, data, { force = false } = {}) => {
  const fp = path.join(OUT, name);
  const previous = readJsonIfPresent(fp);
  if (!force && isSameContent(previous, data)) {
    console.log(`  ${name}: unchanged; keeping the verified snapshot`);
    return false;
  }
  fs.writeFileSync(fp, JSON.stringify(data));
  wroteAny = true;
  const kb = (fs.statSync(fp).size / 1024).toFixed(1);
  console.log(`  wrote ${name} (${kb} KB)`);
  return true;
};
const readText = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
const nowIso = new Date().toISOString();

const UA = { "User-Agent": "GNDEC-Pulse-Build/1.0 (local static build)" };
async function fetchTrpc(name, procedure) {
  const cacheFile = path.join(CACHE, `nl-${name}.json`);
  try {
    const url = `https://nextlecture.vercel.app/api/trpc/${procedure}`;
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const data = j?.result?.data?.json;
    if (!data) throw new Error("empty tRPC payload");
    const cachedPrevious = readJsonIfPresent(cacheFile);
    if (!cachedPrevious || !isSameContent(cachedPrevious.data, data) || cachedPrevious.url !== url) {
      fs.writeFileSync(cacheFile, JSON.stringify({ fetchedAt: nowIso, url, data }, null, 2));
    }
    return { data, fetchedAt: nowIso, live: true };
  } catch (err) {
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
      console.warn(`  ! ${procedure} live fetch failed (${err.message}); using cache from ${cached.fetchedAt}`);
      return { data: cached.data, fetchedAt: cached.fetchedAt, live: false };
    }
    console.warn(`  ! ${procedure} unavailable (${err.message})`);
    return { data: null, fetchedAt: null, live: false };
  }
}

/* ------------------------------------------------------------------ */
/* 1. Timetable (official FET exports)                                 */
/* ------------------------------------------------------------------ */
function parseFetFile(file, view) {
  const html = readText(`next/data/${file}`);
  const { window } = parseHTML(html);
  const rows = readVerifiedFetTimetable(html, view, { DOMParser: window.DOMParser });
  return rows;
}

/**
 * Read the published "Year ..." headings and their group/subgroup entries from
 * the official FET table-of-contents export. Headings are copied verbatim
 * (minus the leading "Year " label); no semester or programme is inferred.
 */
function parsePublishedYears(file, view) {
  const html = readText(`next/data/${file}`);
  const { document } = parseHTML(html);
  const byGroup = {};
  const years = [];
  for (const li of document.querySelectorAll("body > ul > li")) {
    const yearClone = li.cloneNode(true);
    const nested = yearClone.querySelector("ul");
    if (nested) nested.remove();
    const yearLabel = yearClone.textContent.replace(/\s+/g, " ").trim().replace(/^Year\s+/i, "").trim();
    if (!yearLabel) continue;
    if (!years.includes(yearLabel)) years.push(yearLabel);
    for (const groupLi of li.querySelectorAll("ul > li")) {
      let groupName = "";
      let subGroups = [];
      if (view === "groups") {
        const link = groupLi.querySelector("a");
        groupName = link ? link.textContent.trim() : "";
      } else {
        const groupClone = groupLi.cloneNode(true);
        for (const link of groupClone.querySelectorAll("a")) link.remove();
        groupName = groupClone.textContent.replace(/\s+/g, " ").trim()
          .replace(/^Group\s+/i, "").replace(/[:：]\s*$/, "").trim();
        subGroups = [...groupLi.querySelectorAll("a")].map((link) => link.textContent.trim()).filter(Boolean);
      }
      if (!groupName) continue;
      byGroup[groupName] = { yearLabel, subGroups };
    }
  }
  return { byGroup, years };
}

function groupEntries(rows) {
  const byGroup = {};
  for (const r of rows) {
    (byGroup[r.group] ||= []).push({
      day: r.day, start: r.start, end: r.end, subject: r.subject,
      teacher: r.teacher, room: r.room, type: r.type || "", cohorts: r.cohorts || ""
    });
  }
  return byGroup;
}

console.log("Building timetable…");
const subgroupRows = parseFetFile("timetable-subgroups.html", "subgroups");
const classRows = parseFetFile("timetable-groups.html", "groups");
const roomRows = parseFetFile("timetable-rooms.html", "rooms");
const classYears = parsePublishedYears("timetable-groups.html", "groups");
const subgroupYears = parsePublishedYears("timetable-subgroups.html", "subgroups");

function summarize(groups, options = {}) {
  const meta = options.meta || (() => ({}));
  const out = {};
  for (const [name, entries] of Object.entries(groups)) {
    entries.sort((a, b) => a.start - b.start || a.day.localeCompare(b.day));
    const subjects = [...new Set(entries.map((e) => e.subject))].sort();
    const rooms = [...new Set(entries.filter((e) => e.room && e.room !== "Room not listed").map((e) => e.room))].sort();
    const teachers = [...new Set(entries.filter((e) => e.teacher && e.teacher !== "Teacher not listed").map((e) => e.teacher))].sort();
    out[name] = { ...meta(name), entries, subjects, rooms, teachers };
  }
  return out;
}

function classMeta(name) {
  const published = classYears.byGroup[name];
  if (!published?.yearLabel) throw new Error(`No published year heading for class group ${name}`);
  return { yearLabel: published.yearLabel };
}

function subMeta(name) {
  let parent = "";
  let yearLabel = "";
  for (const [groupName, info] of Object.entries(subgroupYears.byGroup)) {
    if (!info.subGroups.includes(name)) continue;
    parent = groupName;
    yearLabel = info.yearLabel;
    break;
  }
  if (!yearLabel) throw new Error(`No published year heading for subgroup ${name}`);
  const classYear = classYears.byGroup[parent]?.yearLabel;
  if (!classYear) throw new Error(`Subgroup ${name} maps to unpublished class group ${parent}`);
  if (classYear !== yearLabel) throw new Error(`Year heading mismatch for subgroup ${name}: ${yearLabel} vs ${classYear}`);
  return { yearLabel, parentGroup: parent };
}

const timetable = {
  generatedAt: nowIso,
  source: {
    title: "Official GNDEC FET timetable exports (subgroups, groups, rooms)",
    subgroupUrl: "https://appsc.gndec.ac.in/time_tables",
    sourcePage: "https://appsc.gndec.ac.in/time_tables",
    note: "Parsed with the verified FET parser. Every cell parsed completely (0 unparsed cells). yearLabel values are copied from the published Year headings in the official exports; the headings do not publish a semester. The official portal page is appsc.gndec.ac.in/time_tables (the former FET page URL is retired and no longer available)."
  },
  days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  yearHeadings: [...classYears.years],
  subGroups: summarize(groupEntries(subgroupRows), { meta: subMeta }),
  classGroups: summarize(groupEntries(classRows), { meta: classMeta }),
  rooms: summarize(groupEntries(roomRows)),
  stats: {
    subgroupEntries: subgroupRows.length, subgroupGroups: new Set(subgroupRows.map((r) => r.group)).size,
    classEntries: classRows.length, classGroups: new Set(classRows.map((r) => r.group)).size,
    roomEntries: roomRows.length, roomGroups: new Set(roomRows.map((r) => r.group)).size,
    yearHeadings: classYears.years.length
  }
};
writeJson("timetable.json", timetable);

/* ------------------------------------------------------------------ */
/* 1b. Aggregated official departmental room timetables                */
/* ------------------------------------------------------------------ */
console.log("Building aggregated room timetables...");
const roomTimetables = await buildRoomTimetables({ builtAt: nowIso });
writeJson("room-timetables.json", roomTimetables);

/* ------------------------------------------------------------------ */
/* 2. Notices + holidays + downloads (official ERP / GNDEC)            */
/* ------------------------------------------------------------------ */
console.log("Building notices, holidays, downloads…");
const [nlNotices, nlHolidays, nlDownloads] = await Promise.all([
  fetchTrpc("notices", "campus.notices"),
  fetchTrpc("holidays", "campus.holidays"),
  fetchTrpc("downloads", "downloads.list")
]);

const previousNotices = readJsonIfPresent(path.join(OUT, "notices.json"));
const previousAll = Array.isArray(previousNotices?.notices) ? previousNotices.notices : [];
const previousWebsite = previousAll.filter((n) => !/GNDEC ERP Notice Board/i.test(n.source || ""));
const websiteSeed = readJson("public/data/notices.json").map((n) => ({
  id: `web-${n.link}`,
  title: n.title,
  date: n.date || "",
  url: n.link,
  source: "GNDEC Website",
  author: "gndec.ac.in"
}));
let officialErpNotices = null;
let officialNoticesFetchedAt = previousNotices?.fetchedAt || nlNotices.fetchedAt || null;
let officialNoticesLive = previousNotices?.live ?? nlNotices.live ?? false;
let officialNoticesError = "";
try {
  const res = await fetch(OFFICIAL_NOTICES_URL, {
    headers: { ...UA, Accept: "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const parsed = parseOfficialNoticeIndex(html, OFFICIAL_NOTICES_URL);
  const mapped = parsed.map(normalizeOfficialPulseNotice).filter(Boolean);
  if (!mapped.length) throw new Error("no dated official notices parsed");
  officialErpNotices = mapped;
  officialNoticesFetchedAt = new Date().toISOString();
  officialNoticesLive = true;
} catch (err) {
  officialNoticesError = String(err?.message || err).slice(0, 200);
  console.warn(`  ! official ERP notice fetch failed (${officialNoticesError}); keeping the previous verified notice list`);
}
const nlMapped = (nlNotices.data?.notices || []).map((n) => ({
  id: n.id,
  title: n.title,
  date: n.publishedDate || "",
  displayDate: n.displayDate || "",
  url: n.url,
  source: n.source || "GNDEC ERP Notice Board",
  author: n.author || "erp.gndec.ac.in"
}));
// Keep the last verified official snapshot untouched when the live ERP fetch
// fails; only fall back to the mirror seed when no verified snapshot exists.
let noticesList;
let writeNotices = true;
if (officialErpNotices) {
  noticesList = mergePulseNotices({
    official: officialErpNotices,
    existing: [...previousWebsite, ...websiteSeed]
  });
} else if (previousAll.length) {
  noticesList = previousAll;
  writeNotices = false;
} else {
  noticesList = mergePulseNotices({
    official: nlMapped,
    existing: [...previousWebsite, ...websiteSeed]
  });
}
const noticesOut = {
  generatedAt: previousNotices?.generatedAt || nowIso,
  fetchedAt: officialErpNotices ? officialNoticesFetchedAt : (previousNotices?.fetchedAt || nlNotices.fetchedAt || null),
  live: officialErpNotices ? true : (previousNotices?.live ?? nlNotices.live ?? false),
  sources: [
    { name: "GNDEC ERP Notice Board", url: "https://erp.gndec.ac.in/noticeboard" },
    { name: "GNDEC Website Notices", url: "https://gndec.ac.in/" }
  ],
  notices: noticesList
};
if (writeNotices) writeJson("notices.json", noticesOut);
else console.log("  notices.json: unchanged; keeping the last verified snapshot after a failed official fetch");

// Holidays: merge the official GNDEC 2026 list (LoH26.pdf, transcribed in the
// Next calendar module) with the current GNDEC circular fetched from the ERP.
// Neither list overwrites the other; entries are deduplicated by date + name.
const HOLIDAY_CATEGORY_2026 = {
  holiday: "Public holiday",
  restricted: "Restricted holiday",
  "half-day": "Half-day holiday"
};
const holidays2026 = HOLIDAYS_2026.map((h) => {
  const dt = new Date(`${h.date}T00:00:00Z`);
  return {
    id: `gndec-holiday-${h.date}-${h.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42)}`,
    name: h.name,
    date: h.date,
    weekday: Number.isNaN(dt.getTime()) ? "" : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dt.getUTCDay()],
    category: HOLIDAY_CATEGORY_2026[h.type] || "Public holiday",
    year: Number(String(h.date).slice(0, 4)),
    source: `${HOLIDAY_SOURCE.title} (${HOLIDAY_SOURCE.url})`
  };
});
const fetchedHolidays = (nlHolidays.data?.holidays || [])
  .map((h) => ({ id: h.id, name: h.name, date: h.date, weekday: h.weekday || "", category: h.category || "Holiday", year: h.year || Number(String(h.date || "").slice(0, 4)), source: h.source || "https://gndec.ac.in/?q=holidays" }))
  .filter((h) => h.date);
const seenHoliday = new Set();
const holidays = [...holidays2026, ...fetchedHolidays]
  .filter((h) => {
    const key = `${h.date}|${String(h.name || "").toLowerCase()}`;
    if (seenHoliday.has(key)) return false;
    seenHoliday.add(key);
    return true;
  })
  .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

const downloads = (nlDownloads.data?.links || []).map((l, i) => ({
  id: `dl-${i}`,
  title: l.title, url: l.url, category: l.category || ""
}));

const campusSeed = readJson("src/data/campus-seed.json");
const facultyContacts = readJson("public/data/faculty-contacts.json");
const departments = (campusSeed.departments || []).map((d) => ({
  id: d.id, name: d.name, short: d.short, homepage: d.homepage, academics: d.academics || [],
  hod: d.hod || null
}));

writeJson("campus.json", {
  generatedAt: nowIso,
  college: {
    name: "Guru Nanak Dev Engineering College, Ludhiana",
    short: "GNDEC",
    website: "https://gndec.ac.in/",
    erp: "https://erp.gndec.ac.in/",
    academicsPortal: "https://academics.gndec.ac.in/",
    examPortal: "https://exam.gndec.ac.in/",
    address: "Gill Park, Gill Road, Ludhiana, Punjab 141006"
  },
  departments,
  holidays,
  holidaysSource: nlHolidays.data ? "https://gndec.ac.in/?q=holidays" : null,
  holidaysFetchedAt: nlHolidays.fetchedAt,
  academicCalendar: {
    source: {
      title: CALENDAR_SOURCE.title,
      url: CALENDAR_SOURCE.url,
      reference: CALENDAR_SOURCE.reference,
      checked: CALENDAR_SOURCE.checked
    },
    note: "These are published semester-level planning dates from the official GNDEC Academic Calendar Jul–Dec 2026 — not individual exam sittings or a date sheet. Confirm your own paper on the official date sheet/notices.",
    periods: ACADEMIC_PERIODS.map((p, i) => ({
      id: `academic-period-${p.kind}`,
      index: i + 1,
      scope: p.scope,
      kind: p.kind,
      start: p.start,
      prepStart: p.prepStart,
      prepEnd: p.prepEnd,
      examsStart: p.examsStart
    })),
    evenSemester2027: { ...EVEN_SEMESTER_2027_BTECH_SEM2 }
  },
  contacts: { roles: facultyContacts.roles || [], people: facultyContacts.people || [] },
  downloads,
  downloadsFetchedAt: nlDownloads.fetchedAt
});

/* ------------------------------------------------------------------ */
/* 3. Date sheets (official end-sem tentative + ESE provisional)       */
/* ------------------------------------------------------------------ */
console.log("Building datesheet…");
const ds = readJson("public/data/end-sem-datesheet.json");
const ese = readJson("next/data/ese-provisional-dec-2026.json");

const compactEntry = (e) => ({
  date: e.date, subject: e.subject, semester: e.semesterNumber,
  session: e.session || e.sessionCode || "", sessionRaw: e.sessionRaw || "",
  sessionStart: e.sessionStart ?? null, sessionEnd: e.sessionEnd ?? null,
  code: e.subjectCode || "", header: e.header || "", qualifier: e.qualifier || "",
  note: e.sessionNote || ""
});

const datesheet = {
  generatedAt: nowIso,
  tentative: {
    title: ds.title,
    source: ds.source,
    checkedAt: ds.checkedAt,
    tabs: ds.tabs.map((t) => ({
      id: t.id, label: t.label, department: t.department || "",
      headers: (t.headers || []).map((h) => ({ label: h.label, semester: h.semesterNumber, qualifier: h.qualifier || "", sessionCode: h.sessionCode || "" })),
      entries: (t.entries || []).map(compactEntry)
    }))
  },
  provisional: {
    title: ese.title, status: ese.status, checkedAt: ese.checkedAt,
    source: ese.source, timingNote: ese.timingNote,
    programmes: ese.programmes.filter((p) => p.entries && p.entries.length).map((p) => ({
      id: p.id, code: p.code, label: p.label, studyMode: p.studyMode,
      entries: p.entries.map((e) => ({
        date: e.date, session: e.session, sessionRaw: e.sessionRaw || "",
        semester: e.semesterNumber, subject: e.subject, code: e.subjectCode || "",
        scheme: e.schemeCode || ""
      }))
    }))
  }
};
writeJson("datesheet.json", datesheet);

/* ------------------------------------------------------------------ */
/* 4. Syllabus (all department courses + first-year scheme)            */
/* ------------------------------------------------------------------ */
console.log("Building syllabus…");
const syl = readJson("next/data/syllabus-course-index.json");
const fyScheme = readJson("next/data/appsc-first-year-scheme-2025.json");
const fySyllabus = readJson("public/data/first-year-syllabus-index.json");

// Strip repeating PDF page furniture from extracted syllabus text. The raw
// index carries the college footer, page markers and OCR splits between pages;
// none of it is syllabus content. Only footer/page furniture is removed here,
// never course prose. Split footers (a page break inside the footer line) are
// repaired per unit so no orphan "B" / "Tech. (Civil Engineering)" remains.
const SYL_FOOTER = new RegExp(
  "(?:(?:Page\\s+)?\\d{1,3}(?:\\s+of\\s+\\d{1,3})?\\s+)?" +
  "(?:Scheme\\s+Co\\s*de\\s*[-\\u2013\\u2014]?\\s*\\d{4}\\s+)?" +
  "(?:Guru\\s+Nanak\\s+Dev\\s+Engineering\\s+College,?\\s+Ludhiana|GURU\\s+NANAK\\s+DEV\\s+ENGINEERING\\s+COLLEGE,?\\s+LUDHIANA)" +
  "(?:\\s*\\(?\\s*,?\\s*An\\s+Autonomous\\s+College\\s+under\\s+UGC\\s+Act\\s*1956\\s*\\)?)?" +
  "(?:\\s*,?\\s*(?:st|nd|rd|th))?" +
  "(?:\\s*,?\\s*(?:B\\.?\\s*Tech\\.?|BACHELORS\\s+OF\\s+(?:COMPUTER\\s+APPLICATIONS|BUSINESS\\s+ADMINISTRATION)))?" +
  "(?:\\s*,?\\s*\\d(?:st|nd|rd|th)?\\s*Year)?" +
  "(?:\\s*\\([^)]*\\))?" +
  "(?:\\s*,?\\s*Scheme\\s*[-\\u2013\\u2014]?\\s*\\d{4})?",
  "gi"
);
const SYL_GARBLED = /Deptt\.?\s*oVotical\s+Engineering\s+G\.?\s*N\.?\s*D\.?\s+(?:\d+\s+of\s+\d+\s+)?Eneering\s+College,?\s*Ludhiana\s*[-\u2013]?\s*141\s*006\s*Aghey/gi;
const SYL_PAGE_MARK = /(?:\bPage\s+\d+\s+of\s+\d+\b|\b\d+\s+of\s+\d+\s+Scheme\s+Co\s*de\s*[-\u2013\u2014]?\s*\d{4}\b)/gi;

function cleanSyllabusPiece(value) {
  let s = String(value || "");
  s = s.replace(SYL_GARBLED, " ").replace(SYL_FOOTER, " ").replace(SYL_PAGE_MARK, " ");
  // Remove an incomplete footer split across a PDF page boundary.
  s = s.replace(/\s*(?:GURU\s+NANAK\s+DEV\s+ENGINEERING\s+COLLEGE|Guru\s+Nanak\s+Dev\s+Engineering\s+College)\b[\s\S]*$/i, " ");
  return s.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
}

function cleanSyllabusField(value) {
  let s = cleanSyllabusPiece(value);
  s = s.replace(/\s+(?:B\.?(?:\s*Tech\.?)?|Tech\.?)(?=\s*$)/i, "").trim();
  return s;
}

function cleanSyllabusUnit(unit) {
  const rawTitle = unit.title || "";
  const rawDetails = unit.details || "";
  let title = cleanSyllabusField(rawTitle);
  let details = cleanSyllabusPiece(rawDetails);
  if (title && /^[A-Za-z.]{1,8}$/.test(title) && /(?:1956|Autonomous|UGC|Guru\s+Nanak)/i.test(rawTitle)) title = "";
  if (!title && /(?:Guru\s+Nanak|GURU\s+NANAK)/i.test(rawTitle) && details) {
    details = details.replace(/^Tech\.?\s*\([^)]*\)\s*/i, "").trim();
    const colon = details.indexOf(":");
    if (colon >= 6 && colon <= 130) {
      title = details.slice(0, colon).trim();
      details = details.slice(colon + 1).trim();
    } else {
      const dot = details.search(/[.]\s/);
      const cut = dot >= 6 && dot <= 170 ? dot : Math.min(details.length, 120);
      title = details.slice(0, cut).trim();
      details = details.slice(cut).replace(/^[.:\s]+/, "").trim();
    }
  }
  if (title && /(?:1956|Autonomous|UGC)/i.test(rawTitle)) title = title.replace(/\s+(?:B\.?Tech\.?|B\.?)$/i, "").trim();
  if (/^Tech\.?\s*\([^)]*\)\s*/i.test(rawDetails) && /(?:Guru\s+Nanak|GURU\s+NANAK|1956)/i.test(rawTitle)) {
    details = details.replace(/^Tech\.?\s*\([^)]*\)\s*/i, "").trim();
  }
  return { ...unit, title, details };
}

const syllabus = {
  generatedAt: nowIso,
  sources: syl.sources || [],
  courses: syl.courses.map((c) => ({
    id: c.id, department: c.department, departmentId: c.departmentId, program: c.program,
    code: c.code, title: cleanSyllabusField(c.title), semester: c.semester, semesters: c.semesters || [],
    units: (c.units || []).map(cleanSyllabusUnit), theoryPractical: c.theoryPractical || "",
    sourceTitle: c.sourceTitle, sourceUrl: c.sourceUrl, sourcePage: c.sourcePage || "",
    sourcePdfPage: c.sourcePdfPage || null
  }))
};
writeJson("syllabus.json", syllabus);

const fySyllabusPages = (fySyllabus.pages || []).map((page) => ({
  ...page,
  text: cleanSyllabusPiece(page.text)
}));

// Parse the official first-year syllabus pages into verified course units.
// Only text printed inside each course block is used; courses without a
// printed block in the PDF (MPD101) stay explicitly not indexed, and the
// experiment-based workshop course is kept as experiments rather than units.
function fixFirstYearOcr(value) {
  return String(value || "")
    .replace(/\bEng\s+ineering\b/gi, "Engineering")
    .replace(/\bEn\s+gineering\b/gi, "Engineering")
    .replace(/\bPractice\s+s\b/gi, "Practices")
    .replace(/\bP\s+rogramming\b/gi, "Programming")
    .replace(/\bCompu\s+ter\b/gi, "Computer")
    .replace(/\bRe\s+gular\b/gi, "Regular")
    .replace(/\bto\s+ols\b/gi, "tools")
    .replace(/\bt\s+echniques\b/gi, "techniques")
    .replace(/\bVocabular\s+y\b/gi, "Vocabulary")
    .replace(/\s+/g, " ")
    .trim();
}

function parseFirstYearSyllabusPages(pages = []) {
  const pageList = Array.isArray(pages) ? pages : [];
  const parts = [];
  const pageOffsets = [];
  let offset = 0;
  for (const page of pageList) {
    const text = String(page?.text || "");
    pageOffsets.push({ offset, number: Number(page?.number) || pageOffsets.length + 1 });
    parts.push(text);
    offset += text.length + 1;
  }
  const full = parts.join("\n");
  const starts = [...full.matchAll(/Course\s+Code\s*:\s*(.*?)\s+Course\s+(?:Title|Name)\s*:/gi)];
  const parsed = new Map();
  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index].index;
    const block = full.slice(start, starts[index + 1]?.index || full.length);
    const code = starts[index][1].replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (!/^[A-Z]{2,6}\d{2,4}$/.test(code)) continue;
    const title = fixFirstYearOcr(block.match(/Course\s+(?:Title|Name)\s*:\s*([\s\S]*?)(?=\s+(?:Programme|Sem\s*ester|Semester|L\s*:|Credits\s*:)|$)/i)?.[1] || "");
    if (!title) continue;
    const page = [...pageOffsets].reverse().find((entry) => entry.offset <= start)?.number || null;
    const pdfPrintedSemester = fixFirstYearOcr(block.match(/Sem\s*ester\s*:\s*([^\n]{1,30}?)(?=\s+(?:Theory\s*\/\s*Practical|Teaching Hours|Total Max|Course Type)|$)/i)?.[1] || "");
    const contentsStart = block.search(/\bContents?\b/i);
    const contents = contentsStart >= 0 ? block.slice(contentsStart) : "";
    let units = [];
    let experiments = [];
    const contentsHead = contents.slice(0, 260);
    const isExperimentCourse = /Experiment\s+No\.?/i.test(contentsHead) && /Experiment\s+Title/i.test(contentsHead)
      && !/\bUnit\s*[-–—]?\s*1\b/i.test(contentsHead);
    if (isExperimentCourse) {
      const experimentText = contents
        .split(/\bMini\s+Project\b/i)[0]
        .replace(/^[\s\S]*?Experiment\s+Title\s*/i, "");
      const headings = [...experimentText.matchAll(/([A-Z][A-Za-z]+(?: [A-Za-z]+){0,5})\s*:/g)]
        .filter((match) => !/^Experiment/i.test(match[1]));
      experiments = headings.map((match, idx) => {
        const bodyStart = match.index + match[0].length;
        const bodyEnd = headings[idx + 1]?.index ?? experimentText.length;
        return {
          number: String(idx + 1),
          title: fixFirstYearOcr(match[1]),
          details: cleanSyllabusPiece(experimentText.slice(bodyStart, bodyEnd)).slice(0, 1000)
        };
      }).filter((entry) => entry.title && entry.title.length <= 120);
    } else if (contents) {
      const contentBody = contents.split(/\b(?:Laboratory Work|Text Books|Reference Books|Online Learning)\b/i)[0];
      units = [...contentBody.matchAll(/U\s*ni\s*t\s*[-–—]?\s*(\d+)\b\s*[:.-]?\s*([\s\S]*?)(?=\s*U\s*ni\s*t\s*[-–—]?\s*\d+\b|\s*(?:Laboratory Work|Text Books|Reference Books|Online Learning)|\s*$)/gi)]
        .map((match) => {
          const raw = fixFirstYearOcr(match[2]);
          const hours = raw.match(/\b\d(?:\s*\d)?\s*\(\s*[LPT]\s*\)(?:\s*\+\s*\d(?:\s*\d)?\s*\(\s*[LPT]\s*\))*\s*hrs?\b/i);
          if (hours && hours.index <= 2) {
            const rest = raw.slice(hours.index + hours[0].length).trim();
            const firstClause = rest.search(/[;.]/);
            const titleEnd = firstClause >= 8 ? firstClause : Math.min(rest.length, 120);
            return {
              number: match[1],
              title: rest.slice(0, titleEnd).trim(),
              details: rest.slice(titleEnd + (firstClause >= 8 ? 1 : 0)).trim().slice(0, 1400)
            };
          }
          const titleEnd = hours?.index ?? raw.length;
          const detailStart = hours ? titleEnd + hours[0].length : raw.length;
          return {
            number: match[1],
            title: raw.slice(0, titleEnd).trim(),
            details: raw.slice(detailStart).trim().slice(0, 1400)
          };
        })
        .filter((unit) => unit.title && unit.title.length <= 160 && !/^https?:/i.test(unit.title));
    }
    const pipelineNote = fixFirstYearOcr(block.match(/\bNOTE\s*:\s*([\s\S]*?)(?=\s*On completion|\s*CO#|$)/i)?.[1] || "");
    parsed.set(code, {
      units,
      experiments,
      syllabusPdfPage: page,
      pdfPrintedSemester,
      syllabusContentType: experiments.length ? "experiments" : units.length ? "units" : "not-indexed",
      ...(pipelineNote ? { pdfAssessmentNote: pipelineNote } : {})
    });
  }
  return parsed;
}

const firstYearParsed = parseFirstYearSyllabusPages(fySyllabusPages);
const firstYearCourses = fyScheme.courses.map((course) => {
  const parsedCourse = firstYearParsed.get(String(course.code || "").toUpperCase()) || {};
  const assessmentNote = course.assessmentNote || parsedCourse.pdfAssessmentNote || "";
  return {
    ...course,
    units: parsedCourse.units || [],
    ...(parsedCourse.experiments?.length ? { experiments: parsedCourse.experiments } : {}),
    syllabusPdfPage: parsedCourse.syllabusPdfPage || null,
    pdfPrintedSemester: parsedCourse.pdfPrintedSemester || "",
    syllabusContentType: parsedCourse.syllabusContentType || "not-indexed",
    ...(assessmentNote ? { assessmentNote } : {})
  };
});

writeJson("first-year.json", {
  generatedAt: nowIso,
  source: fyScheme.source,
  sourceTitle: fyScheme.sourceTitle,
  sourceNote: fyScheme.sourceNote,
  assessmentNote: fyScheme.assessmentNote,
  schemeYear: fyScheme.schemeYear,
  semesters: fyScheme.semesters,
  courses: firstYearCourses,
  syllabusSource: fySyllabus.source,
  syllabusPages: fySyllabusPages
});

/* ------------------------------------------------------------------ */
/* 5. Faculty directory                                                */
/* ------------------------------------------------------------------ */
console.log("Building faculty…");
const facIndex = readJson("public/data/faculty-directory-index.json");
const contacts = facultyContacts.people || [];
const contactById = new Map(contacts.map((p) => [String(p.profileId), p]));
const faculty = facIndex.records.map((r) => {
  const c = contactById.get(String(r.profileId)) || {};
  return {
    id: String(r.profileId), name: r.name, designation: r.designation || "", department: r.department || "",
    email: r.email || "", profileUrl: r.profileUrl || "", photoUrl: r.photoUrl || "",
    vidwanUrl: r.vidwanUrl && r.vidwanUrl !== "https://vidwan.inflibnet.ac.in/profile/" ? r.vidwanUrl : "",
    experience: r.experience || "", qualifications: r.qualifications || "",
    researchInterests: r.researchInterests || "", memberships: r.memberships || "",
    journalPublications: r.journalPublications || "", conferencePublications: r.conferencePublications || "",
    office: c.office || "", phone: c.phone || "",
    phoneSource: c.phone ? (c.phoneSource || c.source || "") : "",
    phoneLabel: c.phoneLabel || (c.phone && !c.phoneSource && c.source ? "Official department contact" : "")
  };
}).sort((a, b) => a.name.localeCompare(b.name));

writeJson("faculty.json", {
  generatedAt: nowIso,
  source: facIndex.source || "https://gndec.ac.in/faculty/",
  checkedAt: facIndex.checkedAt || nowIso,
  roles: facultyContacts.roles || [],
  records: faculty
});

/* ------------------------------------------------------------------ */
/* 6. Papers: official question banks + previous-year archive          */
/* ------------------------------------------------------------------ */
console.log("Building papers…");
const papersIndex = readJson("next/data/papers-index.json");
writeJson("papers-official.json", {
  generatedAt: nowIso,
  sources: papersIndex.sources || [],
  note: papersIndex.note || "",
  papers: papersIndex.papers.map((p, i) => ({
    id: `qb-${i}`, title: p.title, url: p.url, department: p.department || "", departmentId: p.departmentId || "", type: p.type || "question-bank"
  }))
});

// Previous-year archive: source is the public NextLecture Google Drive archive snapshot.
// We compress to [driveId, label] tuples; URLs are derived client-side.
const archivePath = path.join(CACHE, "nextlecture-webapp", "client", "src", "data", "previous-year-papers.json");
if (fs.existsSync(archivePath)) {
  const archive = JSON.parse(fs.readFileSync(archivePath, "utf8"));
  const sessionMap = new Map();
  for (const p of archive.papers) {
    const s = sessionMap.get(p.session) || { name: p.session, sortKey: p.sortKey || 0, items: [] };
    const label = String(p.title || "").split(" · ")[0] || String(p.fileName || "").replace(/\.pdf$/i, "");
    s.items.push([p.id, label]);
    sessionMap.set(p.session, s);
  }
  const sessions = [...sessionMap.values()].sort((a, b) => b.sortKey - a.sortKey || a.name.localeCompare(b.name));
  for (const s of sessions) {
    const seen = new Set();
    s.items = s.items.filter((it) => (seen.has(it[0]) ? false : (seen.add(it[0]), true))).sort((a, b) => a[1].localeCompare(b[1]));
    s.count = s.items.length;
  }
  writeJson("paper-archive.json", {
    generatedAt: nowIso,
    sourceFolderUrl: archive.sourceFolderUrl || "https://drive.google.com/drive/folders/11ywkOKyeixCPihsCzqZDyzy2msLXxx6w",
    note: "Previous-year question paper archive maintained by NextLecture (public Google Drive folder). Links open the original file. GNDEC Pulse is not affiliated with NextLecture.",
    total: sessions.reduce((n, s) => n + s.count, 0),
    sessions
  });
} else {
  console.warn("  ! previous-year paper archive not found; skipping");
}

/* ------------------------------------------------------------------ */
/* 7. Student roster (first-year Sem 1–2, official section PDFs)       */
/* ------------------------------------------------------------------ */
console.log("Building roster…");
const rosterSrc = readJson("public/data/student-roster-index.json");
const students = rosterSrc.records.map((r) => ({
  crn: r.crn || "", reg: r.registrationNo || "", name: r.name || "",
  branch: r.branch || "", section: r.section || "", sub: r.subsection || "",
  group: r.academicGroup || "", academicGroup: r.academicGroup || "",
  mentor: r.mentor || "", mentorPhone: r.mentorPhone || "",
  venue: r.mentorVenue || r.venue || "", mentorVenue: r.mentorVenue || r.venue || ""
}));
const secMap = new Map();
for (const s of students) {
  const key = s.sub || s.section;
  const sec = secMap.get(key) || { key, branch: s.branch, section: s.section, subsection: s.sub, count: 0, mentors: new Set(), mentorPhones: new Set(), venues: new Set(), groups: new Set(), academicGroups: new Set() };
  sec.count += 1;
  if (s.mentor) sec.mentors.add(s.mentor);
  if (s.mentorPhone) sec.mentorPhones.add(s.mentorPhone);
  if (s.venue) sec.venues.add(s.venue);
  if (s.group) sec.groups.add(s.group);
  if (s.academicGroup) sec.academicGroups.add(s.academicGroup);
  secMap.set(key, sec);
}
const sections = [...secMap.values()].map((s) => ({
  key: s.key, branch: s.branch, section: s.section, subsection: s.subsection, count: s.count,
  mentors: [...s.mentors].sort(), mentorPhones: [...s.mentorPhones].sort(), venues: [...s.venues].sort(),
  groups: [...s.groups].sort(), academicGroups: [...s.academicGroups].sort()
})).sort((a, b) => a.branch.localeCompare(b.branch) || a.section.localeCompare(b.section) || a.subsection.localeCompare(b.subsection));

// Optional verified URN mapping (only populated from a verified source; never guessed).
let urnMap = {};
const urnPath = path.join(CACHE, "urn-map.json");
if (fs.existsSync(urnPath)) {
  try {
    const um = JSON.parse(fs.readFileSync(urnPath, "utf8"));
    if (um && typeof um.map === "object") urnMap = um.map;
  } catch { /* ignore malformed cache */ }
}

const urnCount = Object.keys(urnMap).length;
writeJson("roster.json", {
  generatedAt: nowIso,
  source: {
    page: "https://appsc.gndec.ac.in/time_tables",
    note: "First-year permanent section lists published by the Department of Applied Sciences, GNDEC (combined PDFs, checked " + (rosterSrc.checkedAt || "n/a") + ")."
  },
  checkedAt: rosterSrc.checkedAt || "",
  pdfSources: (rosterSrc.sources || []).map((s) => ({ branch: s.branch, url: s.url, count: s.count || 0 })),
  urnNote: urnCount
    ? `Verified URN mapping included for ${urnCount} matched records (from user-supplied official workbook and student-provided records); unmatched students remain not published and URNs are never derived or guessed.`
    : "URN is not published in the section lists; URN lookup is available only where a verified source exists.",
  urnMap,
  sections,
  students
});

/* ------------------------------------------------------------------ */
/* Verified campus locations (source-cited; no estimates)              */
/* ------------------------------------------------------------------ */
console.log("Building locations...");
const locations = buildLocations(nowIso);
writeJson("locations.json", locations);

/* ------------------------------------------------------------------ */
/* Curated college-wide facts (source-linked, dated)                   */
/* ------------------------------------------------------------------ */
console.log("Building college knowledge...");
const college = buildCollege(nowIso);
writeJson("college.json", college);

/* ------------------------------------------------------------------ */
/* Transcribed exam sittings & centre allocations (dated provenance)   */
/* ------------------------------------------------------------------ */
console.log("Building transcribed exam notices...");
const ESE_BRANCH_CODES = {
  1: ["CSE", "CS", "ECE", "EC", "BVOC", "MCA"],
  2: ["IT", "ME", "RAI", "MBA", "BBA"],
  3: ["EE", "CE", "BCA", "BCOM"]
};
const examNotices = {
  generatedAt: nowIso,
  mse: {
    label: "MSE-II theory and workshop sittings · November 2026",
    sourceLabel: "Transcribed from user-supplied Applied Sciences notice APS/11/2368 and workshop schedule",
    provenanceNote: "Transcribed from user-supplied notices; not independently verified against an official online export. Verify any later revision on the official notice board before relying on it.",
    verifyUrl: "https://erp.gndec.ac.in/notice",
    sessions: TRANSCRIBED_EXAMS.map((event) => ({
      id: event.id,
      category: event.category,
      title: event.title,
      date: event.date,
      start: event.start,
      end: event.end,
      sections: [...(event.sections || [])],
      group: event.group || "",
      sourceLabel: event.sourceLabel || "",
      sourceNote: event.sourceNote || ""
    }))
  },
  eseCentres: {
    notice: {
      title: ESE_CENTRE_NOTICE.title,
      date: ESE_CENTRE_NOTICE.date,
      sourceNumber: ESE_CENTRE_NOTICE.sourceNumber,
      sourceLabel: ESE_CENTRE_NOTICE.sourceLabel,
      verifyUrl: "https://erp.gndec.ac.in/notice",
      scopeNote: "This notice assigns rooms to programmes/branches. It does not give an individual student's exact room or seat. Check the college's latest instructions before the exam."
    },
    allocations: ESE_CENTRE_ALLOCATIONS.map((allocation) => ({
      number: allocation.number,
      name: allocation.name,
      rooms: [...allocation.rooms],
      programmes: [...allocation.programmes],
      aliases: [...allocation.aliases],
      branchCodes: ESE_BRANCH_CODES[allocation.number] || []
    }))
  }
};
writeJson("exam-notices.json", examNotices);

/* ------------------------------------------------------------------ */
/* Meta                                                                */
/* ------------------------------------------------------------------ */
const previousMeta = readJsonIfPresent(path.join(OUT, "meta.json"));
const previousFreshness = previousMeta?.freshness && typeof previousMeta.freshness === "object" ? previousMeta.freshness : {};
const buildErrors = [];
if (officialNoticesError) buildErrors.push(`notices: ${officialNoticesError}`);
if (nlNotices.live === false) buildErrors.push("notices mirror: cached fallback");
if (nlHolidays.live === false) buildErrors.push("holidays mirror: cached fallback");
if (nlDownloads.live === false) buildErrors.push("downloads mirror: cached fallback");
const noticesOk = !officialNoticesError;
const buildComplete = buildErrors.length === 0;
writeJson("meta.json", {
  app: "GNDEC Pulse",
  version: "1.0.0",
  builtAt: nowIso,
  freshness: {
    checkedAt: noticesOk ? nowIso : (previousFreshness.checkedAt || previousFreshness.lastSuccessAt || previousMeta?.builtAt || ""),
    lastSuccessAt: buildComplete ? nowIso : (previousFreshness.lastSuccessAt || previousFreshness.checkedAt || ""),
    lastAttemptAt: nowIso,
    source: "repository-build",
    lastError: buildErrors.join(" | ").slice(0, 400),
    noticesCheckedAt: noticesOk ? (officialErpNotices ? officialNoticesFetchedAt : nowIso) : (previousFreshness.noticesCheckedAt || previousFreshness.checkedAt || ""),
    holidaySourcesCheckedAt: previousFreshness.holidaySourcesCheckedAt || ""
  },
  counts: {
    timetableGroups: timetable.stats.subgroupGroups,
    timetableClasses: timetable.stats.classGroups,
    rooms: roomTimetables.stats.uniqueRooms,
    timetableRooms: timetable.stats.roomGroups,
    roomSources: roomTimetables.stats.sources,
    roomEntries: roomTimetables.stats.entries,
    roomConflicts: roomTimetables.stats.conflicts,
    notices: noticesList.length,
    holidays: holidays.length,
    academicPeriods: ACADEMIC_PERIODS.length,
    datesheetTabs: datesheet.tentative.tabs.length,
    provisionalProgrammes: datesheet.provisional.programmes.length,
    syllabusCourses: syllabus.courses.length,
    firstYearCourses: fyScheme.courses.length,
    faculty: faculty.length,
    departments: departments.length,
    officialPapers: papersIndex.papers.length,
    rosterStudents: students.length,
    rosterSections: sections.length,
    locations: locations.places.length,
    locationRooms: locations.rooms.length,
    downloads: downloads.length,
    collegePrograms: college.programs.btech.length + college.programs.mtech.length + college.programs.other.length,
    mseSessions: examNotices.mse.sessions.length,
    eseCentres: examNotices.eseCentres.allocations.length
  },
  sources: [
    "Official GNDEC FET timetable exports (appsc.gndec.ac.in/time_tables)",
    "Official departmental room timetable exports (APS, CSE, ECE, EE, ME, CE, IT, MCA)",
    "GNDEC ERP notice board (erp.gndec.ac.in)",
    "GNDEC website notices & holiday list (gndec.ac.in)",
    "Official GNDEC Academic Calendar Jul–Dec 2026, AS/81/2745 (gndec.ac.in)",
    "Department of Applied Sciences timetable & syllabus (appsc.gndec.ac.in)",
    "ESE provisional date sheet Dec 2026 (gndec.ac.in COE)",
    "Faculty directory (gndec.ac.in/faculty)",
    "Student roster PDFs (appsc.gndec.ac.in)",
    "Previous-year paper archive (NextLecture public Drive snapshot)",
    "Official GNDEC history, courses, admissions, contact and brochure pages",
    "Transcribed MSE-II sittings and ESE Nov 2026 centre allocation notice (provenance labelled)"
  ]
}, { force: wroteAny });

console.log("Done. Counts:", JSON.stringify({ notices: noticesList.length, holidays: holidays.length, faculty: faculty.length, students: students.length, sections: sections.length, rooms: Object.keys(roomTimetables.rooms).length, timetableRooms: Object.keys(timetable.rooms).length }));
