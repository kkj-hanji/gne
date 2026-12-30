/* Data loading + pure helpers over the precomputed local JSON. */
import { parseLocalDate } from "./ui.js";

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const COLLEGE_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const data = {
  meta: null, timetable: null, notices: null, campus: null, datesheet: null,
  syllabus: null, firstYear: null, faculty: null, officialPapers: null, roster: null,
  locations: null, college: null, examNotices: null, archive: null, roomTimetables: null
};

const jsonCache = new Map();
async function loadJSON(name) {
  if (jsonCache.has(name)) return jsonCache.get(name);
  const res = await fetch(`data/${name}.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Could not load ${name}.json (HTTP ${res.status})`);
  const json = await res.json();
  jsonCache.set(name, json);
  return json;
}

export async function loadCore() {
  const names = ["meta", "timetable", "notices", "campus", "datesheet", "syllabus", "first-year", "faculty", "papers-official", "roster", "locations", "college", "exam-notices"];
  const loaded = await Promise.all([
    ...names.map((n) => loadJSON(n)),
    loadJSON("room-timetables").catch(() => null)
  ]);
  data.meta = loaded[0];
  data.timetable = loaded[1];
  data.notices = loaded[2];
  data.campus = loaded[3];
  data.datesheet = loaded[4];
  data.syllabus = loaded[5];
  data.firstYear = loaded[6];
  data.faculty = loaded[7];
  data.officialPapers = loaded[8];
  data.roster = loaded[9];
  data.locations = loaded[10];
  data.college = loaded[11];
  data.examNotices = loaded[12];
  data.roomTimetables = loaded[13] || null;
  roomIndexSource = null;
  return data;
}

export async function loadArchive() {
  if (data.archive) return data.archive;
  data.archive = await loadJSON("paper-archive");
  return data.archive;
}

/* Honest freshness metadata exported with the bundled or auto-refreshed snapshot. */
export function dataFreshness(meta = data.meta) {
  const f = meta?.freshness && typeof meta.freshness === "object" ? meta.freshness : {};
  const lastError = String(f.lastError || "").trim();
  const checkedAt = f.checkedAt || null;
  const lastSuccessAt = f.lastSuccessAt || checkedAt || meta?.builtAt || null;
  return {
    checkedAt,
    lastSuccessAt,
    lastAttemptAt: f.lastAttemptAt || null,
    source: f.source || "bundled snapshot",
    lastError,
    hasError: Boolean(lastError),
    noticesCheckedAt: f.noticesCheckedAt || null,
    holidaySourcesCheckedAt: f.holidaySourcesCheckedAt || null
  };
}

/* ---------- time ---------- */
export function pad2(n) { return String(n).padStart(2, "0"); }

export function dateISO(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const CLOCK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CLOCK_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/* Deterministic India Standard Time parts for the top-bar clock (IST has no DST). */
export function indiaClockParts(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const d = new Date((Number.isFinite(ms) ? ms : Date.now()) + INDIA_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  const h24 = d.getUTCHours();
  const minute = pad2(d.getUTCMinutes());
  const second = pad2(d.getUTCSeconds());
  const h12 = h24 % 12 || 12;
  const period = h24 >= 12 ? "PM" : "AM";
  const weekday = CLOCK_DAYS[d.getUTCDay()];
  const monthName = CLOCK_MONTHS[month];
  const isoDate = `${year}-${pad2(month + 1)}-${pad2(day)}`;
  return {
    weekday,
    day: String(day),
    month: monthName,
    year: String(year),
    hour: String(h12),
    minute,
    second,
    hm: `${h12}:${minute}`,
    seconds: `:${second}`,
    period,
    date: `${weekday}, ${day} ${monthName} ${year}`,
    fullTime: `${h12}:${minute}:${second} ${period} IST`,
    isoDate,
    iso: `${isoDate}T${pad2(h24)}:${minute}:${second}+05:30`
  };
}

export function minutesToTime(m) {
  if (m == null || Number.isNaN(Number(m))) return "";
  const n = ((Number(m) % 1440) + 1440) % 1440;
  const h24 = Math.floor(n / 60), mm = n % 60;
  const ap = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${pad2(mm)} ${ap}`;
}

export function formatRange(start, end) {
  if (start == null) return "";
  if (end == null) return minutesToTime(start);
  const a = minutesToTime(start), b = minutesToTime(end);
  const [at, aap] = a.split(" "), [bt, bap] = b.split(" ");
  return aap === bap ? `${at} – ${bt} ${bap}` : `${a} – ${b}`;
}

export function nowInfo(d = new Date()) {
  return {
    date: d,
    iso: dateISO(d),
    dayName: DAY_NAMES[d.getDay()],
    minutes: d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60,
    isTeachingDay: d.getDay() >= 1 && d.getDay() <= 6
  };
}

export function dayIndex(name) { return COLLEGE_DAYS.indexOf(name); }

export function getWeekDays(offset = 0) {
  const now = new Date();
  const dow = now.getDay(); // 0 Sun
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((dow + 6) % 7) + offset * 7);
  const todayIso = dateISO(now);
  return COLLEGE_DAYS.map((name, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = dateISO(d);
    return { name, date: d, iso, isToday: iso === todayIso };
  });
}

export function formatCountdown(mins) {
  const m = Math.max(0, Math.round(mins));
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

export function daysUntil(iso, from = new Date()) {
  const d = parseLocalDate(iso);
  if (!d) return null;
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((d - a) / 86400000);
}

export function dateLabel(iso, opts = { weekday: "short", day: "numeric", month: "short" }) {
  const d = parseLocalDate(iso);
  if (!d) return "";
  return d.toLocaleDateString("en-IN", opts);
}

/* ---------- timetable ---------- */
export const MENTORING_SUBJECT = "MENTORING CLASS & PROFESSIONAL DEVELOPMENT";

function cleanText(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}

function splitCohorts(value) {
  return String(value || "").split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
}

export function isMentoringSubject(subject) {
  return cleanText(subject).toUpperCase() === MENTORING_SUBJECT;
}

function fieldMissing(value, label) {
  const text = cleanText(value);
  return !text || new RegExp(`^${label}\\s+not\\s+listed$`, "i").test(text);
}

/* Fill missing mentor/venue on a mentoring-class row only; printed details are never replaced. */
export function applyMentoringOverride(entry, profile) {
  if (!entry || !isMentoringSubject(entry.subject)) return entry;
  const mentor = cleanText(profile?.mentor);
  const venue = cleanText(profile?.mentorVenue || profile?.venue);
  const teacher = fieldMissing(entry.teacher, "teacher") && mentor ? mentor : entry.teacher;
  const room = fieldMissing(entry.room, "room") && venue ? venue : entry.room;
  if (teacher === entry.teacher && room === entry.room) return entry;
  return { ...entry, teacher, room, mentoringOverlay: true };
}

export function applyMentoringOverrides(entries, profile) {
  return (Array.isArray(entries) ? entries : []).map((entry) => applyMentoringOverride(entry, profile));
}

export function entryKey(entry) {
  return `${entry.day}|${entry.start}|${entry.end}|${entry.subject}`;
}

/* Mirror next/legacy classesFor: keep rows for the whole group or for the selected subgroup cohort. */
export function classesForGroup(entries, group, day = "", subgroup = "") {
  const g = cleanText(group).toUpperCase();
  const sub = cleanText(subgroup).toUpperCase();
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && (!day || entry.day === day))
    .filter((entry) => {
      if (!sub) return true;
      const cohorts = splitCohorts(entry.cohorts).map((x) => x.toUpperCase());
      return !cohorts.length || cohorts.includes(g) || cohorts.includes(sub);
    })
    .slice()
    .sort((a, b) => a.start - b.start);
}

export function parentClassGroupForSubgroup(subgroup) {
  const name = cleanText(subgroup);
  if (!name || !data.timetable?.classGroups?.[name]) {
    const parent = name.replace(/\d+$/, "");
    if (parent && parent !== name && data.timetable?.classGroups?.[parent]) return parent;
  }
  return null;
}

/* Append official academic-group rows to base classes; only appended rows get the mentor override. */
export function classesWithOverlay(base, overlay, day, profile) {
  const entries = Array.isArray(base) ? base : [];
  const existing = new Set(entries.map(entryKey));
  const extra = [];
  for (const entry of Array.isArray(overlay) ? overlay : []) {
    if (!entry || (day && entry.day !== day)) continue;
    const key = entryKey(entry);
    if (existing.has(key)) continue;
    existing.add(key);
    extra.push(applyMentoringOverride(entry, profile));
  }
  return [...entries, ...extra].sort((a, b) => a.start - b.start);
}

export function profileSelectionGroup(profile) {
  if (!profile) return "";
  return profile.group || profile.subsection || profile.section || "";
}

export function profileAppliesToGroup(profile, group) {
  const g = cleanText(group).toUpperCase();
  if (!profile || !g) return false;
  const candidates = [profile.group, profile.subsection, profile.academicGroup].map((x) => cleanText(x).toUpperCase()).filter(Boolean);
  if (candidates.includes(g)) return true;
  return !profile.group && !profile.subsection && cleanText(profile.section).toUpperCase() === g;
}

/* Effective profile timetable: official section class group filtered by subsection,
   plus the student's official academic/mentoring group rows. */
export function effectiveSchedule(profile) {
  if (!profile) return { group: "", kind: null, entries: [] };
  const section = cleanText(profile.section).toUpperCase();
  const subsection = cleanText(profile.subsection || profile.subgroup).toUpperCase();
  const academicGroup = cleanText(profile.academicGroup || (data.timetable?.subGroups?.[cleanText(profile.group)] ? profile.group : "")).toUpperCase();
  if (section && data.timetable?.classGroups?.[section]) {
    const base = classesForGroup(data.timetable.classGroups[section].entries, section, "", subsection);
    const overlaySource = academicGroup && data.timetable?.subGroups?.[academicGroup] ? data.timetable.subGroups[academicGroup].entries : [];
    const existing = new Set(base.map(entryKey));
    const extra = [];
    for (const entry of overlaySource) {
      const key = entryKey(entry);
      if (existing.has(key)) continue;
      existing.add(key);
      extra.push(applyMentoringOverride({ ...entry, group: academicGroup }, profile));
    }
    return {
      group: profile.group || subsection || section || "",
      kind: "profile",
      baseGroup: section,
      subgroup: subsection,
      academicGroup,
      baseCount: base.length,
      overlayCount: extra.length,
      entries: [...base, ...extra].sort((a, b) => a.start - b.start)
    };
  }
  return { ...getGroupSchedule(profile.group || subsection || section), kind: "profile-fallback" };
}

export function getGroupSchedule(group) {
  if (!group || !data.timetable) return { group: group || "", kind: null, entries: [] };
  if (data.timetable.subGroups[group]) {
    const parent = parentClassGroupForSubgroup(group);
    if (parent) {
      return {
        group, kind: "subgroup", baseGroup: parent,
        entries: classesForGroup(data.timetable.classGroups[parent].entries, parent, "", group)
      };
    }
    return { group, kind: "subgroup", entries: data.timetable.subGroups[group].entries };
  }
  if (data.timetable.classGroups[group]) return { group, kind: "class", entries: data.timetable.classGroups[group].entries };
  return { group, kind: null, entries: [] };
}

/* Resolve a view/query group against the active profile when it matches their selection. */
export function scheduleForGroup(group, profile) {
  if (profile && profileAppliesToGroup(profile, group)) {
    const merged = effectiveSchedule(profile);
    if (merged.kind === "profile") return merged;
  }
  return getGroupSchedule(group);
}

export function allGroups() {
  if (!data.timetable) return { subs: [], classes: [] };
  const subs = Object.keys(data.timetable.subGroups).map((g) => {
    const parent = parentClassGroupForSubgroup(g);
    const count = parent
      ? classesForGroup(data.timetable.classGroups[parent].entries, parent, "", g).length
      : data.timetable.subGroups[g].entries.length;
    return { group: g, kind: "subgroup", count };
  });
  const classes = Object.keys(data.timetable.classGroups).map((g) => ({ group: g, kind: "class", count: data.timetable.classGroups[g].entries.length }));
  return { subs, classes };
}

export function classTypeLabel(type) {
  const t = String(type || "").toUpperCase();
  if (t === "L") return "Lecture";
  if (t === "T") return "Tutorial";
  if (t === "P") return "Practical";
  if (t === "L+T" || t === "LT") return "Lecture + Tutorial";
  if (t === "L+P" || t === "LP") return "Lecture + Practical";
  return t || "Class";
}

export function classTypeShort(type) {
  const t = String(type || "").toUpperCase();
  if (t === "L") return "L";
  if (t === "T") return "T";
  if (t === "P") return "P";
  return t || "";
}

export function classState(entry, info) {
  if (entry.day !== info.dayName) return "upcoming";
  if (info.minutes >= entry.end) return "done";
  if (info.minutes >= entry.start) return "now";
  return "upcoming";
}

export function classesOn(entries, dayName) {
  return entries.filter((e) => e.day === dayName).sort((a, b) => a.start - b.start);
}

export function findClassNowOrNext(entries, now = new Date()) {
  const info = nowInfo(now);
  const result = { ongoing: null, next: null, nextToday: null, nextEntry: null, nextDate: null };
  if (info.isTeachingDay) {
    const today = classesOn(entries, info.dayName);
    result.ongoing = today.find((e) => e.start <= info.minutes && info.minutes < e.end) || null;
    result.nextToday = today.find((e) => e.start > info.minutes) || null;
    if (result.nextToday) {
      result.next = { entry: result.nextToday, date: new Date(now), dayName: info.dayName, offsetDays: 0 };
      result.nextEntry = result.nextToday;
      result.nextDate = new Date(now);
      return result;
    }
  }
  for (let i = 1; i <= 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dn = DAY_NAMES[d.getDay()];
    if (!COLLEGE_DAYS.includes(dn)) continue;
    const list = classesOn(entries, dn);
    if (list.length) {
      result.next = { entry: list[0], date: d, dayName: dn, offsetDays: i };
      result.nextEntry = list[0];
      result.nextDate = d;
      break;
    }
  }
  return result;
}

/* ---------- rooms (aggregated official departmental room timetables) ---------- */
let roomIndexSource = null;
let roomIndexMap = new Map();
function roomKey(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}
function buildRoomIndex() {
  if (roomIndexSource === data.roomTimetables && roomIndexMap.size) return roomIndexMap;
  roomIndexSource = data.roomTimetables;
  roomIndexMap = new Map();
  const rooms = Object.entries(data.roomTimetables?.rooms || []);
  // Collect each room's distinct alias keys (aliases and rawNames overlap).
  const labelsByRoom = new Map();
  for (const [name, room] of rooms) {
    const keys = new Set();
    for (const alias of [...(room.aliases || []), ...(room.rawNames || [])]) {
      const key = roomKey(alias);
      if (key) keys.add(key);
    }
    labelsByRoom.set(name, keys);
  }
  const keyRooms = new Map();
  for (const [name, keys] of labelsByRoom) {
    const nameKey = roomKey(name);
    roomIndexMap.set(nameKey, name);
    for (const key of keys) {
      if (key === nameKey) continue;
      const set = keyRooms.get(key) || new Set();
      set.add(name);
      keyRooms.set(key, set);
    }
  }
  // Only unambiguous aliases resolve to one room. Generic labels shared by
  // multiple departments (e.g. "CAD LAB", "CG LAB", "SOM LAB") stay scoped
  // to their own rooms and never silently point at the first match.
  for (const [key, set] of keyRooms) {
    if (set.size === 1 && !roomIndexMap.has(key)) roomIndexMap.set(key, [...set][0]);
  }
  return roomIndexMap;
}

export function roomTimetableMeta() {
  const rt = data.roomTimetables;
  if (!rt) return null;
  return { generatedAt: rt.generatedAt || "", stats: rt.stats || {}, note: rt.note || "", daySlots: Array.isArray(rt.daySlots) ? rt.daySlots : [] };
}

export function roomSources() {
  return Array.isArray(data.roomTimetables?.sources) ? data.roomTimetables.sources : [];
}

export function roomSource(sourceId) {
  return roomSources().find((s) => s.id === sourceId) || null;
}

export function roomDaySlots() {
  const slots = data.roomTimetables?.daySlots;
  if (Array.isArray(slots) && slots.length) return slots;
  return [510, 570, 630, 690, 750, 810, 870, 930, 990].map((start) => ({ start, end: start + 60 }));
}

export function roomList() {
  const agg = data.roomTimetables?.rooms;
  if (agg && Object.keys(agg).length) return Object.keys(agg).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return Object.keys(data.timetable?.rooms || {}).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Canonical room name for an exact room label or official alias (null if unknown). */
export function resolveRoomName(roomName) {
  const name = String(roomName || "").trim();
  if (!name) return null;
  if (data.roomTimetables?.rooms?.[name]) return name;
  const key = roomKey(name);
  const idx = buildRoomIndex();
  if (idx.has(key)) return idx.get(key);
  if (data.timetable?.rooms?.[name]) return name;
  for (const legacy of Object.keys(data.timetable?.rooms || {})) {
    if (roomKey(legacy) === key) return legacy;
  }
  return null;
}

/** Canonical room record: name, raw aliases, per-source raw labels, sources, entries and conflicts. */
export function roomInfo(roomName) {
  const resolved = resolveRoomName(roomName);
  if (!resolved) return null;
  const agg = data.roomTimetables?.rooms?.[resolved];
  if (agg) return agg;
  const legacy = data.timetable?.rooms?.[resolved];
  if (!legacy) return null;
  return {
    name: resolved,
    aliases: [],
    rawNames: [resolved],
    rawBySource: {},
    sourceIds: [],
    entries: (legacy.entries || []).map((e) => ({ ...e, room: resolved })),
    conflictIds: []
  };
}

export function roomAliases(roomName) {
  const room = roomInfo(roomName);
  if (!room) return [];
  return [...new Set([...(room.aliases || []), ...(room.rawNames || [])].filter((x) => x && x !== room.name))];
}

export function roomConflicts() {
  return Array.isArray(data.roomTimetables?.conflicts) ? data.roomTimetables.conflicts : [];
}

export function roomEntrySources(entry) {
  return [...new Set([entry?.sourceId, ...(entry?.alsoFrom || [])].filter(Boolean))];
}

export function roomStateAt(roomName, day, minutes) {
  const info = roomInfo(roomName);
  const entries = info?.entries || [];
  const today = day ? classesOn(entries, day) : [];
  const busy = today.find((e) => e.start <= minutes && minutes < e.end) || null;
  const nextToday = today.find((e) => e.start > minutes) || null;
  return {
    room: info?.name || roomName,
    roomInfo: info,
    busy, nextToday, today, entries,
    aliases: info?.aliases || [],
    sourceIds: info?.sourceIds || [],
    conflicts: info?.conflictIds || []
  };
}

export function roomStatus(roomName, now = new Date()) {
  const info = nowInfo(now);
  const state = roomStateAt(roomName, info.dayName, info.minutes);
  return { ...state, isTeachingDay: info.isTeachingDay };
}

/* ---------- academic calendar ---------- */
export function academicCalendar() {
  return data.campus?.academicCalendar || null;
}
export function academicPeriods() {
  return academicCalendar()?.periods || [];
}
/* Even Semester 2026–27 department calendar for B. Tech Semester 2 only
   (Applied Sciences, Ref APS/05/2494, dated 10 Dec 2026). Kept separate from
   the central Jul–Dec 2026 periods — never present it as a calendar for
   other semesters/programmes. */
export function evenSemesterCalendar() {
  return data.campus?.academicCalendar?.evenSemester2027 || null;
}
/* Deterministic profile→period selection for home rhythm & planning (same rules as Compass Brain). */
export function academicPeriodForProfile(profile, now = new Date()) {
  const calendar = academicCalendar();
  const periods = academicPeriods();
  if (!calendar || !periods.length) return null;
  let kind = "";
  if (profile) {
    const sem = Number(profile.semester) || 0;
    const year = String(profile.year || "").toLowerCase();
    const branch = String(profile.branch || "").toUpperCase();
    if (["BVOC", "BCOM"].includes(branch)) kind = "leet";
    else if (year.includes("first") || sem === 1 || sem === 2) kind = "first";
    else if (/second|third|fourth/.test(year) || sem >= 3) kind = "continuing";
  }
  const period = kind ? periods.find((p) => p.kind === kind) || null : null;
  const nowIso = dateISO(now);
  const stageOf = (p) => {
    if (!p) return null;
    if (nowIso < p.start) return { id: "before", label: "Semester starts soon" };
    if (p.prepStart && p.prepEnd && nowIso >= p.prepStart && nowIso <= p.prepEnd) return { id: "prep", label: "Preparatory leave window" };
    if (p.examsStart && nowIso >= p.examsStart) return { id: "exams", label: "Examinations from published date" };
    return { id: "classes", label: "Semester in progress" };
  };
  return {
    calendar,
    periods,
    period,
    kind: period ? period.kind : null,
    stage: period ? stageOf(period) : null,
    source: calendar.source || null,
    checked: calendar.source?.checked || ""
  };
}

/* ---------- holidays ---------- */
export function upcomingHolidays(from = new Date()) {
  const today = dateISO(from);
  return (data.campus?.holidays || []).filter((h) => h.date >= today);
}

export function holidayOn(iso) {
  return (data.campus?.holidays || []).find((h) => h.date === iso) || null;
}

export function nextHoliday(from = new Date()) {
  const today = dateISO(from);
  return (data.campus?.holidays || []).find((h) => h.date >= today) || null;
}

/* ---------- exams ---------- */
const BRANCH_TO_PROG = { CE: "CE", CS: "CSE", CSE: "CSE", EC: "ECE", ECE: "ECE", EE: "EE", IT: "IT", ME: "ME", RAI: "RAI", MBA: "MBA", MCA: "MCA", BBA: "BBA", BCA: "BCA", BCOM: "BCOM", BVOC: "BVOC" };
const BRANCH_TO_TAB = { CE: "ce", CS: "cse", CSE: "cse", EC: "ece", ECE: "ece", EE: "ee", IT: "it", ME: "me", RAI: "rai", BBA: "bba", MBA: "mba", BCA: "bca", MCA: "mca", BVOC: "b-voc", BCOM: "b-com" };
const BTECH_BRANCHES = new Set(["CE", "CS", "CSE", "EC", "ECE", "EE", "IT", "ME", "RAI"]);

function schemeYearOf(value) {
  const match = String(value || "").match(/20\d{2}/);
  return match ? Number(match[0]) : 0;
}

/* The official provisional sheet lists multiple schemes per semester (for example
   2018 Onwards re-attempts alongside the current 2024 Onwards first-year scheme).
   Keep only the newest published scheme for each semester, matching Next's
   deterministic latest-scheme rule; entries without a scheme stay untouched. */
export function latestSchemeEntries(entries) {
  const newestBySemester = new Map();
  for (const entry of entries || []) {
    const semester = Number(entry?.semester);
    const year = schemeYearOf(entry?.scheme);
    if (!semester || !year) continue;
    newestBySemester.set(semester, Math.max(newestBySemester.get(semester) || 0, year));
  }
  return (entries || []).filter((entry) => {
    const semester = Number(entry?.semester);
    const newest = newestBySemester.get(semester) || 0;
    const year = schemeYearOf(entry?.scheme);
    return !newest || !year || year === newest;
  });
}

export function isFirstYear(profile) {
  if (!profile) return true;
  const branch = String(profile.branch || "").toUpperCase();
  if (!BTECH_BRANCHES.has(branch)) return false;
  return profile.year === "first" || Number(profile.semester) <= 2;
}

export function examsForProfile(profile) {
  if (!data.datesheet || !profile) return { provisional: [], tentative: [], programme: null, tab: null };
  const first = isFirstYear(profile);
  const branch = String(profile.branch || "").toUpperCase();
  const sem = Number(profile.semester) || 1;
  const progCode = BRANCH_TO_PROG[branch] || branch;
  const programme = data.datesheet.provisional.programmes.find((p) => p.code === progCode && p.studyMode === "Full Time") || null;
  const provisional = programme
    ? latestSchemeEntries(programme.entries.filter((e) => Number(e.semester) === sem))
    : [];
  const tabId = first ? "applied-sciences" : (BRANCH_TO_TAB[branch] || "");
  const tab = tabId ? (data.datesheet.tentative.tabs.find((t) => t.id === tabId) || null) : null;
  const tentative = tab ? tab.entries.filter((e) => Number(e.semester) === sem) : [];
  const sortByDate = (a, b) => String(a.date).localeCompare(String(b.date));
  return { provisional: provisional.sort(sortByDate), tentative: tentative.sort(sortByDate), programme, tab };
}

export function allProgrammes() {
  return data.datesheet?.provisional?.programmes || [];
}

const MAX_SEMESTER_BY_BRANCH = Object.freeze({
  CE: 8, CS: 8, CSE: 8, EC: 8, ECE: 8, EE: 8, IT: 8, ME: 8, RAI: 8,
  BCA: 6, BBA: 6, BCOM: 6, BVOC: 6,
  MBA: 4, MCA: 4,
  ARCH: 10
});

/* Lifecycle for the profile's own provisional date-sheet entries.
   Only the official provisional sheet is used; past sittings are never reused as upcoming. */
export function examStatusForProfile(profile, now = new Date()) {
  if (!data.datesheet || !profile) return null;
  const ex = examsForProfile(profile);
  const all = ex.provisional.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const todayIso = dateISO(now);
  const upcoming = all.filter((e) => e.date >= todayIso);
  const past = all.filter((e) => e.date < todayIso);
  const firstExam = all[0] || null;
  const lastExam = all[all.length - 1] || null;
  const status = !all.length ? "unknown" : upcoming.length ? (past.length ? "ongoing" : "upcoming") : "over";
  return { ...ex, provisional: all, status, todayIso, upcoming, past, firstExam, lastExam };
}

function nextTermNoticesForBranch(branch = "") {
  const upperBranch = String(branch || "").toUpperCase();
  const seen = new Set();
  return (data.notices?.notices || [])
    .filter((n) => /\bjan(?:uary)?\b|\bjan\./i.test(n.title || "")
      && /\bjun(?:e)?\b|\bjun\./i.test(n.title || "")
      && /2027/.test(n.title || ""))
    .filter((n) => {
      const title = String(n.title || "");
      if (upperBranch !== "ARCH" && /\bb\.?\s*arch(?:itecture)?\b/i.test(title)) return false;
      if (/all branches and b\.?\s*arch/i.test(title)) return false;
      const key = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const score = (n) => /elective|syllabus|session|result|backlog/i.test(n.title || "") ? 2 : /fee/i.test(n.title || "") ? 1 : 0;
      return score(b) - score(a) || String(b.date || "").localeCompare(String(a.date || ""));
    })
    .slice(0, 3);
}

/* Verified next steps after a profile's listed exams are over.
   Never invents result dates, result access, or next-semester start dates. */
export function examNextSteps(profile, now = new Date()) {
  const status = examStatusForProfile(profile, now);
  if (!status || status.status !== "over") return null;
  const notices = data.notices?.notices || [];
  const resultNotices = notices
    .filter((n) => /\b(?:result|results|marksheet|marksheets|grade sheet|grade card|dmc|valuation|revaluation|re-check|recheck|backlog)\b/i.test(n.title || ""))
    .slice(0, 2);
  const branch = String(profile.branch || "").toUpperCase();
  const semester = Number(profile.semester) || 0;
  const maxSemester = MAX_SEMESTER_BY_BRANCH[branch] || 0;
  const finalSemester = Boolean(semester && maxSemester && semester >= maxSemester);
  const nextSemester = semester && !finalSemester ? semester + 1 : null;
  const campusCollege = data.campus?.college || {};
  const collegeSources = data.college?.sources || {};
  const academicPortal = collegeSources.academicPortal?.url || campusCollege.academicsPortal || "https://academics.gndec.ac.in/";
  const examPortal = campusCollege.examPortal || "https://exam.gndec.ac.in/";
  const erp = campusCollege.erp || "https://erp.gndec.ac.in/";
  const guidance = data.college?.guidance?.results || {};
  const evSem = evenSemesterCalendar();
  const sem2Dept = Boolean(evSem && nextSemester === 2 && BTECH_BRANCHES.has(branch));
  const startNote = sem2Dept
    ? `B.Tech Semester 2 classes begin ${dateLabel(evSem.start, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} under the Even Semester 2026–27 department calendar (Applied Sciences, Ref ${evSem.reference}, dated 10 Dec 2026, signed HoD App. Scs.) — subject to change in view of the Punjab Legislative Assembly Elections 2027; verify on official notices.`
    : "The Jan–Jun 2027 start date is not published in the bundled Jul–Dec 2026 academic calendar.";
  return {
    status,
    lastExam: status.lastExam,
    firstExam: status.firstExam,
    results: {
      summary: guidance.summary || "Compass cannot access or guess a personal result, marksheet or grade card.",
      action: guidance.action || "Open the official academic portal for student academic records.",
      notices: resultNotices,
      dateKnown: resultNotices.length > 0,
      portals: [
        { label: "Official exam portal", url: examPortal },
        { label: "Academic portal", url: academicPortal },
        { label: "ERP notice board", url: erp }
      ]
    },
    nextTerm: {
      termLabel: "Jan–Jun 2027",
      label: nextSemester ? `Semester ${nextSemester} · Jan–Jun 2027` : finalSemester ? "Final semester · Jan–Jun 2027" : "Jan–Jun 2027",
      semester: nextSemester,
      finalSemester,
      startNote,
      evenSemester2027: sem2Dept ? evSem : null,
      notices: nextTermNoticesForBranch(branch)
    },
    calendar: {
      title: data.campus?.academicCalendar?.source?.title || "Official GNDEC Academic Calendar Jul–Dec 2026",
      url: data.campus?.academicCalendar?.source?.url || "https://gndec.ac.in/sites/default/files/acjul-dec26.pdf"
    }
  };
}

/* Deterministic post-exam / semester-break context for the active profile.
   Once every listed provisional sitting is in the past, the published weekly
   timetable is no longer shown as a live class day. When a verified next-term
   start date exists (currently the B.Tech Semester 2 department calendar), the
   break lasts until that date; otherwise the date stays explicitly unpublished. */
export function postExamBreak(profile, now = new Date()) {
  if (!profile) return null;
  const examState = examStatusForProfile(profile, now);
  if (!examState || examState.status !== "over") return null;
  const next = examNextSteps(profile, now);
  const evSem = next?.nextTerm?.evenSemester2027 || null;
  const startIso = evSem?.start || "";
  const todayIso = dateISO(now);
  const daysToStart = startIso ? daysUntil(startIso, now) : null;
  const mode = !startIso ? "post-exam" : todayIso < startIso ? "between" : "new-term";
  return {
    active: true,
    mode,
    startIso,
    startKnown: Boolean(startIso),
    daysToStart,
    startLong: startIso ? dateLabel(startIso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "",
    startShort: startIso ? dateLabel(startIso, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "",
    startDayMonth: startIso ? dateLabel(startIso, { day: "numeric", month: "short" }) : "",
    evSem,
    next,
    examState
  };
}

/* Guest reading mode for the shared Jul–Dec 2026 snapshot. Guests have no
   profile, so this never claims their exams are over; it starts once regular
   classes have stopped for the published end-semester exams and uses the
   verified B.Tech Semester 2 start date for the shared timetable snapshot. */
export function guestBreakState(now = new Date()) {
  const evSem = evenSemesterCalendar();
  const startIso = evSem?.start || "";
  if (!startIso) return null;
  const daysToStart = daysUntil(startIso, now);
  if (daysToStart == null || daysToStart > 45) return null;
  const todayIso = dateISO(now);
  const examStarts = (data.campus?.academicCalendar?.periods || [])
    .map((p) => p.examsStart).filter(Boolean).sort();
  const noClassFrom = examStarts[examStarts.length - 1] || "";
  if (!noClassFrom || todayIso < noClassFrom) return null;
  return {
    active: true,
    mode: todayIso < startIso ? "between" : "new-term",
    guest: true,
    startIso,
    startKnown: true,
    daysToStart,
    startLong: dateLabel(startIso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    startShort: dateLabel(startIso, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    startDayMonth: dateLabel(startIso, { day: "numeric", month: "short" }),
    evSem,
    next: null,
    examState: null
  };
}

/* ---------- curated college knowledge ---------- */
export function collegeData() {
  return data.college || null;
}

/* ---------- transcribed MSE-II sittings & ESE centre allocations ---------- */
export function canonicalExamSection(value) {
  let code = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^D[1-4]/, "");
  code = code.replace(/^ECE/, "EC").replace(/^CSE/, "CS");
  code = code.replace(/\d+$/, "");
  if (code.length > 3 && code.endsWith("M")) code = code.slice(0, -1);
  return code;
}

export function mseSessions() {
  return data.examNotices?.mse?.sessions || [];
}

export function mseSectionList() {
  const set = new Set();
  for (const session of mseSessions()) for (const section of session.sections || []) set.add(section);
  return [...set].sort();
}

export function mseSessionsForSection(section) {
  const wanted = canonicalExamSection(section);
  if (!wanted) return [];
  return mseSessions().filter((session) => (session.sections || []).includes(wanted))
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.start ?? 0) - (b.start ?? 0) || String(a.title).localeCompare(String(b.title)));
}

export function mseExamsForProfile(profile) {
  const known = new Set(mseSectionList());
  const raw = [profile?.subsection, profile?.section, profile?.group, profile?.academicGroup].filter(Boolean);
  const matches = [];
  for (const value of raw) {
    const section = canonicalExamSection(value);
    if (known.has(section) && !matches.includes(section)) matches.push(section);
  }
  if (matches.length !== 1) return { section: "", matches, sessions: [] };
  const section = matches[0];
  return { section, matches, sessions: mseSessionsForSection(section) };
}

export function eseCentreData() {
  return data.examNotices?.eseCentres || null;
}

export function eseCentreAllocations() {
  return eseCentreData()?.allocations || [];
}

export function eseCentreNotice() {
  return eseCentreData()?.notice || null;
}

function centreNormWords(value) {
  return String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function centreHasPhrase(haystack, needle) {
  if (!needle) return false;
  return (` ${haystack} `).includes(` ${needle} `);
}

function centreCodeInText(raw, code) {
  const escaped = String(code).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`(?:^|[^A-Za-z0-9])${escaped}(?:[^A-Za-z0-9]|$)`).test(raw)) return true;
  if (String(code).length <= 2) {
    return new RegExp(`\\b(?:branch|for|of)\\s+${escaped}\\b`, "i").test(raw);
  }
  return false;
}

export function findEseCentreInText(text) {
  const raw = String(text || "");
  const hay = centreNormWords(raw);
  if (!hay) return { allocation: null, matches: [] };
  const allocations = eseCentreAllocations();
  const scored = [];
  for (const allocation of allocations) {
    const codes = (allocation.branchCodes || []).map((c) => centreNormWords(c));
    const aliases = (allocation.aliases || []).map((a) => centreNormWords(a)).filter((a) => a.length >= 3);
    let best = 0;
    for (const c of codes) {
      if (centreHasPhrase(hay, c) && centreCodeInText(raw, c.toUpperCase())) best = Math.max(best, c.split(" ").length);
    }
    for (const a of aliases) {
      if (centreHasPhrase(hay, a)) best = Math.max(best, a.split(" ").length);
    }
    if (best > 0) scored.push({ allocation, weight: best });
  }
  if (!scored.length) return { allocation: null, matches: [] };
  const top = Math.max(...scored.map((s) => s.weight));
  const winners = scored.filter((s) => s.weight === top).map((s) => s.allocation);
  return { allocation: winners.length === 1 ? winners[0] : null, matches: winners.map((a) => a.number) };
}

export function eseCentreForProfile(profile) {
  if (!profile) return { allocation: null, matches: [] };
  const allocations = eseCentreAllocations();
  const branch = String(profile.branch || "").trim().toUpperCase();
  if (branch) {
    const found = allocations.filter((a) => (a.branchCodes || []).some((c) => String(c).toUpperCase() === branch));
    if (found.length === 1) return { allocation: found[0], matches: [found[0].number] };
    if (found.length > 1) return { allocation: null, matches: found.map((a) => a.number) };
  }
  const text = [profile.branch, profile.section, profile.subsection, profile.group].filter(Boolean).join(" ");
  return findEseCentreInText(text);
}

const CENTRE_ASK_GENERIC = new Set([
  "my", "me", "the", "a", "an", "exam", "exams", "ese", "mse", "nov", "november", "2026",
  "centre", "center", "allocation", "allotted", "allotment", "branch", "branches", "programme",
  "program", "programmes", "programs", "section", "semester", "sem", "room", "rooms", "seat",
  "seats", "date", "dates", "sheet", "paper", "papers", "theory", "which", "what", "where", "is",
  "of", "for", "in", "current", "saved", "profile", "please", "tell", "find", "get", "class",
  "student", "students", "roll", "no", "number", "code", "and", "all", "this", "that", "it"
]);

/** True when a question names a specific programme/branch target for a centre even if no allocation matches. */
export function hasExplicitCentreTarget(question) {
  const raw = String(question || "").toLowerCase().replace(/[^a-z0-9.&]+/g, " ").trim();
  if (!raw) return false;
  const re = /\b(?:for|of)\s+([a-z][a-z0-9.&]*(?:\s+[a-z0-9][a-z0-9.&]*){0,4})/g;
  let m;
  while ((m = re.exec(raw))) {
    const words = m[1].split(/\s+/).filter((w) => !CENTRE_ASK_GENERIC.has(w) && !/^\d+$/.test(w));
    if (words.length) return true;
  }
  return false;
}

export function resolveEseCentre(question, profile) {
  const explicit = findEseCentreInText(question);
  if (explicit.allocation) return { allocation: explicit.allocation, matches: explicit.matches, source: "explicit", ambiguous: false };
  if (explicit.matches.length > 1) return { allocation: null, matches: explicit.matches, source: "explicit", ambiguous: true };
  // An explicit but unrecognised branch/programme ("exam centre for Astrology") must not silently
  // fall back to the saved profile's centre.
  if (hasExplicitCentreTarget(question)) return { allocation: null, matches: [], source: "explicit", ambiguous: false };
  const active = eseCentreForProfile(profile);
  if (active.allocation) return { allocation: active.allocation, matches: active.matches, source: "profile", ambiguous: false };
  return { allocation: null, matches: active.matches, source: "", ambiguous: active.matches.length > 1 };
}

/* ---------- roster ---------- */
export function urnForStudent(student) {
  if (!student) return "";
  const map = data.roster?.urnMap || {};
  return map[student.crn] || map[String(student.reg)] || "";
}

export function findRosterByQuery(query, limit = 12) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const students = data.roster?.students || [];
  const out = [];
  for (const s of students) {
    const urn = urnForStudent(s);
    const hay = `${s.name} ${s.crn} ${s.reg} ${urn} ${s.branch} ${s.section} ${s.sub} ${s.group} ${s.academicGroup || ""} ${s.mentor} ${s.venue}`.toLowerCase();
    if (tokens.every((t) => hay.includes(t))) {
      out.push({ ...s, urn });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function sectionInfo(key) {
  return (data.roster?.sections || []).find((s) => s.key === key) || null;
}

/* ---------- curriculum helpers ---------- */
export function firstYearCoursesFor(semester, group) {
  const groups = data.firstYear?.semesters?.[String(semester)] || {};
  const groupName = group && groups[group] ? group : Object.keys(groups)[0];
  const codes = groupName ? groups[groupName].courses : [];
  const courses = codes.map((code) => data.firstYear.courses.find((c) => c.code === code)).filter(Boolean);
  return { groupName, groups, courses, summary: groupName ? groups[groupName] : null };
}

export function courseByCode(code) {
  const c = String(code || "").toUpperCase();
  return (data.firstYear?.courses || []).find((x) => String(x.code).toUpperCase() === c) || null;
}

export function allSyllabusCourses() {
  return data.syllabus?.courses || [];
}

export function searchCourses(query, department = "") {
  const q = String(query || "").trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return allSyllabusCourses().filter((c) => {
    if (department && c.department !== department) return false;
    if (!tokens.length) return true;
    const hay = `${c.code} ${c.title} ${c.program} ${c.department} ${c.units.map((u) => `${u.title || ""} ${u.details || ""}`).join(" ")}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

/* ---------- faculty ---------- */
export function facultyDepartments() {
  return [...new Set((data.faculty?.records || []).map((f) => f.department))].sort();
}

/* ---------- notices ---------- */
export function searchNotices(query = "", source = "") {
  const q = String(query || "").trim().toLowerCase();
  return (data.notices?.notices || []).filter((n) => {
    if (source && !n.source.includes(source)) return false;
    if (!q) return true;
    return `${n.title} ${n.source} ${n.author} ${n.date}`.toLowerCase().includes(q);
  });
}

/* ---------- teachers & mentors (verified official data only) ---------- */
export const BELL_PERIODS = Object.freeze([
  { start: 510, end: 570 }, { start: 570, end: 630 }, { start: 630, end: 690 }, { start: 690, end: 750 },
  { start: 750, end: 810 }, { start: 810, end: 870 }, { start: 870, end: 930 }, { start: 930, end: 980 }
].map((slot) => Object.freeze(slot)));

const TEACHER_TITLE_SOURCE = "DR|ER|MS|MR|MRS|PROF(?:ESSOR)?|AR|SHRI|SMT";
const INLINE_TITLE_RE = new RegExp(`\\b(?:${TEACHER_TITLE_SOURCE})\\b\\.?\\s*`, "gi");

/* Verified spelling/initial variants only; never fuzzy-guess a new person. */
export const VERIFIED_FACULTY_ALIASES = Object.freeze({
  "APK SODHI": "AMANPREET KAUR SODHI",
  "A P K SODHI": "AMANPREET KAUR SODHI",
  "D S PATHANIA": "DEVINDER SINGH PATHANIA",
  "DS PATHANIA": "DEVINDER SINGH PATHANIA",
  "YURAJ SINGH": "YUVRAJ SINGH",
  "JASWANT SINGH TAUR": "JASWANT SINGH",
  "NISHA": "NISHA MASSON",
  "PRAGYA": "PRAGYA GOYAL",
  "KIRAN": "KIRAN KUMARI"
});

/* Department tags printed after timetable teacher names narrow (never broaden) a match. */
const DEPT_SUFFIX_HINTS = Object.freeze({
  EE: /electrical/i,
  EC: /electronics/i,
  ECE: /electronics/i,
  CSE: /computer science/i,
  IT: /information technology/i,
  CE: /civil/i,
  ME: /mechanical/i,
  AS: /applied science/i
});

export function splitTeacherNames(rawTeacher = "") {
  const text = cleanText(rawTeacher);
  if (!text || /not listed/i.test(text)) return [];
  const parts = text
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((part) => cleanText(part))
    .filter((part) => part && !/not listed/i.test(part));
  return [...new Set(parts)];
}

export function normalizeTeacherName(value = "") {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(INLINE_TITLE_RE, " ")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTeacherLabel(value = "") {
  const raw = cleanText(value);
  const suffixMatch = raw.match(/\(([^)]+)\)\s*$/);
  return {
    raw,
    key: normalizeTeacherName(raw),
    suffix: suffixMatch ? suffixMatch[1].trim().toUpperCase() : ""
  };
}

function matchCandidates(records) {
  return (records || []).map((record) => ({
    id: String(record.id ?? ""),
    name: record.name,
    department: record.department || "",
    designation: record.designation || ""
  }));
}

/* Strict deterministic directory matching. Ambiguous names are reported, never merged. */
export function matchFacultyRecord(name, facultyRecords = null) {
  const records = Array.isArray(facultyRecords) ? facultyRecords : (data.faculty?.records || []);
  const label = parseTeacherLabel(name);
  const base = { key: label.key, suffix: label.suffix, candidates: [], record: null };
  if (!label.key) return { ...base, status: "unmatched", reason: "empty" };
  if (label.suffix === "TA") return { ...base, status: "ta", reason: "teaching-assistant" };

  let pool = records.filter((record) => record && record.name);
  if (label.suffix) {
    const hint = DEPT_SUFFIX_HINTS[label.suffix];
    if (!hint) return { ...base, status: "unmatched", reason: "unknown-suffix" };
    pool = pool.filter((record) => hint.test(String(record.department || "")));
  }

  const collapsedKey = label.key.replace(/\s+/g, "");
  const sameKey = (recKey) => recKey === label.key || recKey.replace(/\s+/g, "") === collapsedKey;

  const exact = pool.filter((record) => sameKey(normalizeTeacherName(record.name)));
  if (exact.length === 1) return { ...base, status: "exact", record: exact[0], candidates: exact };
  if (exact.length > 1) return { ...base, status: "ambiguous", reason: "exact", candidates: exact };

  const alias = VERIFIED_FACULTY_ALIASES[label.key];
  if (alias) {
    const hits = pool.filter((record) => normalizeTeacherName(record.name) === alias);
    if (hits.length === 1) return { ...base, status: "alias", record: hits[0], candidates: hits };
    if (hits.length > 1) return { ...base, status: "ambiguous", reason: "alias", candidates: hits };
  }

  const tokens = label.key.split(" ").filter(Boolean);
  if (tokens.length >= 2) {
    const partial = pool.filter((record) => {
      const recordTokens = normalizeTeacherName(record.name).split(" ").filter(Boolean);
      return tokens.every((token) => recordTokens.includes(token));
    });
    if (partial.length === 1) return { ...base, status: "partial", record: partial[0], candidates: partial };
    if (partial.length > 1) return { ...base, status: "ambiguous", reason: "partial", candidates: partial };
  }
  return { ...base, status: "unmatched", reason: "no-match" };
}

function longestName(names) {
  return [...names].sort((a, b) => b.length - a.length || a.localeCompare(b))[0] || "";
}

function sortedUnique(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

let teacherCache = { stamp: null, rows: [], byKey: new Map(), roles: [] };

function teacherStamp() {
  return [data.timetable, data.faculty, data.roster, data.campus];
}

function buildOfficialRoles(records, rowsByRecordId) {
  const source = data.faculty?.roles?.length ? data.faculty.roles : (data.campus?.contacts?.roles || []);
  const seen = new Set();
  const out = [];
  for (const role of source) {
    if (!role) continue;
    const dedupe = [role.role, role.name, role.email, role.phone, role.landline, role.profileId || ""].join("|");
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    let record = role.profileId ? records.find((r) => String(r.id) === String(role.profileId)) || null : null;
    let matchNote = record ? "official role profileId" : "";
    if (!record) {
      const matched = matchFacultyRecord(role.name || "", records);
      if (matched.record) { record = matched.record; matchNote = `unique ${matched.status} directory name match`; }
    }
    out.push({
      ...role,
      recordId: record ? String(record.id) : "",
      matchNote,
      teacherKey: record && rowsByRecordId.has(String(record.id)) ? rowsByRecordId.get(String(record.id)) : ""
    });
  }
  return out;
}

function buildTeacherDirectory() {
  const records = data.faculty?.records || [];
  const rows = new Map();
  const makeRow = (key, init) => {
    const row = {
      key,
      name: init.name || "",
      record: init.record || null,
      recordId: init.record ? String(init.record.id) : "",
      department: init.record?.department || "",
      designation: init.record?.designation || "",
      email: init.record?.email || "",
      profileUrl: init.record?.profileUrl || "",
      photoUrl: init.record?.photoUrl || "",
      matchStatus: init.matchStatus || "",
      recordMatch: init.recordMatch || "",
      matchReason: init.matchReason || "",
      matchCandidates: init.matchCandidates || [],
      matchMethods: [],
      variants: [],
      timetableNames: [],
      rosterNames: [],
      entries: [],
      mentoring: [],
      positions: [],
      offices: [],
      sourceKinds: new Set(init.sourceKinds || []),
      hasTimetable: false,
      hasDirectory: Boolean(init.record),
      hasMentoring: false,
      mentorOnly: Boolean(init.mentorOnly),
      rosterMatchedBy: ""
    };
    return row;
  };

  /* 1. Published timetable labels (class groups only; subgroup rows duplicate labs). */
  const identities = new Map();
  const classGroups = data.timetable?.classGroups || {};
  for (const [group, grp] of Object.entries(classGroups)) {
    const yearLabel = grp?.yearLabel || "";
    for (const entry of grp?.entries || []) {
      for (const rawName of splitTeacherNames(entry.teacher)) {
        const label = parseTeacherLabel(rawName);
        if (!label.key) continue;
        const ident = `${label.key}|${label.suffix}`;
        let item = identities.get(ident);
        if (!item) {
          item = { ident, key: label.key, suffix: label.suffix, names: [], entries: [], seenEntries: new Set() };
          identities.set(ident, item);
        }
        item.names.push(rawName);
        const entryId = `${group}|${entry.day}|${entry.start}|${entry.end}|${entry.subject}|${entry.room}`;
        if (!item.seenEntries.has(entryId)) {
          item.seenEntries.add(entryId);
          item.entries.push({ ...entry, group, yearLabel, teacherLabel: rawName });
        }
      }
    }
  }
  const byRecordId = new Map();

  for (const item of identities.values()) {
    const uniqueNames = sortedUnique(item.names);
    const match = matchFacultyRecord(longestName(uniqueNames), records);
    if (match.record) {
      const record = match.record;
      const rowKey = `fac:${record.id}`;
      let row = rows.get(rowKey);
      if (!row) {
        row = makeRow(rowKey, { name: record.name, record, matchStatus: match.status, recordMatch: match.status, sourceKinds: ["directory"] });
        rows.set(rowKey, row);
      }
      row.entries.push(...item.entries);
      row.timetableNames.push(...uniqueNames);
      row.matchMethods.push(match.status);
      row.sourceKinds.add("timetable");
      byRecordId.set(String(record.id), rowKey);
    } else {
      const rowKey = `tt:${item.ident}`;
      const row = makeRow(rowKey, {
        name: longestName(uniqueNames),
        matchStatus: match.status,
        matchReason: match.reason || "",
        matchCandidates: matchCandidates(match.candidates),
        sourceKinds: ["timetable"]
      });
      row.entries.push(...item.entries);
      row.timetableNames.push(...uniqueNames);
      rows.set(rowKey, row);
    }
  }

  /* 2. Every remaining official faculty directory record appears as a directory row. */
  for (const record of records) {
    const rowKey = `fac:${record.id}`;
    let row = rows.get(rowKey);
    if (!row) {
      row = makeRow(rowKey, { name: record.name, record, matchStatus: "directory", recordMatch: "directory", sourceKinds: ["directory"] });
      rows.set(rowKey, row);
    }
    byRecordId.set(String(record.id), rowKey);
    row.matchStatus = row.recordMatch || row.matchStatus;
    row.hasDirectory = true;
  }

  /* 3. Official first-year roster mentors: aggregate every published phone/venue/group combination. */
  const mentorGroups = new Map();
  for (const student of data.roster?.students || []) {
    const raw = cleanText(student.mentor);
    const key = normalizeTeacherName(raw);
    if (!raw || !key) continue;
    let group = mentorGroups.get(key);
    if (!group) { group = { key, names: [], combos: new Map(), students: 0 }; mentorGroups.set(key, group); }
    group.names.push(raw);
    group.students++;
    const phone = cleanText(student.mentorPhone);
    const venue = cleanText(student.mentorVenue || student.venue);
    const academicGroup = cleanText(student.academicGroup || student.group);
    const comboKey = `${phone}|${venue}|${academicGroup}`;
    let combo = group.combos.get(comboKey);
    if (!combo) {
      combo = { phone, venue, academicGroup, sections: new Set(), subsections: new Set(), groups: new Set(), branches: new Set(), count: 0 };
      group.combos.set(comboKey, combo);
    }
    combo.count++;
    if (student.section) combo.sections.add(cleanText(student.section));
    if (student.sub) combo.subsections.add(cleanText(student.sub));
    if (student.group) combo.groups.add(cleanText(student.group));
    if (student.branch) combo.branches.add(cleanText(student.branch));
  }

  for (const group of mentorGroups.values()) {
    const names = sortedUnique(group.names);
    const display = longestName(names);
    const match = matchFacultyRecord(display, records);
    let target = null;
    if (match.record) {
      target = rows.get(byRecordId.get(String(match.record.id)));
    } else if (match.status === "unmatched" && match.reason !== "unknown-suffix") {
      const sameKey = [...rows.values()].filter((row) => !row.record && row.key.startsWith("tt:") && row.matchStatus !== "ta"
        && row.name && normalizeTeacherName(row.name) === group.key);
      if (sameKey.length === 1) {
        target = sameKey[0];
        target.rosterMatchedBy = "published name key (unmatched in faculty directory)";
      }
    }
    if (!target) {
      const rowKey = `mentor:${group.key}`;
      target = makeRow(rowKey, {
        name: display,
        matchStatus: match.status,
        matchReason: match.reason || "",
        matchCandidates: matchCandidates(match.candidates),
        sourceKinds: ["roster"],
        mentorOnly: true
      });
      rows.set(rowKey, target);
    }
    target.rosterNames.push(...names);
    target.sourceKinds.add("roster");
    for (const combo of group.combos.values()) {
      target.mentoring.push({
        phone: combo.phone,
        venue: combo.venue,
        academicGroup: combo.academicGroup,
        sections: sortedUnique([...combo.sections]),
        subsections: sortedUnique([...combo.subsections]),
        groups: sortedUnique([...combo.groups]),
        branches: sortedUnique([...combo.branches]),
        students: combo.count
      });
    }
  }

  /* 4. Official role contacts and department office contacts. */
  const roles = buildOfficialRoles(records, byRecordId);
  const people = data.campus?.contacts?.people || [];
  const officesByRecord = new Map();
  for (const person of people) {
    if (!person?.profileId) continue;
    const id = String(person.profileId);
    if (!officesByRecord.has(id)) officesByRecord.set(id, []);
    officesByRecord.get(id).push({
      office: cleanText(person.office),
      phone: cleanText(person.phone),
      phoneLabel: cleanText(person.phoneLabel),
      phoneSource: cleanText(person.phoneSource),
      source: cleanText(person.source)
    });
  }

  const finalRows = [];
  for (const row of rows.values()) {
    row.variants = sortedUnique([row.name, ...row.timetableNames, ...row.rosterNames, row.record?.name || ""]);
    row.recordMatch = row.record ? (row.recordMatch && row.recordMatch !== "directory" ? row.recordMatch : (row.matchMethods[0] || "directory")) : "";
    if (row.record) row.matchStatus = row.recordMatch || "directory";
    else if (row.matchStatus === "directory") row.matchStatus = "unmatched";
    row.matchMethods = sortedUnique(row.matchMethods);
    row.entries.sort((a, b) => (COLLEGE_DAYS.indexOf(a.day) - COLLEGE_DAYS.indexOf(b.day)) || a.start - b.start || a.end - b.end || a.subject.localeCompare(b.subject) || a.group.localeCompare(b.group));
    row.hasTimetable = row.entries.length > 0;
    row.hasDirectory = Boolean(row.record);
    row.hasMentoring = row.mentoring.length > 0;
    row.subjects = sortedUnique(row.entries.map((entry) => entry.subject));
    row.classGroups = sortedUnique(row.entries.map((entry) => entry.group));
    row.yearLabels = sortedUnique(row.entries.map((entry) => entry.yearLabel || classGroups[entry.group]?.yearLabel || ""));
    const roomMap = new Map();
    for (const entry of row.entries) {
      const room = cleanText(entry.room);
      if (!room || /not listed/i.test(room)) continue;
      let bucket = roomMap.get(room);
      if (!bucket) { bucket = { room, periods: 0, groups: new Set() }; roomMap.set(room, bucket); }
      bucket.periods++;
      if (entry.group) bucket.groups.add(entry.group);
    }
    row.rooms = [...roomMap.values()]
      .map(({ room, periods, groups }) => ({ room, periods, groups: sortedUnique([...groups]) }))
      .sort((a, b) => b.periods - a.periods || a.room.localeCompare(b.room, undefined, { numeric: true }));
    row.teachingRooms = sortedUnique(row.rooms.map((r) => r.room)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    row.mentoring.sort((a, b) => a.academicGroup.localeCompare(b.academicGroup) || a.phone.localeCompare(b.phone) || a.venue.localeCompare(b.venue));
    row.mentorPhones = sortedUnique(row.mentoring.map((m) => m.phone));
    row.mentorVenues = sortedUnique(row.mentoring.map((m) => m.venue));
    row.mentorGroups = sortedUnique(row.mentoring.map((m) => m.academicGroup));
    row.mentorSections = sortedUnique(row.mentoring.flatMap((m) => m.sections));
    row.mentorSubsections = sortedUnique(row.mentoring.flatMap((m) => m.subsections));
    if (row.record) {
      row.positions = roles.filter((role) => role.recordId === row.recordId);
      row.offices = officesByRecord.get(row.recordId) || [];
    }
    row.office = cleanText(row.record?.office) || row.offices.map((o) => o.office).find(Boolean) || "";
    row.vidwanUrl = row.record?.vidwanUrl || "";
    row.qualifications = Array.isArray(row.record?.qualifications) ? row.record.qualifications.map(cleanText).filter(Boolean) : (cleanText(row.record?.qualifications) ? [cleanText(row.record.qualifications)] : []);
    row.experience = Array.isArray(row.record?.experience) ? row.record.experience.map(cleanText).filter(Boolean) : (cleanText(row.record?.experience) ? [cleanText(row.record.experience)] : []);
    row.researchInterests = cleanText(row.record?.researchInterests);
    row.memberships = cleanText(row.record?.memberships);
    row.journalPublications = cleanText(row.record?.journalPublications);
    row.conferencePublications = cleanText(row.record?.conferencePublications);
    const phones = [];
    const seenPhones = new Set();
    const addPhone = (value, label, source, kind) => {
      const text = cleanText(value);
      if (!text) return;
      const digits = text.replace(/\D/g, "");
      const dedupe = digits || text;
      if (seenPhones.has(dedupe)) return;
      seenPhones.add(dedupe);
      phones.push({ value: text, label: cleanText(label), source: cleanText(source), kind });
    };
    if (row.record?.phone) {
      addPhone(row.record.phone, row.record.phoneLabel || "Published faculty/office contact", row.record.phoneSource || data.faculty?.source || "", "faculty");
    }
    for (const contact of row.offices) {
      if (contact.phone) addPhone(contact.phone, contact.phoneLabel || "Department office contact", contact.phoneSource || contact.source, "office");
    }
    for (const m of row.mentoring) {
      if (m.phone) addPhone(m.phone, "Official first-year roster mentoring contact", data.roster?.source?.page || data.roster?.source || "", "mentor");
    }
    row.phones = phones;
    row.phone = row.record?.phone || row.phones[0]?.value || "";
    row.phoneLabel = row.record?.phoneLabel || "";
    row.phoneSource = row.record?.phoneSource || "";
    row.sourceKinds = [...row.sourceKinds].sort();
    row.searchText = [
      row.name, ...row.variants, row.record?.name || "", row.department, row.designation, row.email,
      ...row.subjects, ...row.classGroups, ...row.yearLabels,
      ...row.mentorGroups, ...row.mentorPhones, ...row.mentorVenues, ...row.mentorSections,
      ...row.positions.map((p) => `${p.role} ${p.name || ""}`), row.office,
      ...row.qualifications, ...row.experience, row.researchInterests, row.memberships,
      row.journalPublications, row.conferencePublications
    ].join(" ").toLowerCase();
    finalRows.push(row);
  }

  finalRows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.key.localeCompare(b.key));
  const byKey = new Map(finalRows.map((row) => [row.key, row]));
  return { rows: finalRows, byKey, roles };
}

export function teacherDirectoryData() {
  const stamp = teacherStamp();
  const cached = teacherCache;
  if (cached.stamp && cached.stamp.every((part, i) => part === stamp[i])) return cached;
  const built = buildTeacherDirectory();
  teacherCache = { stamp, ...built };
  return teacherCache;
}

export function teacherDirectory() {
  return teacherDirectoryData().rows;
}

export function teacherByKey(key) {
  return teacherDirectoryData().byKey.get(String(key || "")) || null;
}

export function officialRoleContacts() {
  return teacherDirectoryData().roles;
}

export function searchTeachers(query = "", { filter = "all", department = "", limit = 0 } = {}) {
  const tokens = cleanText(query).toLowerCase().split(/\s+/).filter(Boolean);
  let list = teacherDirectory().filter((row) => {
    if (filter === "timetable" && !row.hasTimetable) return false;
    if (filter === "mentoring" && !row.hasMentoring) return false;
    if (filter === "directory" && (!row.hasDirectory || row.hasTimetable)) return false;
    if (department && row.department !== department) return false;
    if (!tokens.length) return true;
    return tokens.every((token) => row.searchText.includes(token));
  });
  if (limit > 0) list = list.slice(0, limit);
  return list;
}

export function teacherDepartments() {
  return sortedUnique(teacherDirectory().map((row) => row.department).filter(Boolean));
}

export function teacherEntriesOn(entries, dayName) {
  return classesOn(Array.isArray(entries) ? entries : [], dayName);
}

/* Official bell periods where the published timetable lists no class for this teacher. */
export function teacherFreeBellPeriods(entries, dayName) {
  const list = entriesOnSafe(entries, dayName);
  return BELL_PERIODS
    .filter((slot) => !list.some((entry) => entry.start < slot.end && entry.end > slot.start))
    .map((slot) => ({ ...slot, duration: slot.end - slot.start }));
}

function entriesOnSafe(entries, dayName) {
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.day === dayName)
    .slice()
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/* Live "class listed now / next" status from the published timetable only. */
export function teacherLiveStatus(entries, now = new Date()) {
  const info = nowInfo(now);
  const list = Array.isArray(entries) ? entries : [];
  const base = { state: "none", label: "No timetable class listed", detail: "", current: null, next: null, today: [], freeToday: [], info };
  if (!list.length) {
    return { ...base, detail: "No class is listed for this teacher in the published timetable snapshot." };
  }
  const holiday = holidayOn(info.iso);
  if (holiday) {
    return {
      ...base, state: "holiday", label: "Holiday — no classes scheduled",
      detail: `${holiday.name} is an institute holiday, so no class is scheduled today.`,
      freeToday: BELL_PERIODS.map((slot) => ({ ...slot, duration: slot.end - slot.start })),
      holiday
    };
  }
  if (!info.isTeachingDay) {
    return {
      ...base, state: "offday", label: "No classes scheduled",
      detail: `${info.dayName} has no scheduled classes in the official timetable.`,
      freeToday: BELL_PERIODS.map((slot) => ({ ...slot, duration: slot.end - slot.start }))
    };
  }
  const today = entriesOnSafe(list, info.dayName);
  const current = today.filter((entry) => entry.start <= info.minutes && info.minutes < entry.end);
  const next = today.find((entry) => entry.start > info.minutes) || null;
  const freeToday = teacherFreeBellPeriods(list, info.dayName);
  if (current.length) {
    const first = current[0];
    return {
      ...base, state: "now", label: "Scheduled class now", current: first, currentEntries: current, next, today, freeToday,
      detail: `The published timetable lists ${first.subject} (${first.group}) in ${first.room || "Room not listed"} until ${minutesToTime(first.end)}.`
    };
  }
  if (next) {
    return {
      ...base, state: "next", label: "No class listed now", next, today, freeToday,
      detail: `Next published class: ${next.subject} (${next.group}) at ${minutesToTime(next.start)} in ${next.room || "Room not listed"}.`
    };
  }
  if (today.length) {
    return {
      ...base, state: "done", label: "No class listed now", today, freeToday,
      detail: `No remaining published class is listed for ${info.dayName}.`
    };
  }
  return {
    ...base, state: "none-today", label: "No class listed today", today, freeToday,
    detail: `No class is listed for this teacher on ${info.dayName} in the published timetable.`
  };
}

export function findTeacherRowsByName(name, { limit = 8 } = {}) {
  const key = normalizeTeacherName(name);
  if (!key) return [];
  const tokens = key.split(" ").filter(Boolean);
  const matches = teacherDirectory().filter((row) => {
    if (row.variants.some((variant) => normalizeTeacherName(variant) === key)) return true;
    const nameTokens = normalizeTeacherName(row.name).split(" ").filter(Boolean);
    return tokens.length >= 2 && tokens.every((token) => nameTokens.includes(token));
  });
  const ranked = matches.map((row) => {
    const exact = row.variants.some((variant) => normalizeTeacherName(variant) === key);
    return { row, exact };
  }).sort((a, b) => Number(b.exact) - Number(a.exact) || a.row.name.localeCompare(b.row.name));
  return ranked.slice(0, limit).map((item) => item.row);
}

/* ---------- verified campus locations ---------- */
const EMPTY_LOCATIONS = { title: "", note: "", sources: [], college: null, places: [], departments: [], rooms: [], notPublished: [] };
const LOCATION_GENERIC_TOKENS = new Set(["gndec", "college", "campus", "campus gndec", "gndec college"]);

export function locationDataset() {
  const loc = data.locations;
  if (!loc) return EMPTY_LOCATIONS;
  return {
    title: loc.title || "",
    note: loc.note || "",
    sources: Array.isArray(loc.sources) ? loc.sources : [],
    college: loc.college || null,
    places: Array.isArray(loc.places) ? loc.places : [],
    departments: Array.isArray(loc.departments) ? loc.departments : [],
    rooms: Array.isArray(loc.rooms) ? loc.rooms : [],
    notPublished: Array.isArray(loc.notPublished) ? loc.notPublished : []
  };
}

export function locationSourceById(id) {
  return locationDataset().sources.find((s) => s.id === id) || null;
}

function normalizeLocationKey(value = "") {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function compactLocationKey(value = "") {
  return normalizeLocationKey(value).replace(/\s+/g, "");
}

function locationTokens(value = "") {
  return normalizeLocationKey(value).split(" ").filter(Boolean);
}

function locationSearchText(item = {}) {
  return [
    item.name, item.room, item.short, item.id, item.category, item.summary, item.location, item.details, item.note,
    ...(item.aliases || []),
    ...(item.timetableRooms || []),
    ...(item.facts || []).flatMap((f) => [f.label, f.value]),
    ...(item.contacts || []).map((c) => `${c.label} ${c.value}`),
    ...(item.hours || []).flatMap((h) => [h.label, h.value])
  ].filter(Boolean).join(" ").toLowerCase();
}

export function findLocationPlace(query = "") {
  const raw = cleanText(query).toLowerCase().replace(/[?!.]+$/g, "").trim();
  const key = normalizeLocationKey(raw);
  if (!key) return null;
  const qTokens = locationTokens(raw);
  const genericTokens = LOCATION_GENERIC_TOKENS;
  const scored = locationDataset().places.map((place) => {
    const names = [place.name, ...(place.aliases || [])].map(normalizeLocationKey).filter(Boolean);
    let score = 0;
    if (names.includes(key)) score = 100;
    else if (names.some((n) => n.length >= 4 && key.includes(n))) score = 80 + Math.max(...names.filter((n) => key.includes(n)).map((n) => n.length));
    else if (qTokens.length >= 2 && qTokens.every((t) => names.some((n) => n.split(" ").includes(t)))) score = 60;
    else if (qTokens.length === 1 && qTokens[0].length >= 4 && !genericTokens.has(qTokens[0]) && names.some((n) => n.split(" ").includes(qTokens[0]))) score = 40;
    return { place, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name));
  return scored.length ? scored[0].place : null;
}

const DEPARTMENT_LOCATION_TERMS = {
  applied: ["applied", "applied science", "applied sciences", "as", "appsc", "physics", "chemistry", "maths", "mathematics"],
  ece: ["ece", "ec", "electronics", "electronics and communication", "electronics communication", "electronics and communication engineering", "electronics block"],
  mba: ["mba", "business administration", "business admin", "management"],
  mca: ["mca", "bca", "computer applications", "computer application"],
  architecture: ["architecture", "school of architecture", "arch"],
  cse: ["cse", "computer science", "computer science and engineering", "computer science engineering", "cs"],
  it: ["it", "information technology", "info tech"],
  ee: ["ee", "electrical", "electrical engineering", "electrical and electronics"],
  ce: ["ce", "civil", "civil engineering"],
  me: ["me", "mechanical", "mechanical and production", "mechanical production", "mechanical engineering", "production", "production engineering"]
};

export function findLocationDepartment(query = "") {
  const key = normalizeLocationKey(String(query || "").replace(/\b(department|dept|deptt|block|office)\b/gi, " "));
  if (!key) return null;
  const qTokens = key.split(" ").filter(Boolean);
  const departments = locationDataset().departments;
  for (const dept of departments) {
    const terms = [dept.id, dept.name, dept.short, ...(DEPARTMENT_LOCATION_TERMS[dept.id] || [])].map(normalizeLocationKey).filter(Boolean);
    if (terms.includes(key)) return dept;
    if (qTokens.length >= 2 && qTokens.every((t) => terms.some((term) => term.split(" ").includes(t)))) return dept;
    if (qTokens.length === 1 && qTokens[0].length >= 3 && (terms.includes(qTokens[0]) || (DEPARTMENT_LOCATION_TERMS[dept.id] || []).includes(qTokens[0]))) return dept;
  }
  return null;
}

export function findLocationRoom(query = "") {
  const withoutPrefix = String(query || "").replace(/^\s*(?:where\s+is\s+)?(?:the\s+)?(?:class\s*room|classroom|room|lab|laboratory)?\s+/i, " ");
  const candidates = [query, withoutPrefix].map(compactLocationKey).filter(Boolean);
  if (!candidates.length) return null;
  const rooms = locationDataset().rooms;
  for (const room of rooms) {
    const keys = [room.room, room.name, ...(room.aliases || []), ...(room.timetableRooms || [])].map(compactLocationKey).filter(Boolean);
    if (candidates.some((c) => keys.includes(c))) return room;
  }
  // Allow "room S 201" style with spaces; compare only the primary room label.
  for (const room of rooms) {
    const primary = compactLocationKey(room.room);
    if (primary && candidates.some((c) => c.length >= 4 && c === primary)) return room;
  }
  return null;
}

export function findLocationByTimetableRoom(roomName = "") {
  const key = compactLocationKey(roomName);
  if (!key) return null;
  return locationDataset().rooms.find((room) => (room.timetableRooms || []).some((r) => compactLocationKey(r) === key)) || null;
}

export function roomLocationSummary(roomName = "") {
  const room = findLocationByTimetableRoom(roomName) || findLocationRoom(roomName);
  if (!room) return null;
  return {
    id: room.id, room: room.room, name: room.name, status: room.status,
    location: room.location, floor: room.floor || "", block: room.block || "",
    kind: room.kind || "", details: room.details || "", note: room.note || "",
    source: room.source || "", evidence: room.evidence || [], published: room.status === "published"
  };
}

export function searchLocations(query = "", { limit = 20, category = "" } = {}) {
  const q = cleanText(query).toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const loc = locationDataset();
  const hits = [];
  const test = (hay) => !tokens.length || tokens.every((t) => hay.includes(t));

  for (const place of loc.places) {
    if (category && place.category !== category) continue;
    const hay = locationSearchText(place);
    if (!test(hay)) continue;
    const nameKey = normalizeLocationKey(place.name);
    const aliasHit = (place.aliases || []).some((a) => normalizeLocationKey(a) === normalizeLocationKey(q));
    const score = (q && (nameKey === normalizeLocationKey(q) || aliasHit) ? 20 : 0) + (q && nameKey.includes(normalizeLocationKey(q)) ? 10 : 0);
    hits.push({
      kind: "place", id: place.id, title: place.name, subtitle: place.location || place.summary,
      status: place.status, category: place.category, location: place.location || "",
      href: `#/locations?place=${encodeURIComponent(place.id)}`, _score: score
    });
  }
  for (const dept of loc.departments) {
    if (category && category !== "department") continue;
    const hay = locationSearchText(dept) + " " + (DEPARTMENT_LOCATION_TERMS[dept.id] || []).join(" ");
    if (!test(hay)) continue;
    const nameKey = normalizeLocationKey(dept.name);
    const shortKey = normalizeLocationKey(dept.short);
    const qKey = normalizeLocationKey(q);
    const score = (q && (nameKey === qKey || shortKey === qKey) ? 20 : q && (nameKey.includes(qKey) || (shortKey && qKey.includes(shortKey))) ? 8 : 0) + (category === "department" ? 5 : 0);
    hits.push({
      kind: "department", id: dept.id, title: dept.name + " Department", subtitle: dept.address,
      status: dept.status, category: "department", location: dept.address,
      href: `#/locations?dept=${encodeURIComponent(dept.id)}`, _score: score
    });
  }
  for (const room of loc.rooms) {
    if (category && category !== "room") continue;
    const hay = locationSearchText(room);
    const qk = compactLocationKey(q.replace(/\b(room|classroom|class room|where|is|the)\b/gi, ""));
    const roomKeys = [room.room, ...(room.timetableRooms || [])].map(compactLocationKey).filter(Boolean);
    const compactHit = Boolean(qk && roomKeys.includes(qk));
    if (!test(hay) && !compactHit) continue;
    const rk = compactLocationKey(room.room);
    const nameKey = normalizeLocationKey(room.name);
    const qKey = normalizeLocationKey(q);
    const score = (qk && rk === qk ? 25 : 0) + (compactHit ? 15 : 0) + (q && nameKey.includes(qKey) ? 10 : 0) + (category === "room" ? 5 : 0);
    hits.push({
      kind: "room", id: room.id, title: room.name, subtitle: room.location,
      status: room.status, location: room.location, floor: room.floor || "", block: room.block || "",
      href: `#/locations?room=${encodeURIComponent(room.id)}`, _score: score
    });
  }
  return hits
    .sort((a, b) => b._score - a._score || String(a.title).localeCompare(String(b.title)))
    .slice(0, limit)
    .map(({ _score, ...rest }) => rest);
}
