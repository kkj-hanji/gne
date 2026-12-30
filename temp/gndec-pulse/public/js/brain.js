/* ==========================================================================
   Compass Brain — deterministic, source-cited campus answers.
   No LLM, no embeddings, no network calls, no invented facts.
   Every answer is computed from the precomputed local JSON and the active
   device profile, and falls back safely whenever it is not certain.
   ========================================================================== */
import {
  data, loadArchive, nowInfo, dateISO, dateLabel, daysUntil, formatRange,
  getGroupSchedule, scheduleForGroup, profileSelectionGroup, classesOn, findClassNowOrNext, roomStatus, roomList,
  roomInfo, resolveRoomName, roomTimetableMeta, roomSources, roomSource, roomConflicts, roomAliases,
  nextHoliday, examsForProfile, examStatusForProfile, examNextSteps, evenSemesterCalendar, postExamBreak, isFirstYear, urnForStudent, searchCourses,
  courseByCode, firstYearCoursesFor, formatCountdown, minutesToTime,
  BELL_PERIODS, COLLEGE_DAYS, teacherDirectory, teacherByKey, officialRoleContacts, teacherDepartments,
  teacherEntriesOn, teacherFreeBellPeriods, teacherLiveStatus, findTeacherRowsByName, normalizeTeacherName,
  searchTeachers, locationDataset, locationSourceById, findLocationPlace, findLocationDepartment,
  findLocationRoom, findLocationByTimetableRoom, roomLocationSummary, searchLocations,
  collegeData, mseSessions, mseSectionList, mseSessionsForSection, mseExamsForProfile,
  canonicalExamSection, eseCentreAllocations, eseCentreNotice, resolveEseCentre, findEseCentreInText
} from "./data.js";
import { normalizeCampusQuery, canonicalize, tokenSimilar } from "./language.js";
import {
  evaluateExpression, percentageOf, cgpaToPercentage, percentageToCgpa,
  resolveCgpaMode, sgpaFromCredits, attendanceStats, formatNumber
} from "./calculators.js";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const STOP = new Set(["the", "a", "an", "is", "are", "am", "was", "were", "of", "for", "to", "in", "on", "at", "my", "me", "i", "we", "our", "you", "your", "what", "when", "where", "which", "who", "whom", "how", "do", "does", "did", "can", "could", "will", "would", "should", "please", "tell", "about", "and", "or", "with", "today", "now", "next", "there", "this", "that", "it", "its", "be", "have", "has", "from", "by", "as", "if", "any"]);
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_TITLES = ["Sunday", ...WEEKDAYS];
const CODE_WORD_BLACKLIST = new Set(["class", "sem", "semester", "room", "period", "unit", "credit", "marks", "exam", "date", "page", "slot", "year", "week", "lab", "group", "section", "code", "form", "roll", "math", "maths", "mathematics", "subject", "subjects", "course", "courses", "paper", "papers"]);

/* Small deterministic typo/synonym guard so natural phrasing still resolves. */
const TYPO = {
  timetble: "timetable", timetabel: "timetable", timetabke: "timetable", timeatble: "timetable",
  shedule: "schedule", schedual: "schedule", schedle: "schedule", scheduel: "schedule",
  holliday: "holiday", hollidays: "holidays", holydays: "holidays",
  sylabus: "syllabus", sylabbus: "syllabus", syllabbus: "syllabus", syllabis: "syllabus",
  credts: "credits", credis: "credits", credit: "credits",
  tomorow: "tomorrow", tommorow: "tomorrow", tommorrow: "tomorrow",
  teachr: "teacher", techer: "teacher", mentor: "mentor", menter: "mentor",
  notic: "notices", notcies: "notices", notics: "notices",
  papres: "papers", pappers: "papers", papper: "paper",
  exm: "exam", exms: "exams", exma: "exam",
  labb: "lab", lba: "lab", prac: "practical", practial: "practical",
  departmnt: "department", deptt: "department", hods: "hod"
};

function norm(q) {
  return String(q || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9+\s-]/g, " ")
    .split(/\s+/).filter(Boolean).map((w) => TYPO[w] || w).join(" ").trim();
}
function tokens(q, keepStop = false) {
  return norm(q).split(/[\s-]+/).filter((t) => t && (keepStop || !STOP.has(t)));
}
function extractDay(q) {
  const n = norm(q);
  const day = DAYS.find((d) => new RegExp(`\\b${d}\\b`).test(n));
  if (!day) return "";
  return day[0].toUpperCase() + day.slice(1);
}
function extractCode(q) {
  const n = norm(q);
  const m = n.match(/\b([a-z]{2,5})\s*-?\s*(\d{2,4})\b/i);
  if (!m) return "";
  const first = m[1].toLowerCase();
  if (STOP.has(first) || CODE_WORD_BLACKLIST.has(first)) return "";
  return (m[1] + m[2]).toUpperCase();
}
const MONTH_NUM = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function extractDate(q, now) {
  const n = norm(q);
  const monthNames = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const build = (d, mon, yearText) => {
    const day = Number(d);
    const mo = /^\d+$/.test(String(mon)) ? Number(mon) : MONTH_NUM[String(mon).slice(0, 3)];
    let yr = yearText ? Number(yearText) : now.getFullYear();
    if (yr < 100) yr += 2000;
    if (!day || !mo || mo < 1 || mo > 12 || day < 1 || day > 31) return "";
    let dt = new Date(yr, mo - 1, day);
    if (dt.getMonth() !== mo - 1 || dt.getDate() !== day) return "";
    if (!yearText && (now.getTime() - dt.getTime()) > 180 * 24 * 3600 * 1000) {
      yr += 1;
      dt = new Date(yr, mo - 1, day);
    }
    return dateISO(dt);
  };
  const iso = String(q || "").match(/\b(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})\b/);
  if (iso) return build(iso[3], iso[2], iso[1]);
  const dmy = String(q || "").match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
  if (dmy) return build(dmy[1], dmy[2], dmy[3]);
  let m = n.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})\\b(?:\\s+(\\d{4}))?`));
  if (m) return build(m[1], m[2], m[3]);
  m = n.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`));
  if (m) return build(m[2], m[1], m[3]);
  return "";
}
function hasAny(q, list) {
  const n = norm(q);
  if (!n) return false;
  return list.some((x) => {
    const p = norm(x);
    if (!p) return false;
    const re = new RegExp(`(^|\\s)${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`);
    return re.test(n);
  });
}
function hasToken(list, ...words) {
  return words.some((w) => list.includes(w));
}

function src(label, url) { return { label, url: url || "" }; }
function roomExportSources(ids = null) {
  const wanted = ids ? new Set(ids) : null;
  return roomSources()
    .filter((s) => !wanted || wanted.has(s.id))
    .map((s) => src(`${s.department} room timetable export${s.generatedLabel ? ` · ${s.generatedLabel}` : ""}`, s.url || s.page || ""));
}

const SRC = {
  timetable: () => src("Official GNDEC timetable & departmental room exports", data.timetable?.source?.sourcePage || data.timetable?.source?.subgroupUrl || "https://appsc.gndec.ac.in/time_tables"),
  roomExports: () => src("Official GNDEC departmental room timetable exports", roomSources()[0]?.page || data.timetable?.source?.sourcePage || "https://appsc.gndec.ac.in/time_tables"),
  mbaSite: () => src("Department of Business Administration (MBA) official site", "https://mba.gndec.ac.in/"),
  notices: () => src("GNDEC ERP Notice Board", "https://erp.gndec.ac.in/noticeboard"),
  web: () => src("GNDEC website", "https://gndec.ac.in/"),
  holidays: () => src("GNDEC holiday list", data.campus?.holidaysSource || "https://gndec.ac.in/?q=holidays"),
  academicCalendar: () => {
    const c = data.campus?.academicCalendar?.source || {};
    return src(`${c.title || "Official GNDEC Academic Calendar Jul–Dec 2026"}${c.reference ? ` (${c.reference})` : ""}`,
      c.url || "https://gndec.ac.in/sites/default/files/acjul-dec26.pdf");
  },
  evenCalendar: () => {
    const ev = data.campus?.academicCalendar?.evenSemester2027 || {};
    return src(`Even Semester 2026–27 dept calendar (Applied Sciences${ev.reference ? ` · Ref ${ev.reference}` : ""}, dated 10 Dec 2026)`, "");
  },
  datesheet: () => src("ESE Dec 2026 provisional date sheet", data.datesheet?.provisional?.source?.url || "https://academics.gndec.ac.in/datesheet/"),
  tentative: () => src("Tentative end-semester date sheet (Nov 2026)", data.datesheet?.tentative?.source?.url || ""),
  examPortal: () => src("Official GNDEC exam portal", data.campus?.college?.examPortal || "https://exam.gndec.ac.in/"),
  academicPortal: () => {
    const c = data.college?.sources?.academicPortal || {};
    return src(c.label || "Official GNDEC academic portal", c.url || data.campus?.college?.academicsPortal || "https://academics.gndec.ac.in/");
  },
  scheme: () => src("First-year study scheme & syllabus (Applied Sciences)", data.firstYear?.source || "https://appsc.gndec.ac.in/"),
  syllabus: (c) => src(c?.sourceTitle || "Official syllabus", c?.sourceUrl || c?.sourcePage || "https://gndec.ac.in/"),
  faculty: () => src("GNDEC faculty directory", data.faculty?.source || "https://gndec.ac.in/faculty/"),
  papers: () => src("Official question banks (IT dept)", data.officialPapers?.sources?.[0]?.url || "https://it.gndec.ac.in/?q=sqb"),
  archive: () => src("Previous-year paper archive (NextLecture Drive snapshot)", data.archive?.sourceFolderUrl || "https://drive.google.com/"),
  roster: () => src("First-year student roster (Applied Sciences)", data.roster?.source?.page || "https://appsc.gndec.ac.in/time_tables"),
  downloads: () => src("GNDEC official downloads", data.campus?.college?.website || "https://gndec.ac.in/"),
  locations: () => src("GNDEC verified campus locations (official pages/PDFs)", locationSourceById("contact")?.url || "https://gndec.ac.in/?q=node/53"),
  college: (id, fallbackLabel = "Official GNDEC source") => {
    const s = collegeData()?.sources?.[id];
    return src(s?.label || fallbackLabel, s?.url || "https://gndec.ac.in/");
  },
  mseNotice: () => src(data.examNotices?.mse?.sourceLabel || "Transcribed MSE-II exam notice (not independently verified)",
    data.examNotices?.mse?.verifyUrl || "https://erp.gndec.ac.in/notice"),
  eseCentre: () => {
    const n = eseCentreNotice();
    return src(`${n?.sourceLabel || "ESE centre allocation notice (transcribed)"}${n?.sourceNumber ? ` · ${n.sourceNumber}` : ""}`,
      n?.verifyUrl || "https://erp.gndec.ac.in/notice");
  }
};

function dedupeSources(list) {
  const seen = new Set();
  return list.filter((s) => { if (!s) return false; const k = s.label + s.url; if (seen.has(k)) return false; seen.add(k); return true; });
}

/* ---------- subject aliases ---------- */
const SUBJECT_ALIASES = [
  { re: /\b(math|maths|mathematics)\b/, keys: ["math"] },
  { re: /\b(physics|phy)\b/, keys: ["physics"] },
  { re: /\b(chemistry|chem)\b/, keys: ["chem"] },
  { re: /\b(economics|econ)\b/, keys: ["econ"] },
  { re: /\b(programming|pps|c\+\+|coding|computer programming)\b/, keys: ["programming"] },
  { re: /\b(english|communication|comm)\b/, keys: ["english", "comm"] },
  { re: /\b(electrical|beee|basic electrical)\b/, keys: ["electrical"] },
  { re: /\b(drawing|graphics|edg|engineering graphics)\b/, keys: ["drawing"] },
  { re: /\b(hvpe|human values)\b/, keys: ["hvpe"] },
  { re: /\b(environment|environmental|evs)\b/, keys: ["evs"] },
  { re: /\b(manufacturing|workshop|w\/s)\b/, keys: ["manufacturing", "workshop"] },
  { re: /\b(probability|prob|statistics|stats)\b/, keys: ["prob", "statistics"] },
  { re: /\b(mentoring|mentor class|professional development|pd class)\b/, keys: ["mentoring", "professional"] },
  { re: /\b(python|programming fundamentals|problem solving|pps)\b/, keys: ["python", "programming", "problem solving"] },
  { re: /\b(environmental|environment|evs|environmental studies)\b/, keys: ["environment", "evs"] },
  { re: /\b(economics|management|mgmt)\b/, keys: ["econ", "management"] }
];

function subjectNamesFromQuestion(q) {
  const n = norm(q);
  const names = [];
  for (const a of SUBJECT_ALIASES) if (a.re.test(n)) names.push(...a.keys);
  return names;
}

function subjectMatches(subject, hints, rawTokens) {
  if (!subject) return false;
  const s = norm(subject);
  if (hints.some((h) => s.includes(h))) return true;
  const codeLike = rawTokens.find((t) => /^[a-z]{2,5}[-]?\d{2,4}$/i.test(t));
  if (codeLike && s.replace(/[^a-z0-9]/g, "").includes(codeLike.replace(/[^a-z0-9]/g, "").toLowerCase())) return true;
  return false;
}

function pickSubjectEntries(entries, q) {
  const hints = subjectNamesFromQuestion(q);
  const toks = tokens(q, true);
  const code = extractCode(q);
  let titleWords = [];
  if (code) {
    const c = courseByCode(code);
    if (c?.title && !subjectNamesFromQuestion(c.title).length) {
      titleWords = norm(c.title).split(/\s+/).filter((t) => t.length >= 4 && !STOP.has(t) && !["engineering", "science", "using", "with", "basic", "applied", "introduction"].includes(t));
    } else if (c?.title) {
      titleWords = subjectNamesFromQuestion(c.title);
    }
  }
  if (!hints.length && !titleWords.length && !code) return [];
  return entries.filter((e) => {
    const s = norm(e.subject);
    if (subjectMatches(e.subject, hints, toks)) return true;
    if (hints.some((h) => s.includes(h))) return true;
    if (titleWords.some((w) => s.includes(w))) return true;
    if (code && s.replace(/[^a-z0-9]/g, "").includes(code.toLowerCase())) return true;
    return false;
  });
}

/* ---------- room resolution ---------- */
function findRoomInQuestion(q) {
  const n = norm(q);
  const names = roomList();
  let best = null;
  let codeBest = null;
  // Canonical names plus official aliases/raw labels. Generic aliases shared by
  // multiple rooms (e.g. three departments each calling a room "CAD LAB") are
  // never used for matching; only unambiguous labels are considered.
  const labelEntries = new Map();
  const labelRooms = new Map();
  for (const name of names) {
    const info = roomInfo(name);
    const raw = [name, ...(info?.aliases || []), ...(info?.rawNames || [])];
    for (const label of raw) {
      const nn = norm(label);
      if (!nn) continue;
      const roomsForLabel = labelRooms.get(nn) || new Set();
      roomsForLabel.add(name);
      labelRooms.set(nn, roomsForLabel);
      const key = `${name}|${nn}`;
      if (!labelEntries.has(key)) labelEntries.set(key, { name, label, nn, primary: label === name });
    }
  }
  const labels = [...labelEntries.values()];
  const uniqueLabels = labels.filter((l) => l.primary || labelRooms.get(l.nn).size === 1);
  const codes = {};
  for (const l of uniqueLabels) {
    const first = l.nn.split(/\s+/)[0] || "";
    if (/\d/.test(first)) codes[first] = (codes[first] || 0) + 1;
  }
  for (const { name, nn, primary } of uniqueLabels) {
    const better = (cur, len) => !cur || len > cur.len || (len === cur.len && primary && !cur.primary);
    if (n.includes(nn)) { if (better(best, nn.length)) best = { name, len: nn.length, primary }; continue; }
    const parts = nn.split(/[\s()]+/).filter((p) => p.length >= 2);
    if (parts.length && parts.every((p) => new RegExp(`(^|\\s)${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(n))) {
      if (better(best, nn.length)) best = { name, len: nn.length, primary };
      continue;
    }
    // Unambiguous room codes like A9, F108, G6, S-220 or G-1 can be used on their own.
    const code = nn.split(/\s+/)[0];
    if (codes[code] === 1 && new RegExp(`(^|\\s)${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(n)) {
      if (!codeBest || code.length > codeBest.len) codeBest = { name, len: code.length, primary };
    }
  }
  if (!best) best = codeBest;
  if (!best) {
    // try explicit "room <code>" tokens like g6 / f101 / g-1
    const m = n.match(/(?:room|rm)\s+([a-z0-9-]{1,16})/);
    if (m) {
      const resolved = resolveRoomName(m[1]);
      if (resolved) return resolved;
      const exact = names.find((x) => norm(x) === m[1] || norm(x).split(" ")[0] === m[1]);
      if (exact) return exact;
    }
  }
  return best?.name || null;
}

function fmtEntryLine(e) {
  return `${e.day} ${formatRange(e.start, e.end)} · ${e.subject} · ${e.room} · ${e.teacher}${e.type ? ` (${typeWord(e.type)})` : ""}`;
}
function typeWord(t) {
  const x = String(t || "").toUpperCase();
  return x === "L" ? "Lecture" : x === "T" ? "Tutorial" : x === "P" ? "Practical" : (x === "L+P" || x === "LP") ? "Lecture + Practical" : x || "Class";
}

function scheduleFor(profile, q) {
  // Allow explicit group code in the question (e.g. "ECB1 timetable").
  const toks = tokens(q, true).map((t) => t.toUpperCase());
  for (const tok of toks) {
    if (data.timetable?.subGroups?.[tok] || data.timetable?.classGroups?.[tok]) {
      return { group: tok, entries: scheduleForGroup(tok, profile).entries, explicit: true };
    }
  }
  const group = profile ? profileSelectionGroup(profile) : null;
  if (!group) return { group: null, entries: [], explicit: false };
  return { group, entries: scheduleForGroup(group, profile).entries, explicit: false };
}

function breakScheduleText(b) {
  if (!b?.active) return "";
  if (b.mode === "between") {
    return `Your listed provisional ESE Dec 2026 exams are over and classes are not in session; B.Tech Semester 2 classes begin ${b.startLong}${b.evSem?.reference ? ` (Even Semester 2026–27 dept calendar, Ref ${b.evSem.reference})` : ""}.`;
  }
  if (b.mode === "new-term") {
    return `Your listed ESE Dec 2026 exams are over and the verified next-term date (${b.startLong}) has passed; this snapshot still contains the Jul–Dec 2026 timetable.`;
  }
  return "Your listed provisional ESE Dec 2026 exams are over and next-term dates are not published in this snapshot.";
}

function baseAnswer(intent, text, extra = {}) {
  const answer = {
    ok: true, intent, text,
    facts: extra.facts || [],
    sources: dedupeSources(extra.sources || []),
    actions: extra.actions || [],
    followups: extra.followups || []
  };
  if (extra._hints && typeof extra._hints === "object") answer._hints = extra._hints;
  return answer;
}

function fallback(q, profile) {
  const suggestions = ["When is my next class?", "Which rooms are free now?", "Which rooms have timetable conflicts?", "When is my next exam?", "Next holiday", "Syllabus of BSC101", "Latest notices"];
  return baseAnswer("fallback",
    "I couldn't match that to a verified record in the campus data, so I won't guess. I can answer questions about your timetable, rooms and room-source conflicts, exams, holidays, notices, syllabus and previous-year papers — try one of the suggestions or rephrase with a course code, room or day.",
    {
      sources: [SRC.timetable(), SRC.notices(), SRC.scheme()],
      actions: [{ label: "Open full search", href: "#/timetable" }, { label: "Browse notices", href: "#/notices" }],
      followups: suggestions
    }
  );
}

/* ==========================================================================
   Deterministic academic calculators (only arithmetic over user numbers)
   ========================================================================== */
function calcNumbers(text) {
  return (String(text || "").match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((n) => Number.isFinite(n));
}

function calcTargetPercent(text) {
  const t = String(text || "").replace(/\bpercent(?:age)?\b/gi, "%");
  const m = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:attendance|target)?/) || t.match(/(?:target|required|minimum|min)\s*(?:of|is|=|:|at)?\s*(\d+(?:\.\d+)?)\s*%?/);
  if (!m) return 75;
  const value = Number(m[1]);
  return Number.isFinite(value) ? value : 75;
}

function calcAttendanceItems(n) {
  let m;
  m = n.match(/attended\s+(\d+)\s*(?:classes?|lectures?|periods?)?\s*(?:out of|of|\/)\s*(\d+)/);
  if (m) return { attended: Number(m[1]), total: Number(m[2]) };
  // "X out of Y" / "X of Y" / "X/Y"; a percentage like "75% of 40" does not match.
  m = n.match(/(\d+)\s*(?:classes?|lectures?|periods?)?\s*(?:out of|of|\/)\s*(\d+)/);
  if (m) return { attended: Number(m[1]), total: Number(m[2]) };
  m = n.match(/attended\s*[:=]?\s*(\d+)[\s,]*(?:total|out of)\s*[:=]?\s*(\d+)/);
  if (m) return { attended: Number(m[1]), total: Number(m[2]) };
  m = n.match(/total\s*[:=]?\s*(\d+)[\s,]*attended\s*[:=]?\s*(\d+)/);
  if (m) return { attended: Number(m[2]), total: Number(m[1]) };
  return null;
}

function answerCalculator(raw, q) {
  const textRaw = String(raw || "").trim();
  const lower = textRaw.toLowerCase();
  const n = norm(textRaw);
  if (!textRaw) return null;

  /* Attendance */
  if (/\b(attendance|attended|bunk|skip)\b/.test(n) && /\b(attendance|attended|classes|lectures|periods|skip|bunk)\b/.test(n)) {
    const hasPercent = /%|percent(?:age)?/.test(lower);
    if (!hasPercent && !/\b(attended|out of|skip|bunk|attendance|classes|lectures|periods)\b/.test(n)) return null;
    const pair = calcAttendanceItems(lower);
    if (!pair) {
      return baseAnswer("calculator", "To compute attendance, give the classes attended and the total held, for example “attendance 30 out of 40” or “30 of 40 classes for 75% attendance”. I only use the numbers you type and never guess your official attendance.",
        { facts: [{ label: "Format", value: "attendance <attended> out of <total> [for <target>%]" }] });
    }
    let target = calcTargetPercent(lower);
    // If the only percentage is the computed value (e.g. "attendance 30/40"), keep the default 75%.
    if (!/%|percent(?:age)?|target|required|minimum|min\b/.test(lower)) target = 75;
    const stats = attendanceStats(pair.attended, pair.total, target);
    if (!stats.ok) {
      return baseAnswer("calculator", `I can't compute that attendance: ${stats.error}. Check that attended ≤ total and both are whole numbers.`, {}); 
    }
    let text = `Your attendance is ${stats.attended} of ${stats.total} = ${stats.currentFormatted}%. With a ${formatNumber(stats.target, 2)}% target, you ${stats.meets ? "meet it" : "do not meet it"}${stats.meets && stats.skipAllowed > 0 ? ` and could miss up to ${stats.skipAllowed} more class${stats.skipAllowed === 1 ? "" : "es"} (assuming every future class is held and you skip it)` : ""}.`;
    if (stats.meets && stats.skipAllowed === 0) text += " At this target you have no margin to miss another class.";
    if (!stats.meets) {
      text += stats.attendNeeded === null
        ? " That target is 100%, so it cannot be reached after missing a class."
        : ` To reach ${formatNumber(stats.target, 2)}% you would need to attend ${stats.attendNeeded} more consecutive class${stats.attendNeeded === 1 ? "" : "es"} (assuming all are held).`;
    }
    text += " This is arithmetic from your numbers; the college's official attendance record and rounding rules may differ.";
    const facts = [
      { label: "Attendance", value: `${stats.attended}/${stats.total} = ${stats.currentFormatted}%` },
      { label: "Target", value: `${formatNumber(stats.target, 2)}%` },
      { label: "Status", value: stats.meets ? "Meets target" : "Below target" },
      { label: "Classes that can be missed", value: String(stats.skipAllowed) },
      { label: "Classes needed to reach target", value: stats.attendNeeded === null ? "Not possible at 100% target" : String(stats.attendNeeded) },
      { label: "Note", value: stats.note }
    ];
    return baseAnswer("calculator", text, { facts, followups: ["Attendance 30 out of 40", "CGPA 8.2 to percentage", "SGPA with credits 4 3 2 and grades 9 8 7"] });
  }

  /* CGPA <-> percentage */
  const cgpaCue = /\bcgpa\b/.test(n) || (/\bgpa\b/.test(n) && /percent|percentage|\bconvert\b/.test(n));
  if (cgpaCue && !hasAny(q, ["certificate", "form", "download", "downloads", "document", "subject", "syllabus"])) {
    const percentWord = /percent|percentage|%/.test(lower);
    if (percentWord || /\bconvert|conversion\b/.test(n)) {
      const pctToCgpa = /(?:percentage|percent|%)\s*(?:to|into|in)\s*cgpa/.test(lower) ||
        /\d+(?:\.\d+)?\s*(?:%|percent|percentage)\s*(?:to|into|in)\s*(?:cgpa|gpa)/.test(lower) ||
        /(?:convert|conversion of)\s*\d+(?:\.\d+)?\s*(?:%|percent|percentage)/.test(lower) ||
        /\b(?:cgpa|gpa)\s*(?:from|of)\s*(?:percentage|percent)/.test(n);
      let value = null;
      if (pctToCgpa) {
        const m = lower.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|percentage)/) || lower.match(/(?:percentage|percent)\s*(?:is|=|:|of)?\s*(\d+(?:\.\d+)?)/) || lower.match(/(\d+(?:\.\d+)?)/);
        value = m ? Number(m[1]) : null;
      } else {
        const m = lower.match(/(\d+(?:\.\d+)?)\s*(?:cgpa|gpa)/) || lower.match(/(?:cgpa|gpa)\s*(?:is|=|:|of|to|with)?\s*(\d+(?:\.\d+)?)/) || lower.match(/(\d+(?:\.\d+)?)/);
        value = m ? Number(m[1]) : null;
      }
      if (value == null || !Number.isFinite(value)) {
        return baseAnswer("calculator", "Tell me the CGPA (or percentage) value to convert, for example “CGPA 8.2 to percentage” or “82% to CGPA”. I can apply arithmetic rules such as CGPA × 9.5 (default), (CGPA − 0.5) × 10 (AICTE), or × 10, but no official GNDEC/PTU conversion rule is bundled — check your marksheet for the official formula.",
          { facts: [{ label: "Available arithmetic rules", value: "CGPA × 9.5 (default) · (CGPA − 0.5) × 10 (AICTE) · CGPA × 10" }] });
      }
      const mode = resolveCgpaMode(n);
      const res = pctToCgpa ? percentageToCgpa(value, mode) : cgpaToPercentage(value, mode);
      if (!res.ok) {
        return baseAnswer("calculator", `I can't convert that value: ${res.error}.`, {});
      }
      const text = pctToCgpa
        ? `Using ${res.formula}, ${formatNumber(value)}% maps to a CGPA of ${res.formatted}. ${res.note}`
        : `Using ${res.formula}, a CGPA of ${formatNumber(value)} maps to ${res.formatted}%. ${res.note}`;
      return baseAnswer("calculator", text, {
        facts: [
          { label: pctToCgpa ? "Percentage" : "CGPA", value: formatNumber(value) },
          { label: "Arithmetic rule", value: res.formula },
          { label: pctToCgpa ? "CGPA result" : "Percentage result", value: res.formatted },
          { label: "Note", value: res.note }
        ],
        followups: ["CGPA 8.2 to percentage", "82% to CGPA using AICTE rule", "SGPA with credits 4 3 2 and grades 9 8 7"]
      });
    }
  }

  /* SGPA from credits and grade points */
  const sgpaCue = /\bsgpa\b/.test(n) || ((/\bcredits?\b|\bcr\b/.test(n)) && /\b(?:grade\s*points?|grades?|gp)\b/.test(n));
  if (sgpaCue) {
    const items = [];
    const seen = new Set();
    const addItem = (credits, gradePoints) => {
      const c = Number(credits), g = Number(gradePoints);
      const key = `${credits}|${gradePoints}`;
      if (!Number.isFinite(c) || !Number.isFinite(g) || seen.has(key)) return;
      seen.add(key);
      items.push({ credits: c, gradePoints: g });
    };
    const work = lower.replace(/\b(?:sgpa|calculate|compute|find|my|is|for|with|and|the|of|a|an)\b/g, " ");
    // Explicit "X credits ... grade [points] Y" pairs.
    const pairCreditFirst = /(\d+(?:\.\d+)?)\s*(?:credits?|cr)\s*(?:with|and|:|=|,|of)?\s*(?:having\s*)?(?:grade\s*points?|grade|points?|gp)?\s*(?:is|=|:|of)?\s*(\d+(?:\.\d+)?)/g;
    let m;
    while ((m = pairCreditFirst.exec(work))) addItem(m[1], m[2]);
    if (!items.length) {
      const pairGradeFirst = /(?:grade\s*points?|grade|points?|gp)\s*(?:is|=|:|of)?\s*(\d+(?:\.\d+)?)\s*(?:with|and|in|for|,|:)?\s*(\d+(?:\.\d+)?)\s*(?:credits?|cr)/g;
      while ((m = pairGradeFirst.exec(work))) addItem(m[2], m[1]);
    }
    if (!items.length) {
      const listMatch = lower.match(/credits?\s*(?:are|=|:|of)?\s*((?:\d+(?:\.\d+)?(?:\s*(?:,|and|\s)\s*)?)+?)\s*(?:and\s*)?(?:grade\s*points?|grades?|points?)\s*(?:are|=|:|of)?\s*((?:\d+(?:\.\d+)?(?:\s*(?:,|and|\s)\s*)?)+)/);
      if (listMatch) {
        const creds = calcNumbers(listMatch[1]);
        const grades = calcNumbers(listMatch[2]);
        if (creds.length === grades.length) creds.forEach((c, i) => addItem(c, grades[i]));
      }
    }
    if (!items.length) {
      const rev = lower.match(/(?:grade\s*points?|grades?|points?)\s*(?:are|=|:|of)?\s*((?:\d+(?:\.\d+)?(?:\s*(?:,|and|\s)\s*)?)+?)\s*(?:and\s*)?credits?\s*(?:are|=|:|of)?\s*((?:\d+(?:\.\d+)?(?:\s*(?:,|and|\s)\s*)?)+)/);
      if (rev) {
        const grades = calcNumbers(rev[1]);
        const creds = calcNumbers(rev[2]);
        if (creds.length === grades.length) creds.forEach((c, i) => addItem(c, grades[i]));
      }
    }
    const result = sgpaFromCredits(items);
    if (!result.ok) {
      return baseAnswer("calculator", `I can't compute SGPA yet: ${result.error}. Give each course's credits and grade points, for example “SGPA with credits 4, 3, 2 and grades 9, 8, 7” or “4 credits grade 9, 3 credits grade 8”. Grade points must be on the 10-point scale and are used exactly as you enter them.`,
        { facts: [{ label: "Formula", value: "SGPA = Σ(credits × grade points) ÷ Σ(credits)" }] });
    }
    return baseAnswer("calculator", `Your computed SGPA is ${result.formatted} across ${result.totalCredits} credits (Σ(credits × grade points) = ${result.totalPoints}). ${result.note}`,
      {
        facts: [
          { label: "SGPA", value: result.formatted },
          { label: "Total credits", value: String(result.totalCredits) },
          { label: "Weighted grade points", value: String(result.totalPoints) },
          { label: "Courses included", value: String(items.length) },
          { label: "Note", value: result.note }
        ],
        followups: ["CGPA 8.2 to percentage", "Attendance 30 out of 40", "SGPA with credits 4 3 2 and grades 9 8 7"]
      });
  }

  /* Percentage of a number / "X is what percent of Y" */
  const pctText = lower.replace(/\bpercent(?:age)?\b/g, "%");
  const whatsPct = pctText.match(/(\d+(?:\.\d+)?)\s*(?:is\s*)?what\s*%\s*of\s*(\d+(?:\.\d+)?)/);
  if (whatsPct) {
    const a = Number(whatsPct[1]), b = Number(whatsPct[2]);
    if (b === 0) return baseAnswer("calculator", "I can't divide by zero to find that percentage.", {});
    const value = (a / b) * 100;
    return baseAnswer("calculator", `${formatNumber(a)} is ${formatNumber(value, 2)}% of ${formatNumber(b)}.`,
      { facts: [{ label: "Percentage", value: `${formatNumber(value, 2)}%` }, { label: "Calculation", value: `(${formatNumber(a)} ÷ ${formatNumber(b)}) × 100` }] });
  }
  const pctOf = pctText.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of|from|on)\s*(\d+(?:\.\d+)?)/);
  if (pctOf) {
    const res = percentageOf(Number(pctOf[1]), Number(pctOf[2]));
    if (res.ok) {
      return baseAnswer("calculator", `${formatNumber(pctOf[1])}% of ${formatNumber(pctOf[2])} = ${res.formatted}.`,
        { facts: [{ label: "Result", value: res.formatted }, { label: "Calculation", value: `${formatNumber(pctOf[1])}% × ${formatNumber(pctOf[2])}` }] });
    }
  }

  /* Bounded arithmetic expressions (+ - * / ^ and parentheses) */
  let expr = lower
    .replace(/[×✕]/g, "*").replace(/[÷]/g, "/").replace(/[−–]/g, "-")
    .replace(/\bmultiplied by\b|\btimes\b|\bmultiply by\b|\binto\b/g, "*")
    .replace(/\bdivided by\b|\bdivide by\b|\bover\b/g, "/")
    .replace(/\bplus\b|\badd\b/g, "+")
    .replace(/\bminus\b|\bsubtract\b/g, "-")
    .replace(/\bto the power of\b|\bpower\b|\braise to\b/g, "^")
    .replace(/\bpercent(?:age)?\b/g, "%")
    .replace(/\b(?:please|calculate|compute|evaluate|solve|what is|whats|what's|how much is|find the value of|find value of|the value of|value of|answer|me|give|result)\b/g, " ")
    .replace(/[?=]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Reject date-like inputs such as 17/12/2026.
  if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(expr)) return null;
  // Convert percentages inside arithmetic to a decimal fraction.
  expr = expr.replace(/(\d+(?:\.\d+)?)\s*%/g, "($1/100)");
  if (expr && /^[\d\s.+\-*/^()]+$/.test(expr) && /\d/.test(expr) && /[+\-*/^]/.test(expr)) {
    const res = evaluateExpression(expr);
    if (!res.ok) {
      return baseAnswer("calculator", `I can't evaluate that expression: ${res.error}. I only handle bounded arithmetic with + − × ÷ ^ and parentheses.`, {});
    }
    return baseAnswer("calculator", `${expr.replace(/\s+/g, " ")} = ${formatNumber(res.value, 6)}.`,
      { facts: [{ label: "Expression", value: expr.replace(/\s+/g, " ") }, { label: "Result", value: formatNumber(res.value, 6) }] });
  }
  return null;
}

/* ==========================================================================
   Transcribed exam notices: MSE-II sittings and ESE centre allocations
   ========================================================================== */
function isMseNoticeQuery(q) {
  return /\b(?:mse|mse2|mseii|mse2|midterm|midterms|internal exam|internal exams|sessional|sessionals)\b/.test(q) ||
    /\bmse[\s-]*(?:2|ii|two)\b/.test(q) ||
    /\bmid[\s-]?term\b/.test(q) ||
    (hasAny(q, ["workshop exam", "workshop schedule", "transcribed exam", "transcribed notice"]) && hasAny(q, ["exam", "exams", "date", "dates", "schedule", "sitting", "sittings"]));
}

function isExamCentreQuery(q) {
  if (!/\b(?:centre|center|allocation|allotted|allotment|room allocation|exam room)\b/.test(q)) return false;
  return /\b(?:exam|exams|ese|mse|midterm|mid term|theory|paper|papers)\b/.test(q) ||
    /\b(?:my|which|what|where|allotted|allocation)\s*(?:exam\s*)?(?:centre|center)\b/.test(q);
}

function answerMseNotices(raw, q, profile, now) {
  const notices = data.examNotices?.mse;
  const sessions = notices?.sessions || [];
  if (!sessions.length) return null;
  const explicitSection = (q.match(/\b([a-z]{2,3}[a-f]?)\b/g) || [])
    .map((t) => t.toUpperCase())
    .find((t) => mseSectionList().includes(t));
  let section = explicitSection || "";
  let sourceNote = "";
  if (!section && profile) {
    const match = mseExamsForProfile(profile);
    if (match.section) section = match.section;
    else if (match.matches.length > 1) {
      return baseAnswer("exams", `Your profile maps to more than one transcribed MSE section (${match.matches.join(", ")}), so Pulse won't guess which sitting applies. Ask with your exact section, e.g. “MSE-II dates for ${match.matches[0]}”. These sittings are transcribed from user-supplied notices (${notices.sourceLabel}); verify any revision on the official notice board.`,
        { sources: [SRC.mseNotice(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Open notices", href: "#/notices" }] });
    }
  }
  const sectionList = mseSectionList();
  if (!section) {
    return baseAnswer("exams", `MSE-II sittings are listed by section, and no section was recognised from your question${profile ? " or saved profile" : ""}. Transcribed sections: ${sectionList.join(", ")}. Set up your profile or ask with a section code, e.g. “MSE-II dates for ECA”. These sittings are transcribed from user-supplied notices and are not independently verified — verify any revision on the official notice board.`,
      { facts: [{ label: "Available sections in transcribed notice", value: sectionList.join(", ") }], sources: [SRC.mseNotice(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Open notices", href: "#/notices" }], followups: ["MSE-II dates for ECA", "When is my next exam?"] });
  }
  let list = mseSessionsForSection(section);
  const subjectTokens = tokens(q).filter((t) => !["mse", "mse2", "mseii", "mid", "term", "midterm", "midterms", "exam", "exams", "date", "dates", "schedule", "sitting", "sittings", "for", "of", "my", "the", "workshop", "theory", "ii", "2", "two", "internal", "sessional"].includes(t));
  if (subjectTokens.length) {
    const filtered = list.filter((e) => subjectTokens.every((t) => String(e.title).toLowerCase().includes(t) || (e.category || "").toLowerCase().includes(t)));
    if (filtered.length) list = filtered;
  }
  if (hasAny(q, ["workshop"])) {
    const ws = list.filter((e) => /workshop/i.test(e.category || ""));
    if (ws.length) list = ws;
  }
  if (hasAny(q, ["theory"])) {
    const th = list.filter((e) => /theory/i.test(e.category || ""));
    if (th.length) list = th;
  }
  if (!list.length) {
    return baseAnswer("exams", `No transcribed MSE-II sitting matched section ${section}${subjectTokens.length ? ` and subject “${subjectTokens.join(" ")}”` : ""}. Sections included in the transcribed notice: ${sectionList.join(", ")}. Verify any revision on the official notice board.`,
      { sources: [SRC.mseNotice(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Open notices", href: "#/notices" }] });
  }
  const todayIso = dateISO(now);
  const upcoming = list.filter((e) => e.date >= todayIso);
  const facts = list.map((e) => ({
    label: `${e.date} · ${formatRange(e.start, e.end)}`,
    value: `${e.title} · ${e.category} · sections ${e.sections.join(", ")}${e.sourceNote ? ` · ${e.sourceNote}` : ""}`
  }));
  const pastNote = !upcoming.length ? " All of these November 2026 sittings are in the past relative to the current date; no upcoming MSE notice is bundled." : "";
  const text = `Transcribed MSE-II sittings for section ${section} (${list.length} ${list.length === 1 ? "row" : "rows"}): ${list.map((e) => `${e.title} on ${dateLabel(e.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} ${formatRange(e.start, e.end)}${/workshop/i.test(e.category) ? " (workshop)" : ""}`).join("; ")}.${pastNote} Provenance: ${notices.sourceLabel}. ${notices.provenanceNote}`;
  return baseAnswer("exams", text, {
    facts,
    sources: [SRC.mseNotice(), SRC.notices()],
    actions: [
      { label: "Open date sheets", href: "#/exams" },
      { label: "Official notice board", href: notices.verifyUrl || "https://erp.gndec.ac.in/notice", external: true }
    ],
    followups: ["When is my next exam?", "ESE exam centre for my branch", "Latest notices"]
  });
}

function answerExamCentre(raw, q, profile) {
  const notice = eseCentreNotice();
  const allocations = eseCentreAllocations();
  if (!notice || !allocations.length) return null;
  const resolved = resolveEseCentre(raw, profile);
  const provenance = `${notice.sourceLabel}${notice.sourceNumber ? ` (${notice.sourceNumber}, dated ${notice.date})` : ""}. ${notice.scopeNote}`;
  if (resolved.ambiguous) {
    return baseAnswer("exams", `The transcribed ESE Nov 2026 centre notice lists more than one matching centre (${resolved.matches.map((n) => `#${n}`).join(", ")}), so Pulse won't guess. Ask with your branch or programme name, e.g. “ESE exam centre for CSE”. ${provenance}`,
      { facts: allocations.map((a) => ({ label: `Centre ${a.number}`, value: `${a.name} · ${(a.programmes || []).join(", ")}` })), sources: [SRC.eseCentre(), SRC.notices()], actions: [{ label: "Official notice board", href: notice.verifyUrl || "https://erp.gndec.ac.in/notice", external: true }] });
  }
  if (!resolved.allocation) {
    const target = resolved.source === "explicit"
      ? "the programme/branch in your question"
      : (profile?.branch ? `${profile.branch} from your saved profile` : "your question");
    return baseAnswer("exams", `No ESE Nov 2026 centre allocation matched ${target}. Published allocations cover: ${allocations.map((a) => `Centre ${a.number} ${a.name} — ${(a.programmes || []).join(", ")}`).join("; ")}. ${provenance}`,
      { facts: allocations.map((a) => ({ label: `Centre ${a.number}`, value: `${a.name} · rooms: ${(a.rooms || []).join("; ")}` })), sources: [SRC.eseCentre(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Official notice board", href: notice.verifyUrl || "https://erp.gndec.ac.in/notice", external: true }], followups: ["ESE exam centre for CSE", "When is my next exam?"] });
  }
  const a = resolved.allocation;
  const via = resolved.source === "profile" ? "your saved profile" : "the branch/programme in your question";
  const text = `ESE Nov 2026 centre ${a.number}: ${a.name}, allocated to ${a.programmes.join(", ")} (matched via ${via}). Rooms listed: ${a.rooms.join("; ")}. This notice assigns rooms to programmes/branches, not an individual student's exact room or seat. ${provenance}`;
  const facts = [
    { label: "Centre", value: `${a.number} · ${a.name}` },
    { label: "Programmes / branches", value: (a.programmes || []).join(", ") },
    ...(a.rooms || []).map((r, i) => ({ label: `Rooms ${i + 1}`, value: r })),
    { label: "Notice", value: `${notice.sourceNumber || "—"} · ${notice.date || "date not printed"}` },
    { label: "Scope", value: notice.scopeNote }
  ];
  return baseAnswer("exams", text, {
    facts,
    sources: [SRC.eseCentre(), SRC.notices()],
    actions: [
      { label: "Official notice board", href: notice.verifyUrl || "https://erp.gndec.ac.in/notice", external: true },
      { label: "Open date sheets", href: "#/exams" }
    ],
    followups: ["When is my next exam?", "MSE-II dates for ECA", "Latest notices"]
  });
}

/* ==========================================================================
   Curated, dated college-wide facts (official GNDEC pages + brochures)
   ========================================================================== */
const COLLEGE_BRANCH_ALIASES = [
  { re: /\b(?:cse|computer science(?: and engineering)?|cs)\b/i, name: "Computer Science and Engineering", branch: "CSE" },
  { re: /\b(?:it|information technology)\b/i, name: "Information Technology", branch: "IT" },
  { re: /\b(?:ece|electronics?(?: and communication(?: engineering)?)?|ec)\b/i, name: "Electronics and Communication Engineering", branch: "ECE" },
  { re: /\b(?:ee|electrical(?: engineering)?)\b/i, name: "Electrical Engineering", branch: "EE" },
  { re: /\b(?:me|mechanical(?: engineering)?)\b/i, name: "Mechanical Engineering", branch: "ME" },
  { re: /\b(?:ce|civil(?: engineering)?)\b/i, name: "Civil Engineering", branch: "CE" },
  { re: /\b(?:rai|robotics(?: and (?:artificial intelligence|ai))?)\b/i, name: "Robotics and Artificial Intelligence", branch: "RAI" },
  { re: /\b(?:mba)\b/i, name: "MBA", branch: "MBA" },
  { re: /\b(?:mca)\b/i, name: "MCA", branch: "MCA" },
  { re: /\b(?:bba)\b/i, name: "BBA", branch: "BBA" },
  { re: /\b(?:bca)\b/i, name: "BCA", branch: "BCA" },
  { re: /\b(?:b\.?com|bachelor of commerce)\b/i, name: "B.Com (Entrepreneurship)", branch: "BCOM" },
  { re: /\b(?:b\.?voc|bachelor of vocation)\b/i, name: "B.Voc (Interior Design)", branch: "BVOC" },
  { re: /\b(?:b\.?arch|architecture)\b/i, name: "B.Arch (GNDEC School of Architecture)", branch: "ARCH" }
];

function collegeSourceList(ids = []) {
  const c = collegeData();
  const list = [];
  for (const id of ids) {
    const s = c?.sources?.[id];
    if (s?.url) list.push(src(s.label || "Official GNDEC source", s.url));
  }
  if (!list.length) list.push(SRC.web());
  return dedupeSources(list);
}

function collegeCheckedSuffix() {
  const c = collegeData();
  return c?.checkedAt ? ` Snapshot checked ${c.checkedAt}; verify the linked official page for any later change.` : "";
}

function collegeHasLocationCue(raw) {
  return hasLocationCue(raw) || hasAny(raw, ["where", "wheres", "located", "location", "address", "floor", "block", "building", "room", "rooms"]);
}

function answerCollegeAdmissions(raw, q) {
  const c = collegeData();
  if (!c) return null;
  const admissionsCue = /\b(?:admission|admissions|admission process|eligibility|counselling|counseling|quota|last date|deadline|apply)\b/.test(q);
  if (!admissionsCue) return null;
  if (hasAny(raw, ["fee", "fees", "tuition", "scholarship", "scholarships"])) return null;
  if (hasAny(raw, ["admission cell", "admission office", "admission enquiry"])) return null;
  if (hasAny(raw, ["phone", "phones", "contact", "email", "address", "cell", "office"])) return null;
  if (collegeHasLocationCue(raw)) return null;
  const sourceIds = ["admissions", "contact"];
  const texts = c.guidance?.admissions;
  const text = `${texts?.summary || "Use the official GNDEC admissions page for current eligibility, counselling, quotas, deadlines and fees."} ${texts?.action || ""} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim();
  return baseAnswer("college", text, {
    facts: [
      { label: "Official admissions page", value: c.sources?.admissions?.url || "https://admission.gndec.ac.in/admission/" },
      { label: "Academic / Admission phone", value: "0161 5064704" },
      { label: "Campus address", value: c.identity?.address || c.contact?.address || "" },
      { label: "Checked", value: c.checkedAt || "" }
    ],
    sources: collegeSourceList(sourceIds),
    actions: [
      { label: "Official admissions page", href: c.sources?.admissions?.url || "https://admission.gndec.ac.in/admission/", external: true },
      { label: "Official notice board", href: c.sources?.noticeboard?.url || "https://erp.gndec.ac.in/notice", external: true }
    ],
    followups: ["What courses does GNDEC offer?", "What is the fee structure?", "What scholarships are available?", "Where is the admission cell?"]
  });
}

function answerCollegeKnowledge(raw, q, profile, now) {
  const c = collegeData();
  if (!c) return null;
  const n = norm(raw);
  if (!n) return null;
  const askedCode = extractCode(q);
  if (askedCode && courseByCode(askedCode)) return null;
  if (hasAny(q, ["syllabus", "syllabi", "credit", "credits", "unit", "units", "marks", "who teaches", "teacher", "mentor", "timetable", "time table", "paper", "papers", "previous year", "holiday", "holidays"])) return null;
  if (hasAny(q, ["exam", "exams", "ese", "mse", "midterm", "mid-term", "centre", "center", "allocation", "allotted", "datesheet", "date sheet"])) return null;
  if (hasAny(q, ["download", "downloads", "form", "forms", "bonafide", "transcript", "migration", "bus pass", "gate pass", "proforma"])) return null;

  /* Admissions (non-location questions) */
  const adm = answerCollegeAdmissions(raw, q);
  if (adm) return adm;

  /* History / identity / affiliation / autonomy */
  if (hasAny(q, ["history", "established", "establishment", "founded", "foundation", "foundation stone", "1956", "nankana sahib", "trust", "autonomous", "autonomy", "affiliated", "affiliating university", "which university", "mission", "motto", "about gndec", "about the college", "about college", "what is gndec", "gndec overview"]) ||
    /\bwhen (?:was|is) (?:gndec|the college) (?:established|founded|started)\b/.test(q) ||
    /\bhow old is (?:gndec|the college)\b/.test(q)) {
    const id = c.identity || {};
    const facts = [
      { label: "Established", value: `${id.establishedYear || 1956}` },
      { label: "Trust", value: id.trust || "Nankana Sahib Education Trust" },
      { label: "Foundation stone", value: `${id.foundationStone?.dateText || "8 April 1956"}${id.foundationStone?.laidBy ? `, laid by ${id.foundationStone.laidBy}` : ""}` },
      { label: "Mission", value: id.mission || "" },
      { label: "Autonomous status", value: id.autonomousStatus || "" },
      { label: "Affiliating university", value: id.affiliatingUniversity || "" },
      { label: "Checked", value: c.checkedAt || "" }
    ];
    const text = `GNDEC was established in ${id.establishedYear || 1956} by the ${id.trust || "Nankana Sahib Education Trust"}; its foundation stone was laid on ${id.foundationStone?.dateText || "8 April 1956"}${id.foundationStone?.laidBy ? ` by ${id.foundationStone.laidBy}` : ""}. ${id.autonomousStatus || ""}. Its mission is “${id.mission || ""}”. Its public UGC self-disclosure lists ${id.affiliatingUniversity || "its affiliating university"}.${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim();
    return baseAnswer("college", text, { facts, sources: collegeSourceList(["history", "ugcDisclosure"]), actions: [{ label: "Official history page", href: c.sources?.history?.url || "https://gndec.ac.in/?q=node%2F10", external: true }], followups: ["What courses does GNDEC offer?", "What facilities are on campus?", "How do I reach GNDEC?"] });
  }

  /* Programs / intakes */
  const programCue = /\b(?:programs?|programmes?|courses? offered|which courses|what courses|list courses|branches offered|intake|seats?|b\.?tech|m\.?tech|b\.?arch|b\.?voc|b\.?com|bba|bca|mca|mba)\b/.test(q);
  const asksAboutOwnCourses = /\b(?:my|semester|sem|semesters|first year|1st year|second year|2nd year|subject|subjects|syllabus|credits?|units?|topics?|chapters?)\b/.test(q);
  if (programCue && !asksAboutOwnCourses && !hasAny(q, ["fees", "fee", "scholarship", "admission"]) && (!hasAny(q, ["semester", "first year", "second year"]) || hasAny(q, ["offered", "intake", "seats", "programs", "programmes"]))) {
    const p = c.programs;
    const mentioned = COLLEGE_BRANCH_ALIASES.find((a) => a.re.test(n));
    const all = [
      ...p.btech.map((x) => ({ ...x, level: "B.Tech" })),
      ...p.mtech.map((x) => ({ ...x, level: "M.Tech" })),
      ...p.other.map((x) => ({ ...x, level: "Other" }))
    ];
    const asksSeats = /\b(?:seats?|intake|how many)\b/.test(q);
    if (asksSeats && mentioned) {
      const hit = all.filter((x) => x.name.toLowerCase().includes(mentioned.name.toLowerCase()) || x.name.toLowerCase().includes(mentioned.branch.toLowerCase()));
      if (hit.length) {
        const lines = hit.map((x) => `${x.level} ${x.name}: ${x.intake} seats (${x.years}-year programme${x.mode ? `, ${x.mode}` : ""})`);
        return baseAnswer("college", `Published intake snapshot: ${lines.join("; ")}. ${p.snapshotNote}${collegeCheckedSuffix()}`,
          { facts: hit.map((x) => ({ label: `${x.level} ${x.name}`, value: `${x.intake} seats · ${x.years} years${x.mode ? ` · ${x.mode}` : ""}` })), sources: collegeSourceList(["courses"]), actions: [{ label: "Official courses page", href: c.sources?.courses?.url || "https://gndec.ac.in/?q=courses", external: true }] });
      }
    }
    const btech = p.btech.map((x) => `${x.name} (${x.intake})`).join(", ");
    const mtech = p.mtech.map((x) => `${x.name} (${x.intake})`).join(", ");
    const other = p.other.map((x) => `${x.name} (${x.intake})`).join(", ");
    const facts = [
      { label: "B.Tech programmes (intake)", value: btech },
      { label: "M.Tech programmes (intake)", value: mtech },
      { label: "Other programmes (intake)", value: other },
      { label: "Snapshot", value: p.snapshotNote }
    ];
    const text = `GNDEC's official courses page snapshot lists: B.Tech — ${btech}; M.Tech — ${mtech}; other programmes — ${other}. ${p.snapshotNote}${collegeCheckedSuffix()}`;
    return baseAnswer("college", text, { facts, sources: collegeSourceList(["courses"]), actions: [{ label: "Official courses page", href: c.sources?.courses?.url || "https://gndec.ac.in/?q=courses", external: true }], followups: ["How many seats in CSE?", "What is the fee structure?", "What facilities are on campus?"] });
  }

  /* Fees */
  if (/\b(?:fees?|tuition fee|semester fee|fee structure)\b/.test(q)) {
    const g = c.guidance?.fees;
    return baseAnswer("college", `${g?.summary || "Compass does not guess college fees."} ${g?.action || "Check official admissions and fee information."} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Accounts phone", value: c.contact?.phones?.find((x) => /accounts/i.test(x.label || ""))?.value || "0161 5064705" }, { label: "Admissions phone", value: "0161 5064704" }, { label: "Official admissions page", value: c.sources?.admissions?.url || "" }],
        sources: collegeSourceList(["admissions", "contact"]),
        actions: [{ label: "Official admissions page", href: c.sources?.admissions?.url || "https://admission.gndec.ac.in/admission/", external: true }, { label: "Official downloads", href: "#/downloads" }],
        followups: ["What scholarships are available?", "What courses does GNDEC offer?", "Where is the admission cell?"] });
  }

  /* Scholarships */
  if (/\b(?:scholarship|scholarships|financial aid|fee waiver|post matric|bc scholarship|sc scholarship)\b/.test(q)) {
    const g = c.guidance?.scholarships;
    const forms = (data.campus?.downloads || []).filter((d) => /scholarship/i.test(d.title || ""));
    const facts = forms.slice(0, 6).map((d) => ({ label: "Official scholarship form", value: d.title, url: d.url }));
    return baseAnswer("college", `${g?.summary || "Scholarship rules change by scheme and session."} ${g?.action || "Check official notices and admissions information."}${forms.length ? ` Official downloads also include ${forms.length} scholarship-related form${forms.length === 1 ? "" : "s"}.` : ""} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts, sources: collegeSourceList(["admissions", "noticeboard"]), actions: [{ label: "Official admissions page", href: c.sources?.admissions?.url || "https://admission.gndec.ac.in/admission/", external: true }, { label: "Open downloads", href: "#/downloads" }, { label: "Official notice board", href: c.sources?.noticeboard?.url || "https://erp.gndec.ac.in/notice", external: true }],
        followups: ["What is the fee structure?", "Latest notices", "How do I apply for admission?"] });
  }

  /* Placements */
  if (/\b(?:placement|placements|recruitment|recruiters|salary|package|highest package|average package|campus placement)\b/.test(q) && !hasAny(q, ["training and placement officer", "tpo", "placement cell", "placement office", "where is"])) {
    const g = c.guidance?.placements;
    return baseAnswer("college", `${g?.summary || "Current placement statistics are not bundled."} ${g?.action || "Contact the Training and Placement Cell."} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Training & Placement Cell phone", value: "0161 5064511" }, { label: "Official notice board", value: c.sources?.noticeboard?.url || "" }],
        sources: collegeSourceList(["contact", "noticeboard"]),
        actions: [{ label: "Training & Placement Cell", href: "#/locations?q=Training%20%26%20Placement%20Cell" }, { label: "Official site", href: "https://gndec.ac.in/", external: true }],
        followups: ["Where is training and placement cell?", "Who is the TPO?", "Latest notices"] });
  }

  /* Results / admit card */
  if (/\b(?:result|results|marksheet|marksheets|grade card|grade sheet|revaluation|rechecking|re-checking)\b/.test(q)) {
    const g = c.guidance?.results;
    const steps = profile ? examNextSteps(profile, now) : null;
    if (steps) {
      const resultNotice = steps.results.notices[0];
      const termNotices = steps.nextTerm.notices.map((n) => n.title);
      const text = `${g?.summary || "Compass cannot access personal results."} ${g?.action || "Open the official academic portal."} Your listed provisional ESE Dec 2026 exams are over (last sitting: ${steps.lastExam ? `${steps.lastExam.date} · ${steps.lastExam.subject}` : "completed"}). ${resultNotice ? `Result notice in the snapshot: ${resultNotice.title}.` : "No result date is announced in the bundled notices snapshot — check the official exam portal and academic portal for updates."} Next semester: ${steps.nextTerm.label}. ${steps.nextTerm.startNote}${termNotices.length ? ` Next-term notices: ${termNotices.join("; ")}.` : ""} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim();
      return baseAnswer("college", text, {
        facts: [
          { label: "Exam status", value: "Listed ESE Dec 2026 sittings are over" },
          { label: "Result date", value: resultNotice ? resultNotice.title : "Not published in this snapshot" },
          { label: "Exam portal", value: steps.results.portals[0]?.url || "https://exam.gndec.ac.in/" },
          { label: "Academic portal", value: steps.results.portals[1]?.url || "https://academics.gndec.ac.in/" },
          { label: "Next semester", value: steps.nextTerm.label }
        ],
        sources: [...collegeSourceList(["academicPortal", "noticeboard"]), SRC.examPortal(), SRC.notices()],
        actions: [
          { label: "Check result on exam portal", href: steps.results.portals[0]?.url || "https://exam.gndec.ac.in/", external: true },
          { label: "Official academic portal", href: steps.results.portals[1]?.url || "https://academics.gndec.ac.in/", external: true },
          { label: "Open notices", href: "#/notices" }
        ],
        followups: ["When does next semester start?", "Latest notices", "Open date sheets"]
      });
    }
    return baseAnswer("college", `${g?.summary || "Compass cannot access personal results."} ${g?.action || "Open the official academic portal."} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Academic portal", value: c.sources?.academicPortal?.url || "https://academics.gndec.ac.in/" }, { label: "Notice board", value: c.sources?.noticeboard?.url || "" }],
        sources: collegeSourceList(["academicPortal", "noticeboard"]),
        actions: [{ label: "Official academic portal", href: c.sources?.academicPortal?.url || "https://academics.gndec.ac.in/", external: true }, { label: "Open downloads", href: "#/downloads" }, { label: "Official notice board", href: c.sources?.noticeboard?.url || "https://erp.gndec.ac.in/notice", external: true }],
        followups: ["Latest notices", "Where is the Examination Branch?", "When is my next exam?"] });
  }
  if (/\b(?:admit card|admit cards|hall ticket|hall tickets|roll number slip)\b/.test(q)) {
    const g = c.guidance?.admitCard;
    return baseAnswer("college", `${g?.summary || "Admit-card instructions are session-specific."} ${g?.action || "Check official notices and the academic portal."} ${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Academic portal", value: c.sources?.academicPortal?.url || "https://academics.gndec.ac.in/" }, { label: "Notice board", value: c.sources?.noticeboard?.url || "" }],
        sources: collegeSourceList(["academicPortal", "noticeboard"]),
        actions: [{ label: "Official academic portal", href: c.sources?.academicPortal?.url || "https://academics.gndec.ac.in/", external: true }, { label: "Official notice board", href: c.sources?.noticeboard?.url || "https://erp.gndec.ac.in/notice", external: true }, { label: "Open date sheets", href: "#/exams" }],
        followups: ["When is my next exam?", "Latest notices", "Where is the Examination Branch?"] });
  }

  /* Hostels */
  if (/\b(?:hostel|hostels|accommodation|boys hostel|girls hostel|mess)\b/.test(q)) {
    const h = c.hostel || {};
    const text = `The 2024 Information Brochure lists ${h.boysHostels ?? 3} boys' hostel${(h.boysHostels ?? 3) === 1 ? "" : "s"} and ${h.girlsHostels ?? 1} girls' hostel${(h.girlsHostels ?? 1) === 1 ? "" : "s"}, with accommodation subject to availability. ${h.liveNote || ""}${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim();
    return baseAnswer("college", text, {
      facts: [
        { label: "Boys' hostels", value: String(h.boysHostels ?? 3) },
        { label: "Girls' hostels", value: String(h.girlsHostels ?? 1) },
        { label: "Availability", value: h.availabilityNote || "Subject to availability" },
        { label: "Source", value: `GNDEC Information Brochure ${h.sourceYear || 2024}` }
      ],
      sources: collegeSourceList(["hostelBrochure", "contact"]),
      actions: [{ label: "Open hostels & places", href: "#/locations?q=hostel" }, { label: "Information Brochure 2024", href: c.sources?.hostelBrochure?.url || "", external: true }],
      followups: ["Where is Hostel No. 4 (Girls)?", "What facilities are on campus?", "What is the fee structure?"]
    });
  }

  /* Library (when a specific place wasn't already answered) */
  if (/\b(?:library|libraries)\b/.test(q)) {
    const phones = c.library?.phones || ["0161 5064597", "0161 5064598"];
    return baseAnswer("college", `The Central Library is listed on the official contact page with phone${phones.length > 1 ? "s" : ""} ${phones.join(" and ")}. ${c.library?.note || "Current hours are not bundled."}${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: phones.map((p) => ({ label: "Library phone", value: p })), sources: collegeSourceList(["contact"]), actions: [{ label: "Open Central Library", href: "#/locations?q=Central%20Library" }, { label: "Official contact page", href: c.sources?.contact?.url || "https://www.gndec.ac.in/?q=node%2F53", external: true }], followups: ["Where is the Central Library?", "What are the library timings?"] });
  }

  /* Campus facilities */
  if (/\b(?:facilities|facility|amenities|campus facilities|gym|gymnasium|swimming pool|gurdwara|dispensary|post office|open air theater|auditorium)\b/.test(q)) {
    const f = c.facilities || {};
    const items = f.items || [];
    const text = `The ${f.sourceLabel || "official GNDEC facilities brochure"} lists: ${items.join(", ")}. ${f.datedNote || "The brochure listing is dated."}${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim();
    return baseAnswer("college", text, {
      facts: items.map((item) => ({ label: "Listed facility", value: item })),
      sources: collegeSourceList(["facilitiesBrochure"]),
      actions: [{ label: "Open campus locations", href: "#/locations" }, { label: "Official facilities brochure", href: c.sources?.facilitiesBrochure?.url || "", external: true }],
      followups: ["Where is the Central Library?", "How many hostels are there?", "Where is the canteen?"]
    });
  }

  /* Academic blocks */
  if (/\b(?:blocks|how many blocks|block names|academic blocks)\b/.test(q)) {
    const b = c.blocks || {};
    return baseAnswer("college", `Published timetables and schedules reference ${ (b.names || []).join(", ") }. ${b.note || ""}${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Blocks referenced in published data", value: (b.names || []).join(", ") }], sources: collegeSourceList(["history", "contact"]), actions: [{ label: "Open campus locations", href: "#/locations" }], followups: ["Where is room G-12?", "Where is F107?", "Where is the Central Library?"] });
  }

  /* Stable contact details not already handled by the Locations answer */
  if (/\b(?:principal email|email of (?:the )?principal|main phone|main contact|college email|gndec email|official email|contact details|phone number of (?:the )?college|college phone number)\b/.test(q)) {
    const phones = (c.contact?.phones || []).map((p) => `${p.value} (${p.label})`).join("; ");
    return baseAnswer("college", `Official GNDEC contact snapshot: ${phones}. Email: ${c.contact?.email || "principal@gndec.ac.in"}. Address: ${c.contact?.address || ""}.${collegeCheckedSuffix()}`.replace(/\s+/g, " ").trim(),
      { facts: [{ label: "Address", value: c.contact?.address || "" }, ...(c.contact?.phones || []).map((p) => ({ label: p.label || "Phone", value: p.value })), { label: "Email", value: c.contact?.email || "principal@gndec.ac.in" }], sources: collegeSourceList(["contact"]), actions: [{ label: "Official contact page", href: c.sources?.contact?.url || "https://www.gndec.ac.in/?q=node%2F53", external: true }] });
  }
  return null;
}

/* ==========================================================================
   Intents
   ========================================================================== */
function answerProfile(q, profile) {
  if (!profile) {
    return baseAnswer("profile", "No profile is set up on this device yet. Set up your profile once (section, semester and group) and I'll use only that saved profile for personalised answers.",
      { actions: [{ label: "Set up profile", href: "#/welcome" }], sources: [SRC.roster()] });
  }
  const group = profileSelectionGroup(profile) || "—";
  const facts = [
    { label: "Name", value: profile.name || "Not set" },
    { label: "Branch / semester", value: `${profile.branch || "—"} · Semester ${profile.semester || "—"}` },
    { label: "Section", value: `${profile.section || "—"}${profile.subsection ? ` / ${profile.subsection}` : ""}` },
    { label: "Timetable group", value: group }
  ];
  if (profile.academicGroup) facts.push({ label: "Mentoring group", value: profile.academicGroup });
  if (profile.crn) facts.push({ label: "CRN", value: profile.crn });
  if (profile.reg) facts.push({ label: "Registration no.", value: profile.reg });
  const verifiedUrn = urnForStudent(profile) || profile.urn || "";
  if (verifiedUrn) facts.push({ label: "URN", value: verifiedUrn });
  else facts.push({ label: "URN", value: "Not published in verified sources; not guessed" });
  if (profile.mentor) facts.push({ label: "Mentor", value: profile.mentor });
  if (profile.mentorPhone) facts.push({ label: "Mentor phone", value: profile.mentorPhone });
  if (profile.venue) facts.push({ label: "Mentor venue", value: profile.venue });
  return baseAnswer("profile", "Here is the profile saved in this browser. Personalised answers use only these fields.", { facts, sources: [SRC.roster()], actions: [{ label: "Edit profile", href: "#/welcome?edit=1" }] });
}

function answerNextClass(q, profile, now, info) {
  const { group, entries, explicit } = scheduleFor(profile, q);
  const breakState = postExamBreak(profile, now);
  const asksNext = hasAny(q, ["next class", "next lecture", "next session", "upcoming class", "next period"]);
  const asksNow = hasAny(q, ["in class now", "class now", "current class", "right now", "ongoing class", "class going on"]);

  if (breakState?.active && (asksNext || asksNow)) {
    const facts = [
      { label: "Classes", value: breakState.mode === "between" ? "Not in session — semester break" : breakState.mode === "new-term" ? "Next-term date passed — verify current timetable" : "Exams complete — next-term date unpublished" }
    ];
    if (breakState.mode === "between") facts.push({ label: "College opens", value: `${breakState.startShort}${breakState.daysToStart === 0 ? " · today" : breakState.daysToStart === 1 ? " · tomorrow" : ` · in ${breakState.daysToStart} days`}` });
    return baseAnswer("timetable", `${breakScheduleText(breakState)} There is no live class now or next to report; the published weekly timetable${group ? ` for ${group}` : ""} is reference only.`, {
      facts,
      sources: [SRC.timetable(), SRC.academicCalendar()],
      actions: [
        { label: "Semester wrap-up", href: "#/exams" },
        { label: "Timetable preview", href: "#/timetable" },
        { label: "Academic calendar", href: "#/notices?tab=calendar" }
      ],
      followups: ["When does next semester start?", "What classes do I have today?", "Latest notices"]
    });
  }
  if (!group) {
    return baseAnswer("timetable", "I need your timetable group to check classes. Set up your profile (or ask with a group code like “ECB1 timetable”).",
      { actions: [{ label: "Set up profile", href: "#/welcome" }, { label: "Open timetable", href: "#/timetable" }], sources: [SRC.timetable()] });
  }
  if (!entries.length) {
    return baseAnswer("timetable", `The official timetable snapshot has no readable entries for group ${group}, so I can't list classes for it. Verify with your department timetable notice.`,
      { sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }
  const schedule = entries;

  // Subject-specific class query
  const subjEntries = pickSubjectEntries(schedule, q);
  const dayHint = DAYS.find((d) => new RegExp(`\\b${d}\\b`).test(norm(q)));
  const isToday = hasAny(q, ["today", "now", "next class", "current"]);
  const isTomorrow = hasAny(q, ["tomorrow"]);

  if (subjEntries.length) {
    const subjectNames = [...new Set(subjEntries.map((e) => e.subject))];
    const sorted = [...subjEntries].sort((a, b) => DAYS.indexOf(a.day.toLowerCase()) - DAYS.indexOf(b.day.toLowerCase()) || a.start - b.start);
    const tomorrowDay = DAY_TITLES[(now.getDay() + 1) % 7];
    const targetDay = hasAny(q, ["today"]) ? info.dayName : isTomorrow ? tomorrowDay : extractDay(q) || "";
    const wantsTodayTiming = targetDay === info.dayName && hasAny(q, ["today", "now", "next class", "current"]);
    if (wantsTodayTiming) {
      const todays = sorted.filter((e) => e.day === info.dayName);
      if (breakState?.active) {
        return baseAnswer("timetable", `${breakScheduleText(breakState)} No class is in session now; the published weekly timetable lists ${subjectNames.join(" / ")} for ${group} on ${info.dayName} as reference only${todays.length ? ":" : "."}`,
          { facts: todays.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable(), SRC.academicCalendar()], actions: [{ label: "Semester wrap-up", href: "#/exams" }, { label: "Timetable preview", href: "#/timetable" }] });
      }
      if (!todays.length) {
        const nextUp = nextOccurrence(sorted, now);
        return baseAnswer("timetable", `${subjectNames.join(" / ")} is not scheduled for ${group} on ${info.dayName}${nextUp ? `. Next occurrence: ${fmtEntryLine(nextUp.entry)} (${dateLabel(dateISO(nextUp.date))}).` : "."}`,
          { facts: sorted.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable()] });
      }
      const found = findClassNowOrNext(todays, now);
      const text = found.ongoing ? `Yes — ${found.ongoing.subject} is on now for ${group}, ${formatRange(found.ongoing.start, found.ongoing.end)} in ${found.ongoing.room} with ${found.ongoing.teacher}.`
        : found.nextToday ? `Not right now. Next ${found.nextToday.subject} for ${group} is today at ${formatRange(found.nextToday.start, found.nextToday.end)} in ${found.nextToday.room} with ${found.nextToday.teacher}.`
        : `No more ${subjectNames.join(" / ")} classes today for ${group}.`;
      return baseAnswer("timetable", text, { facts: todays.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
    }
    if (targetDay) {
      if (targetDay === "Sunday") {
        return baseAnswer("timetable", `Sunday has no scheduled classes, so ${subjectNames.join(" / ")} is not listed for ${group} on Sunday.`,
          { facts: sorted.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
      }
      if (isTomorrow) {
        const tomorrowIso = dateISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
        const holiday = (data.campus?.holidays || []).find((h) => h.date === tomorrowIso);
        if (holiday) return baseAnswer("timetable", `Tomorrow (${dateLabel(tomorrowIso, { weekday: "long", day: "numeric", month: "short" })}) is ${holiday.name} — an institute holiday, so no classes are scheduled.`,
          { sources: [SRC.holidays(), SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
      }
      const onDay = sorted.filter((e) => e.day === targetDay);
      if (!onDay.length) {
        const nextUp = nextOccurrence(sorted, now);
        return baseAnswer("timetable", `${subjectNames.join(" / ")} is not scheduled for ${group} on ${targetDay}${nextUp ? `. Next occurrence: ${fmtEntryLine(nextUp.entry)} (${dateLabel(dateISO(nextUp.date))}).` : "."}`,
          { facts: sorted.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
      }
      return baseAnswer("timetable", `${subjectNames.join(" / ")} on ${targetDay} for ${group} (${explicit ? "chosen" : "your"} timetable group):`,
        { facts: onDay.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.room} · ${e.teacher}${e.type ? ` (${typeWord(e.type)})` : ""}` })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
    }
    return baseAnswer("timetable", `${subjectNames.join(" / ")} appears ${sorted.length} time${sorted.length === 1 ? "" : "s"} a week for ${group} (${explicit ? "chosen" : "your"} timetable group):`,
      { facts: sorted.map((e) => ({ label: e.day, value: fmtEntryLine(e) })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }

  if (dayHint && dayHint !== "sunday") {
    const properDay = dayHint[0].toUpperCase() + dayHint.slice(1);
    const list = classesOn(schedule, properDay);
    const refNote = breakState?.active ? `${breakScheduleText(breakState)} This is the published weekly timetable, shown for reference only. ` : "";
    if (!list.length) return baseAnswer("timetable", `${refNote}Nothing is scheduled for ${group} on ${properDay} in the official timetable snapshot.`, { sources: [SRC.timetable()] });
    return baseAnswer("timetable", `${refNote}You have ${list.length} class${list.length === 1 ? "" : "es"} on ${properDay} for ${group}:`,
      { facts: list.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.room} · ${e.teacher}${e.type ? ` (${typeWord(e.type)})` : ""}` })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }

  if (asksNow || asksNext) {
    const found = findClassNowOrNext(schedule, now);
    if (found.ongoing) {
      return baseAnswer("timetable", `You're in ${found.ongoing.subject} now (${formatRange(found.ongoing.start, found.ongoing.end)}) in ${found.ongoing.room} with ${found.ongoing.teacher}. It ends in ${formatCountdown(found.ongoing.end - info.minutes)}.`,
        { facts: [{ label: "Now", value: fmtEntryLine(found.ongoing) }], sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }, { label: `Room ${found.ongoing.room}`, href: "#/rooms?q=" + encodeURIComponent(found.ongoing.room) }] });
    }
    if (found.next) {
      const holiday = (data.campus?.holidays || []).find((h) => dateISO(found.nextDate) === h.date);
      const when = found.next.offsetDays === 0 ? "today" : found.next.offsetDays === 1 ? "tomorrow" : dateLabel(dateISO(found.nextDate), { weekday: "long", day: "numeric", month: "short" });
      return baseAnswer("timetable", `Your next class for ${group} is ${when}: ${found.next.entry.subject}, ${formatRange(found.next.entry.start, found.next.entry.end)} in ${found.next.entry.room} with ${found.next.entry.teacher}.${holiday ? ` Note: ${holiday.name} falls on that date — verify with the official holiday list.` : ""}`,
        { facts: [{ label: "Next class", value: fmtEntryLine(found.next.entry) }], sources: [SRC.timetable(), SRC.holidays()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
    }
    return baseAnswer("timetable", `No classes are listed ahead for ${group} in the timetable snapshot.`, { sources: [SRC.timetable()] });
  }

  const asksStats = hasAny(q, ["busiest", "lightest", "heaviest", "freest", "most classes", "least classes", "how many classes", "class count", "week at a glance", "weekly summary"]);
  if (asksStats || hasAny(q, ["week", "weekly", "timetable", "schedule", "all classes", "entire week"])) {
    const today = classesOn(schedule, info.dayName);
    const counts = WEEKDAYS.map((d) => ({ day: d, list: classesOn(schedule, d) }));
    const active = counts.filter((c) => c.list.length);
    const facts = active.map(({ day, list }) => ({ label: day, value: list.map((e) => `${formatRange(e.start, e.end)} ${e.subject} (${e.room})`).join(" · ") }));
    if (asksStats) {
      const maxCount = active.length ? Math.max(...active.map((c) => c.list.length)) : 0;
      const minCount = active.length ? Math.min(...active.map((c) => c.list.length)) : 0;
      const busiest = active.filter((c) => c.list.length === maxCount).map((c) => `${c.day} (${maxCount})`);
      const lightest = active.filter((c) => c.list.length === minCount).map((c) => `${c.day} (${minCount})`);
      const offDays = counts.filter((c) => !c.list.length).map((c) => c.day);
      let text = `${breakState?.active ? `${breakScheduleText(breakState)} ` : ""}Group ${group} has ${schedule.length} class${schedule.length === 1 ? "" : "es"} across ${active.length} day${active.length === 1 ? "" : "s"} a week in the official timetable${breakState?.active ? " (reference only — classes are not in session)" : ""}.`;
      if (hasAny(q, ["busiest", "most classes", "heaviest", "max classes"])) text += ` Busiest: ${busiest.join(", ")}.`;
      if (hasAny(q, ["lightest", "least classes", "freest", "min classes"])) text += ` Lightest scheduled day${lightest.length > 1 ? "s" : ""}: ${lightest.join(", ")}.`;
      if (offDays.length) text += ` No classes listed on ${offDays.join(", ")}.`;
      if (!hasAny(q, ["busiest", "most classes", "heaviest", "lightest", "least classes", "freest"])) text += ` Counts per day are listed below.`;
      return baseAnswer("timetable", text, { facts, sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
    }
    return baseAnswer("timetable", `${breakState?.active ? `${breakScheduleText(breakState)} ` : ""}Group ${group} has ${schedule.length} classes a week in the official timetable${today.length ? `; ${today.length} today (${info.dayName})` : `; none today (${info.dayName})`}${breakState?.active ? " (reference only — classes are not in session)" : ""}.`,
      { facts, sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }

  if (isTomorrow) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const dn = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][tomorrow.getDay()];
    const list = classesOn(schedule, dn);
    const holiday = (data.campus?.holidays || []).find((h) => h.date === dateISO(tomorrow));
    if (holiday) return baseAnswer("timetable", `Tomorrow (${dateLabel(dateISO(tomorrow), { weekday: "long", day: "numeric", month: "short" })}) is ${holiday.name} — an institute holiday, so no classes are scheduled.`, { sources: [SRC.holidays(), SRC.timetable()] });
    return baseAnswer("timetable", list.length ? `Tomorrow is ${dn}. ${group} has ${list.length} class${list.length === 1 ? "" : "es"}:` : `Tomorrow is ${dn}. No classes are listed for ${group}.`,
      { facts: list.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.room} · ${e.teacher}` })), sources: [SRC.timetable()] });
  }

  // Generic "today" / "classes"
  if (breakState?.active) {
    const facts = [{ label: "Classes", value: breakState.mode === "between" ? "Not in session — semester break" : breakState.mode === "new-term" ? "Next-term date passed — verify current timetable" : "Exams complete — next-term date unpublished" }];
    if (breakState.mode === "between") facts.push({ label: "College opens", value: breakState.startShort });
    return baseAnswer("timetable", `${breakScheduleText(breakState)} Classes are not in session today, so the published weekly timetable for ${group} is reference only — check the timetable preview if you want to browse it.`, {
      facts,
      sources: [SRC.timetable(), SRC.academicCalendar()],
      actions: [
        { label: "Semester wrap-up", href: "#/exams" },
        { label: "Timetable preview", href: "#/timetable" },
        { label: "Academic calendar", href: "#/notices?tab=calendar" }
      ],
      followups: ["When does next semester start?", "Latest notices"]
    });
  }
  const holidayToday = (data.campus?.holidays || []).find((h) => h.date === info.iso);
  if (holidayToday) return baseAnswer("timetable", `Today is ${holidayToday.name} (institute holiday), so no classes are scheduled.`, { sources: [SRC.holidays()] });
  if (!info.isTeachingDay) return baseAnswer("timetable", `Today is ${info.dayName} — Sunday has no scheduled classes.`, { sources: [SRC.timetable()] });
  const today = classesOn(schedule, info.dayName);
  const found = findClassNowOrNext(schedule, now);
  if (!today.length) return baseAnswer("timetable", `No classes are scheduled for ${group} on ${info.dayName}.`, { facts: found.next ? [{ label: "Next class", value: `${fmtEntryLine(found.next.entry)} (${dateLabel(dateISO(found.nextDate), { weekday: "long" })})` }] : [], sources: [SRC.timetable()] });
  const lead = found.ongoing ? `You're in ${found.ongoing.subject} now in ${found.ongoing.room} (ends ${minutesToTime(found.ongoing.end)}).`
    : found.nextToday ? `Next up for ${group}: ${found.nextToday.subject} at ${formatRange(found.nextToday.start, found.nextToday.end)} in ${found.nextToday.room} with ${found.nextToday.teacher}.`
      : `All of today's classes for ${group} are finished.`;
  return baseAnswer("timetable", `${lead} Here is the full ${info.dayName} list:`,
    { facts: today.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.room} · ${e.teacher}${e.type ? ` (${typeWord(e.type)})` : ""}` })), sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
}

function nextOccurrence(sorted, now) {
  let best = null;
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dn = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()];
    for (const e of sorted) {
      if (e.day !== dn) continue;
      if (i === 0 && e.start <= now.getHours() * 60 + now.getMinutes()) continue;
      if (!best || d < best.date) best = { date: d, entry: e };
    }
    if (best) break;
  }
  return best;
}

function roomMetaStamp(iso) {
  const day = String(iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return dateLabel(day, { day: "numeric", month: "short", year: "numeric" });
}

function roomConflictEntryText(entry) {
  const s = roomSource(entry.sourceId);
  const who = [entry.teacher, entry.cohorts].filter(Boolean).join(", ");
  return `${s?.short || s?.department || entry.sourceId || "Official export"}: ${entry.subject || "Class"}${who ? ` (${who})` : ""}`;
}

function roomRecordAliases(room) {
  const record = roomInfo(room);
  const labels = [...new Set([...(roomAliases(room) || []), ...(record?.rawNames || [])])]
    .filter((a) => a && a !== room && norm(a) !== norm(room));
  return labels;
}

function roomRecordSources(room) {
  const record = roomInfo(room);
  const ids = record?.sourceIds?.length
    ? record.sourceIds
    : [...new Set((record?.entries || []).map((e) => e.sourceId).filter(Boolean))];
  return { record, ids, list: ids.map((id) => roomSource(id)).filter(Boolean) };
}

function answerRooms(q, now, info, profile = null) {
  const breakState = postExamBreak(profile, now);
  const breakLead = breakState?.active ? `${breakScheduleText(breakState)} Room occupancy below comes from the published weekly room timetables for reference only. ` : "";
  const room = findRoomInQuestion(q);
  const n = norm(q);
  const meta = roomTimetableMeta() || {};
  const stats = meta.stats || {};
  const sources = roomSources();
  const conflicts = roomConflicts();
  if (!room) {
    const explicit = String(q || "").match(/\b(?:room|rm)\s+([a-z]{0,3}-?\d{1,4}[a-z]?)\b/i);
    if (explicit && !hasAny(q, ["which", "any", "some", "all"])) {
      return baseAnswer("rooms", `I couldn't match “${explicit[1].toUpperCase()}” to any of the ${roomList().length} rooms in the official room timetable snapshot, so I won't guess its classes or occupancy. Check the room code in the Rooms view.`,
        { sources: [SRC.timetable()], actions: [{ label: "Open rooms view", href: "#/rooms" }] });
    }
  }
  if (room) {
    const { record, ids: roomSourceIds, list: roomSrcObjs } = roomRecordSources(room);
    const roomAliasList = roomRecordAliases(room);
    const roomConflictsList = conflicts.filter((c) => c.room === room);
    const entryCount = (record?.entries || []).length;
    const asksConflict = hasAny(q, ["conflict", "conflicts", "disagree", "clash", "mismatch"]) || /\bconflicts?\b/.test(n);
    const asksAlias = hasAny(q, ["alias", "aliases", "also called", "other name", "other names", "printed as", "alternate name", "alternative name"]) || /\baka\b/.test(n);
    const asksExportMeta = hasAny(q, ["source", "sources", "export", "exports", "provenance", "which department", "which departments", "what department", "what departments", "fet", "where is the timetable from", "where do the classes come from"]);
    const roomSourcesForAnswer = roomExportSources(roomSourceIds);
    const openRoomAction = { label: `Open ${room}`, href: "#/rooms?q=" + encodeURIComponent(room) };

    if (asksConflict) {
      if (!roomConflictsList.length) {
        return baseAnswer("rooms", `No official source conflict is flagged for ${room} in the aggregated room timetable snapshot. Its listed classes come from ${roomSrcObjs.length ? roomSrcObjs.map((s) => s.department).join(", ") : "the published room exports"} with matching or single-source entries. Confirm physically before relying on a room.`,
          { facts: [{ label: "Official room label", value: room }, { label: "Listed classes", value: `${entryCount} in the weekly snapshot` }, { label: "Source conflicts", value: "None flagged" }],
            sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [openRoomAction], followups: [`What classes are in ${room} this week?`, "Which rooms have timetable conflicts?"] });
      }
      const facts = roomConflictsList.map((c) => ({
        label: `${c.day} · ${formatRange(c.start, c.end)}`,
        value: (c.entries || []).map(roomConflictEntryText).join("  vs  ")
      }));
      const involvedIds = [...new Set(roomConflictsList.flatMap((c) => (c.entries || []).map((e) => e.sourceId)).filter(Boolean))];
      return baseAnswer("rooms", `${room} has ${roomConflictsList.length} flagged official source conflict${roomConflictsList.length === 1 ? "" : "s"}: participating departmental exports list different classes for the same room, day and time. Pulse keeps every version visible and never silently picks a winner — confirm with the department before relying on the slot.`,
        { facts, sources: roomExportSources(involvedIds).length ? roomExportSources(involvedIds) : roomSourcesForAnswer, actions: [openRoomAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`What classes are in ${room} this week?`, "Which rooms have timetable conflicts?"] });
    }

    if (asksAlias) {
      const aliasText = roomAliasList.length
        ? `${room} is also printed or searchable as ${roomAliasList.join(", ")} in the official room exports.`
        : `No alternative printed label or search alias is recorded for ${room} in the aggregated room exports.`;
      return baseAnswer("rooms", `${aliasText} Canonical label: ${room}.`,
        { facts: [{ label: "Official room label", value: room }, { label: "Also printed / aliases", value: roomAliasList.join(", ") || "None recorded" }, { label: "Department exports", value: roomSrcObjs.map((s) => `${s.short || s.department} (${s.department})`).join(", ") || "—" }],
          sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [openRoomAction] });
    }

    if (asksExportMeta) {
      const facts = [
        { label: "Official room label", value: room },
        { label: "Printed / aliases", value: roomAliasList.join(", ") || "None recorded" },
        { label: "Listed classes", value: `${entryCount} in the weekly snapshot` },
        { label: "Source conflicts", value: roomConflictsList.length ? `${roomConflictsList.length} flagged · both versions kept` : "None flagged" },
        ...roomSrcObjs.map((s) => ({
          label: `${s.department} export`,
          value: `${s.label} · FET ${s.fetVersion || "—"} · export dated ${s.generatedLabel || s.generatedAt || "not printed"} · ${s.tables || 0} tables / ${s.entries || 0} entries`,
          url: s.url
        }))
      ];
      const srcText = roomSrcObjs.length
        ? roomSrcObjs.map((s) => `${s.department} (${s.short || s.id})`).join(", ")
        : "no departmental export id was recorded";
      const classText = entryCount ? `${entryCount} listed class${entryCount === 1 ? "" : "es"}` : "zero listed classes (kept as an official room label)";
      return baseAnswer("rooms", `${room} comes from ${roomSrcObjs.length} official departmental room export${roomSrcObjs.length === 1 ? "" : "s"}: ${srcText}. It has ${classText}${roomConflictsList.length ? ` and ${roomConflictsList.length} flagged source conflict${roomConflictsList.length === 1 ? "" : "s"}` : ""}. Each export link opens the original GNDEC department source.`,
        { facts, sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [openRoomAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`What classes are in ${room} this week?`, `Does ${room} have a conflict?`] });
    }

    const st = roomStatus(room, now);
    const wantsStatus = hasAny(q, ["free", "busy", "in use", "occupied", "available", "vacant", "status", "right now", "free now"]);
    const asksSchedule = !wantsStatus && (hasAny(q, ["what classes", "which classes", "classes in", "class in", "classes are", "classes does", "schedule", "timetable", "list", "when", "today", "tomorrow", "this week", "weekly", "all classes", "have classes", "has classes", "any classes", "classes"]) || /\b(?:class|classes|entries|scheduled)\b/.test(n) || Boolean(extractDay(q)));
    if (asksSchedule) {
      const statusAction = { label: `Is ${room} free now?`, href: "#/rooms?q=" + encodeURIComponent(room) };
      const conflictNote = roomConflictsList.length
        ? ` Note: ${roomConflictsList.length} official source conflict${roomConflictsList.length === 1 ? " is" : "s are"} flagged for this room; both departmental versions are kept in the Rooms view.`
        : "";
      if (entryCount === 0) {
        const srcText = roomSrcObjs.length ? roomSrcObjs.map((s) => `${s.short || s.department} (${s.department})`).join(", ") : "the published room exports";
        const aliasBit = roomAliasList.length ? ` It is also printed as ${roomAliasList.join(", ")}.` : "";
        return baseAnswer("rooms", `${room} has zero listed classes in the aggregated official room timetable snapshot.${aliasBit} The label is kept from ${srcText} rather than hidden — zero listed classes means the published exports schedule no class there, not a guarantee the room is unused. Confirm physically before using it.`,
          { facts: [{ label: "Official room label", value: room }, { label: "Listed classes", value: "0 in the weekly snapshot" }, { label: "Department exports", value: roomSrcObjs.map((s) => `${s.short || s.department} (${s.department})`).join(", ") || "—" }, ...(roomAliasList.length ? [{ label: "Also printed as", value: roomAliasList.join(", ") }] : [])],
            sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`What classes are in ${room} today?`, "Which rooms have no classes?"] });
      }
      const weekly = hasAny(q, ["week", "weekly", "all days", "timetable", "schedule"]);
      if (weekly) {
        const byDay = WEEKDAYS.map((day) => ({ day, list: classesOn(st.entries, day) })).filter((x) => x.list.length);
        if (!byDay.length) {
          return baseAnswer("rooms", `No classes are listed for ${room} in the official room timetable snapshot.`, { sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction] });
        }
        const total = byDay.reduce((n, x) => n + x.list.length, 0);
        return baseAnswer("rooms", `${room} has ${total} class${total === 1 ? "" : "es"} listed per week in the room timetable. Occupancy is inferred only from that published timetable — confirm physically before using the room.${conflictNote}`,
          { facts: byDay.map(({ day, list }) => ({ label: day, value: list.map((e) => `${formatRange(e.start, e.end)} ${e.subject} (${e.teacher}${e.cohorts ? ` · ${e.cohorts}` : ""})`).join(" · ") })),
            sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`Is ${room} free now?`] });
      }
      const day = hasAny(q, ["today"]) ? info.dayName : hasAny(q, ["tomorrow"]) ? DAY_TITLES[(now.getDay() + 1) % 7] : extractDay(q) || info.dayName;
      if (day === "Sunday") {
        return baseAnswer("rooms", `Sunday has no scheduled classes, so no class is listed in ${room} on Sunday.`, { sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction] });
      }
      const list = classesOn(st.entries, day);
      if (!list.length) {
        const weekCount = WEEKDAYS.reduce((n, d) => n + classesOn(st.entries, d).length, 0);
        return baseAnswer("rooms", `No class is listed in ${room} on ${day} in the room timetable snapshot.${weekCount ? ` The room has ${weekCount} listed class${weekCount === 1 ? "" : "es"} on other days this week.` : ""}${conflictNote}`,
          { sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`What classes are in ${room} this week?`] });
      }
      return baseAnswer("rooms", `${room} has ${list.length} class${list.length === 1 ? "" : "es"} listed on ${day} in the room timetable:${conflictNote}`,
        { facts: list.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.teacher}${e.cohorts ? ` · ${e.cohorts}` : ""}${e.type ? ` · ${typeWord(e.type)}` : ""}` })),
          sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [statusAction, { label: "Open rooms view", href: "#/rooms" }], followups: [`Is ${room} free now?`, `What classes are in ${room} this week?`] });
    }
    const facts = st.today.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.teacher} · ${e.cohorts || "—"}` }));
    if (breakState?.active) {
      const refText = st.busy
        ? `In the published weekly timetable, ${room} is listed with ${st.busy.subject} until ${minutesToTime(st.busy.end)} (${st.busy.teacher}, ${st.busy.cohorts || "group not printed"}), but classes are not in session.`
        : `No class is listed in ${room} at this time (${now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}) in the published weekly timetable, and classes are not in session.`;
      return baseAnswer("rooms", breakLead + refText + " Vacancy is inferred only from the published room timetable — confirm physically before using a room.",
        { facts, sources: [...(roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()]), SRC.evenCalendar()], actions: [{ label: `Open ${room}`, href: "#/rooms?q=" + encodeURIComponent(room) }, { label: "Semester wrap-up", href: "#/exams" }], followups: [`What classes are in ${room} today?`] });
    }
    const text = st.busy
      ? `${room} is in use right now until ${minutesToTime(st.busy.end)} for ${st.busy.subject} (${st.busy.teacher}, ${st.busy.cohorts || "group not printed"}).`
      : `No class is listed in ${room} at this time (${now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}).${st.nextToday ? ` Next listed class today: ${st.nextToday.subject} at ${minutesToTime(st.nextToday.start)}.` : " No more classes are listed there today."}`;
    return baseAnswer("rooms", text + " Vacancy is inferred only from the published room timetable — confirm physically before using a room.",
      { facts, sources: roomSourcesForAnswer.length ? roomSourcesForAnswer : [SRC.timetable()], actions: [{ label: `Open ${room}`, href: "#/rooms?q=" + encodeURIComponent(room) }], followups: [`What classes are in ${room} today?`] });
  }

  const asksConflict = hasAny(q, ["conflict", "conflicts", "disagree", "clash", "mismatch"]) || /\bconflicts?\b/.test(n);
  const asksZero = /\b(?:no|zero)\s+(?:listed\s+)?class(?:es)?\b/.test(n) || /\b(?:no|zero)\s+entries\b/.test(n) ||
    hasAny(q, ["empty room", "empty rooms", "without classes", "vacant all week", "rooms with no classes", "rooms have no classes"]);
  const asksExportMeta = hasAny(q, ["source", "sources", "export", "exports", "provenance", "which department", "which departments", "what department", "what departments", "fet", "room data from", "room timetable from"]);
  const asksMba = /\bmba\b/.test(n) && (hasAny(q, ["room", "rooms", "timetable", "time table", "schedule", "schedules", "class", "classes", "lab", "labs"]) || n.includes("room"));
  const asksTiming = hasAny(q, ["when was", "generated", "updated", "built", "snapshot", "last updated", "how old"]) && (hasAny(q, ["room", "rooms", "export", "exports", "timetable", "time table", "data"]));
  const asksFree = hasAny(q, ["free room", "free rooms", "vacant", "which room", "available room", "empty room", "rooms are free", "room is free", "free now", "free right now", "which rooms are free"]);
  const asksStats = !asksConflict && !asksExportMeta && !asksZero && !asksMba && !asksTiming && !asksFree &&
    (hasAny(q, ["how many rooms", "number of rooms", "total rooms", "room timetable stats", "room timetable summary", "room data summary", "room snapshot", "what is in the room timetable", "how big is the room timetable", "room timetable overview", "room timetable size"]) || /\bhow many\s+(?:rooms|entries|classes)\b/.test(n));

  if (asksMba) {
    const list = sources.map((s) => `${s.department} (${s.short || s.id})`).join(", ");
    return baseAnswer("rooms", `A separate MBA room timetable is not published on the official MBA site, so Pulse does not invent MBA rooms, MBA sections or MBA room schedules. The aggregated room snapshot covers ${stats.uniqueRooms || roomList().length} rooms from ${sources.length} official departmental exports — ${list || "8 GNDEC departments"} — and any “MBA” label inside those exports is only what those departments published.`,
      { facts: [
        { label: "MBA room schedules", value: "Not published on official MBA site — not invented" },
        { label: "Covered departments", value: list || "Applied Sciences, CE, CSE, ECE, EE, IT, ME, MCA" },
        { label: "Aggregated snapshot", value: `${stats.uniqueRooms || roomList().length} rooms · ${stats.entries || 0} listed entries · ${conflicts.length} source conflicts` }
      ],
        sources: [...roomExportSources(), SRC.mbaSite()],
        actions: [{ label: "Open rooms view", href: "#/rooms" }, { label: "Official MBA site", href: "https://mba.gndec.ac.in/", external: true }],
        followups: ["What are the room timetable sources?", "How many rooms are in the room timetable?"] });
  }

  if (asksConflict) {
    const list = conflicts;
    if (!list.length) {
      return baseAnswer("rooms", "No official source conflicts are flagged in the aggregated room timetable snapshot.", { sources: [SRC.timetable()] });
    }
    const conflictRooms = [...new Set(list.map((c) => c.room))];
    const facts = list.map((c) => ({
      label: `${c.room} · ${c.day} · ${formatRange(c.start, c.end)}`,
      value: (c.entries || []).map(roomConflictEntryText).join("  vs  ")
    }));
    const involvedIds = [...new Set(list.flatMap((c) => (c.entries || []).map((e) => e.sourceId)).filter(Boolean))];
    return baseAnswer("rooms", `${list.length} official source conflicts are flagged across ${conflictRooms.length} rooms (${conflictRooms.join(", ")}). They are genuine disagreements between departmental room exports for the same room, day and time; Pulse keeps every side visible and never silently picks a winner. Confirm with the department before relying on a conflicted slot.`,
      { facts,
        sources: roomExportSources(involvedIds).length ? roomExportSources(involvedIds) : roomExportSources(),
        actions: [{ label: "Open rooms view", href: "#/rooms" }, { label: `Open ${conflictRooms[0]} conflicts?`, href: "#/rooms?q=" + encodeURIComponent(conflictRooms[0]) }],
        followups: [`Does ${conflictRooms[0]} have a conflict?`, "Which rooms have no classes?", "What are the room timetable sources?"] });
  }

  if (asksZero) {
    const zeroRooms = roomList().map((name) => ({ name, record: roomInfo(name) })).filter((x) => !(x.record?.entries || []).length);
    if (!zeroRooms.length) {
      return baseAnswer("rooms", "Every official room label in the aggregated room timetable has at least one listed class.", { sources: roomExportSources() });
    }
    const ids = [...new Set(zeroRooms.flatMap((x) => x.record?.sourceIds || []))];
    const facts = zeroRooms.map(({ name, record }) => {
      const aliases = roomRecordAliases(name);
      const srcText = (record?.sourceIds || []).map((id) => roomSource(id)?.short || id).join("/");
      return { label: name, value: `0 listed classes${srcText ? ` · ${srcText} export${(record?.sourceIds || []).length === 1 ? "" : "s"}` : ""}${aliases.length ? ` · also printed as ${aliases.join(", ")}` : ""}` };
    });
    return baseAnswer("rooms", `${zeroRooms.length} official room labels have zero listed classes in the aggregated departmental room exports (${zeroRooms.map((x) => x.name).join(", ")}). They are kept in the snapshot and shown as free rather than hidden — zero listed classes means the published room timetable schedules no class there, not a guarantee the room is unused. Confirm physically before using a room.`,
      { facts, sources: roomExportSources(ids).length ? roomExportSources(ids) : roomExportSources(), actions: [{ label: "Open vacant rooms", href: "#/rooms?filter=vacant" }, { label: "Open rooms view", href: "#/rooms" }], followups: ["Which rooms have timetable conflicts?", "What are the room timetable sources?"] });
  }

  if (asksExportMeta) {
    const facts = sources.map((s) => ({
      label: s.department,
      value: `${s.label}${s.short ? ` (${s.short})` : ""} · FET ${s.fetVersion || "—"} · export dated ${s.generatedLabel || s.generatedAt || "not printed"} · ${s.tables || 0} tables / ${s.entries || 0} entries`,
      url: s.url
    }));
    return baseAnswer("rooms", `The room timetable is parsed from ${sources.length} official departmental FET room exports — ${sources.map((s) => `${s.label} (${s.department})`).join(", ")} — not a central live API. The snapshot has ${stats.uniqueRooms || roomList().length} room labels, ${stats.entries || 0} listed entries after merging ${stats.mergedEntries || 0} duplicate matches, ${stats.emptyRooms || 0} zero-class rooms kept, and ${stats.conflicts || 0} flagged source conflicts. Each source link opens the original GNDEC department export. MBA room schedules are not published and are not invented.`,
      { facts: [...facts, { label: "Snapshot built", value: roomMetaStamp(meta.generatedAt) || "not printed" }],
        sources: roomExportSources(),
        actions: [{ label: "Open rooms view", href: "#/rooms" }],
        followups: ["Which rooms have timetable conflicts?", "Which rooms have no classes?", "Is there a room timetable for MBA?"] });
  }

  if (asksTiming) {
    const facts = [
      { label: "Snapshot built", value: roomMetaStamp(meta.generatedAt) || meta.generatedAt || "not printed" },
      ...sources.map((s) => ({ label: `${s.department} export`, value: s.generatedLabel || s.generatedAt || "export date not printed", url: s.url }))
    ];
    return baseAnswer("rooms", `The aggregated room timetable snapshot was built ${roomMetaStamp(meta.generatedAt) || "at an unrecorded time"} from ${sources.length} official departmental exports. The newest and oldest department exports differ by department, so each export date is listed in the facts and opens its official source.`,
      { facts, sources: roomExportSources(), actions: [{ label: "Open rooms view", href: "#/rooms" }], followups: ["What are the room timetable sources?", "How many rooms are in the room timetable?"] });
  }

  if (asksStats) {
    const list = sources.map((s) => `${s.short || s.department} (${s.department})`).join(", ");
    const daysText = Array.isArray(stats.days) && stats.days.length ? `${stats.days[0]}–${stats.days[stats.days.length - 1]}` : "Monday–Friday";
    return baseAnswer("rooms", `The aggregated room timetable snapshot contains ${stats.uniqueRooms || roomList().length} official room labels from ${sources.length} departmental exports: ${stats.rawTables || 0} raw room tables and ${stats.rawEntries || 0} raw entries reduced to ${stats.entries || 0} listed entries after merging ${stats.mergedEntries || 0} duplicate matches. It keeps ${stats.emptyRooms || 0} zero-class rooms, flags ${stats.conflicts || 0} source conflicts, and covers ${daysText} across ${stats.daySlots || 9} periods per day.`,
      { facts: [
        { label: "Rooms", value: `${stats.uniqueRooms || roomList().length} official room labels` },
        { label: "Listed classes", value: `${stats.entries || 0} entries after merging ${stats.mergedEntries || 0} duplicate matches` },
        { label: "Source conflicts", value: `${stats.conflicts || 0} flagged across ${new Set(conflicts.map((c) => c.room)).size} rooms — both versions kept` },
        { label: "Zero-class rooms", value: `${stats.emptyRooms || 0} kept and shown as free` },
        { label: "Official exports", value: list || `${sources.length} departments` },
        { label: "Schedule days", value: `${daysText} · ${stats.daySlots || 9} periods per day` },
        { label: "Snapshot built", value: roomMetaStamp(meta.generatedAt) || "not printed" },
        { label: "MBA room schedules", value: "Not published — not invented" }
      ],
        sources: roomExportSources(),
        actions: [{ label: "Open rooms view", href: "#/rooms" }, { label: "Browse conflicts", href: "#/rooms" }],
        followups: ["Which rooms have timetable conflicts?", "Which rooms have no classes?", "What are the room timetable sources?"] });
  }

  if (asksFree) {
    const rows = roomList().map((name) => ({ name, st: roomStatus(name, now) })).filter((r) => !r.st.busy);
    const shown = rows.slice(0, 12);
    const text = info.isTeachingDay
      ? `${rows.length} of ${roomList().length} listed rooms have no class in the room timetable right now.${rows.length > shown.length ? ` Showing ${shown.length}:` : ""}`
      : `It's ${info.dayName} (or outside teaching hours), so all ${roomList().length} listed rooms have no class in the timetable.`;
    return baseAnswer("rooms", breakLead + text + " Confirm physically — Pulse never invents occupancy.",
      { facts: shown.map((r) => ({ label: r.name, value: "No class listed now" + (r.st.nextToday ? ` · next ${r.st.nextToday.subject} at ${minutesToTime(r.st.nextToday.start)}` : "") })),
        sources: [SRC.timetable()], actions: [{ label: "Open rooms view", href: "#/rooms" }] });
  }
  return null;
}

function answerExams(q, profile, now, info) {
  const todayIso = dateISO(now);
  if (!profile) {
    return baseAnswer("exams", "Exam dates are personalised by programme and semester. Set up your profile, or open the date sheets view to browse all programmes.",
      { sources: [SRC.datesheet(), SRC.tentative()], actions: [{ label: "Set up profile", href: "#/welcome" }, { label: "Open date sheets", href: "#/exams" }] });
  }
  const ex = examsForProfile(profile);
  const all = ex.provisional;
  if (!all.length) {
    return baseAnswer("exams", `No provisional ESE Dec 2026 entries matched ${profile.branch || "your branch"} Semester ${profile.semester || "—"}. Browse all programmes in the date sheets view; Pulse won't guess dates.`,
      { sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }] });
  }
  const upcomingAll = all.filter((e) => e.date >= todayIso);
  const hint = subjectNamesFromQuestion(q);
  const toks = tokens(q, true);
  const code = extractCode(q);
  const codeKey = (x) => String(x || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const codeMatches = (e) => Boolean(code && (codeKey(e.code).includes(code) || (code.includes(codeKey(e.code)) && codeKey(e.code).length >= 4)));
  let list = upcomingAll;
  if (code) {
    const byCode = upcomingAll.filter(codeMatches);
    if (byCode.length) list = byCode;
    else {
      const wasListed = all.some(codeMatches);
      return baseAnswer("exams", `No upcoming provisional ESE Dec 2026 exam entry with course code ${code} is listed for ${profile.branch} Semester ${profile.semester} in the snapshot${wasListed ? " — it was listed earlier this cycle and past sittings are hidden" : ""}. Verify on the official date sheet or browse all programmes.`,
        { sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }], followups: ["When is my next exam?", "All my exams"] });
    }
  }
  if (hint.length) {
    const matched = list.filter((e) => subjectMatches(e.subject, hint, toks) || codeMatches(e));
    if (matched.length) list = matched;
    else if (!code) {
      const wasListed = all.some((e) => subjectMatches(e.subject, hint, toks));
      return baseAnswer("exams", `No upcoming provisional ESE Dec 2026 exam matching “${hintsLabel(q)}” is listed for ${profile.branch} Semester ${profile.semester} in the snapshot${wasListed ? " — it was listed earlier this cycle and past sittings are hidden" : ""}. Verify on the official date sheet or check all programmes in the date sheets view.`,
        { sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }], followups: ["When is my next exam?"] });
    }
  }
  const targetIso = hasAny(q, ["today"]) ? todayIso : hasAny(q, ["tomorrow"]) ? dateISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) : extractDate(q, now);
  if (targetIso) {
    const dayText = dateLabel(targetIso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (targetIso < todayIso) {
      const nextAfter = list[0] || upcomingAll[0] || null;
      return baseAnswer("exams", `The date ${dayText} is in the past; past exam sittings are hidden in Pulse.${nextAfter ? ` The next upcoming provisional ESE Dec 2026 exam is ${nextAfter.subject}${nextAfter.code ? ` (${nextAfter.code})` : ""} on ${dateLabel(nextAfter.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.` : ""} Verify any rescheduled paper on the official date sheet.`,
        { facts: nextAfter ? [{ label: "Next exam", value: `${nextAfter.date} · ${nextAfter.subject}${nextAfter.code ? ` (${nextAfter.code})` : ""}` }] : [], sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }], followups: ["When is my next exam?"] });
    }
    const onDate = list.filter((e) => e.date === targetIso);
    if (onDate.length) {
      return baseAnswer("exams", `${onDate.length === 1 ? "Yes" : "Yes —"} ${onDate.map((e) => `${e.subject}${e.code ? ` (${e.code})` : ""}`).join(", ")} ${onDate.length === 1 ? "is" : "are"} listed for ${profile.branch} Semester ${profile.semester} on ${dayText} in the provisional ESE Dec 2026 date sheet${onDate[0].sessionRaw ? ` (${onDate[0].sessionRaw})` : ""}. Dates are provisional — verify on the official date sheet.`,
        { facts: onDate.map((e) => ({ label: e.date, value: `${e.subject}${e.code ? ` (${e.code})` : ""} · ${e.sessionRaw || e.session || "session TBA"}` })), sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }], followups: ["When is my next exam?"] });
    }
    const nextAfter = list[0] || null;
    return baseAnswer("exams", `No provisional ESE Dec 2026 exam for ${profile.branch} Semester ${profile.semester}${code || hint.length ? " matching that" : ""} is listed on ${dayText}.${nextAfter ? ` The next listed exam is ${nextAfter.subject}${nextAfter.code ? ` (${nextAfter.code})` : ""} on ${dateLabel(nextAfter.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.` : ""} Verify on the official date sheet.`,
      { facts: nextAfter ? [{ label: "Next exam", value: `${nextAfter.date} · ${nextAfter.subject}${nextAfter.code ? ` (${nextAfter.code})` : ""}` }] : [], sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }], followups: ["When is my next exam?"] });
  }
  const upcoming = list;
  const steps = examNextSteps(profile, now);
  if (!upcoming.length && steps) {
    const last = steps.lastExam;
    const lastText = last ? `${last.subject}${last.code ? ` (${last.code})` : ""} on ${dateLabel(last.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}` : "the last listed sitting";
    const resultNotice = steps.results.notices[0];
    const termNotices = steps.nextTerm.notices.map((n) => n.title);
    const nextTermText = steps.nextTerm.finalSemester
      ? `That completes the published final semester (${steps.nextTerm.termLabel}); check official notices for result/degree guidance.`
      : `Next semester: ${steps.nextTerm.label}. ${steps.nextTerm.startNote}`;
    const text = `No upcoming provisional ESE Dec 2026 exams remain for ${profile.branch} Semester ${profile.semester} — your listed exams are over (last provisional sitting: ${lastText}) and past sittings are hidden. ${steps.results.summary} ${steps.results.action}${resultNotice ? ` Latest result notice: ${resultNotice.title}.` : " No result date is announced in the bundled notices snapshot."} ${nextTermText}${termNotices.length ? ` Next-term notices in the snapshot: ${termNotices.join("; ")}.` : ""} Verify on the official GNDEC portals and notices.`;
    const facts = [
      { label: "Last provisional exam", value: `${last?.date || "—"} · ${last?.subject || "—"}${last?.code ? ` (${last.code})` : ""}` },
      { label: "Results", value: resultNotice ? resultNotice.title : "Date not published in snapshot — check official exam portal" },
      { label: "Next semester", value: steps.nextTerm.label }
    ];
    const actions = [
      { label: "Check result on exam portal", href: steps.results.portals[0]?.url || "https://exam.gndec.ac.in/", external: true },
      { label: "Open academic portal", href: steps.results.portals[1]?.url || "https://academics.gndec.ac.in/", external: true },
      { label: "Open notices", href: "#/notices" }
    ];
    return baseAnswer("exams", text, {
      facts,
      sources: [SRC.datesheet(), SRC.notices(), SRC.examPortal(), SRC.academicPortal()],
      actions,
      followups: ["How do I check my result?", "When does next semester start?"]
    });
  }
  if (hasAny(q, ["all exams", "list exams", "how many exams", "exam list", "all my exams", "exam schedule"])) {
    const label = `${profile.branch || "your branch"} Semester ${profile.semester || "—"}`;
    return baseAnswer("exams", upcoming.length
      ? `You have ${upcoming.length} provisional ESE Dec 2026 exam${upcoming.length === 1 ? "" : "s"} remaining for ${label} in the snapshot. Dates are provisional — verify on the official date sheet.`
      : `No upcoming provisional ESE Dec 2026 exams remain for ${label} in the snapshot. Past sittings are hidden. Verify any rescheduled paper on official notices.`,
      { facts: upcoming.map((e) => ({ label: e.date, value: `${e.subject}${e.code ? ` (${e.code})` : ""} · ${e.sessionRaw || e.session || "session TBA"}` })),
        sources: [SRC.datesheet(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Open notices", href: "#/notices" }] });
  }
  const next = upcoming[0] || null;
  if (next) {
    const d = daysUntil(next.date, now);
    const more = upcoming.slice(1, 5);
    const facts = [{ label: "Next exam", value: `${next.date} · ${next.sessionRaw || next.session || "session TBA"} · ${next.subject}${next.code ? ` (${next.code})` : ""}` }];
    more.forEach((e) => facts.push({ label: e.date, value: `${e.subject}${e.code ? ` (${e.code})` : ""} · ${e.sessionRaw || e.session || "session TBA"}` }));
    const when = d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
    return baseAnswer("exams", `Your next provisional ESE Dec 2026 exam is ${next.subject}${next.code ? ` (${next.code})` : ""} on ${dateLabel(next.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — ${next.sessionRaw || next.session || "session not printed"} (${when}). Dates are provisional: verify on the official date sheet.`,
      { facts, sources: [SRC.datesheet()], actions: [{ label: "Open date sheets", href: "#/exams" }] });
  }
  return baseAnswer("exams", `No upcoming provisional ESE Dec 2026 exams remain for ${profile.branch} Semester ${profile.semester}; past sittings are hidden${ex.tentative.length ? `, and ${ex.tentative.length} tentative entries are also listed for your programme and semester` : ""}. Verify any rescheduled paper on the official notices.`,
    { facts: [], sources: [SRC.datesheet(), SRC.notices()], actions: [{ label: "Open date sheets", href: "#/exams" }, { label: "Open notices", href: "#/notices" }] });
}

function hintsLabel(q) {
  const hints = subjectNamesFromQuestion(q);
  if (hints.length) return hints.join(" / ");
  return tokens(q).filter((t) => !["exam", "exams", "when", "is", "my", "next", "for", "of"].includes(t)).join(" ") || "that";
}

function evenCalendarDay(iso) {
  return dateLabel(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function evenCalendarShort(iso) {
  return dateLabel(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function evenCalendarSpan(a, b, weekday = false) {
  if (!a || !b) return "not printed";
  const aOpts = weekday ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" };
  const bOpts = weekday ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" };
  return `${dateLabel(a, aOpts)} – ${dateLabel(b, bOpts)}`;
}

function evenCalendarFacts(evSem) {
  return [
    { label: "College opens · classes begin", value: evenCalendarDay(evSem.start) },
    { label: "Last day of classes", value: `${evenCalendarDay(evSem.lastClassDay)} · ${evSem.teachingDays} teaching days` },
    { label: "Preparatory holidays", value: evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true) },
    { label: "MSE-I practicals", value: evenCalendarSpan(evSem.mse1PracticalStart, evSem.mse1PracticalEnd, true) },
    { label: "MSE-I", value: evenCalendarSpan(evSem.mse1Start, evSem.mse1End, true) },
    { label: "MSE-I absentee", value: evenCalendarSpan(evSem.mse1AbsenteeStart, evSem.mse1AbsenteeEnd, true) },
    { label: "MSE-II practicals", value: evenCalendarSpan(evSem.mse2PracticalStart, evSem.mse2PracticalEnd, true) },
    { label: "MSE-II", value: evenCalendarSpan(evSem.mse2Start, evSem.mse2End, true) },
    { label: "MSE-II absentee", value: evenCalendarSpan(evSem.mse2AbsenteeStart, evSem.mse2AbsenteeEnd, true) },
    { label: "Feedback window", value: evenCalendarSpan(evSem.feedbackStart, evSem.feedbackEnd, true) },
    { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
    { label: "Evaluation", value: evenCalendarSpan(evSem.evaluationStart, evSem.evaluationEnd, true) },
    { label: "Training", value: evenCalendarSpan(evSem.trainingStart, evSem.trainingEnd, true) },
    { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
    { label: "Official source", value: `Even Semester 2026–27 department calendar · Ref ${evSem.reference} · dated 10 Dec 2026 · signed ${evSem.signedBy}` },
    { label: "Caveat", value: "Subject to Punjab Legislative Assembly Elections 2027; central Jan–Jun 2027 calendar for other semesters not in this snapshot" }
  ];
}

function answerEvenSemesterCalendar(q, evSem, profile) {
  const qn = norm(q);
  const topicMse1 = /\b(?:mse\s*[-]?\s*(?:1|i|one)|first\s+mse|mse\s+one|1st\s+mse)\b/.test(qn);
  const topicMse2 = /\b(?:mse\s*[-]?\s*(?:2|ii|two)|second\s+mse|mse\s+two|2nd\s+mse)\b/.test(qn);
  const topicMse = topicMse1 || topicMse2 || /\b(?:mse|mid\s*sem(?:ester)?|sessional)\b/.test(qn);
  const topicFeedback = /\bfeedback\b/.test(qn);
  const topicPrep = /\bprep(?:aratory)?\b/.test(qn) && /\b(?:holiday|holidays|leave|break)\b/.test(qn);
  const topicEvaluation = /\b(?:evaluation|evaluating|result processing)\b/.test(qn);
  const topicTraining = /\b(?:training|internship|industrial training)\b/.test(qn);
  const topicLastClass = /\b(?:last\s+(?:day|date)\s+of\s+classes?|classes?\s+end|teaching\s+days?|how\s+many\s+teaching)\b/.test(qn);
  const topicExams = /\b(?:end\s+semester|ese|semester\s+exams?|final\s+exams?|exams?\s+(?:start|begin|end|over|dates?|schedule)|when\s+are\s+(?:the\s+)?(?:b\s*tech\s+)?(?:semester\s*2\s+)?exams?)\b/.test(qn);
  const topicStart = /\b(?:start|starts|begin|begins|opening|opens?|open|commence|commences|resume|resumes|college\s+opens?|classes\s+start|classes\s+begin)\b/.test(qn);

  let facts;
  let lead;
  let followups;

  if (topicMse) {
    const which = topicMse2 ? "MSE-II" : topicMse1 ? "MSE-I" : "first and second MSE";
    const rows = which === "MSE-II"
      ? [
        { label: "MSE-II practicals", value: evenCalendarSpan(evSem.mse2PracticalStart, evSem.mse2PracticalEnd, true) },
        { label: "MSE-II theory", value: evenCalendarSpan(evSem.mse2Start, evSem.mse2End, true) },
        { label: "MSE-II absentee", value: evenCalendarSpan(evSem.mse2AbsenteeStart, evSem.mse2AbsenteeEnd, true) }
      ]
      : which === "MSE-I"
        ? [
          { label: "MSE-I practicals", value: evenCalendarSpan(evSem.mse1PracticalStart, evSem.mse1PracticalEnd, true) },
          { label: "MSE-I theory", value: evenCalendarSpan(evSem.mse1Start, evSem.mse1End, true) },
          { label: "MSE-I absentee", value: evenCalendarSpan(evSem.mse1AbsenteeStart, evSem.mse1AbsenteeEnd, true) }
        ]
        : [
          { label: "MSE-I practicals", value: evenCalendarSpan(evSem.mse1PracticalStart, evSem.mse1PracticalEnd, true) },
          { label: "MSE-I theory", value: evenCalendarSpan(evSem.mse1Start, evSem.mse1End, true) },
          { label: "MSE-II practicals", value: evenCalendarSpan(evSem.mse2PracticalStart, evSem.mse2PracticalEnd, true) },
          { label: "MSE-II theory", value: evenCalendarSpan(evSem.mse2Start, evSem.mse2End, true) }
        ];
    facts = [...rows, { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" }, { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }];
    lead = `For B.Tech Semester 2 in Even Semester 2026–27 (Ref ${evSem.reference}), ${which} dates are: ${rows.map((r) => `${r.label.replace(/^MSE-(?:II|I)\s*/, "")} ${r.value}`).join("; ")}.`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "How many teaching days in Even Semester 2026–27?", "When are preparatory holidays?"];
  } else if (topicFeedback) {
    facts = [
      { label: "Feedback window", value: evenCalendarSpan(evSem.feedbackStart, evSem.feedbackEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `The B.Tech Semester 2 Even Semester 2026–27 feedback window runs ${evenCalendarSpan(evSem.feedbackStart, evSem.feedbackEnd, true)} (${evSem.department}, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 MSE-II exams?", "When are B.Tech Semester 2 end semester exams?"];
  } else if (topicPrep) {
    facts = [
      { label: "Preparatory holidays", value: evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true) },
      { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `B.Tech Semester 2 has preparatory holidays ${evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true)} before End Semester Examinations ${evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true)} (Even Semester 2026–27 dept calendar, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "When does B.Tech Semester 2 start?"];
  } else if (topicEvaluation) {
    facts = [
      { label: "Evaluation", value: evenCalendarSpan(evSem.evaluationStart, evSem.evaluationEnd, true) },
      { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `For B.Tech Semester 2, evaluation runs ${evenCalendarSpan(evSem.evaluationStart, evSem.evaluationEnd, true)} after End Semester Examinations ${evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true)} (Even Semester 2026–27 dept calendar, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "When does training start for B.Tech Semester 2?"];
  } else if (topicTraining) {
    facts = [
      { label: "Training", value: evenCalendarSpan(evSem.trainingStart, evSem.trainingEnd, true) },
      { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `For B.Tech Semester 2, training is scheduled ${evenCalendarSpan(evSem.trainingStart, evSem.trainingEnd, true)} after the End Semester Examinations (Even Semester 2026–27 dept calendar, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "When are preparatory holidays?"];
  } else if (topicLastClass) {
    facts = [
      { label: "Last day of classes", value: `${evenCalendarDay(evSem.lastClassDay)} · ${evSem.teachingDays} teaching days` },
      { label: "College opens · classes begin", value: evenCalendarDay(evSem.start) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `For B.Tech Semester 2 in Even Semester 2026–27, classes run from ${evenCalendarDay(evSem.start)} to ${evenCalendarDay(evSem.lastClassDay)} — ${evSem.teachingDays} teaching days (Department of Applied Sciences, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "When are preparatory holidays?"];
  } else if (topicExams && !/\b(?:mse|mid\s*sem)\b/.test(qn)) {
    facts = [
      { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
      { label: "Preparatory holidays", value: evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true) },
      { label: "Evaluation", value: evenCalendarSpan(evSem.evaluationStart, evSem.evaluationEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `End Semester Examinations for B.Tech Semester 2 in Even Semester 2026–27 run ${evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true)}, after preparatory holidays ${evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true)} (Department of Applied Sciences, Ref ${evSem.reference}).`;
    followups = ["When does B.Tech Semester 2 start?", "How many teaching days in Even Semester 2026–27?", "When is the last day of classes for B.Tech Semester 2?"];
  } else if (topicStart && !/\b(?:mse|mid\s*sem)\b/.test(qn)) {
    facts = [
      { label: "College opens · classes begin", value: evenCalendarDay(evSem.start) },
      { label: "Last day of classes", value: `${evenCalendarDay(evSem.lastClassDay)} · ${evSem.teachingDays} teaching days` },
      { label: "Preparatory holidays", value: evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true) },
      { label: "End Semester Examinations", value: evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true) },
      { label: "Scope", value: "B.Tech Semester 2 only · Department of Applied Sciences" },
      { label: "Official source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference}` }
    ];
    lead = `B.Tech Semester 2 classes begin ${evenCalendarDay(evSem.start)} and run through ${evenCalendarDay(evSem.lastClassDay)} (${evSem.teachingDays} teaching days), with End Semester Examinations ${evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true)} (Even Semester 2026–27 dept calendar, Applied Sciences, Ref ${evSem.reference}).`;
    followups = ["When are B.Tech Semester 2 end semester exams?", "When are preparatory holidays?", "How many teaching days in Even Semester 2026–27?"];
  } else {
    facts = evenCalendarFacts(evSem);
    lead = `The Even Semester 2026–27 department calendar (Ref ${evSem.reference}, ${evSem.department}, dated 10 Dec 2026, signed ${evSem.signedBy}) covers B.Tech Semester 2: classes begin ${evenCalendarDay(evSem.start)}; last class day ${evenCalendarDay(evSem.lastClassDay)} (${evSem.teachingDays} teaching days); preparatory holidays ${evenCalendarSpan(evSem.prepStart, evSem.prepEnd, true)}; End Semester Examinations ${evenCalendarSpan(evSem.examsStart, evSem.examsEnd, true)}. It also lists MSE-I ${evenCalendarSpan(evSem.mse1Start, evSem.mse1End, true)}, MSE-II ${evenCalendarSpan(evSem.mse2Start, evSem.mse2End, true)}, feedback ${evenCalendarSpan(evSem.feedbackStart, evSem.feedbackEnd, true)}, evaluation ${evenCalendarSpan(evSem.evaluationStart, evSem.evaluationEnd, true)} and training ${evenCalendarSpan(evSem.trainingStart, evSem.trainingEnd, true)}.`;
    followups = ["When does B.Tech Semester 2 start?", "When are B.Tech Semester 2 end semester exams?", "When are preparatory holidays?"];
  }

  const scopeNote = profile && !(isFirstYear(profile) && String(profile.semester) === "1")
    ? ` This department calendar is scoped to B.Tech Semester 2 only and does not publish dates for ${profile.branch || "your"} Semester ${profile.semester || "—"}; the central Jan–Jun 2027 calendar for other semesters is not in this snapshot.`
    : " The central Jan–Jun 2027 calendar for other semesters is not in this snapshot.";
  const text = `${lead}${scopeNote} Subject to change in view of the Punjab Legislative Assembly Elections 2027 — verify on official GNDEC notices.`;
  return baseAnswer("calendar", text, {
    facts,
    sources: [SRC.evenCalendar(), SRC.notices()],
    actions: [
      { label: "Open calendar view", href: "#/notices?tab=calendar" },
      { label: "Open notices", href: "#/notices" }
    ],
    followups
  });
}

function answerAcademicCalendar(q, profile, now) {
  const cal = data.campus?.academicCalendar;
  const explicitCalendar = hasAny(q, ["academic calendar", "academic calender", "college calendar", "session calendar", "semester calendar", "academic callender"]);
  const asksVacation = /\b(?:winter|summer|semester|college)?\s*vacation\b/.test(q) || /\bsemester\s+break\b/.test(q);
  const qn = norm(q);
  const evSem = evenSemesterCalendar();
  const explicitEven = /\b(?:even\s+sem(?:ester)?|even\s+term)\b/.test(qn) || /\b(?:jan(?:uary)?\s*(?:-|–|to)?\s*(?:jun(?:e)?|june)?\s*2027|session\s+2027)\b/.test(qn);
  const sem2Ref = /\b(?:b\s*\.?\s*tech|btech)?\s*(?:sem(?:ester)?\s*[-]?\s*2|2nd\s+sem(?:ester)?|second\s+sem(?:ester)?)\b/.test(qn);
  const evenTopic = /\b(?:teaching\s+days?|mse\s*[-]?\s*(?:1|2|i|ii|one|two)|mid\s*sem(?:ester)?|feedback|evaluation|training|internship|prep(?:aratory)?\s+(?:holiday|holidays|leave)|last\s+(?:day|date)\s+of\s+classes?|classes\s+begin|classes\s+start|college\s+opens?|class(?:es)?\s+from|even\s+semester|semester\s*2\s+(?:calendar|schedule|exams?|start|classes|dates?|datesheet)|b\s*\.?\s*tech\s+sem(?:ester)?\s*2)\b/.test(qn);
  const asksPrep = /\bprep(?:aratory)?\s+holidays?\b/.test(qn) && !/\b(?:winter|summer|diwali|festival)\b/.test(qn);
  const evenExcluded = /\b(?:holiday|holidays|off day)\b/.test(qn)
    ? !asksPrep
    : /\b(?:first[- ]year|1st[- ]year|syllabus|subject|subjects|credits?|scheme|papers?|teacher|timetable|room|result|results|winter vacation|summer vacation)\b/.test(qn);
  const currentExamAsk = /\b(?:my|mine)\b/.test(qn) && /\b(?:next|current|upcoming)\s+exam/.test(qn);
  const asksEven = Boolean(evSem) && !evenExcluded && (
    explicitEven ||
    asksPrep ||
    (sem2Ref && evenTopic && !(currentExamAsk && profile && String(profile.semester) === "2")) ||
    (/\b(?:semester\s*2|sem\s*2|2nd\s+sem)\b/.test(qn) && /\b(?:2027|jan(?:uary)?|jun(?:e)?|even|teaching\s+days?|mse|mid\s*sem|prep(?:aratory)?|feedback|evaluation|training)\b/.test(qn) && !(currentExamAsk && profile && String(profile.semester) === "2"))
  );
  const asksDates = explicitCalendar || asksEven ||
    /\bwhen\s+(?:do|does|will)\b[^?]*\b(?:semester|semesters|classes|class|college|session|studies)\b[^?]*\b(?:start|starts|begin|begins|open|opens|reopen|reopens|commence|commences|resume|resumes)\b/.test(q) ||
    /\b(?:college|classes|semester)\s+(?:open|opens|reopen|reopens|resume|resumes)\b/.test(q) ||
    /\bwhen\s+(?:do|does|will)\b[^?]*\b(?:exams?|examinations?|papers?)\b[^?]*\b(?:start|starts|begin|begins|commence|commences|over|end|ends)\b/.test(q) ||
    /\bwhen\s+(?:are|is)\b(?:\s+(?:the|my|our))?\s*(?:semester\s+|end[- ]?sem(?:ester)?\s+)?(?:exams?|examinations?)\b(?:\s+(?:scheduled|held|starting|going to start))?\s*\??$/.test(q) ||
    hasAny(q, [
      "preparatory leave", "prep leave", "when does semester", "when do semesters", "when does the semester",
      "when do classes start", "when do classes begin", "when does college start", "when does college reopen",
      "when does session start", "when does the session start", "when does academic session", "session start",
      "session starts", "academic session", "new session", "semester start", "semester starts", "semester begin",
      "semester begins", "when are exams", "when do exams start", "when do exams begin", "when do examinations start",
      "when are examinations", "exam start", "exams start", "exams begin", "examinations start", "winter vacation",
      "summer vacation", "semester break", "college vacation", "when does college open", "when will college open",
      "college opens", "college open", "college reopening", "when do classes resume", "when will classes resume",
      "classes resume", "classes reopen"
    ]);
  if (!asksDates && !(asksVacation && !hasAny(q, ["holiday", "holidays"]))) return null;

  if (asksEven && evSem) return answerEvenSemesterCalendar(q, evSem, profile);

  // Individual exam logistics belong to the date-sheet/MSE/centre handlers, never the academic calendar.
  const examLogistics = hasAny(q, ["date sheet", "date sheets", "datesheet", "datesheets", "date-sheet", "next exam",
    "exam centre", "exam center", "exam room", "exam sitting", "midterm", "mid-term", "mse"]);
  if (examLogistics && !explicitCalendar) return null;
  if (!explicitCalendar && /\b(?:my|next)\b[^?]*\b(?:exam|exams|paper|papers)\b/.test(q) &&
    !/\b(?:start|starts|begin|begins|commence|commences|over|end|ends)\b/.test(q)) return null;

  if (!cal || !Array.isArray(cal.periods) || !cal.periods.length) {
    return baseAnswer("calendar", "The official GNDEC Academic Calendar snapshot is not loaded in the local data, so I won't guess semester or examination dates. Confirm on the official GNDEC calendar/notices.",
      { sources: [SRC.academicCalendar(), SRC.notices()] });
  }

  const asksNextSemester = /\bnext\s+(?:semester|sem|term|session)\b|\b(?:even|spring)\s+semester\b|\bjan(?:uary)?\s*[-–]\s*jun(?:e)?\s*2027\b/i.test(q) ||
    /\bwhen\s+(?:does|do|will)\s+college\s+(?:open|reopen|resume)\b/i.test(q) ||
    /\bcollege\s+(?:opens|reopens|resumes)\b/i.test(q) ||
    /\bwhen\s+(?:do|does|will)\s+classes\s+(?:resume|reopen)\b/i.test(q) ||
    /\bclasses\s+(?:resume|reopen)\b/i.test(q);
  if (asksNextSemester) {
    const evProfileApplies = Boolean(evSem && profile && isFirstYear(profile) && Number(profile.semester) === 1);
    if (evSem && (evProfileApplies || !profile)) {
      const dayFmt = (iso) => dateLabel(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      const scopeBit = profile
        ? "For your next semester — B.Tech Semester 2 (Jan–Jun 2027)"
        : "With no profile set I can't pick your next semester; for B.Tech Semester 2 (Jan–Jun 2027) specifically";
      const text = `${scopeBit}, classes begin ${dayFmt(evSem.start)} (last day of classes ${dayFmt(evSem.lastClassDay)}; ${evSem.teachingDays} teaching days) under the Even Semester 2026–27 department calendar (Applied Sciences, Ref ${evSem.reference}, dated 10 Dec 2026, signed HoD App. Scs.). Preparatory holidays run ${dateLabel(evSem.prepStart, { day: "numeric", month: "short" })}–${dateLabel(evSem.prepEnd, { day: "numeric", month: "short", year: "numeric" })} and End Semester Examinations ${dateLabel(evSem.examsStart, { day: "numeric", month: "short" })}–${dateLabel(evSem.examsEnd, { day: "numeric", month: "short", year: "numeric" })}. Dates are subject to change in view of the Punjab Legislative Assembly Elections 2027, and the central Jan–Jun 2027 calendar for other semesters is not in this snapshot — verify on official notices.`;
      return baseAnswer("calendar", text, {
        facts: [
          { label: "College opens", value: `${dayFmt(evSem.start)} · B.Tech Semester 2` },
          { label: "B.Tech Semester 2 start", value: dayFmt(evSem.start) },
          { label: "Last day of classes", value: `${dayFmt(evSem.lastClassDay)} · ${evSem.teachingDays} teaching days` },
          { label: "Preparatory holidays", value: `${dateLabel(evSem.prepStart, { day: "numeric", month: "short" })} – ${dateLabel(evSem.prepEnd, { day: "numeric", month: "short", year: "numeric" })}` },
          { label: "End Semester Examinations", value: `${dateLabel(evSem.examsStart, { day: "numeric", month: "short" })} – ${dateLabel(evSem.examsEnd, { day: "numeric", month: "short", year: "numeric" })}` },
          { label: "Source", value: `Even Semester 2026–27 dept calendar · Ref ${evSem.reference} · dated 10 Dec 2026, signed ${evSem.signedBy}` }
        ],
        sources: [SRC.evenCalendar(), SRC.notices()],
        actions: [
          { label: "Open calendar view", href: "#/notices?tab=calendar" },
          { label: "Open notices", href: "#/notices" },
          { label: "Open date sheets", href: "#/exams" }
        ],
        followups: ["When do exams start?", "When is my next exam?", "Next holiday"]
      });
    }
    const steps = profile ? examNextSteps(profile, now) : null;
    const termLabel = steps?.nextTerm?.label || "Jan–Jun 2027 term";
    const noticeBits = steps?.nextTerm?.notices?.length ? ` Relevant notices in the snapshot: ${steps.nextTerm.notices.map((n) => n.title).join("; ")}.` : "";
    const finalBit = steps?.nextTerm?.finalSemester ? " Your profile is at the final published semester; check official notices for result/degree guidance." : "";
    const text = `The bundled official GNDEC Academic Calendar only covers July–December 2026, so the start date for the ${termLabel} is not published in this snapshot.${finalBit}${noticeBits} Check the official GNDEC academic calendar and notices for the Jan–Jun 2027 start date; Pulse won't guess it.`;
    const facts = [
      { label: "Bundled calendar", value: `${cal.source?.title || "Academic Calendar Jul–Dec 2026"}${cal.source?.reference ? ` · Ref ${cal.source.reference}` : ""}` },
      { label: "Next session", value: termLabel },
      { label: "Start date", value: "Not published in this snapshot" }
    ];
    return baseAnswer("calendar", text, {
      facts,
      sources: [SRC.academicCalendar(), SRC.notices()],
      actions: [
        { label: "Open academic calendar PDF", href: cal.source?.url || "https://gndec.ac.in/sites/default/files/acjul-dec26.pdf", external: true },
        { label: "Open notices", href: "#/notices" },
        { label: "Open date sheets", href: "#/exams" }
      ],
      followups: ["Check my results", "When are my exams?"]
    });
  }

  const srcMeta = cal.source || {};
  const profExamState = profile ? examStatusForProfile(profile, now) : null;
  if (profExamState?.status === "over" &&
    !/\b(?:first|1st|second|2nd|third|3rd|fourth|4th)[- ]?year\b|\b(?:first|second|third|fourth|final)\s+semester\b|\b(?:leet|bleet|all batches|every batch|all years|every year|all programmes|all programs|full calendar|entire calendar)\b/i.test(q)) {
    const steps = examNextSteps(profile, now);
    if (steps) {
      const last = steps.lastExam;
      const lastText = last ? `${last.subject}${last.code ? ` (${last.code})` : ""} on ${dateLabel(last.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}` : "the last listed sitting";
      const resultNotice = steps.results.notices[0];
      const nextTermText = steps.nextTerm.finalSemester
        ? `That completes the published final semester (${steps.nextTerm.termLabel}); check official notices for result/degree guidance.`
        : `Next semester: ${steps.nextTerm.label}. ${steps.nextTerm.startNote}`;
      const text = `Your listed provisional ESE Dec 2026 exams for ${profile.branch} Semester ${profile.semester} are over (last sitting: ${lastText}); the published Jul–Dec 2026 planning dates are past and are not reused as current. ${steps.results.summary} ${steps.results.action}${resultNotice ? ` Latest result notice: ${resultNotice.title}.` : " No result date is announced in the bundled notices snapshot."} ${nextTermText}`;
      const facts = [
        { label: "Exams", value: "Completed · past sittings hidden" },
        { label: "Last provisional exam", value: `${last?.date || "—"} · ${last?.subject || "—"}${last?.code ? ` (${last.code})` : ""}` },
        { label: "Results", value: resultNotice ? resultNotice.title : "Date not published in snapshot — check official exam portal" },
        { label: "Next semester", value: steps.nextTerm.label }
      ];
      if (steps.nextTerm.evenSemester2027?.start) {
        facts.push({ label: "College opens", value: `${dateLabel(steps.nextTerm.evenSemester2027.start, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · B.Tech Semester 2` });
      }
      return baseAnswer("calendar", text, {
        facts,
        sources: [SRC.datesheet(), SRC.academicCalendar(), SRC.notices(), SRC.examPortal(), SRC.academicPortal()],
        actions: [
          { label: "Check result on exam portal", href: steps.results.portals[0]?.url || "https://exam.gndec.ac.in/", external: true },
          { label: "Open academic portal", href: steps.results.portals[1]?.url || "https://academics.gndec.ac.in/", external: true },
          { label: "Open notices", href: "#/notices" }
        ],
        followups: ["How do I check my result?", "When does next semester start?"]
      });
    }
  }

  const kindSet = new Set();
  if (/\b(?:leet|bleet)\b|\bb\.?\s?vocs?\b|\bb\.?\s?com\b|\bbcom\b|\bentrepreneurship\b/.test(q)) kindSet.add("leet");
  if (/\b(?:first|1st)[- ]?year\b|\bfresher\b|\bfirst\s+semester\b|\bsem(?:ester)?[- ]?[12]\b|\b2026\s+(?:admission\s+)?batch\b|\bnew\s+(?:admission|batch)\b/.test(q)) kindSet.add("first");
  if (/\b(?:second|third|fourth|final)[- ]year\b|\b(?:2nd|3rd|4th)[- ]?year\b|\bcontinuing\b|\b(?:senior|older)\s+(?:year|students?|batch)\b|\byear\s+(?:2|3|4)\b/.test(q)) kindSet.add("continuing");
  if (explicitCalendar) {
    if (/\b(?:first|1st)\b/.test(q)) kindSet.add("first");
    if (/\b(?:second|2nd|third|3rd|fourth|4th)\b/.test(q) && !/\b(?:second|2nd)\s+semester\b/.test(q)) kindSet.add("continuing");
  }

  const wantsAll = hasAny(q, ["all batches", "all years", "all programmes", "all programs", "every batch", "every year", "full calendar", "entire calendar"]);
  let profileKind = "";
  if (!kindSet.size && profile && !wantsAll) {
    const sem = Number(profile.semester);
    const yr = String(profile.year || "").toLowerCase();
    const br = String(profile.branch || "").toUpperCase();
    if (["BVOC", "BCOM"].includes(br)) profileKind = "leet";
    else if (yr.includes("first") || sem === 1 || sem === 2) profileKind = "first";
    else if (yr.includes("second") || yr.includes("third") || yr.includes("fourth") || sem >= 3) profileKind = "continuing";
  }

  let selected = cal.periods;
  if (!wantsAll) {
    if (kindSet.size) selected = cal.periods.filter((p) => kindSet.has(p.kind));
    else if (profileKind) selected = cal.periods.filter((p) => p.kind === profileKind);
  }
  if (!selected.length) selected = cal.periods;

  const periodLabel = (p) => p.kind === "first" ? "First year · 2026 admission batch"
    : p.kind === "leet" ? "2026 admission batch · LEET / B.Voc. / B.Com. (Entrepreneurship)"
      : "Second year onwards · all programmes";
  const dayMonth = (iso) => dateLabel(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const periodValue = (p) => `Semester starts ${dayMonth(p.start)} · Preparatory leave ${dateLabel(p.prepStart, { day: "numeric", month: "short" })}–${dateLabel(p.prepEnd, { day: "numeric", month: "short", year: "numeric" })} · Examinations from ${dayMonth(p.examsStart)}`;
  const facts = selected.map((p) => ({ label: periodLabel(p), value: periodValue(p) }));
  if (srcMeta.reference || srcMeta.checked) facts.push({ label: "Official source", value: `Academic Calendar Jul–Dec 2026${srcMeta.reference ? ` · Ref ${srcMeta.reference}` : ""}${srcMeta.checked ? ` · checked ${srcMeta.checked}` : ""}`, url: srcMeta.url || "" });

  const note = cal.note || "Published semester-level planning dates; not individual exam sittings.";
  const refText = srcMeta.reference ? ` (${srcMeta.reference})` : "";
  let lead;
  if (asksVacation && !explicitCalendar && !kindSet.size && profileKind && selected.length === 1) {
    const p = selected[0];
    const dayMonth = (iso) => dateLabel(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    lead = `The verified GNDEC Academic Calendar Jul–Dec 2026 snapshot does not list a winter/summer vacation. For your saved profile (${profile?.branch || "branch"} · Semester ${profile?.semester || "—"}) it publishes the ${periodLabel(p)} period${refText}: semester starts ${dayMonth(p.start)}, preparatory leave ${dateLabel(p.prepStart, { day: "numeric", month: "short" })}–${dateLabel(p.prepEnd, { day: "numeric", month: "short", year: "numeric" })}, and examinations from ${dayMonth(p.examsStart)}.`;
  } else if (asksVacation && !explicitCalendar && !kindSet.size) {
    lead = `The verified GNDEC Academic Calendar Jul–Dec 2026 snapshot does not list a winter/summer vacation; it publishes these semester periods (including preparatory leave and examination start dates)${refText}:`;
  } else if (selected.length === 1) {
    const p = selected[0];
    const basis = kindSet.size ? "your requested year/batch" : `your saved profile (${profile?.branch || "branch"} · Semester ${profile?.semester || "—"})`;
    lead = `According to the official GNDEC Academic Calendar Jul–Dec 2026${refText}, for ${basis} — ${periodLabel(p)}: semester starts ${dayMonth(p.start)}, preparatory leave ${dateLabel(p.prepStart, { day: "numeric", month: "short" })}–${dateLabel(p.prepEnd, { day: "numeric", month: "short", year: "numeric" })}, and examinations from ${dayMonth(p.examsStart)}.`;
  } else {
    lead = `According to the official GNDEC Academic Calendar Jul–Dec 2026${refText}, the published periods are:`;
  }
  const allStartPast = cal.periods.every((p) => p.examsStart && dateISO(now) >= p.examsStart);
  const evNote = evSem
    ? ` For B.Tech Semester 2, the Even Semester 2026–27 department calendar (Ref ${evSem.reference}, dated 10 Dec 2026) puts classes from ${dateLabel(evSem.start, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}; the central Jan–Jun 2027 calendar for other semesters is not included in this snapshot.`
    : " The Jan–Jun 2027 calendar is not included in this snapshot.";
  const nextTermCaveat = allStartPast
    ? `The published Jul–Dec 2026 start and preparatory-leave dates are already past.${evNote}`
    : `The bundled calendar only covers Jul–Dec 2026.${evNote}`;
  const text = `${lead} ${note} ${nextTermCaveat} Always confirm on the official calendar, date sheet and notices.`;
  const actions = [
    { label: "Open academic calendar PDF", href: srcMeta.url || "https://gndec.ac.in/sites/default/files/acjul-dec26.pdf", external: true },
    { label: "Open calendar view", href: "#/notices?tab=calendar" },
    { label: "Open date sheets", href: "#/exams" }
  ];
  const hints = selected.length === 1 ? { calendarKind: selected[0].kind } : undefined;
  return baseAnswer("calendar", text, {
    facts,
    sources: [SRC.academicCalendar(), SRC.notices()],
    actions,
    followups: ["When do exams start?", "When is my next exam?", "Next holiday"],
    ...(hints ? { _hints: hints } : {})
  });
}

function holidaySourcesFor(items = []) {
  const list = [SRC.holidays()];
  const seen = new Set();
  for (const h of items) {
    const raw = String(h?.source || "").trim();
    if (!raw) continue;
    const m = raw.match(/https?:\/\/[^\s)]+/);
    const url = m ? m[0] : "";
    const key = url || raw;
    if (seen.has(key)) continue;
    seen.add(key);
    if (url) list.push(src("Official GNDEC holiday source", url));
    else list.push(src(`Official GNDEC source: ${raw}`, ""));
  }
  return list;
}

function holidayFactRows(items) {
  return items.map((h) => ({
    label: dateLabel(h.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    value: `${h.name}${h.category ? ` · ${h.category}` : ""}`
  }));
}

const HOLIDAY_QUERY_STOP = new Set([
  "holiday", "holidays", "when", "is", "are", "the", "next", "upcoming", "public", "restricted", "list", "all",
  "in", "on", "of", "for", "gndec", "college", "gazetted", "this", "year", "month", "next", "what", "date", "dates",
  "today", "tomorrow", "any", "there", "a", "an", "full", "how", "many", "calendar", "closed", "off", "day", "days",
  "upcoming", "holiday", "festival", "leave", "january", "february", "march", "april", "may", "june", "july",
  "august", "september", "october", "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep",
  "sept", "oct", "nov", "dec"
]);

function asksNamedHoliday(q) {
  const qn = ` ${norm(q)} `;
  for (const h of data.campus?.holidays || []) {
    const toks = norm(h.name).split(/\s+/).filter((t) => t.length >= 4 && !["day", "holiday", "birthday", "martyrdom", "jayanti", "guru", "sri", "devi", "festival"].includes(t));
    if (!toks.length) continue;
    const phrase = toks.join(" ");
    if (new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(qn)) return true;
  }
  return false;
}

function answerHoliday(q, now) {
  const todayIso = dateISO(now);
  const holidays = data.campus?.holidays || [];
  if (!holidays.length) return baseAnswer("holidays", "The published holiday list is not available in the local data, so I won't guess.", { sources: [SRC.holidays()] });
  const qn = norm(q);
  if (hasAny(q, ["today"])) {
    const h = holidays.find((x) => x.date === todayIso);
    return baseAnswer("holidays", h ? `Yes — today (${dateLabel(h.date, { weekday: "long", day: "numeric", month: "long" })}) is ${h.name} (${h.category || "Holiday"}).` : `No holiday is listed for today (${dateLabel(todayIso, { weekday: "long", day: "numeric", month: "long" })}).`,
      { sources: holidaySourcesFor(h ? [h] : []), facts: h ? [{ label: h.date, value: `${h.name} · ${h.category || "Holiday"}` }] : [] });
  }
  if (hasAny(q, ["tomorrow"])) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const iso = dateISO(t);
    const h = holidays.find((x) => x.date === iso);
    return baseAnswer("holidays", h ? `Yes — tomorrow (${dateLabel(iso, { weekday: "long", day: "numeric", month: "long" })}) is ${h.name} (${h.category || "Holiday"}).` : `No holiday is listed for tomorrow (${dateLabel(iso, { weekday: "long", day: "numeric", month: "long" })}).`,
      { sources: holidaySourcesFor(h ? [h] : []) });
  }

  // Specific calendar date (day + month, optional year).
  const specificIso = extractDate(q, now);
  if (specificIso) {
    const found = holidays.filter((h) => h.date === specificIso);
    const dayLong = dateLabel(specificIso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (found.length) {
      return baseAnswer("holidays", `Yes — ${dayLong} is listed as ${found.map((h) => `${h.name} (${h.category || "Holiday"})`).join("; ")} in the published GNDEC holiday list.`,
        { facts: found.map((h) => ({ label: h.date, value: `${h.name} · ${h.category || "Holiday"}` })), sources: holidaySourcesFor(found), actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }], followups: ["Next holiday", `List all holidays in ${specificIso.slice(0, 4)}`] });
    }
    const upcomingAfter = holidays.filter((h) => h.date > specificIso).sort((a, b) => a.date.localeCompare(b.date))[0];
    return baseAnswer("holidays", `No holiday is listed on ${dayLong} in the published GNDEC holiday list.${upcomingAfter ? ` The next listed holiday after that date is ${upcomingAfter.name} on ${dateLabel(upcomingAfter.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.` : ""}`,
      { facts: [{ label: "Date", value: dayLong }, { label: "Status", value: "No holiday listed in snapshot" }], sources: [SRC.holidays()], actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }], followups: ["Next holiday", `List all holidays in ${specificIso.slice(0, 4)}`] });
  }

  // Month / year / full-list holidays.
  const yearExplicit = qn.match(/\b(20\d{2})\b/);
  let year = yearExplicit ? Number(yearExplicit[1]) : null;
  if (!year && hasAny(q, ["next year"])) year = now.getFullYear() + 1;
  if (!year && hasAny(q, ["this year"])) year = now.getFullYear();
  let month = 0;
  for (const [k, v] of Object.entries(MONTH_NUM)) {
    if (new RegExp(`\\b${k}[a-z]*\\b`).test(qn)) { month = v; break; }
  }
  if (!month && hasAny(q, ["next month"])) {
    const d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    month = d.getMonth() + 1;
    if (!year) year = d.getFullYear();
  }
  if (!month && hasAny(q, ["this month"])) {
    month = now.getMonth() + 1;
    if (!year) year = now.getFullYear();
  }
  if (month && !year) year = month < now.getMonth() + 1 ? now.getFullYear() + 1 : now.getFullYear();
  const asksList = hasAny(q, ["list", "all holidays", "all holiday", "full holiday list", "holiday list", "holidays for", "holidays in", "holiday dates", "public holidays", "how many holidays", "holiday calendar", "holidays this year", "holidays next year", "holidays this month"]) || Boolean(yearExplicit) || Boolean(month) || /\bholidays?\b.*\b(?:20\d{2})\b/.test(qn);
  // Named holiday search (e.g. "Holi holiday" or "When is Diwali 2027?") before year/month list fallback.
  const nameTokens = tokens(q).filter((t) => !HOLIDAY_QUERY_STOP.has(t) && !/^\d+$/.test(t));
  if (nameTokens.length && !hasAny(q, ["next holiday", "upcoming holiday", "upcoming holidays"])) {
    const matched = holidays.filter((h) => {
      if (yearExplicit && !h.date.startsWith(`${Number(yearExplicit[1])}-`)) return false;
      const hay = norm(h.name);
      return nameTokens.every((t) => hay.includes(t.replace(/s$/, "")) || hay.includes(t));
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (matched.length) {
      return baseAnswer("holidays", `Found ${matched.length} matching listed holiday entr${matched.length === 1 ? "y" : "ies"} for “${nameTokens.join(" ")}” in the published GNDEC holiday list:`,
        { facts: holidayFactRows(matched), sources: holidaySourcesFor(matched), actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }], followups: ["Next holiday", "Upcoming holidays"] });
    }
  }

  if (asksList && (month || year || hasAny(q, ["all holidays", "holiday list", "full holiday list", "holiday dates", "public holidays", "how many holidays", "list all", "list holidays"]))) {
    let items = holidays;
    let periodLabel = "all years in the snapshot";
    if (year && month) {
      const prefix = `${year}-${String(month).padStart(2, "0")}`;
      items = holidays.filter((h) => h.date.startsWith(prefix));
      periodLabel = `${dateLabel(`${year}-${String(month).padStart(2, "0")}-01`, { month: "long", year: "numeric" })}`;
    } else if (year) {
      items = holidays.filter((h) => h.date.startsWith(`${year}-`));
      periodLabel = String(year);
    }
    items = [...items].sort((a, b) => a.date.localeCompare(b.date));
    if (!items.length) {
      return baseAnswer("holidays", `No holidays are listed for ${periodLabel} in the published GNDEC holiday list snapshot. Confirm with the official holiday list.`,
        { facts: [{ label: "Period", value: periodLabel }, { label: "Listed entries", value: "0" }], sources: [SRC.holidays()], actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }] });
    }
    const countText = `${items.length} listed holiday entr${items.length === 1 ? "y" : "ies"}`;
    const firstCheck = items[0] ? `Is ${dateLabel(items[0].date, { day: "numeric", month: "long", year: "numeric" })} a holiday?` : "Upcoming holidays";
    return baseAnswer("holidays", `${countText} for ${periodLabel} in the published GNDEC holiday list snapshot (half-day and restricted holidays are labelled where the official list says so):`,
      { facts: holidayFactRows(items), sources: holidaySourcesFor(items), actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }], followups: ["Next holiday", firstCheck] });
  }

  const upcoming = holidays.filter((h) => h.date >= todayIso).sort((a, b) => a.date.localeCompare(b.date));
  if (!upcoming.length) return baseAnswer("holidays", "No upcoming holidays remain in the published list snapshot. Confirm with the official holiday page.", { sources: [SRC.holidays()] });
  if (hasAny(q, ["upcoming holidays", "upcoming holiday", "next holidays", "holidays coming up", "list upcoming"])) {
    const shown = upcoming.slice(0, 12);
    return baseAnswer("holidays", `There are ${upcoming.length} upcoming holiday entries in the published GNDEC list snapshot; the next ${shown.length} are:`,
      { facts: holidayFactRows(shown), sources: holidaySourcesFor(shown), actions: [{ label: "Full holiday list", href: "#/notices?tab=holidays" }], followups: ["Next holiday", `List all holidays in ${upcoming[0]?.date.slice(0, 4) || now.getFullYear()}`] });
  }
  const next = upcoming[0];
  const d = daysUntil(next.date, now);
  return baseAnswer("holidays", `The next holiday is ${next.name} on ${dateLabel(next.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${d === 0 ? " (today)" : d > 0 ? ` — in ${d} day${d === 1 ? "" : "s"}` : ""}. Always confirm with the official GNDEC holiday list.`,
    { facts: upcoming.slice(0, 6).map((h) => ({ label: dateLabel(h.date, { weekday: "short", day: "numeric", month: "short" }), value: `${h.name}${h.category ? ` · ${h.category}` : ""}` })), sources: holidaySourcesFor(upcoming.slice(0, 6)), actions: [{ label: "Full holiday list", href: "#/notices" }], followups: ["Upcoming holidays", "List all holidays in 2027"] });
}

function answerNotices(q) {
  const notices = data.notices?.notices || [];
  if (!notices.length) return baseAnswer("notices", "No notices are cached locally.", { sources: [SRC.notices()] });
  const toks = tokens(q).filter((t) => !["notice", "notices", "latest", "new", "recent", "announcement", "circular", "news"].includes(t));
  let matched = notices;
  if (toks.length) matched = notices.filter((n) => { const hay = `${n.title} ${n.source} ${n.author || ""}`.toLowerCase(); return toks.some((t) => hay.includes(t)); });
  if (!matched.length) {
    return baseAnswer("notices", `No cached notice matches “${toks.join(" ")}”. Here are the latest notices instead:`,
      { facts: notices.slice(0, 5).map((n) => ({ label: n.date || "—", value: n.title })), sources: [SRC.notices()], actions: [{ label: "Open all notices", href: "#/notices" }] });
  }
  const top = matched.slice(0, 6);
  return baseAnswer("notices", toks.length ? `Found ${matched.length} notice${matched.length === 1 ? "" : "s"} matching “${toks.join(" ")}” on the official notice boards (latest first):` : `There are ${notices.length} notices cached; the latest ${top.length} are:`,
    { facts: top.map((n) => ({ label: n.date || "—", value: `${n.title} — ${n.source}` })), sources: [SRC.notices(), SRC.web()], actions: [{ label: "Open all notices", href: "#/notices" }, ...top.slice(0, 2).filter((n) => n.url).map((n, i) => ({ label: i === 0 ? "Open latest notice" : "Open notice", href: n.url, external: true }))] });
}

/* ==========================================================================
   Syllabus, first-year scheme and indexed department course knowledge
   Deterministic matching only over verified local official JSON.
   ========================================================================== */
const SYL_DEPARTMENT_ALIASES = Object.freeze({
  "Civil Engineering": ["civil engineering", "civil", "ce"],
  "Computer Science & Engineering": ["computer science and engineering", "computer science", "cse", "cs"],
  "Electronics & Communication Engineering": ["electronics and communication engineering", "electronics and communication", "ece", "ec"],
  "Electrical Engineering": ["electrical engineering", "electrical", "ee"],
  "Mechanical & Production Engineering": ["mechanical and production engineering", "mechanical engineering", "mechanical", "production engineering", "me"],
  "Business Administration": ["business administration", "bba", "b com", "bcom", "commerce", "mba"],
  "Computer Applications": ["computer applications", "bca", "mca"],
  "Applied Sciences": ["applied sciences", "applied science", "app sciences", "appsc", "first year", "first-year"],
  "Information Technology": ["information technology", "information tech", "it"],
  "School of Architecture": ["school of architecture", "architecture", "barch", "b arch", "b.arch"]
});

const SYL_PROGRAM_ALIASES = Object.freeze({
  "B.Tech. Robotics and Artificial Intelligence": ["robotics and artificial intelligence", "robotics and ai", "rai"],
  "B.Tech. Mechanical Engineering": ["mechanical engineering", "mechanical"],
  "BBA": ["bba", "bachelor of business administration"],
  "B.Com. Entrepreneurship": ["bcom", "b com", "commerce entrepreneurship"],
  "B.Arch.": ["b.arch", "b arch", "bachelor of architecture", "arch"],
  "BCA": ["bca", "bachelor of computer applications"],
  "MCA": ["mca", "master of computer applications"],
  "MBA": ["mba", "master of business administration"]
});

const SYL_PROGRAM_BY_BRANCH = Object.freeze({
  CE: "B.Tech. Civil Engineering",
  CS: "B.Tech. Computer Science and Engineering",
  CSE: "B.Tech. Computer Science and Engineering",
  EC: "B.Tech. Electronics & Communication Engineering",
  ECE: "B.Tech. Electronics & Communication Engineering",
  EE: "B.Tech. Electrical Engineering",
  IT: "B.Tech. Information Technology",
  ME: "B.Tech. Mechanical Engineering",
  RAI: "B.Tech. Robotics and Artificial Intelligence",
  BBA: "BBA",
  BCA: "BCA",
  BCOM: "B.Com. Entrepreneurship",
  MBA: "MBA",
  MCA: "MCA",
  ARCH: "B.Arch."
});

const SYL_PROGRAM_SHORT_CODES = Object.freeze({
  "B.Tech. Computer Science and Engineering": "CSE",
  "B.Tech. Civil Engineering": "CE",
  "B.Tech. Electronics & Communication Engineering": "ECE",
  "B.Tech. Electrical Engineering": "EE",
  "B.Tech. Information Technology": "IT",
  "B.Tech. Mechanical Engineering": "ME",
  "B.Tech. Robotics and Artificial Intelligence": "RAI",
  "B.Arch.": "BArch",
  BCA: "BCA",
  MCA: "MCA",
  BBA: "BBA",
  "B.Com. Entrepreneurship": "BCom",
  MBA: "MBA"
});

const SYL_PROGRAM_CODE_ALIASES = Object.freeze({
  BARCH: "B.Arch.",
  ARCH: "B.Arch.",
  BBA: "BBA",
  MBA: "MBA",
  BCOM: "B.Com. Entrepreneurship",
  COM: "B.Com. Entrepreneurship",
  BCA: "BCA",
  MCA: "MCA",
  RAI: "B.Tech. Robotics and Artificial Intelligence",
  ME: "B.Tech. Mechanical Engineering",
  CSE: "B.Tech. Computer Science and Engineering",
  CS: "B.Tech. Computer Science and Engineering",
  ECE: "B.Tech. Electronics & Communication Engineering",
  EC: "B.Tech. Electronics & Communication Engineering",
  EE: "B.Tech. Electrical Engineering",
  IT: "B.Tech. Information Technology",
  CE: "B.Tech. Civil Engineering"
});

const SYL_SHORTHANDS = Object.freeze({
  ai: ["artificial", "intelligence"],
  cd: ["compiler", "design"],
  cg: ["computer", "graphics"],
  cn: ["computer", "network"],
  coa: ["computer", "architecture"],
  daa: ["design", "analysis", "algorithm"],
  dbms: ["database", "management", "system"],
  ds: ["data", "science"],
  dsa: ["data", "structure"],
  iot: ["iot"],
  math: ["mathematics"],
  maths: ["mathematics"],
  ml: ["machine", "learning"],
  nlp: ["natural", "language", "processing"],
  oop: ["object", "oriented", "programming"],
  os: ["operating", "system"],
  se: ["software", "engineering"],
  toc: ["theory", "computation"],
  vlsi: ["vlsi"]
});

const SYL_SCHEME_ALIASES = Object.freeze({
  BSC101: ["physics", "phy"],
  BSC102: ["mathematics-i", "mathematics 1", "math 1", "maths 1", "math-i", "maths-i", "m1"],
  BSC103: ["chemistry", "chem"],
  BSC104: ["mathematics-ii", "mathematics 2", "math 2", "maths 2", "math-ii", "maths-ii", "m2"],
  ESC101: ["bee", "beee", "basic electrical", "electrical", "electronics"],
  ESC102: ["edg", "engineering drawing", "engineering graphics", "eng graphics", "drawing", "graphics"],
  ESC103: ["pps", "programming for problem solving", "problem solving", "c programming", "programming"],
  ESC105: ["python", "programming fundamentals", "programming fundamentals using python", "programming"],
  HSMC101: ["english", "professional english", "communication", "pec"],
  HSMC102: ["economics", "eco"],
  LESC104: ["workshop", "manufacturing", "manufacturing practices", "mp"],
  MPD101: ["mpd", "mentoring", "professional development", "mentoring and professional development"]
});

const SYL_SCHEME_TOPIC = /\b(?:scheme|syllabus|syllabi|structure|curriculum|credits?|marks?|marking|assessment|internal|external|continuous assessment|ca|ese|mse|mst|mid semester|mid sem|weightage|distribution|total|passing|pass|minimum|duration|prerequisites?|practical|theory|ltp|groups?|units?|chapters?|topics?|contents|outline)\b/i;
const SYL_COUNT_WORDS = /\b(?:how many|count|total|number of)\b/i;
const SYL_QUERY_STOP = new Set([
  "a", "about", "across", "all", "also", "an", "and", "are", "as", "at", "available",
  "be", "branch", "branches", "bata", "batao", "bta", "by", "can", "chapter", "chapters",
  "check", "chahiye", "count", "course", "courses", "curriculum", "dedo", "department",
  "departments", "detail", "details", "dikha", "dikhao", "do", "does", "every", "explain",
  "find", "for", "from", "full", "get", "give", "has", "have", "help", "how", "in",
  "indexed", "is", "it", "its", "ka", "ke", "ki", "konsa", "konsi", "kya", "list",
  "many", "me", "mera", "meri", "mujhe", "my", "need", "no", "number", "of", "official",
  "on", "open", "or", "outline", "paper", "papers", "please", "program", "programme",
  "published", "read", "see", "sem", "semester", "semesters", "send", "show", "subject",
  "subjects", "syllabi", "syllabus", "tell", "than", "that", "the", "then", "there",
  "these", "this", "those", "to", "topic", "topics", "total", "u", "under", "unit",
  "units", "versus", "view", "vs", "want", "what", "with", "you",
  "credit", "credits", "mark", "marks", "scheme", "assessment", "weightage", "ltp",
  "prerequisite", "prerequisites", "practical", "theory", "group", "groups", "ca", "ese",
  "mse", "mst", "internal", "external", "chaps", "chap", "chapters"
]);
const SYL_TITLE_STOP = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to", "using", "with"]);

function sylClean(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}
function sylEscaped(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function sylPdfPageUrl(sourceUrl = "", pageNumber = null) {
  const raw = String(sourceUrl || "").trim();
  const page = Number(pageNumber);
  if (!raw || !Number.isInteger(page) || page < 1) return raw;
  try {
    const url = new URL(raw);
    url.hash = `page=${page}&view=FitH`;
    return url.toString();
  } catch { return raw; }
}
function sylSourceForCourse(course) {
  return src(course?.sourceTitle || (course?.program ? `${course.program} official syllabus` : "Official syllabus"), course?.sourceUrl || course?.sourcePage || "");
}
function sylUnitsFor(course) {
  if (Array.isArray(course?.units) && course.units.length) return course.units;
  if (Array.isArray(course?.experiments) && course.experiments.length) return course.experiments;
  return [];
}
function sylUnitKind(course) {
  if (Array.isArray(course?.units) && course.units.length) return "Unit";
  if (Array.isArray(course?.experiments) && course.experiments.length) return "Experiment";
  return "Unit";
}
function sylCourseSemesters(course) {
  if (Array.isArray(course?.semesters) && course.semesters.length) return course.semesters.map(String).filter((v) => /^(?:10|[1-9])$/.test(v));
  const printed = String(course?.semester || "");
  return [...new Set((printed.match(/\b(?:10|[1-9])\b/g) || []))];
}

function sylSemesterNumber(question = "") {
  const raw = String(question || "").toLowerCase();
  const wordSemesters = { one: "1", first: "1", i: "1", two: "2", second: "2", ii: "2", three: "3", third: "3", iii: "3", four: "4", fourth: "4", iv: "4", five: "5", fifth: "5", v: "5", six: "6", sixth: "6", vi: "6", seven: "7", seventh: "7", vii: "7", eight: "8", eighth: "8", viii: "8", nine: "9", ninth: "9", ix: "9", ten: "10", tenth: "10", x: "10" };
  const explicit = raw.match(/\b(?:semester|sem)\s*[-:]?\s*((?:10|[1-9])|one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|i{1,3}|iv|v|vi{0,2}|viii|ix|x)\b/)
    || raw.match(/\b((?:10|[1-9]))(?:st|nd|rd|th)\s*sem(?:ester)?\b/)
    || raw.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|i{1,3}|iv|v|vi{0,2}|viii|ix|x)\s*sem(?:ester)?\b/);
  if (explicit) return wordSemesters[String(explicit[1]).toLowerCase()] || explicit[1];
  const compact = raw.match(/\b((?:10|[1-9]))\s*sem(?:ester)?s?\b/) || raw.match(/\bsem(?:ester)?s?\s*[-:]?\s*((?:10|[1-9]))\b/);
  if (compact) return wordSemesters[compact[1]] || compact[1];
  const ppsShortSemester = raw.match(/\b(?:pps|esc103|programming\s+for\s+problem\s+solving)\s+(ii|i|[12]|one|two|first|second)\b/);
  if (ppsShortSemester) return wordSemesters[String(ppsShortSemester[1]).toLowerCase()] || ppsShortSemester[1];
  return "";
}

function sylIsPpsSemesterTwo(question = "") {
  return /\bpps\s*(?:(?:semester|sem)\s*(?:ii|2|two|second)|(?:ii|2|two|second)(?:\s*(?:semester|sem))?)\b/i.test(String(question || ""));
}

function sylSortSemesters(list = []) {
  return [...new Set(list.map(String).filter((v) => /^(?:10|[1-9])$/.test(v)))].sort((a, b) => Number(a) - Number(b));
}

function sylGroupName(value = "") {
  const text = sylClean(value).toLowerCase();
  if (text.includes("chemistry")) return "Chemistry";
  if (text.includes("physics")) return "Physics";
  return "";
}

function sylWrongSemesterGuard(course, requestedSemester) {
  if (!requestedSemester) return false;
  const sems = sylCourseSemesters(course);
  return Boolean(sems.length && !sems.includes(String(requestedSemester)));
}

function sylCourseScore(course, text, tokenList) {
  const aliases = [course.title, ...(SYL_SCHEME_ALIASES[course.code] || [])];
  let score = 0;
  for (const alias of aliases) {
    const normalized = canonicalize(alias);
    if (!normalized) continue;
    if (normalized.includes(" ")) {
      if (` ${text} `.includes(` ${normalized} `)) score = Math.max(score, 1);
      continue;
    }
    if (tokenList.includes(normalized)) { score = Math.max(score, 1); continue; }
    if (normalized.length < 3 || /\d/.test(normalized)) continue;
    for (const token of tokenList) {
      if (token.length < 3) continue;
      const similarity = tokenSimilar(token, normalized);
      if (similarity > score) score = similarity;
    }
  }
  return score;
}

function sylFirstYearCourseTitle(course = {}) {
  if (course.code === "BSC102") return "Mathematics-I";
  if (course.code === "BSC104") return "Mathematics-II";
  return sylClean(course.title || course.code);
}

function sylSchemeCourseList(scheme = data.firstYear) {
  return Array.isArray(scheme?.courses) ? scheme.courses.filter((course) => course && course.code) : [];
}

/** Resolve a first-year scheme course from code, title, shortform or typo. */
function sylResolveFirstYearCourse(question = "", scheme = data.firstYear, { semester = "", previousCourse = "" } = {}) {
  const courses = sylSchemeCourseList(scheme);
  if (!courses.length) return { course: null, candidates: [] };
  const raw = String(question || "").toLowerCase();
  const text = canonicalize(question);
  const tokenList = text.split(" ").filter(Boolean);
  const explicitSemester = sylSemesterNumber(question);
  const requestedSemester = explicitSemester || semester;
  const selectCourse = (course) => {
    if (!course) return { course: null, candidates: [] };
    if (explicitSemester && sylWrongSemesterGuard(course, explicitSemester)) {
      return { course: null, candidates: [], mismatchCourse: course, requestedSemester: explicitSemester };
    }
    return { course, candidates: [] };
  };

  const explicitCode = courses.find((course) => new RegExp(`\\b${sylEscaped(String(course.code).toLowerCase())}\\b`).test(text));
  if (explicitCode) return selectCourse(explicitCode);

  if (sylIsPpsSemesterTwo(question)) {
    return selectCourse(courses.find((course) => course.code === "ESC105") || null);
  }

  if (/\b(?:vs|versus|compare|comparison|difference)\b/i.test(raw)) {
    const mentioned = courses.filter((course) => {
      const names = [sylFirstYearCourseTitle(course), course.title, ...(SYL_SCHEME_ALIASES[course.code] || [])]
        .map(canonicalize).filter((name) => name.length >= 3);
      return names.some((name) => new RegExp(`(?:^|[^a-z0-9])${sylEscaped(name).replace(/\s+/g, "\\s+")}(?=$|[^a-z0-9])`).test(text));
    });
    if (mentioned.length >= 2) return { course: null, candidates: mentioned.slice(0, 4), compare: true };
  }

  const level = text.match(/\b(?:math|maths|mathematics)\s*[- ]?(ii|2|i|1)\b/)?.[1]
    || raw.match(/\bm\s*[- ]?(ii|2|i|1)\b/)?.[1];
  const mathMentioned = /\b(?:math|maths|mathematics)\b/.test(text) || Boolean(raw.match(/\bm\s*[- ]?[12]\b/));
  if (mathMentioned) {
    const byCode = (code) => courses.find((course) => course.code === code) || null;
    if (/\b(?:maths?|mathematics)\s*[- ]?(?:11|12|21)\b/i.test(raw)) {
      return { course: null, candidates: [byCode("BSC102"), byCode("BSC104")].filter(Boolean), ambiguousMath: true, malformedMath: true };
    }
    if (level && /^(?:ii|2)$/i.test(level)) return selectCourse(byCode("BSC104"));
    if (level) return selectCourse(byCode("BSC102"));
    if (requestedSemester === "2") return selectCourse(byCode("BSC104"));
    if (requestedSemester === "1") return selectCourse(byCode("BSC102"));
    return { course: null, candidates: [byCode("BSC102"), byCode("BSC104")].filter(Boolean), ambiguousMath: true };
  }

  const exactNames = courses.filter((course) => {
    const names = [course.title, ...(SYL_SCHEME_ALIASES[course.code] || [])]
      .map(canonicalize)
      .filter((name) => name.length >= 7 && name.split(" ").length > 1);
    return names.some((name) => ` ${text} `.includes(` ${name} `));
  });
  if (exactNames.length === 1) return selectCourse(exactNames[0]);
  if (exactNames.length > 1) {
    const inSemester = explicitSemester
      ? exactNames.filter((course) => !sylWrongSemesterGuard(course, explicitSemester))
      : [];
    if (inSemester.length === 1) return selectCourse(inSemester[0]);
    return { course: null, candidates: (inSemester.length ? inSemester : exactNames).slice(0, 4) };
  }

  const ranked = courses
    .map((course) => ({ course, score: sylCourseScore(course, text, tokenList) }))
    .filter((entry) => entry.score >= 0.82)
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) {
    const previous = courses.find((course) => course.code === previousCourse);
    return selectCourse(previous || null);
  }
  if (explicitSemester) {
    const inSemester = ranked.filter((entry) => !sylWrongSemesterGuard(entry.course, explicitSemester));
    if (inSemester.length === 1) return selectCourse(inSemester[0].course);
    if (inSemester.length > 1 && inSemester[0].score - (inSemester[1]?.score || 0) >= 0.08) return selectCourse(inSemester[0].course);
    if (!inSemester.length && ranked.length === 1) {
      return { course: null, candidates: [], mismatchCourse: ranked[0].course, requestedSemester: explicitSemester };
    }
    if (inSemester.length > 1) return { course: null, candidates: inSemester.slice(0, 4).map((entry) => entry.course) };
    return { course: null, candidates: ranked.slice(0, 4).map((entry) => entry.course) };
  }
  if (ranked.length > 1 && semester) {
    const inSemester = ranked.filter((entry) => !sylWrongSemesterGuard(entry.course, semester));
    if (inSemester.length === 1) return selectCourse(inSemester[0].course);
  }
  if (ranked.length === 1 || ranked[0].score - (ranked[1]?.score || 0) >= 0.08) return selectCourse(ranked[0].course);
  return { course: null, candidates: ranked.slice(0, 4).map((entry) => entry.course) };
}

function sylSchemeMarks(course = {}) {
  const caRaw = course.caMarks ?? course.internalMarks;
  const eseRaw = course.eseMarks ?? course.externalMarks;
  return {
    ca: Number.isFinite(Number(caRaw)) && caRaw !== null ? Number(caRaw) : null,
    ese: Number.isFinite(Number(eseRaw)) && eseRaw !== null ? Number(eseRaw) : null,
    total: Number.isFinite(Number(course.totalMarks)) && course.totalMarks !== null ? Number(course.totalMarks) : null
  };
}

function sylTrimText(text, max = 280) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const body = (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, "");
  return `${body}…`;
}

function sylUnitFacts(course, limit = 8) {
  const units = sylUnitsFor(course);
  const kind = sylUnitKind(course);
  return units.slice(0, limit).map((unit) => ({
    label: `${kind} ${unit.number}`,
    value: sylTrimText(`${unit.title || ""}${unit.details ? ` - ${unit.details}` : ""}`, 280)
  }));
}

function sylMseLimitation() {
  return "MSE-1 / MSE-2: the official study scheme prints one Continuous Assessment total per course and does not publish an MSE-1/MSE-2 split; Compass will not invent a split.";
}

function sylFirstYearSchemeAnswer(course, { semester = "", group = "", asksMse = false, focusUnit = 0, sort = "" } = {}) {
  const fy = data.firstYear || {};
  const units = sylUnitsFor(course);
  const kind = sylUnitKind(course);
  const semesters = sylCourseSemesters(course);
  const groups = Array.isArray(course.groups) ? course.groups : [];
  const marks = sylSchemeMarks(course);
  const selected = semester && semesters.includes(String(semester));
  const facts = [
    { label: "Course", value: `${course.code} - ${sylFirstYearCourseTitle(course)}` },
    { label: "Semester(s)", value: semesters.length ? semesters.join(" & ") : "Not printed" },
    { label: "Groups", value: groups.length ? groups.join(", ") : "Not printed" },
    { label: "Credits", value: course.credits == null ? "Not printed" : String(course.credits) },
    { label: "L / T / P", value: [course.lectureHours, course.tutorialHours, course.practicalHours].every((v) => v != null) ? `${course.lectureHours} / ${course.tutorialHours} / ${course.practicalHours}` : "Not printed" },
    { label: "Continuous Assessment (CA · internal)", value: marks.ca == null ? "NIL" : `${marks.ca} marks` },
    { label: "End Semester Examination (ESE · external)", value: marks.ese == null ? "NIL" : `${marks.ese} marks` },
    { label: "Total maximum marks", value: marks.total == null ? "Not printed" : `${marks.total} marks` },
    { label: "Course type", value: course.courseType || "Not printed" },
    { label: "Theory / practical", value: course.theoryPractical || "Not printed" },
    { label: "ESE duration", value: course.eseDurationHours ? `${course.eseDurationHours} hours` : (course.eseDurationNote || "Not printed") },
    { label: "Minimum numerical %", value: course.minNumericalPercent == null ? (course.minNumericalNote ? `Printed as ${course.minNumericalNote}` : "Not printed") : `${course.minNumericalPercent}% of the ESE paper` },
    { label: "Prerequisites", value: course.prerequisites || "Not printed" },
    { label: "Material allowed in ESE", value: course.additionalMaterial || "Not printed" }
  ];
  if (course.assessmentNote) facts.push({ label: "Official assessment note", value: course.assessmentNote });
  facts.push({ label: "Indexed outline", value: units.length ? `${units.length} ${kind.toLowerCase()}${units.length === 1 ? "" : "s"} extracted from the official syllabus PDF` : "Unit text not indexed; official PDF is linked" });

  let unitText = "";
  let unitFacts = sylUnitFacts(course, 12);
  if (focusUnit) {
    const unit = units.find((item) => Number(item.number) === Number(focusUnit));
    if (!unit) {
      return baseAnswer("syllabus", `${sylFirstYearCourseTitle(course)} · ${course.code} is listed in the official first-year scheme, but the indexed outline does not list ${kind} ${focusUnit}${units.length ? `; it lists ${kind} ${units.map((u) => u.number).join(", ")}` : ""}. Compass will not invent the missing ${kind.toLowerCase()}.`,
        { facts, sources: [SRC.scheme()], actions: [{ label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true }, { label: "Open in syllabus", href: `#/syllabus?tab=first&code=${encodeURIComponent(course.code)}` }] });
    }
    const fullFacts = facts.filter((f) => /Course|Credits|Semester|Groups/.test(f.label));
    fullFacts.push({ label: `${kind} ${unit.number}`, value: unit.title || "Not printed" });
    if (unit.details) fullFacts.push({ label: `${kind} ${unit.number} details`, value: sylTrimText(unit.details, 1200) });
    const unitBody = unit.details ? sylTrimText(unit.details, 1200) : "No further details are printed for this unit in the indexed text.";
    const unitText = `${sylFirstYearCourseTitle(course)} · ${course.code} — ${kind} ${unit.number}: ${unit.title || "title not printed"}.\n\n${unitBody}\n\nExtracted from the official first-year syllabus PDF; open the source to verify full wording.`;
    return baseAnswer("syllabus", unitText,
      { facts: fullFacts, sources: [SRC.scheme()], actions: [{ label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true }, { label: "Open in syllabus", href: `#/syllabus?tab=first&code=${encodeURIComponent(course.code)}` }], _hints: { code: course.code, firstYearCourseCode: course.code, firstYearSemester: semester || semesters[0] || "", firstYearGroup: group || "" } });
  }
  const unitBlock = units.length
    ? `Indexed official outline (${units.length} ${kind.toLowerCase()}${units.length === 1 ? "" : "s"}):\n${units.map((unit) => `• ${kind} ${unit.number}: ${unit.title}`).join("\n")}`
    : "The official document lists this subject, but its unit text is not indexed in the collected data; the source PDF is linked and Compass will not invent the outline.";
  const contextLine = `${semesters.length ? `Semester ${semesters.join(" & ")}` : "Semester not printed"}${groups.length ? `; ${groups.join(" / ")} group` : ""}${selected ? " (matches your semester)" : ""}${group ? `; your group is ${group}` : ""}`;
  const marksBlock = [
    `• Continuous Assessment (CA/internal): ${marks.ca == null ? "NIL" : `${marks.ca} marks`}`,
    `• End Semester Examination (ESE/external): ${marks.ese == null ? "NIL" : `${marks.ese} marks`}`,
    `• Total maximum: ${marks.total == null ? "not printed" : `${marks.total} marks`}`
  ].join("\n");
  const text = [
    `${sylFirstYearCourseTitle(course)} · ${course.code} is in the official first-year B.Tech study scheme (${contextLine}).`,
    `Credits: ${course.credits == null ? "not printed" : course.credits} · L/T/P: ${course.lectureHours}/${course.tutorialHours}/${course.practicalHours} · Course type: ${course.courseType || "not printed"} · Theory/practical: ${course.theoryPractical || "not printed"}`,
    marksBlock,
    ...(course.assessmentNote ? [`Official assessment note: ${course.assessmentNote}`] : []),
    sylMseLimitation(),
    unitBlock
  ].join("\n\n");
  return baseAnswer("syllabus", text,
    { facts: [...facts, ...unitFacts], sources: [SRC.scheme()], actions: [{ label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true }, { label: "Open in syllabus", href: `#/syllabus?tab=first&code=${encodeURIComponent(course.code)}` }],
      followups: [`${sylFirstYearCourseTitle(course)} ${kind.toLowerCase()} 1`, `papers for ${course.code}`, `who teaches ${course.code}?`],
      _hints: { code: course.code, firstYearCourseCode: course.code, firstYearSemester: semester || semesters[0] || "", firstYearGroup: group || "", courseTitle: sylFirstYearCourseTitle(course) } });
}

const FY_SCHEME_SOURCE = data.firstYear?.source || "https://appsc.gndec.ac.in/";

function sylSubjectOptionsSemester(course = {}, profile = null) {
  const semesters = sylCourseSemesters(course);
  const profileSemester = profile ? String(profile.semester || "") : "";
  if (profileSemester && semesters.includes(profileSemester)) return profileSemester;
  return semesters[0] || "";
}

/* Match the Next web subject launchpad: a bare subject name identifies the
   verified course but does not assume whether the student wants marks, the
   syllabus or teachers. Every option below routes to a verified Pulse answer. */
function sylSubjectOptionsAnswer(course, { firstYear = false, profile = null, group = "" } = {}) {
  if (!course) return null;
  const title = firstYear ? sylFirstYearCourseTitle(course) : sylClean(course.title || course.code || "");
  const code = String(course.code || "");
  const semester = sylSubjectOptionsSemester(course, profile);
  const heading = `${title}${code ? ` · ${code}` : ""}${semester ? ` · Semester ${semester}` : ""}`;
  const semesterLabel = semester ? ` semester ${semester}` : "";
  const followups = [
    `${title}${semesterLabel} marks`,
    `${title}${semesterLabel} syllabus`,
    `Who teaches ${title} in my timetable?`,
    `All teachers for ${title}`
  ];
  const facts = [
    { label: "Course", value: `${code ? `${code} · ` : ""}${title}` },
    ...(semester ? [{ label: "Semester", value: `Semester ${semester}` }] : []),
    ...(!firstYear && course.department ? [{ label: "Department", value: course.department }] : []),
    ...(!firstYear && course.program ? [{ label: "Programme", value: course.program }] : [])
  ];
  const sources = firstYear ? [SRC.scheme()] : [sylSourceForCourse(course)];
  const actions = firstYear
    ? [
        { label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true },
        { label: "Open in syllabus", href: `#/syllabus?tab=first&code=${encodeURIComponent(code)}` }
      ]
    : [
        ...(course.sourceUrl ? [{ label: "Open official PDF", href: sylPdfPageUrl(course.sourceUrl, course.sourcePdfPage) || course.sourceUrl, external: true }] : []),
        { label: "Open in syllabus", href: `#/syllabus?code=${encodeURIComponent(code)}` }
      ];
  const hints = firstYear
    ? { code, firstYearCourseCode: code, syllabusCourseCode: code, firstYearSemester: semester, firstYearGroup: group || "", courseTitle: title, subject: title }
    : { code, syllabusCourseCode: code, syllabusCourseId: course.id, department: course.department, program: course.program, firstYearSemester: semester, courseTitle: title, subject: title };
  return baseAnswer("syllabus", `${heading}. What would you like to know? Choose a verified option below.`,
    { facts, sources, actions, followups, _hints: hints });
}

function sylFirstYearChoiceAnswer(resolved, question, { semester = "", group = "", asksMse = false } = {}) {
  const candidates = resolved.candidates || [];
  const kindText = resolved.malformedMath
    ? `I couldn't tell which Mathematics course was meant by the number in "${sylClean(question)}".`
    : resolved.compare
      ? "Both first-year courses were found in that comparison."
      : resolved.ambiguousMath
        ? "Mathematics-I and Mathematics-II are two different courses."
        : "That shortform matches more than one first-year course.";
  const detail = resolved.compare
    ? "Both are verified in the same official first-year scheme; compare their semester, credits and assessment below."
    : resolved.ambiguousMath
      ? "Mathematics-I (BSC102) is the Semester 1 course and Mathematics-II (BSC104) is the Semester 2 course. Without a clear level or known semester both are shown; Compass will not guess."
      : "Choose the exact verified course below.";
  const facts = candidates.map((course) => ({ label: `${course.code} · ${sylFirstYearCourseTitle(course)}`, value: `Semester ${sylCourseSemesters(course).join(" & ") || "not printed"} · ${course.credits} credits · CA ${course.internalMarks} + ESE ${course.externalMarks} = ${course.totalMarks}` }));
  return baseAnswer("syllabus", `${kindText} ${detail} ${candidates.map((course) => `${course.code} ${sylFirstYearCourseTitle(course)} (Semester ${sylCourseSemesters(course).join(" & ")}, ${course.credits} credits)`).join("; ")}.`,
    { facts, sources: [SRC.scheme()], actions: [{ label: "Open first-year syllabus", href: "#/syllabus?tab=first" }],
      followups: candidates.map((course) => `Syllabus of ${course.code}`),
      _hints: { firstYearSemester: semester || "", firstYearGroup: group || "", firstYearCourseOptions: candidates.map((course) => course.code) } });
}

function sylFirstYearMismatchAnswer(course, requestedSemester) {
  const published = sylCourseSemesters(course);
  return baseAnswer("syllabus", `${sylFirstYearCourseTitle(course)} (${course.code}) is not listed for Semester ${requestedSemester} in the verified first-year scheme. The source lists it for Semester ${published.join(" and ")}. Compass has not substituted another semester's entry; choose a verified option below.`,
    { facts: [{ label: "Course", value: `${course.code} · ${sylFirstYearCourseTitle(course)}` }, { label: "Published semester(s)", value: published.join(" & ") }, { label: "Requested semester", value: String(requestedSemester) }],
      sources: [SRC.scheme()], followups: [`${sylFirstYearCourseTitle(course)} semester ${published[0] || ""} syllabus`.replace(/\s+/g, " "), `Syllabus of ${course.code}`] });
}

function sylFirstYearOverview(q, profile, { semesterOverride = "", groupOverride = "", includeMarks = false } = {}) {
  const fy = data.firstYear;
  if (!fy || !fy.semesters) return null;
  const rawSem = semesterOverride || sylSemesterNumber(q);
  const asksBroad = /\b(?:first[- ]?year|1st year|fresher|scheme|all semesters?)\b/i.test(q) && !rawSem;
  let sems = [];
  if (rawSem && ["1", "2"].includes(String(rawSem))) sems = [Number(rawSem)];
  else if (asksBroad) sems = [1, 2];
  else if (profile && isFirstYear(profile) && [1, 2].includes(Number(profile.semester))) sems = [Number(profile.semester)];
  else sems = [1, 2];
  const explicitGroup = groupOverride || sylGroupName(q) || (/group/i.test(q) ? "" : "");
  const facts = [];
  const lines = [];
  for (const sem of sems) {
    const groups = fy.semesters[String(sem)] || {};
    const groupNames = Object.keys(groups).filter((name) => !explicitGroup || name === explicitGroup);
    for (const gname of groupNames) {
      const g = groups[gname];
      const codes = g.courses || [];
      facts.push({ label: `Sem ${sem} · ${gname} group`, value: `${g.credits} credits · ${codes.length} courses · ${codes.join(", ")}` });
      const titles = codes.map((code) => {
        const c = courseByCode(code);
        if (!c) return code;
        const units = sylUnitsFor(c);
        const kind = sylUnitKind(c);
        return `${code} ${sylFirstYearCourseTitle(c)} (${c.credits} credits${units.length ? `, ${units.length} indexed ${kind.toLowerCase()}${units.length === 1 ? "" : "s"}` : ", outline not indexed"})`;
      });
      const topicPreview = codes.map((code) => {
        const c = courseByCode(code);
        const units = c ? sylUnitsFor(c) : [];
        if (!units.length) return "";
        return `${c.code}: ${units.slice(0, 2).map((u) => u.title).join("; ")}`;
      }).filter(Boolean).slice(0, 3).join(" | ");
      lines.push(`Semester ${sem} ${gname} group: ${g.credits} credits across ${codes.length} courses (${codes.join(", ")}). Courses: ${titles.join("; ")}.${includeMarks ? ` Group total: CA ${g.internalMarks} + ESE ${g.externalMarks} = ${g.totalMarks} marks.` : ""}${topicPreview ? ` Indexed topics include ${topicPreview}.` : ""}`);
      facts.push({ label: `Sem ${sem} · ${gname} group subjects`, value: titles.join("; ") });
      if (includeMarks) facts.push({ label: `Sem ${sem} · ${gname} group marks`, value: `CA ${g.internalMarks} + ESE ${g.externalMarks} = ${g.totalMarks} marks` });
    }
  }
  if (!lines.length) return null;
  const shownProfileSem = profile && isFirstYear(profile) ? String(profile.semester || "") : "";
  const courseCodes = [];
  const seenCodes = new Set();
  for (const sem of sems) {
    const groups = fy.semesters[String(sem)] || {};
    for (const gname of Object.keys(groups)) {
      if (explicitGroup && gname !== explicitGroup) continue;
      for (const code of groups[gname].courses || []) {
        if (!seenCodes.has(code)) { seenCodes.add(code); courseCodes.push(code); }
      }
    }
  }
  const numberedChoices = courseCodes.map((code, index) => {
    const c = courseByCode(code);
    return `${index + 1}. ${code}${c ? ` ${sylFirstYearCourseTitle(c)}` : ""}`;
  }).join("; ");
  const text = `From the official first-year B.Tech scheme${fy.schemeYear ? ` (${fy.schemeYear}, Scheme Code ${fy.schemeYear})` : ""}: ${lines.join(" ")} ${includeMarks ? sylMseLimitation() + " " : ""}${numberedChoices ? `Reply with a subject number to open one of the listed courses (1. ${numberedChoices.split("; ")[0].slice(3)}, … ${courseCodes.length}. ${courseCodes.length > 1 ? courseCodes.at(-1) : ""}). ` : ""}Detailed outlines and PDF sources for every course are in the syllabus view.`;
  return baseAnswer("syllabus", text,
    { facts, sources: [SRC.scheme(), SRC.syllabus()], actions: [{ label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true }, { label: "Open first-year syllabus", href: "#/syllabus?tab=first" }],
      followups: sems.length === 1 && explicitGroup ? [`First-year Semester ${sems[0]} subjects`, "Syllabus of BSC101"] : ["Syllabus of BSC101", "Syllabus of BSC102", "First-year scheme marks"],
      _hints: { firstYearSemester: sems.length === 1 ? String(sems[0]) : (shownProfileSem || ""), firstYearGroup: explicitGroup || "", firstYearCourseOptions: courseCodes, department: "Applied Sciences", program: "First Year" } });
}

function sylFirstYearCountsAnswer(q, profile) {
  if (!SYL_COUNT_WORDS.test(q)) return null;
  const semExplicit = sylSemesterNumber(q);
  const fy = data.firstYear;
  if (!fy?.semesters) return null;
  const countUnits = /\b(?:units?|chapters?|experiments?)\b/i.test(q);
  const sems = semExplicit && ["1", "2"].includes(semExplicit) ? [semExplicit] : (profile && isFirstYear(profile) && [1, 2].includes(Number(profile.semester)) && /\b(?:my|this semester|current)\b/i.test(q) ? [String(profile.semester)] : ["1", "2"]);
  const groupFilter = sylGroupName(q);
  const rows = [];
  for (const sem of sems) {
    for (const [groupName, bucket] of Object.entries(fy.semesters[sem] || {})) {
      if (groupFilter && groupName !== groupFilter) continue;
      const courses = (bucket.courses || []).map((code) => courseByCode(code)).filter(Boolean);
      const unitTotal = courses.reduce((sum, course) => sum + sylUnitsFor(course).length, 0);
      const allIndexed = courses.every((course) => sylUnitsFor(course).length > 0);
      rows.push({ sem, groupName, subjects: courses.length, units: unitTotal, allIndexed, credits: bucket.credits });
    }
  }
  if (!rows.length) return null;
  const facts = rows.map((row) => ({ label: `Semester ${row.sem} ${row.groupName} group`, value: countUnits ? `${row.units} indexed units across ${row.subjects} subjects` : `${row.subjects} subjects · ${row.credits} credits` }));
  const lines = rows.map((row) => `Semester ${row.sem} ${row.groupName} group: ${countUnits ? `${row.units} indexed units/chapters across ${row.subjects} subjects` : `${row.subjects} subjects`}${countUnits && !row.allIndexed ? " (some courses have no indexed unit text yet)" : ""}.`);
  return baseAnswer("syllabus", `From the official first-year scheme: ${lines.join(" ")} Counts cover only verified published records; courses without indexed unit text are not treated as empty.`,
    { facts, sources: [SRC.scheme()], actions: [{ label: "Open official PDF", href: FY_SCHEME_SOURCE, external: true }], followups: ["First-year Semester 1 subjects", "Syllabus of LESC104"] });
}

function sylFirstYearSelectionAnswer(code, { semester = "", group = "" } = {}) {
  const course = courseByCode(code);
  if (!course) return null;
  return sylFirstYearSchemeAnswer(course, { semester, group });
}

/* ---------- Indexed department syllabus (all years/branches, BCA/MCA, etc.) ---------- */
function sylDepartmentFromText(text = "", documents = []) {
  let query = sylClean(text).toLowerCase().replace(/&/g, "and");
  for (const aliases of Object.values(SYL_DEPARTMENT_ALIASES)) {
    for (const alias of aliases) {
      const escaped = sylEscaped(alias).replace(/\s+/g, "\\s+");
      query = query.replace(new RegExp(`(^|[^a-z0-9])(${escaped})((?:10|[1-9]))(?=$|[^0-9])`, "gi"), "$1$2 $3");
      query = query.replace(new RegExp(`(^|[^0-9])((?:10|[1-9]))(${escaped})(?=$|[^a-z0-9])`, "gi"), "$1$2 $3");
    }
  }
  const departments = [...new Set((Array.isArray(documents) ? documents : []).map((doc) => doc.department).filter(Boolean))];
  const knownDepartments = departments.length ? departments : Object.keys(SYL_DEPARTMENT_ALIASES);
  return knownDepartments.find((department) => {
    const aliases = SYL_DEPARTMENT_ALIASES[department] || [department];
    return aliases.some((alias) => {
      const normalized = alias.toLowerCase();
      if (normalized === "it" && /\b(?:is|was|will|can|could|does|do|has|have|had)\s+it\b/.test(query)) return false;
      if (normalized === "me" && /\b(?:show|tell|give|send|find|help|remind)\s+me\b/.test(query)) return false;
      return new RegExp(`(?:^|\\b)${sylEscaped(alias).replace(/\s+/g, "\\s+")}(?:\\b|$)`, "i").test(query);
    });
  }) || "";
}

function sylAllDepartmentsFromText(text = "", documents = []) {
  const query = sylClean(text).toLowerCase().replace(/&/g, "and");
  const known = [...new Set((Array.isArray(documents) ? documents : []).map((doc) => doc.department).filter(Boolean))];
  const departments = known.length ? known : Object.keys(SYL_DEPARTMENT_ALIASES);
  return departments.filter((department) => (SYL_DEPARTMENT_ALIASES[department] || [department]).some((alias) => {
    const normalized = alias.toLowerCase();
    if (normalized === "it" && /\b(?:is|was|will|can|could|does|do|has|have|had)\s+it\b/.test(query)) return false;
    if (normalized === "me" && /\b(?:show|tell|give|send|find|help|remind)\s+me\b/.test(query)) return false;
    return new RegExp(`(?:^|\\b)${sylEscaped(normalized).replace(/\s+/g, "\\s+")}(?:\\b|$)`, "i").test(query);
  }));
}

function sylAllProgramsFromText(text = "", documents = []) {
  const query = sylClean(text).toLowerCase().replace(/&/g, "and");
  const programs = [...new Set((Array.isArray(documents) ? documents : []).map((doc) => doc.program).filter(Boolean))];
  return programs.filter((program) => [program, ...(SYL_PROGRAM_ALIASES[program] || [])].some((alias) => {
    const normalized = alias.toLowerCase().replace(/&/g, "and");
    return new RegExp(`(?:^|\\b)${sylEscaped(normalized).replace(/\s+/g, "\\s+")}(?:\\b|$)`, "i").test(query);
  }));
}

function sylProgramFromText(text = "", documents = []) {
  const programs = [...new Set((Array.isArray(documents) ? documents : []).map((doc) => doc.program).filter(Boolean))];
  let query = sylClean(text).toLowerCase().replace(/&/g, "and");
  for (const program of programs) {
    for (const alias of [program, ...(SYL_PROGRAM_ALIASES[program] || [])]) {
      const escaped = sylEscaped(alias.toLowerCase().replace(/&/g, "and")).replace(/\s+/g, "\\s+");
      query = query.replace(new RegExp(`(^|[^a-z0-9])(${escaped})((?:10|[1-9]))(?=$|[^0-9])`, "gi"), "$1$2 $3");
      query = query.replace(new RegExp(`(^|[^0-9])((?:10|[1-9]))(${escaped})(?=$|[^a-z0-9])`, "gi"), "$1$2 $3");
    }
  }
  return programs.find((program) => [program, ...(SYL_PROGRAM_ALIASES[program] || [])].some((alias) => {
    const normalized = alias.toLowerCase().replace(/&/g, "and");
    return new RegExp(`(?:^|\\b)${sylEscaped(normalized).replace(/\s+/g, "\\s+")}(?:\\b|$)`, "i").test(query);
  })) || "";
}

function sylProgramCodeForText(text = "", programs = []) {
  const cleaned = String(text || "").toLowerCase()
    .replace(/\b(?:show|tell|give|send|find|help|remind)\s+me\b/g, " ")
    .replace(/\b(?:is|was|will|can|could|does|do|has|have|had)\s+it\b/g, " ");
  const entries = Object.entries(SYL_PROGRAM_CODE_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [code, program] of entries) {
    if (!programs.includes(program)) continue;
    if (new RegExp(`(?:^|[^a-z0-9])${sylEscaped(code.toLowerCase())}(?=$|[^a-z0-9])`, "i").test(cleaned)) return program;
  }
  return "";
}

function sylSemesterFromQuestion(text = "") {
  const explicit = sylSemesterNumber(text);
  if (explicit) return explicit;
  const query = sylClean(text).toLowerCase().replace(/&/g, "and");
  for (const aliases of Object.values(SYL_DEPARTMENT_ALIASES)) {
    for (const alias of aliases) {
      const escaped = sylEscaped(alias).replace(/\s+/g, "\\s+");
      const afterBranch = new RegExp(`(?:^|[^a-z0-9])${escaped}\\s*[-:]?\\s*((?:10|[1-9]))(?=$|[^0-9])`, "i").exec(query);
      const beforeBranch = new RegExp(`(?:^|[^0-9])((?:10|[1-9]))\\s*${escaped}(?=$|[^a-z0-9])`, "i").exec(query);
      const match = afterBranch?.[1] || beforeBranch?.[1];
      if (match) return match;
    }
  }
  for (const aliases of Object.values(SYL_PROGRAM_ALIASES)) {
    for (const alias of aliases) {
      const escaped = sylEscaped(alias).replace(/\s+/g, "\\s+");
      const afterProgram = new RegExp(`(?:^|[^a-z0-9])${escaped}\\s*[-:]?\\s*((?:10|[1-9]))(?=$|[^0-9])`, "i").exec(query);
      const beforeProgram = new RegExp(`(?:^|[^0-9])((?:10|[1-9]))\\s*${escaped}(?=$|[^a-z0-9])`, "i").exec(query);
      const match = afterProgram?.[1] || beforeProgram?.[1];
      if (match) return match;
    }
  }
  const compactSyllabus = /(?:^|[^a-z0-9])(?:syllabi?|subjects)\s*((?:10|[1-9]))(?=$|[^0-9])|(?:^|[^0-9])((?:10|[1-9]))\s*(?:syllabi?|subjects)(?=$|[^a-z0-9])/i.exec(query);
  if (compactSyllabus) return compactSyllabus[1] || compactSyllabus[2] || "";
  const compactSemester = /(?:^|[^a-z0-9])((?:10|[1-9]))\s*sem(?:ester)?s?(?=$|[^a-z0-9])|(?:^|[^a-z0-9])sem(?:ester)?s?\s*[-:]?\s*((?:10|[1-9]))(?=$|[^0-9])/i.exec(query);
  return compactSemester?.[1] || compactSemester?.[2] || "";
}

function sylNormalizeCompactQuestion(question = "") {
  let value = String(question || "").replace(/\s+/g, " ").trim();
  const aliases = [...Object.values(SYL_DEPARTMENT_ALIASES), ...Object.values(SYL_PROGRAM_ALIASES)]
    .flat().filter((alias) => String(alias).length >= 2)
    .sort((a, b) => String(b).length - String(a).length);
  for (const alias of aliases) {
    const escaped = sylEscaped(alias).replace(/\\s+/g, "\\s+");
    value = value.replace(new RegExp(`(^|[^a-z0-9])(${escaped})(?=\\d|sem(?:ester)?|subjects?|syllabi?)`, "ig"), "$1$2 ");
    value = value.replace(new RegExp(`(^|[^a-z0-9])(\\d{1,2})(${escaped})(?=$|[^a-z0-9])`, "ig"), "$1$2 $3");
  }
  return value
    .replace(/(^|[^a-z0-9])(sem(?:ester)?)(10|[1-9])/gi, "$1$2 $3 ")
    .replace(/(^|[^a-z0-9])(10|[1-9])(sem(?:ester)?)/gi, "$1$2 $3")
    .replace(/(^|[^a-z0-9])(subjects?)(\d{1,2})/gi, "$1$2 $3")
    .replace(/(^|[^a-z0-9])(\d{1,2})(subjects?)/gi, "$1$2 $3")
    .replace(/(^|[^a-z0-9])(syllabi?)(\d{1,2})/gi, "$1$2 $3")
    .replace(/(^|[^a-z0-9])(\d{1,2})(syllabi?)/gi, "$1$2 $3")
    .replace(/(^|[^a-z0-9])(units?|u|chaps?|chapters?|topics?)(10|[1-9])(?=$|[^0-9])/gi, "$1$2 $3")
    .replace(/\s+/g, " ").trim();
}

function sylCourseWord(value = "") {
  const word = String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (word.length <= 4 || !word.endsWith("s")) return word;
  if (/(?:ss|ics|us|is)$/.test(word)) return word;
  return word.slice(0, -1);
}

function sylCourseTitleWords(title = "") {
  const words = canonicalize(title).replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((word) => word && !SYL_TITLE_STOP.has(word));
  const set = new Set(words.map(sylCourseWord));
  for (let index = 0; index < words.length - 1; index += 1) set.add(sylCourseWord(words[index] + words[index + 1]));
  return { words, set };
}

function sylCourseAcronyms(title = "") {
  const words = canonicalize(title).replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((word) => word && !SYL_TITLE_STOP.has(word));
  const acronym = words.map((word) => word[0]).join("");
  const result = new Set([acronym]);
  if (acronym.length > 2 && acronym.endsWith("s")) result.add(acronym.slice(0, -1));
  return result;
}

function sylCourseQueryTokens(question = "") {
  let raw = String(question || "");
  for (const aliases of [...Object.values(SYL_DEPARTMENT_ALIASES), ...Object.values(SYL_PROGRAM_ALIASES)]) {
    for (const alias of aliases) {
      const escaped = sylEscaped(alias).replace(/\s+/g, "\\s+");
      raw = raw.replace(new RegExp(`(?:^|\\b)${escaped}(?=\\b|$)`, "ig"), " ");
    }
  }
  raw = raw.replace(/\b(?:mba|bba|bca|mca|arch|barch)\b/gi, " ");
  const shorthandTokens = Object.keys(SYL_SHORTHANDS)
    .filter((word) => new RegExp(`(?:^|[^a-z0-9])${sylEscaped(word)}(?=$|[^a-z0-9])`, "i").test(question));
  let text = canonicalize(raw);
  for (const aliases of [...Object.values(SYL_DEPARTMENT_ALIASES), ...Object.values(SYL_PROGRAM_ALIASES)]) {
    for (const alias of aliases) {
      const escaped = sylEscaped(alias).replace(/\s+/g, "\\s+");
      text = text.replace(new RegExp(`(?:^|\\b)${escaped}(?=\\b|$)`, "ig"), " ");
    }
  }
  text = text
    .replace(/\b(?:sem(?:ester)?s?\s*[- ]?\s*(?:10|[1-9])|(?:10|[1-9])(?:st|nd|rd|th)\s*sem(?:ester)?s?)\b/gi, " ")
    .replace(/\b(?:sem(?:ester)?s?\s*[- ]?\s*(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))\b/gi, " ")
    .replace(/\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s*sem(?:ester)?s?)\b/gi, " ")
    .replace(/\b(?:unit|u|chaps?|chapters?|topics?)\s*(?:-|number|no\.?\s*)?(?:10|[1-9])\b/gi, " ")
    .replace(/\b(?:subject|course|option)\s*\d{1,2}\b/gi, " ")
    .replace(/\b(?:syllabus|syllabi|subjects?|courses?|papers?|units?|chaps?|chapters?|topics?)\b/gi, " ");
  const tokenList = text.split(/\s+/).map((token) => token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
    .filter((token) => token.length > 1 && !/^\d+$/.test(token) && !SYL_QUERY_STOP.has(token));
  return [...new Set([...tokenList, ...shorthandTokens])];
}

function sylNumberedSelection(question = "") {
  const value = String(question || "").trim();
  const numberToken = "(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d{1,2}(?:st|nd|rd|th)?)";
  const standalone = new RegExp(`^\\s*(?:(?:choose|select|pick|show|open|view|display|give|please)\\s+)*(?:(?:the|number|no\\.?)\\s*)?${numberToken}(?:\\s+(?:subject|course|option|one|please|syllabus|syllabi|outline))?\\s*$`, "i").exec(value);
  const subjectFirst = new RegExp(`\\b(?:subject|course|option)\\s*(?:(?:number|no\\.?)\\s*)?${numberToken}(?=\\s|$|[.,!?])`, "i").exec(value);
  const numberFirst = new RegExp(`\\b${numberToken}\\s+(?:subject|course|option)\\b`, "i").exec(value);
  const match = standalone || subjectFirst || numberFirst;
  if (!match) return null;
  const raw = String(match[1] || "").toLowerCase();
  const words = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
  const index = words[raw] || Number(raw.replace(/(?:st|nd|rd|th)$/i, ""));
  return Number.isInteger(index) && index > 0 ? index : null;
}

function sylCourseSuggestion(course = {}) {
  const title = sylClean(course.title);
  const semester = (course.semesters || []).map(String).join("/");
  const program = SYL_PROGRAM_SHORT_CODES[String(course.program || "").trim()] || "";
  return `${title}${program ? ` ${program}` : ""}${semester ? ` semester ${semester}` : ""} syllabus`;
}

function sylResolveScope(question = "", courses = [], sources = [], { department = "", program = "", allBranches = false } = {}) {
  const records = [...courses, ...sources];
  const programsFor = (name) => [...new Set(records.filter((row) => row && row.department === name && row.program).map((row) => row.program))];
  const explicitProgram = sylProgramFromText(question, records);
  const explicitDepartment = sylDepartmentFromText(question, records);
  if (allBranches) return { department: "", program: "", programs: [], explicitDepartment, explicitProgram, conflict: false, ambiguousProgram: false };
  let selectedDepartment = explicitDepartment || "";
  let selectedProgram = explicitProgram || "";
  if (!selectedDepartment && selectedProgram) selectedDepartment = records.find((row) => row.program === selectedProgram)?.department || "";
  if (selectedDepartment) {
    const programs = programsFor(selectedDepartment);
    const programDepartment = selectedProgram ? records.find((row) => row.program === selectedProgram)?.department || "" : "";
    if (programDepartment && programDepartment !== selectedDepartment) {
      return { department: selectedDepartment, program: "", programs, explicitDepartment, explicitProgram, conflict: true, ambiguousProgram: false };
    }
    if (!selectedProgram) selectedProgram = sylProgramCodeForText(question, programs);
    if (!selectedProgram && programs.includes(program)) selectedProgram = program;
    if (!selectedProgram && programs.length === 1) selectedProgram = programs[0];
    return { department: selectedDepartment, program: selectedProgram, programs, explicitDepartment, explicitProgram, conflict: false, ambiguousProgram: !selectedProgram && programs.length > 1 };
  }
  selectedDepartment = department || "";
  if (selectedDepartment) {
    const programs = programsFor(selectedDepartment);
    if (!selectedProgram) selectedProgram = programs.includes(program) ? program : "";
    if (!selectedProgram) selectedProgram = programs.length === 1 ? programs[0] : sylProgramCodeForText(question, programs);
    return { department: selectedDepartment, program: selectedProgram, programs, explicitDepartment, explicitProgram, conflict: false, ambiguousProgram: !selectedProgram && programs.length > 1 };
  }
  return { department: "", program: "", programs: [], explicitDepartment, explicitProgram, conflict: false, ambiguousProgram: false };
}

function sylCourseMatchScore(course = {}, tokenList = [], normalizedQuestion = "") {
  if (!tokenList.length) return 0;
  const code = String(course.code || "").toLowerCase();
  if (code && new RegExp(`(?:^|[^a-z0-9])${sylEscaped(code)}(?=$|[^a-z0-9])`, "i").test(normalizedQuestion)) return 100;
  const title = canonicalize(course.title || "");
  if (title.length >= 8 && normalizedQuestion.includes(title)) return 96;
  const { set } = sylCourseTitleWords(course.title);
  const acronyms = sylCourseAcronyms(course.title);
  let score = 0;
  for (const token of tokenList) {
    const rawWord = String(token || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const word = sylCourseWord(token);
    if (acronyms.has(rawWord) || acronyms.has(word)) { score = Math.max(score, 92); continue; }
    const expansion = SYL_SHORTHANDS[rawWord] || SYL_SHORTHANDS[word];
    if (expansion && expansion.every((part) => set.has(sylCourseWord(part)))) { score = Math.max(score, 88); continue; }
    if (set.has(word)) { score = Math.max(score, 72); continue; }
    const fuzzy = [...set].some((candidate) => candidate.length > 3 && word.length > 3 && tokenSimilar(word, candidate) >= 0.9);
    if (fuzzy) { score = Math.max(score, 64); continue; }
    return 0;
  }
  return score;
}

function sylSearchableCourseMatches(base = [], tokenList = []) {
  if (!tokenList.length) return base;
  return base.filter((course) => {
    const searchable = canonicalize(`${course.title} ${course.code} ${course.program} ${course.department} ${sylUnitsFor(course).map((unit) => `${unit.title} ${unit.details}`).join(" ")}`);
    return tokenList.every((token) => searchable.includes(token));
  });
}

function sylProfileProgramme(profile) {
  const branch = String(profile?.branch || "").trim().toUpperCase();
  if (!branch) return "";
  return SYL_PROGRAM_BY_BRANCH[branch] || "";
}

function sylProfileHasDepartment(profile) {
  if (!profile || isFirstYear(profile)) return false;
  return Boolean(sylProfileProgramme(profile));
}

function sylProfileIsNonBtech(profile) {
  const program = sylProfileProgramme(profile);
  return Boolean(program && !/^B\.Tech\./i.test(program));
}

function sylIndexedCourseAnswer(course, { selectedSemester = "", usedGlobalFallback = false, focusUnit = 0, kind = "Unit", queryFocus = "" } = {}) {
  const units = sylUnitsFor(course);
  const unitKind = sylUnitKind(course);
  const semesters = sylCourseSemesters(course);
  const pdfUrl = sylPdfPageUrl(course.sourceUrl, course.sourcePdfPage);
  const facts = [
    { label: "Course", value: `${course.title} · ${course.code}` },
    { label: "Department", value: course.department || "Not printed" },
    { label: "Programme", value: course.program || "Not printed" },
    { label: "Semester(s)", value: semesters.length ? semesters.join(", ") : "Not printed" },
    { label: "Credits", value: course.credits != null ? String(course.credits) : "Not extracted in the indexed text; verify in the official PDF" },
    { label: "Source", value: course.sourceTitle || "Official syllabus" }
  ];
  const mismatch = selectedSemester && semesters.length && !semesters.includes(String(selectedSemester));
  if (mismatch) facts.push({ label: "Semester note", value: `Requested/active Semester ${selectedSemester}; verified outline is listed for Semester ${semesters.join(", ")} and was not relabelled` });
  const focusNote = queryFocus === "credits"
    ? ` Credits are not extracted from the indexed official PDF text for this course, so Compass will not guess a number; open the source PDF to verify the scheme table.`
    : queryFocus === "marks"
      ? ` Continuous-assessment / ESE marks are not extracted from the indexed official PDF text for this course, so Compass will not guess them; open the source PDF to verify the scheme table.`
      : "";
  if (focusNote) facts.push({ label: queryFocus === "credits" ? "Credits" : "Marks / assessment", value: "Not extracted in the indexed text; official PDF linked" });
  if (!units.length) {
    return baseAnswer("syllabus", `${course.title} · ${course.code} is listed in ${course.program || course.department} (Semester ${semesters.join(", ") || "not printed"})${usedGlobalFallback ? " from another branch because it is the only verified match, not your saved branch" : ""}.${focusNote} The official GNDEC document lists this subject, but Compass does not have verified unit text for it yet and will not invent the outline. Open the source PDF (${course.sourceUrl || "official GNDEC source"}) to verify.`,
      { facts, sources: [sylSourceForCourse(course)], actions: [...(course.sourceUrl ? [{ label: "Open official PDF", href: pdfUrl || course.sourceUrl, external: true }] : []), { label: "Open in syllabus", href: `#/syllabus?code=${encodeURIComponent(course.code)}` }],
        _hints: { code: course.code, syllabusCourseCode: course.code, syllabusCourseId: course.id, department: course.department, program: course.program, firstYearSemester: selectedSemester || semesters[0] || "", subject: course.title } });
  }
  if (focusUnit) {
    const unit = units.find((item) => Number(item.number) === Number(focusUnit));
    if (!unit) {
      const available = units.map((item) => item.number).filter(Boolean);
      return baseAnswer("syllabus", `${course.title} · ${course.code}: the indexed official outline does not list ${unitKind} ${focusUnit}${available.length ? `; it lists ${unitKind} ${available.join(", ")}` : ""}. Compass will not invent the missing unit.`,
        { facts: [...facts, { label: `${unitKind} ${focusUnit}`, value: "Not published in the indexed official outline" }], sources: [sylSourceForCourse(course)], actions: [{ label: "Open official PDF", href: pdfUrl || course.sourceUrl || "", external: true }, { label: "Open in syllabus", href: `#/syllabus?code=${encodeURIComponent(course.code)}` }],
          _hints: { code: course.code, syllabusCourseCode: course.code, syllabusCourseId: course.id, syllabusUnitNumber: focusUnit, department: course.department, program: course.program } });
    }
    facts.push({ label: `${unitKind} ${unit.number}`, value: unit.title || "Not printed" });
    if (unit.details) facts.push({ label: `${unitKind} ${unit.number} details`, value: unit.details.slice(0, 1200) });
    return baseAnswer("syllabus", `${course.title} · ${course.code} — ${unitKind} ${unit.number}: ${unit.title || "title not printed"}. ${unit.details ? unit.details.slice(0, 1200) : "No further details are printed for this unit in the indexed text."} Extracted from the official GNDEC syllabus${course.sourcePdfPage ? ` (PDF page ${course.sourcePdfPage})` : ""}; open the source to verify.`,
      { facts, sources: [sylSourceForCourse(course)], actions: [{ label: "Open official PDF", href: pdfUrl || course.sourceUrl || "", external: true }, { label: "Open in syllabus", href: `#/syllabus?code=${encodeURIComponent(course.code)}` }],
        _hints: { code: course.code, syllabusCourseCode: course.code, syllabusCourseId: course.id, syllabusUnitNumber: focusUnit, department: course.department, program: course.program } });
  }
  const unitFacts = units.slice(0, 12).map((unit) => ({ label: `${unitKind} ${unit.number}`, value: `${unit.title || ""}${unit.details ? ` - ${unit.details}` : ""}`.slice(0, 320) }));
  const context = [course.program, semesters.length ? `Semester${semesters.length === 1 ? "" : "s"} ${semesters.join(", ")}` : ""].filter(Boolean).join(" · ");
  const unitTitles = units.slice(0, 10).map((unit) => `${unitKind} ${unit.number}: ${unit.title}`).join("; ");
  return baseAnswer("syllabus", `${course.title} · ${course.code} (${context || course.department || "GNDEC"}).${focusNote}${usedGlobalFallback ? " This subject is not listed in your saved branch; it is shown from another department because it is the only verified match." : ""}${mismatch ? ` The requested/active semester is ${selectedSemester}, but the verified outline is listed for Semester ${semesters.join(", ")}; it was not relabelled.` : ""} The indexed official outline lists ${units.length} ${unitKind.toLowerCase()}${units.length === 1 ? "" : "s"}: ${unitTitles}. Extracted from the verified GNDEC syllabus text${course.sourcePdfPage ? ` (PDF page ${course.sourcePdfPage})` : ""}; open the source PDF to verify full wording.`,
    { facts: [...facts, ...unitFacts], sources: [sylSourceForCourse(course)], actions: [{ label: "Open official PDF", href: pdfUrl || course.sourceUrl || "", external: true }, { label: "Open in syllabus", href: `#/syllabus?code=${encodeURIComponent(course.code)}` }],
      followups: [`${course.title} unit 1`, `papers for ${course.code}`],
      _hints: { code: course.code, syllabusCourseCode: course.code, syllabusCourseId: course.id, department: course.department, program: course.program, firstYearSemester: selectedSemester || semesters[0] || "", subject: course.title } });
}

function sylProgrammeSemesterLimit(program = "", sources = []) {
  const explicit = Math.max(0, ...(Array.isArray(sources) ? sources : []).map((source) => Number(source.maxSemester) || 0));
  if (explicit) return explicit;
  if (/^B\.Arch\./i.test(program)) return 10;
  if (/^B\.Tech\./i.test(program)) return 8;
  if (/^(?:BCA|BBA)$/i.test(program) || /^B\.Com/i.test(program)) return 6;
  if (/^(?:MCA|MBA)$/i.test(program)) return 4;
  return 0;
}

function sylSemesterRangeText(values = []) {
  const numbers = [...new Set(values.map(Number).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b);
  if (!numbers.length) return "";
  if (numbers.length === 1) return `Semester ${numbers[0]}`;
  const contiguous = numbers.every((value, index) => index === 0 || value === numbers[index - 1] + 1);
  if (contiguous && numbers.length > 2) return `Semesters ${numbers[0]}-${numbers.at(-1)}`;
  return `Semesters ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

function sylIndexedChoiceAnswer(matches = [], intro = "More than one subject matches that name.") {
  const rows = matches.slice(0, 8);
  const facts = rows.map(({ course }) => ({ label: `${course.title} · ${course.code}`, value: `${course.program || course.department} · Semester ${(course.semesters || []).join("/")}` }));
  return baseAnswer("syllabus", `${intro} Choose the exact course so Compass opens the right official outline: ${rows.map(({ course }) => `${course.code} ${course.title} (${course.program || course.department}, Semester ${(course.semesters || []).join("/")})`).join("; ")}.`,
    { facts, sources: dedupeSources(rows.slice(0, 3).map(({ course }) => sylSourceForCourse(course))),
      actions: rows.slice(0, 3).filter(({ course }) => course.sourceUrl).map(({ course }) => ({ label: `${course.code} PDF`, href: sylPdfPageUrl(course.sourceUrl, course.sourcePdfPage) || course.sourceUrl, external: true })),
      followups: rows.map(({ course }) => sylCourseSuggestion(course)),
      _hints: { indexedSyllabusOptions: rows.map(({ course }) => course.id), department: rows[0]?.course.department || "", program: rows[0]?.course.program || "", firstYearSemester: rows[0]?.course.semesters?.[0] || "" } });
}

function sylIndexedSyllabusAnswer(question = "", { department = "", program = "", semester = "", previousCourseId = "", previousOptions = [], profile = null, allowBareMatch = false, subjectOptionsOnly = false } = {}) {
  const courses = data.syllabus?.courses || [];
  const sourceList = data.syllabus?.sources || [];
  if (!courses.length) return null;
  const inputQuestion = String(question || "");
  const normalizedQuestion = sylNormalizeCompactQuestion(inputQuestion);
  const text = canonicalize(normalizedQuestion);
  const numbered = sylNumberedSelection(normalizedQuestion);
  const queryTokens = numbered ? [] : sylCourseQueryTokens(normalizedQuestion);
  const countIntent = (/\b(?:how many|count|total|number of)\b/.test(text)
    && /\b(?:branches?|departments?|semesters?|subjects?|courses?|units?|chaps?|chapters?)\b/.test(text))
    || (/\b(?:units?|chaps?|chapters?)\b/.test(text) && !queryTokens.length && !numbered
      && !/\b(?:syllabus|syllabi|subjects?|courses?|scheme)\b/.test(text));
  const asksSyllabus = /\b(?:syllabus|syllabi|subjects?|courses?|course outline|curriculum|topics?|units?|chapters?|chaps?|semesters?|credits?|marks?|scheme|assessment|weightage|ltp)\b/.test(text) || countIntent || Boolean(allowBareMatch);
  const queryFocus = /\bcredits?\b/.test(text) ? "credits" : /\b(?:marks?|ca|ese|internal|external|assessment|weightage)\b/.test(text) ? "marks" : "";
  const countKind = /\b(?:units?|chaps?|chapters?)\b/.test(text) ? "units"
    : /\bsemesters?\b/.test(text) && !/\bsubjects?|courses?\b/.test(text) ? "semesters"
      : /\bbranches?|departments?\b/.test(text) && !/\bsubjects?|courses?\b/.test(text) ? "branches" : "subjects";
  const hasFollowupContext = Boolean(previousCourseId || (previousOptions && previousOptions.length));
  if (!asksSyllabus && !hasFollowupContext && !numbered) return null;

  const allBranches = /\b(?:all|every)\s+(?:branches?|departments?)|\b(?:branches?|departments?)\s+(?:all|every)\b/i.test(normalizedQuestion);
  const allSemesters = /\b(?:all|every)\b.{0,50}\bsemesters?\b|\bsemesters?\b.{0,30}\b(?:all|every)\b/i.test(normalizedQuestion);
  const mentionedDepartments = sylAllDepartmentsFromText(normalizedQuestion, [...courses, ...sourceList]);
  const mentionedPrograms = sylAllProgramsFromText(normalizedQuestion, [...courses, ...sourceList]);
  if (!allBranches && (mentionedDepartments.length > 1 || mentionedPrograms.length > 1)) {
    const entries = [];
    const seenLabels = new Set();
    const addEntry = (program, department) => {
      const label = program || department;
      if (!label || seenLabels.has(label)) return;
      seenLabels.add(label);
      const docs = courses.filter((item) => item.program === program || (!program && item.department === department));
      const sources = sourceList.filter((item) => item.program === program || (!program && item.department === department));
      const sems = [...new Set([...docs.flatMap((item) => item.semesters || []), ...sources.flatMap((item) => item.semesters || [])].map(String))].sort((a, b) => Number(a) - Number(b));
      entries.push({ label, department: department || docs[0]?.department || sources[0]?.department || "", sems, docs: docs.length, sources: sources.length });
    };
    for (const program of mentionedPrograms) {
      const doc = [...courses, ...sourceList].find((item) => item.program === program);
      addEntry(program, doc?.department || "");
    }
    for (const department of mentionedDepartments) {
      const programs = [...new Set([...courses, ...sourceList].filter((item) => item.department === department).map((item) => item.program).filter(Boolean))];
      if (programs.some((program) => seenLabels.has(program))) continue;
      if (programs.length === 1) addEntry(programs[0], department);
      else addEntry("", department);
    }
    if (entries.length > 1) {
      const labels = entries.map((entry) => entry.label);
      const semesterHint = sylSemesterFromQuestion(normalizedQuestion) || (/^B\.Tech\./i.test(labels[0]) ? "3" : "1");
      return baseAnswer("syllabus", `That question names more than one branch or programme (${labels.join("; ")}). Compass will not mix or guess between them. Ask for one branch at a time, for example “${labels[0]} semester ${semesterHint} subjects” or “${labels[1]} syllabus”.`,
        { facts: entries.map((entry) => ({ label: entry.label, value: `${entry.department || "Department"} · ${entry.sems.length ? `published Semesters ${entry.sems.join(", ")}` : "official source listed, subject text not indexed"} · ${entry.docs} indexed subject${entry.docs === 1 ? "" : "s"}` })),
          sources: [SRC.syllabus()],
          followups: entries.slice(0, 4).map((entry) => `${entry.label} semester ${semesterHint} subjects`),
          _hints: { departmentOptions: labels, firstYearSemester: semesterHint } });
    }
  }
  const profileProgram = sylProfileProgramme(profile);
  const profileDepartment = profileProgram ? (courses.find((item) => item.program === profileProgram)?.department || sourceList.find((item) => item.program === profileProgram)?.department || "") : "";
  const wantsProfileScope = sylProfileHasDepartment(profile) && (/\b(?:my|this semester|current semester|saved profile)\b/i.test(normalizedQuestion) || !sylDepartmentFromText(normalizedQuestion, [...courses, ...sourceList]));
  const baseDepartment = department || (wantsProfileScope ? profileDepartment : "");
  const baseProgram = program || (wantsProfileScope ? profileProgram : "");
  const scope = sylResolveScope(normalizedQuestion, courses, sourceList, { department: baseDepartment, program: baseProgram, allBranches });
  const selectedDepartment = scope.department;
  const selectedProgram = scope.program;
  const scopeMatchesProfile = Boolean(sylProfileHasDepartment(profile) && profileProgram && selectedProgram && profileProgram === selectedProgram);
  const baseSemester = semester || ((wantsProfileScope || scopeMatchesProfile) ? String(profile.semester || "") : "");
  const explicitSemester = sylSemesterFromQuestion(normalizedQuestion);
  const selectedSemester = explicitSemester || (allSemesters ? "" : String(baseSemester || ""));
  const asksUnitFollowup = /\b(?:unit|units|u|chaps?|chapters?|topics?)\s*(?:-|number|no\.?\s*)?(?:10|[1-9])\b|\b(?:unit|units|chaps?|chapters?|topics?)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(text);
  const wantsList = !countIntent && /\b(?:subjects?|courses?|papers?)\b/.test(text) && !/\b(?:syllabus|syllabi|units?|chapters?)\b/.test(text);
  const normalizedQuestionText = text;
  const scored = courses
    .map((course) => ({ course, score: sylCourseMatchScore(course, queryTokens, normalizedQuestionText) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || String(a.course.title || "").localeCompare(String(b.course.title || ""), undefined, { numeric: true }));
  const inScope = (course) => (!selectedDepartment || course.department === selectedDepartment) && (!selectedProgram || course.program === selectedProgram);
  const byExplicitSemester = (list) => (explicitSemester ? list.filter(({ course }) => (course.semesters || []).map(String).includes(explicitSemester)) : list);
  let candidates = byExplicitSemester(scored.filter(({ course }) => inScope(course)));
  let usedGlobalFallback = false;
  if (!candidates.length && queryTokens.length && !explicitSemester) {
    const globalCandidates = byExplicitSemester(scored);
    if (globalCandidates.length) { candidates = globalCandidates; usedGlobalFallback = true; }
  }

  let course = null;
  if (!wantsList && !numbered && candidates.length) {
    const inProfileSemester = baseSemester ? candidates.filter(({ course: item }) => (item.semesters || []).map(String).includes(String(baseSemester))) : [];
    if (inProfileSemester.length === 1) course = inProfileSemester[0].course;
    else if (candidates.length === 1) course = candidates[0].course;
    else if (candidates[0].score >= 92 && candidates[1].score < candidates[0].score) course = candidates[0].course;
    else return sylIndexedChoiceAnswer(candidates, usedGlobalFallback ? "That subject name matches more than one programme." : "More than one subject matches that name.");
  }

  if (!course && numbered) {
    const requestedSemester = explicitSemester || (allSemesters ? "" : String(baseSemester || ""));
    const previousId = Array.isArray(previousOptions) ? previousOptions[numbered - 1] : "";
    const previousCourse = courses.find((item) => item.id === previousId) || null;
    if (previousCourse && inScope(previousCourse) && (!explicitSemester || (previousCourse.semesters || []).map(String).includes(explicitSemester))) course = previousCourse;
    if (!course && !scope.ambiguousProgram && !allBranches && (selectedProgram || selectedDepartment)) {
      const scopedCourses = courses.filter((item) => inScope(item) && (!requestedSemester || (item.semesters || []).map(String).includes(requestedSemester)));
      course = scopedCourses[numbered - 1] || null;
    }
  }
  if (!course && !countIntent && previousCourseId && /\b(?:unit|units|u|chaps?|chapters?|topics?)\b/.test(text)) {
    course = courses.find((item) => item.id === previousCourseId) || null;
  }
  if (!course && asksUnitFollowup && !countIntent) {
    const options = Array.isArray(previousOptions) ? previousOptions : [];
    const selectable = options.map((id) => courses.find((item) => item.id === id)).filter(Boolean);
    return baseAnswer("syllabus", `Which subject should Compass use for that unit? Choose a subject from the previous list first, then ask for its unit number.${selectable.length ? ` Available from the last list: ${selectable.slice(0, 12).map((item, index) => `${index + 1}. ${item.title} (${item.code})`).join("; ")}.` : ""}`,
      { facts: selectable.slice(0, 12).map((item, index) => ({ label: `Subject ${index + 1}`, value: `${item.title} · ${item.code}` })),
        sources: dedupeSources(selectable.slice(0, 2).map((item) => sylSourceForCourse(item))), followups: selectable.slice(0, 6).map((_, index) => `subject ${index + 1}`),
        _hints: { indexedSyllabusOptions: selectable.map((item) => item.id), department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester } });
  }

  if (course) {
    if (subjectOptionsOnly && !countIntent) return sylSubjectOptionsAnswer(course, { profile });
    const courseUnits = sylUnitsFor(course);
    const unitKind = sylUnitKind(course);
    if (countIntent) {
      if (countKind === "subjects" || countKind === "courses") {
        return baseAnswer("syllabus", `${course.title} · ${course.code} is one indexed subject in the current official syllabus catalogue. Ask for its units or chapters for a topic count.`,
          { facts: [{ label: "Subject", value: `${course.title} · ${course.code}` }, { label: "Indexed subject count", value: "1" }], sources: [sylSourceForCourse(course)], actions: [{ label: "Open official PDF", href: sylPdfPageUrl(course.sourceUrl, course.sourcePdfPage) || course.sourceUrl || "", external: true }],
            _hints: { syllabusCourseId: course.id, syllabusCourseCode: course.code, code: course.code, subject: course.title, department: course.department, program: course.program } });
      }
      const unitCount = courseUnits.length;
      const statement = unitCount ? `The indexed official outline contains ${unitCount} ${unitKind.toLowerCase()}${unitCount === 1 ? "" : "s"}.` : "No unit count is available in the indexed text for this subject.";
      return baseAnswer("syllabus", `${course.title} · ${course.code}: ${statement} Counted only from verified GNDEC syllabus text.`,
        { facts: [{ label: "Subject", value: `${course.title} · ${course.code}` }, { label: `Indexed ${unitKind.toLowerCase()} count`, value: String(unitCount) }], sources: [sylSourceForCourse(course)], actions: [...(course.sourceUrl ? [{ label: "Open official PDF", href: sylPdfPageUrl(course.sourceUrl, course.sourcePdfPage) || course.sourceUrl, external: true }] : [])],
          _hints: { syllabusCourseId: course.id, syllabusCourseCode: course.code, code: course.code, subject: course.title, department: course.department, program: course.program } });
    }
    const unitMatch = text.match(/\b(?:unit|u|chaps?|chapters?|topics?)\s*(?:-|number|no\.?\s*)?(10|[1-9])\b/)
      || text.match(/\b(?:unit|chaps?|chapters?|topics?)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/);
    const unitNumber = unitMatch ? Number(unitMatch[1]) || ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 })[unitMatch[1]] : 0;
    return sylIndexedCourseAnswer(course, { selectedSemester, usedGlobalFallback, focusUnit: unitNumber, kind: unitKind, queryFocus });
  }

  if (scope.conflict) {
    const facts = scope.programs.map((name) => ({ label: name, value: `${selectedDepartment} department` }));
    return baseAnswer("syllabus", `The branch and programme in that question do not match: ${selectedDepartment} publishes ${scope.programs.join(", ")}. Choose the exact programme so Compass does not mix two departments.`,
      { facts, sources: [SRC.syllabus()], followups: scope.programs.map((name) => `${name} semester ${selectedSemester || "3"} syllabus`), _hints: { department: selectedDepartment, firstYearSemester: selectedSemester, departmentOptions: scope.programs } });
  }
  if (scope.ambiguousProgram && !course) {
    return baseAnswer("syllabus", `Which programme should Compass use for ${selectedDepartment}? This department publishes more than one programme (${scope.programs.join(", ")}), so Compass will not guess.`,
      { facts: scope.programs.map((name) => ({ label: name, value: `${selectedDepartment} department` })), sources: [SRC.syllabus()],
        followups: scope.programs.map((name) => `${name} semester ${selectedSemester || "3"} syllabus`), _hints: { department: selectedDepartment, firstYearSemester: selectedSemester } });
  }

  const branchNames = [...new Set([...courses, ...sourceList].map((item) => item.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const needsBranch = asksSyllabus && !countIntent && countKind !== "branches" && !numbered && !asksUnitFollowup && !selectedDepartment && !allBranches && !queryTokens.length;
  const needsSemester = asksSyllabus && !countIntent && !numbered && !asksUnitFollowup && selectedDepartment && !selectedSemester && !allSemesters && !queryTokens.length;
  if (needsBranch || needsSemester) {
    const prompt = needsBranch
      ? "Which branch or programme should Compass use? You can also save your branch in Settings so this is answered from your active profile."
      : `Which semester should Compass use for ${selectedDepartment}? A semester was not found in the question or saved profile.`;
    const availableSemesters = syldSemesterOptionsFor(courses, selectedDepartment, selectedProgram);
    const suggestions = needsBranch
      ? branchNames.slice(0, 12).map((name) => `${name} syllabus`)
      : availableSemesters.slice(0, 8).map((value) => `${selectedDepartment} semester ${value} syllabus`);
    return baseAnswer("syllabus", `${prompt} ${needsBranch ? `Verified syllabus departments: ${branchNames.join(", ")}.` : availableSemesters.length ? `Published semesters in the current index: ${availableSemesters.join(", ")}.` : "No semesters are indexed for this branch yet; open the official source PDF for the full list."}`,
      { facts: needsBranch ? branchNames.map((name) => ({ label: name, value: "Official syllabus source available" })) : availableSemesters.map((value) => ({ label: `Semester ${value}`, value: `${selectedDepartment}${selectedProgram ? ` · ${selectedProgram}` : ""}` })),
        sources: [SRC.syllabus()], followups: suggestions,
        _hints: { department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester } });
  }

  if (countIntent && countKind === "branches") {
    const programs = new Set([...courses, ...sourceList].map((item) => item.program || item.department).filter(Boolean));
    const departments = new Set([...courses, ...sourceList].map((item) => item.department).filter(Boolean));
    return baseAnswer("syllabus", `Compass has current official syllabus sources for ${programs.size} programme${programs.size === 1 ? "" : "s"} across ${departments.size} department${departments.size === 1 ? "" : "s"}. Superseded schemes are excluded; a branch is counted only when it has a current source in the bundled official catalogue.`,
      { facts: [{ label: "Indexed programmes", value: String(programs.size) }, { label: "Indexed departments", value: String(departments.size) }, { label: "Indexed courses", value: String(courses.length) }],
        sources: [SRC.syllabus()], actions: [{ label: "Open syllabus view", href: "#/syllabus" }], _hints: { syllabusBranchCount: programs.size, syllabusDepartmentCount: departments.size } });
  }
  if (countIntent && countKind === "semesters") {
    const scopedSources = sourceList.filter((item) => (!selectedDepartment || item.department === selectedDepartment) && (!selectedProgram || !item.program || item.program === selectedProgram));
    const semesterValues = new Set([
      ...courses.filter((item) => (!selectedDepartment || item.department === selectedDepartment) && (!selectedProgram || item.program === selectedProgram)).flatMap((item) => item.semesters || []),
      ...scopedSources.flatMap((item) => item.semesters || [])
    ].map(String));
    const semesters = [...semesterValues].filter((value) => /^(?:10|[1-9])$/.test(value)).sort((a, b) => Number(a) - Number(b));
    const label = selectedProgram || selectedDepartment || "GNDEC programmes";
    const programmeLimit = sylProgrammeSemesterLimit(selectedProgram, scopedSources);
    const maxSemester = Math.max(programmeLimit, semesters.length ? Number(semesters.at(-1)) : 0);
    const missing = maxSemester ? Array.from({ length: maxSemester }, (_, index) => String(index + 1)).filter((value) => !semesterValues.has(value)) : [];
    const firstYearShared = /^B\.Tech\./i.test(selectedProgram) && ["1", "2"].some((value) => !semesterValues.has(value));
    const unpublished = missing.filter((value) => !(firstYearShared && ["1", "2"].includes(value)));
    const details = [];
    if (firstYearShared) details.push("Semesters 1 and 2 use the shared Applied Sciences first-year scheme.");
    if (unpublished.length) details.push(`${sylSemesterRangeText(unpublished.map(Number))} ${unpublished.length === 1 ? "is" : "are"} not published in detail in the current official catalogue.`);
    const coverage = maxSemester && semesters.length === maxSemester ? `all ${maxSemester} semesters` : `${semesters.length} of its ${maxSemester || semesters.length} semesters`;
    const intro = maxSemester
      ? `${label} is a ${maxSemester}-semester programme. Compass has current official syllabus sources for ${coverage}${semesters.length ? `: ${semesters.map((value) => `Semester ${value}`).join(", ")}` : ""}.`
      : `${label} has current official syllabus sources for ${semesters.length} semester${semesters.length === 1 ? "" : "s"}${semesters.length ? `: ${semesters.map((value) => `Semester ${value}`).join(", ")}` : ""}.`;
    return baseAnswer("syllabus", `${intro}${details.length ? ` ${details.join(" ")}` : ""} This reports current GNDEC source coverage only; superseded schemes are not used to fill gaps. Open the syllabus page to browse any published semester.`,
      { facts: [{ label: "Programme", value: label }, { label: "Published semesters", value: semesters.map((value) => `Semester ${value}`).join(", ") || "None indexed" }, { label: "Published semester count", value: String(semesters.length) }, { label: "Programme semester limit", value: maxSemester ? String(maxSemester) : "Not stated" }, ...(missing.length ? [{ label: "Semesters not indexed in detail", value: missing.map((value) => `Semester ${value}`).join(", ") }] : [])],
        sources: [SRC.syllabus()], actions: [{ label: "Open syllabus view", href: "#/syllabus" }],
        _hints: { department: selectedDepartment, program: selectedProgram, syllabusSemesterCount: semesters.length, syllabusSemesters: semesters, syllabusProgrammeSemesterCount: maxSemester, syllabusMissingSemesters: missing } });
  }

  const semesterFilter = selectedSemester && !allSemesters ? String(selectedSemester) : "";
  const base = courses.filter((item) => (!selectedDepartment || item.department === selectedDepartment)
    && (!selectedProgram || item.program === selectedProgram)
    && (!semesterFilter || (item.semesters || []).map(String).includes(semesterFilter)));
  const titleMatches = queryTokens.length ? base.filter((item) => sylCourseMatchScore(item, queryTokens, normalizedQuestionText) > 0) : base;
  const filtered = queryTokens.length ? (titleMatches.length ? titleMatches : sylSearchableCourseMatches(base, queryTokens)) : base;
  const sourceMatches = sourceList.filter((source) => (!selectedDepartment || source.department === selectedDepartment)
    && (!selectedProgram || !source.program || source.program === selectedProgram)
    && (!selectedSemester || allSemesters || (source.semesters || []).map(String).includes(selectedSemester)));
  const unindexedSources = sourceMatches.filter((source) => {
    const semestersToCheck = selectedSemester ? [selectedSemester] : (source.semesters || []).map(String);
    if (!semestersToCheck.length) return !Number(source.courseCount);
    return semestersToCheck.some((sem) => !courses.some((candidate) => candidate.department === source.department && candidate.program === source.program
      && (candidate.semesters || []).map(String).includes(String(sem))));
  });
  const visible = filtered.slice(0, 40);
  if (countIntent && visible.length) {
    const counted = [...new Map(filtered.map((item) => [item.id || `${item.program}|${item.code || canonicalize(item.title)}|${item.semesters?.join(",")}`, item])).values()];
    const subjectCount = counted.length;
    const unitCount = filtered.reduce((sum, item) => sum + sylUnitsFor(item).length, 0);
    const count = countKind === "units" ? unitCount : subjectCount;
    const label = countKind === "units" ? "indexed units/chapters" : "indexed subjects/courses";
    const typeCounts = { total: subjectCount, theory: 0, practical: 0, mixed: 0, unspecified: 0 };
    for (const item of counted) {
      const type = sylClean(item.theoryPractical).toLowerCase().replace(/\s+/g, " ");
      if (/^theory\s*(?:\+|and)\s*practical$/.test(type)) typeCounts.mixed += 1;
      else if (type === "theory") typeCounts.theory += 1;
      else if (type === "practical") typeCounts.practical += 1;
      else typeCounts.unspecified += 1;
    }
    const typeSummary = [typeCounts.theory ? `${typeCounts.theory} theory` : "", typeCounts.practical ? `${typeCounts.practical} practical` : "", typeCounts.mixed ? `${typeCounts.mixed} theory + practical` : "", typeCounts.unspecified ? `${typeCounts.unspecified} type not stated` : ""].filter(Boolean).join(" + ");
    const caveat = unindexedSources.length ? ` ${unindexedSources.length} matching official PDF${unindexedSources.length === 1 ? " is" : "s are"} listed, but its subject text is not parsed; the count covers indexed records only.` : "";
    const scopeLabel = [selectedProgram || selectedDepartment || (allBranches ? "all branches" : "all indexed branches"), selectedSemester ? `Semester ${selectedSemester}` : allSemesters ? "all semesters" : ""].filter(Boolean).join(" · ");
    return baseAnswer("syllabus", `${scopeLabel}: Compass can verify ${count} ${label} in the current official text index.${countKind === "units" ? ` This is across ${subjectCount} indexed subjects.` : typeSummary ? ` Course types: ${typeSummary}.` : ""}${caveat} This count includes only subjects/units whose text could be extracted and checked; an unparsed PDF is not treated as an empty curriculum.`,
      { facts: [{ label: "Scope", value: scopeLabel || "All indexed branches" }, { label: countKind === "units" ? "Indexed units" : "Indexed subjects", value: String(count) }, { label: "Indexed subjects counted", value: String(subjectCount) }, ...(countKind === "units" ? [] : [{ label: "Course types", value: typeSummary || "Not stated" }]), ...(unindexedSources.length ? [{ label: "Unparsed official PDFs", value: String(unindexedSources.length) }] : [])],
        sources: dedupeSources([...sourceMatches.slice(0, 3).map((source) => src(source.sourceTitle || `${source.program || source.department} official syllabus`, source.sourceUrl)), SRC.syllabus()]),
        actions: [{ label: "Open syllabus view", href: "#/syllabus" }],
        _hints: { department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester, syllabusSubjectCount: subjectCount, syllabusUnitCount: unitCount, syllabusCountScope: countKind, syllabusCourseTypeCounts: typeCounts } });
  }
  if (!visible.length) {
    const otherSemesterMatches = explicitSemester && queryTokens.length
      ? scored.filter(({ course: item }) => inScope(item) && !(item.semesters || []).map(String).includes(String(explicitSemester))).slice(0, 4)
      : [];
    const otherNote = otherSemesterMatches.length
      ? ` The matching verified course${otherSemesterMatches.length === 1 ? " is" : "s are"} listed for another semester: ${otherSemesterMatches.map(({ course: item }) => `${item.title} (${item.code}, Semester ${(item.semesters || []).join("/")})`).join("; ")}. Compass has not relabelled the semester.`
      : "";
    const sharedFirstYear = /^B\.Tech\./i.test(selectedProgram) && ["1", "2"].includes(String(selectedSemester))
      && !base.length && !queryTokens.length;
    const sharedOverview = sharedFirstYear ? sylFirstYearOverview(inputQuestion, profile, { semesterOverride: selectedSemester }) : null;
    if (sharedOverview) {
      return baseAnswer("syllabus", `${selectedProgram} does not publish a separate Semester ${selectedSemester} departmental outline in the current GNDEC catalogue; the first two B.Tech semesters follow the shared GNDEC first-year scheme. ${sharedOverview.text}`,
        { facts: [{ label: "Programme", value: selectedProgram }, { label: "Semester", value: selectedSemester }, ...(sharedOverview.facts || [])],
          sources: dedupeSources([...(sharedOverview.sources || []), SRC.syllabus()]),
          actions: [...(sharedOverview.actions || []), { label: "Open syllabus view", href: "#/syllabus?tab=first" }],
          followups: sharedOverview.followups,
          _hints: { ...(sharedOverview._hints || {}), department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester } });
    }
    const scopeText = [selectedProgram || selectedDepartment || (allBranches ? "all branches" : ""), selectedSemester ? `Semester ${selectedSemester}` : allSemesters ? "all semesters" : ""].filter(Boolean).join(" · ");
    const hasScopeFilter = Boolean(selectedDepartment || selectedProgram || selectedSemester || allBranches);
    const sourceRows = unindexedSources.slice(0, 6);
    const sourceText = sourceRows.map((source) => `${source.sourceTitle || `${source.program || source.department} official syllabus`} (${source.sourceUrl})`).join("; ");
    const relevantSources = hasScopeFilter || !queryTokens.length ? sourceMatches : [];
    const indexedScopeCount = base.length;
    const explanation = sourceRows.length
      ? "An official document exists for this branch/semester, but its subject/unit text is not indexed. Open the source PDF below; Compass will not invent its contents."
      : otherSemesterMatches.length
        ? `No matching subject was found for Semester ${selectedSemester || explicitSemester}; see the verified other-semester listing above.`
        : indexedScopeCount
          ? `That official source is indexed for ${indexedScopeCount} subject${indexedScopeCount === 1 ? "" : "s"} in this scope, but none matched the request. Check the spelling or ask for the whole list (for example, “${selectedProgram || selectedDepartment} semester ${selectedSemester || "3"} subjects”).`
          : relevantSources.length
            ? "No matching subject phrase was found in the current text index. The latest official PDF is linked below so you can check its exact wording."
            : queryTokens.length && !hasScopeFilter
              ? "No verified official syllabus record in the bundled catalogue matches that code or topic phrase, so Compass will not invent a course or outline. Browse the Syllabus view for all indexed branches and official source PDFs."
              : "Compass can only list subjects and topics found in a verified document. No matching source is present in the current GNDEC catalogue, so choose another branch or semester.";
    const otherFacts = otherSemesterMatches.map(({ course: item }) => ({ label: `${item.title} · ${item.code}`, value: `${item.program || item.department} · Semester ${(item.semesters || []).join(", ")} · matches another semester, not Semester ${explicitSemester}` }));
    const otherSources = dedupeSources(otherSemesterMatches.slice(0, 3).map(({ course: item }) => sylSourceForCourse(item)));
    const sourceFacts = sourceRows.slice(0, 5).map((source) => ({ label: source.sourceTitle || `${source.program || source.department} official syllabus`, value: `${source.semesters?.length ? `Semester ${source.semesters.join(", ")} · ` : ""}Subject/unit text not indexed; official PDF linked` }));
    const followups = otherSemesterMatches.length
      ? [...otherSemesterMatches.slice(0, 3).map(({ course: item }) => `${item.title} semester ${(item.semesters || [])[0]} syllabus`), "Syllabus of BSC101"]
      : sourceRows.length ? ["BCA semester 1 subjects", "CSE semester 3 subjects", "Syllabus of BSC101"] : ["CSE semester 3 subjects", "BCA semester 1 subjects", "Syllabus of BSC101"];
    return baseAnswer("syllabus", `${queryTokens.length ? `No subject or topic matched “${sylClean(inputQuestion)}”` : "No indexed subject outline was found"}${scopeText ? ` in ${scopeText}` : ""}. ${explanation}${otherNote}${sourceText ? ` Official source: ${sourceText}.` : ""}`,
      { facts: [...otherFacts, ...sourceFacts].slice(0, 6),
        sources: dedupeSources([...otherSources, ...sourceRows.slice(0, 3).map((source) => src(source.sourceTitle || `${source.program || source.department} official syllabus`, source.sourceUrl)), SRC.syllabus()]),
        actions: [...sourceRows.slice(0, 3).filter((source) => source.sourceUrl).map((source) => ({ label: `Open ${source.program || source.department} PDF`, href: source.sourceUrl, external: true })), ...otherSemesterMatches.slice(0, 2).map(({ course: item }) => ({ label: `${item.code} official PDF`, href: sylPdfPageUrl(item.sourceUrl, item.sourcePdfPage) || item.sourceUrl || "#/syllabus", external: true })), { label: "Open syllabus view", href: "#/syllabus" }],
        followups,
        _hints: { department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester, notIndexed: sourceRows.length > 0, ...(otherSemesterMatches[0]?.course ? { indexedSyllabusOptions: otherSemesterMatches.map(({ course: item }) => item.id) } : {}) } });
  }
  const exactScope = Boolean(selectedDepartment && selectedSemester);
  const shownCourses = visible.slice(0, 24);
  const listText = shownCourses.map((item, index) => `${index + 1}. ${item.title} (${item.code}) — ${item.program || item.department}, Semester ${(item.semesters || []).join("/") || "not printed"}: ${sylUnitsFor(item).length ? `${sylUnitsFor(item).length} indexed ${sylUnitKind(item).toLowerCase()}${sylUnitsFor(item).length === 1 ? "" : "s"}` : "unit text not indexed, official PDF linked"}`).join("; ");
  const unindexedNote = `${unindexedSources.length ? ` Partly parsed official source: ${unindexedSources.length} matching PDF${unindexedSources.length === 1 ? " is" : "s are"} not fully indexed; Compass will not fill the gaps with an older scheme.` : ""}${queryFocus ? " Credit and internal/ESE mark tables are not extracted from the indexed PDF text; open a course PDF to verify the official scheme table." : ""}`;
  const facts = shownCourses.slice(0, 16).map((item) => ({ label: `${item.code} · ${item.title}`, value: `${item.program || item.department} · Semester ${(item.semesters || []).join(", ") || "not printed"} · ${sylUnitsFor(item).length ? `${sylUnitsFor(item).length} indexed units` : "unit text not indexed"}${item.sourcePdfPage ? ` · PDF page ${item.sourcePdfPage}` : ""}` }));
  return baseAnswer("syllabus", `Indexed syllabus subjects${selectedProgram ? ` · ${selectedProgram}` : selectedDepartment ? ` · ${selectedDepartment}` : ""}${selectedSemester ? ` · Semester ${selectedSemester}` : ""}${exactScope ? " (matched your selected branch and semester)" : ""}: ${visible.length < filtered.length ? `showing ${shownCourses.length} of ${filtered.length}` : `${shownCourses.length} listed`}. ${listText}.${unindexedNote} Reply with a subject number to open its full indexed outline, then ask for a unit number. Course titles and units are extracted from published GNDEC documents; unparseable PDF pages are never filled in.`,
    { facts, sources: dedupeSources([...shownCourses.slice(0, 3).map((item) => sylSourceForCourse(item)), SRC.syllabus()]),
      actions: [...shownCourses.slice(0, 2).filter((item) => item.sourceUrl).map((item) => ({ label: `${item.code} official PDF`, href: sylPdfPageUrl(item.sourceUrl, item.sourcePdfPage) || item.sourceUrl, external: true })), { label: "Open syllabus view", href: "#/syllabus" }],
      followups: shownCourses.slice(0, 6).map((_, index) => `subject ${index + 1}`),
      _hints: { indexedSyllabusOptions: visible.map((item) => item.id), department: selectedDepartment, program: selectedProgram, firstYearSemester: selectedSemester } });
}

function syldSemesterOptionsFor(courses = [], department = "", program = "") {
  return [...new Set(courses.filter((item) => (!department || item.department === department) && (!program || item.program === program)).flatMap((item) => (item.semesters || []).map(String)))].sort((a, b) => Number(a) - Number(b));
}

function sylSemesterMismatchFirstYear(course, requestedSemester, q) {
  if (!course || !requestedSemester) return null;
  const published = sylCourseSemesters(course);
  if (!published.length || published.includes(String(requestedSemester))) return null;
  const related = sylSchemeCourseList(data.firstYear).filter((candidate) => candidate.code !== course.code && sylCourseSemesters(candidate).includes(String(requestedSemester))
    && sylCourseScore(candidate, canonicalize(course.title), canonicalize(course.title).split(" ")) >= 0.82);
  return baseAnswer("syllabus", `${sylFirstYearCourseTitle(course)} (${course.code}) is not listed for Semester ${requestedSemester} in the verified first-year scheme. The official source lists it for Semester ${published.join(" and ")}. Compass has not substituted that entry for your Semester ${requestedSemester} request.${related.length ? ` A separate related course, ${related[0].title} (${related[0].code}), is listed for Semester ${requestedSemester}.` : ""}`,
    { facts: [{ label: "Course", value: `${course.code} · ${sylFirstYearCourseTitle(course)}` }, { label: "Published semester(s)", value: published.join(" & ") }, { label: "Requested semester", value: String(requestedSemester) }],
      sources: [SRC.scheme()], followups: [`${sylFirstYearCourseTitle(course)} semester ${published[0]} syllabus`, ...related.slice(0, 2).map((candidate) => `${candidate.title} semester ${requestedSemester} syllabus`)],
      _hints: { syllabusCourseCode: course.code, requestedSemester, publishedSemesters: published } });
}

function sylBareSemesterOptions(raw) {
  const text = String(raw || "").toLowerCase().replace(/[?!.,]+$/g, "").replace(/\s+/g, " ").trim();
  const match = /^(?:sem(?:ester)?\s*[- ]?(1|2|one|two|first|second)|(1|2|one|two|first|second)(?:st|nd)?\s*sem(?:ester)?|(first|second)\s+semester)$/.exec(text);
  if (!match) return null;
  const token = match[1] || match[2] || match[3];
  const semester = { one: "1", first: "1", two: "2", second: "2" }[token] || token;
  const followups = semester === "2" ? ["Semester 2 subjects", "Mathematics-II semester 2 syllabus", "PPS semester 2 syllabus"] : ["Semester 1 subjects", "Mathematics-I semester 1 syllabus", "PPS semester 1 syllabus"];
  return baseAnswer("syllabus", `Semester ${semester}. What do you want to see: the first-year subject list, or a particular course's syllabus? Ask “Semester ${semester} subjects” for the verified list.`,
    { facts: [{ label: "Semester", value: semester }], sources: [SRC.scheme()], actions: [{ label: "Open syllabus view", href: "#/syllabus" }], followups, _hints: { firstYearSemester: semester } });
}

function sylIsExamLogistics(q) {
  return /\b(?:exam\s*(?:centre|center)|centre\s*allocation|center\s*allocation|date\s*sheet|date\s*sheets|datesheet|datesheets|exam\s*notice|mse\s*[- ]?(?:ii|2)\s*(?:exam|notice|date)|when\s+is\s+(?:my|the)\s+(?:next\s+)?exam|exam\s+(?:date|dates|schedule|timing|today|tomorrow)|next\s+exam|exam\s+centre|exam\s+center)\b/.test(String(q || ""));
}

function sylSmartAnswer(raw, q, profile, context) {
  if (!raw || !q) return null;
  if (sylIsExamLogistics(q)) return null;
  // Schedule/date/centre questions about MSE/ESE belong to the exam handler, even when a
  // first-year course word like "workshop" also appears (e.g. "Workshop MSE schedule for ECA").
  if (/\b(?:mse|ese)\b/i.test(q)
    && /\b(?:schedule|dates?|notice|sittings?|centre|center|sections?|rows?|timings?|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(q)
    && !/\b(?:syllabus|syllabi|credits?|marks?|units?|scheme|curriculum|assessment|weightage)\b/i.test(q)) return null;
  // Pure timetable/attendance/profile questions that merely mention a generic word (group, marks, class)
  // must stay with their own deterministic handlers.
  if (hasAny(q, ["timetable", "time table", "class", "classes", "lecture", "lectures", "attendance", "free period", "profile"])
    && !hasAny(q, ["syllabus", "syllabi", "credit", "credits", "subject", "subjects", "course", "courses", "unit", "units", "scheme", "curriculum", "chapter", "topic", "topics"])) return null;

  // Numbered choice after a previous first-year or indexed subject list.
  const selection = sylNumberedSelection(raw);
  const ctx = context || {};
  if (selection) {
    if (Array.isArray(ctx.firstYearCourseOptions) && ctx.firstYearCourseOptions.length) {
      const code = ctx.firstYearCourseOptions[selection - 1];
      const course = code ? courseByCode(code) : null;
      if (course) return sylFirstYearSchemeAnswer(course, { semester: ctx.firstYearSemester || "", group: ctx.firstYearGroup || "" });
    }
    if (Array.isArray(ctx.indexedSyllabusOptions) && ctx.indexedSyllabusOptions.length) {
      const courses = data.syllabus?.courses || [];
      const id = ctx.indexedSyllabusOptions[selection - 1];
      const course = id ? courses.find((item) => item.id === id) : null;
      if (course) return sylIndexedCourseAnswer(course, { selectedSemester: ctx.firstYearSemester || "", focusUnit: sylUnitNumberText(raw), kind: sylUnitKind(course) });
    }
  }

  // Unit/chapter follow-up after a course answer.
  const contextCode = ctx.syllabusCourseCode || ctx.firstYearCourseCode || ctx.code || "";
  if (contextCode && /\b(?:unit|units|chap|chaps|chapter|chapters|topic|topics|experiment|experiments)\b/i.test(q) && !/\b(?:syllabus|syllabi|subject|subjects|course|courses|credits?|marks?|scheme)\b/i.test(q) && !sylNumberedSelection(raw)) {
    const fyCourse = courseByCode(contextCode);
    if (fyCourse && sylSchemeCourseList(data.firstYear).some((c) => c.code === fyCourse.code)) {
      const focus = sylUnitNumberText(raw);
      if (focus) return sylFirstYearSchemeAnswer(fyCourse, { semester: ctx.firstYearSemester || "", group: ctx.firstYearGroup || "", focusUnit: focus });
    }
    const courses = data.syllabus?.courses || [];
    const indexed = courses.find((item) => item.code === contextCode || item.id === ctx.syllabusCourseId);
    if (indexed) {
      const focus = sylUnitNumberText(raw);
      if (focus) return sylIndexedCourseAnswer(indexed, { selectedSemester: ctx.firstYearSemester || "", focusUnit: focus, kind: sylUnitKind(indexed) });
    }
  }

  const bareSem = !ctx.indexedSyllabusOptions && !ctx.firstYearCourseOptions ? sylBareSemesterOptions(raw) : null;
  if (bareSem) return bareSem;

  const firstYearCode = extractCode(raw);
  const fyCourseExplicit = firstYearCode ? courseByCode(firstYearCode) : null;
  // A question naming a non-B.Tech programme/department (BCA, BBA, MCA, B.Arch., etc.) or a specific
  // B.Tech branch must not be answered from the generic first-year overview unless it explicitly
  // mentions first-year/Applied Sciences or a first-year course.
  const allSyllabusDocs = [...(data.syllabus?.courses || []), ...(data.syllabus?.sources || [])];
  const explicitSyllabusProgram = sylProgramFromText(raw, allSyllabusDocs);
  const explicitSyllabusDepartment = sylDepartmentFromText(raw, allSyllabusDocs);
  const nonBtechExplicit = Boolean((explicitSyllabusProgram && !/^B\.Tech\./i.test(explicitSyllabusProgram))
    || (!explicitSyllabusProgram && explicitSyllabusDepartment && explicitSyllabusDepartment !== "Applied Sciences"));
  const explicitBtechBranch = Boolean(explicitSyllabusProgram && /^B\.Tech\./i.test(explicitSyllabusProgram) && !/Applied Sciences/i.test(explicitSyllabusProgram));
  const explicitFirstYearWords = /\b(?:first[- ]?year|1st year|fresher|applied sciences)\b/i.test(raw);
  const firstYearMention = explicitFirstYearWords || (!explicitBtechBranch && (/\bsem(?:ester)?\s*[- ]?[12]\b/i.test(raw) || /\b(?:first|second)\s+sem(?:ester)?\b/i.test(raw)));
  const asksSyllabusCue = hasAny(q, ["syllabus", "syllabi", "scheme", "curriculum", "subject", "subjects", "course", "courses", "credit", "credits", "unit", "units", "chapter", "chapters", "topic", "topics", "marks", "marking", "assessment", "internal", "external", "weightage", "prerequisites", "practical", "theory", "ltp", "groups", "group", "count", "how many", "list", "ese", "mse", "mst", "ca", "semester", "semesters", "sem", "pps", "edg", "beee"]) || Boolean(extractCode(raw));
  if (!asksSyllabusCue) return null;

  // First-year scheme / syllabus collection
  const schemeCues = /\b(?:first[- ]?year|scheme|bsc10[1-4]|esc10[1-5]|hsmc10[12]|lesc104|mpd101)\b/i.test(q) || /\b(?:maths?|mathematics|physics|phy|chemistry|chem|pps|python|edg|engineering drawing|engineering graphics|workshop|manufacturing|professional english|english|economics|mentoring|beee|basic electrical)\b/i.test(q);
  const profileNonBtech = sylProfileIsNonBtech(profile);
  const firstYearProfileAllowed = !profileNonBtech || explicitFirstYearWords || Boolean(fyCourseExplicit);
  const firstYearProfileCue = Boolean(profile && isFirstYear(profile) && !nonBtechExplicit && !explicitBtechBranch
    && (/\b(?:my|this semester|current semester|current sem|our)\b/i.test(q)
      || /\b(?:first[- ]?year|1st year|fresher|sem(?:ester)?\s*[- ]?[12])\b/i.test(q)
      || (hasAny(q, ["subject", "subjects", "credit", "credits", "unit", "units", "marks", "assessment"]) && !explicitSyllabusDepartment)));
  const firstYearContext = !nonBtechExplicit && (Boolean(fyCourseExplicit) || firstYearMention || Boolean(ctx.firstYearCourseCode) || firstYearProfileCue);
  const wantsFirstYearScheme = !nonBtechExplicit && firstYearProfileAllowed && (firstYearContext || schemeCues);
  const firstYearPrevious = ctx.firstYearCourseCode || (ctx.code && courseByCode(ctx.code) ? ctx.code : "");
  const resolveFy = () => {
    // Remove an explicitly named department/programme (e.g. "Electrical Engineering") so its
    // alias tokens do not accidentally match a first-year course like ESC101.
    let fyQuestion = raw;
    if (explicitSyllabusProgram) {
      for (const alias of [explicitSyllabusProgram, ...(SYL_PROGRAM_ALIASES[explicitSyllabusProgram] || [])]) {
        fyQuestion = fyQuestion.replace(new RegExp(`\\b${sylEscaped(alias).replace(/\s+/g, "\\s+")}\\b`, "gi"), " ");
      }
    }
    if (explicitSyllabusDepartment) {
      for (const alias of [explicitSyllabusDepartment, ...(SYL_DEPARTMENT_ALIASES[explicitSyllabusDepartment] || [])]) {
        fyQuestion = fyQuestion.replace(new RegExp(`\\b${sylEscaped(alias).replace(/\s+/g, "\\s+")}\\b`, "gi"), " ");
      }
    }
    return sylResolveFirstYearCourse(fyQuestion.trim() || raw, data.firstYear, { semester: ctx.firstYearSemester || (profile && isFirstYear(profile) ? String(profile.semester || "") : ""), previousCourse: firstYearPrevious });
  };
  const fyCount = wantsFirstYearScheme ? sylFirstYearCountsAnswer(raw, profile) : null;
  if (fyCount) return fyCount;
  if (wantsFirstYearScheme) {
    if (SYL_COUNT_WORDS.test(q) && /\b(?:first[- ]?year|chemistry|physics|sem(?:ester)?\s*[12]|scheme)\b/i.test(q)) {
      const countAns = sylFirstYearCountsAnswer(raw, profile);
      if (countAns) return countAns;
    }
    const resolved = resolveFy();
    const wantsUnitNumber = sylUnitNumberText(raw);
    const asksTopicFacts = SYL_SCHEME_TOPIC.test(q) || asksSyllabusCue;
    const wantsList = /\b(?:subjects?|courses?|scheme|structure|curriculum|list|papers?)\b/i.test(q) && !wantsUnitNumber && !(resolved.course && (/\b(?:credits?|marks?|assessment|internal|external|ca|ese|mse|weightage|ltp|prerequisites?|practical|theory)\b/i.test(q) || /syllabus/i.test(q) && !/\b(?:group|semester\s*[12]|all)\b/i.test(q)));

    if (resolved.mismatchCourse) return sylSemesterMismatchFirstYear(resolved.mismatchCourse, resolved.requestedSemester, raw);
    if (resolved.course) {
      const course = resolved.course;
      if (wantsUnitNumber) return sylFirstYearSchemeAnswer(course, { semester: ctx.firstYearSemester || "", group: ctx.firstYearGroup || "", focusUnit: wantsUnitNumber });
      const asksListGroup = /\b(?:chemistry|physics)\s+group\b/i.test(q) && !SYL_SCHEME_TOPIC.test(q.replace(/\b(?:scheme|subjects?|courses?|syllabus|syllabi)\b/gi, ""));
      if (!wantsList || asksListGroup || /\bsyllabus\b|\bsyllabi\b|\bcredits?\b|\bmarks?\b|\bunit\b|\bunits?\b|\bese\b|\bmse\b|\bassessment\b|\bweightage\b/i.test(q)) {
        return sylFirstYearSchemeAnswer(course, { semester: ctx.firstYearSemester || "", group: ctx.firstYearGroup || "", asksMse: /\b(?:mse|mst|mid\s*sem)/i.test(q) });
      }
    }
    if (resolved.candidates?.length) {
      if (resolved.compare || SYL_SCHEME_TOPIC.test(q) || /\b(?:credits?|marks?|syllabus|unit|chapter|topic|scheme|compare|comparison|vs|versus)\b/i.test(q)) return sylFirstYearChoiceAnswer(resolved, raw, { semester: ctx.firstYearSemester || "", group: ctx.firstYearGroup || "" });
    }
    if (/\b(?:subjects?|syllabus|syllabi|scheme|structure|curriculum|groups?|marks?|assessment|mse|ese)\b/i.test(q)) {
      const overview = sylFirstYearOverview(raw, profile, { groupOverride: sylGroupName(raw), includeMarks: /\b(?:scheme|marks?|assessment|mse|ese|total|ca)\b/i.test(q) });
      if (overview) return overview;
    }
  }

  // Indexed department/BCA/MCA courses (all years, semesters and branches)
  const indexedSignal = /\b(?:syllabus|syllabi|subjects?|courses?|course outline|curriculum|topics?|units?|chapters?|chaps?|credits?|marks?|semester|sem|branch|branches|department|departments|bca|mca|bba|bcom|b\.?\s?arch|architecture|btech|b\.?tech|cse|cs|ece|ec|ee|me|it|ce|rai|count|how many|all\s+years?)\b/i.test(q)
    || Boolean(extractCode(raw))
    || Boolean(ctx.indexedSyllabusOptions?.length);
  if (!indexedSignal) return null;
  // Avoid stealing generic exam/timetable questions that are not syllabus requests.
  if (hasAny(q, ["timetable", "time table", "class", "classes", "lecture", "lectures", "teacher", "teachers", "who teaches", "room", "rooms", "holiday", "holidays", "notice", "notices", "download", "fee", "fees", "hostel", "canteen", "library", "location", "where is"]) &&
    !hasAny(q, ["syllabus", "syllabi", "credit", "credits", "subject", "subjects", "course", "courses", "unit", "units", "marks", "scheme", "curriculum", "chapter", "topic"])) return null;
  // A standalone first-year "physics"/"chemistry" etc. should not be treated as a department course unless it has an indexed cue.
  const indexed = sylIndexedSyllabusAnswer(raw, {
    department: ctx.department || "", program: ctx.program || "", semester: ctx.firstYearSemester || "",
    previousCourseId: ctx.syllabusCourseId || "", previousOptions: ctx.indexedSyllabusOptions || [], profile
  });
  return indexed;
}

/* Deterministic late fallback for bare/topic questions such as "physics",
   "dbms" or "computer networks" that are not phrased as explicit syllabus queries.
   Only answers when a verified first-year or indexed course actually matches. */
function sylBareTopicAnswer(raw, q, profile) {
  const cleaned = String(raw || "").replace(/[?!.,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const words = cleaned.toLowerCase().split(" ").filter(Boolean);
  if (words.length > 8) return null;
  const filler = new Set([
    "what", "whats", "what's", "is", "are", "was", "were", "the", "a", "an", "of", "for", "in", "on",
    "about", "tell", "me", "please", "show", "give", "explain", "describe", "any", "some", "info",
    "information", "details", "detail", "notes", "note", "study", "studies", "learn", "learning",
    "syllabus", "syllabi", "subject", "subjects", "course", "courses", "curriculum", "scheme",
    "outline", "topics", "topic", "units", "unit", "chapters", "chapter", "paper", "papers"
  ]);
  const topicWords = words.filter((word) => !filler.has(word));
  if (!topicWords.length || topicWords.length > 6) return null;

  const allDocs = [...(data.syllabus?.courses || []), ...(data.syllabus?.sources || [])];
  const explicitProgram = sylProgramFromText(raw, allDocs);
  const explicitDepartment = sylDepartmentFromText(raw, allDocs);
  const explicitNonBtech = Boolean((explicitProgram && !/^B\.Tech\./i.test(explicitProgram))
    || (!explicitProgram && explicitDepartment && explicitDepartment !== "Applied Sciences"));
  const explicitFirstYear = /\b(?:first[- ]?year|1st year|fresher|applied sciences|b\.?\s?tech)\b/i.test(raw);
  const profileNonBtech = sylProfileIsNonBtech(profile);
  const firstYearAllowed = !explicitNonBtech;
  // A bare subject name asks only for identity/launch options; explicit actions
  // (syllabus, marks, units, teachers, timetable...) keep their direct answers.
  const asksSubjectAction = /\b(?:syllabus|syllabi|units?|chapters?|topics?|contents?|outline|marks?|credits?|assessment|weightage|ltp|scheme|papers?|exams?|teacher|teachers|faculty|professor|teach|taught|who|where|when|timing|timings|schedule|timetable|class|classes|room|rooms|experiments?|prerequisites?|practical|theory)\b/i.test(cleaned);

  const tryFirstYear = () => {
    if (!firstYearAllowed) return null;
    const fySemester = profile && isFirstYear(profile) ? String(profile.semester || "") : "";
    const resolved = sylResolveFirstYearCourse(raw, data.firstYear, { semester: fySemester });
    if (resolved.mismatchCourse) return sylSemesterMismatchFirstYear(resolved.mismatchCourse, resolved.requestedSemester, raw);
    if (resolved.course) {
      if (!asksSubjectAction) return sylSubjectOptionsAnswer(resolved.course, { firstYear: true, profile });
      return sylFirstYearSchemeAnswer(resolved.course, { semester: fySemester });
    }
    if (resolved.candidates?.length) return sylFirstYearChoiceAnswer(resolved, raw, { semester: fySemester });
    return null;
  };
  const tryIndexed = () => {
    const normalizedQuestion = sylNormalizeCompactQuestion(raw);
    const queryTokens = sylCourseQueryTokens(normalizedQuestion);
    if (!queryTokens.length) return null;
    const normalized = canonicalize(normalizedQuestion);
    const matches = (data.syllabus?.courses || []).filter((course) => sylCourseMatchScore(course, queryTokens, normalized) > 0);
    if (!matches.length) return null;
    return sylIndexedSyllabusAnswer(raw, {
      semester: profile ? String(profile.semester || "") : "",
      profile,
      allowBareMatch: true,
      subjectOptionsOnly: !asksSubjectAction
    });
  };

  if (profileNonBtech && !explicitFirstYear) {
    const indexed = tryIndexed();
    if (indexed) return indexed;
    return tryFirstYear();
  }
  const firstYear = tryFirstYear();
  if (firstYear) return firstYear;
  return tryIndexed();
}

function sylUnitNumberText(question = "") {
  const text = canonicalize(question);
  const unitMatch = text.match(/\b(?:unit|u|chaps?|chapters?|topic|topics|experiment|experiments)\s*(?:-|number|no\.?\s*)?(10|[1-9])\b/)
    || text.match(/\b(?:unit|chaps?|chapters?|topic|topics|experiment|experiments)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/);
  if (!unitMatch) return 0;
  return Number(unitMatch[1]) || ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 })[unitMatch[1]] || 0;
}

function firstYearAnswer(fy) {
  if (!fy) return null;
  return sylFirstYearSchemeAnswer(fy, {});
}

/* ==========================================================================
   Teachers, mentors, roles and verified locations
   All matching below is strict and deterministic: names are never fuzzy-merged,
   ambiguous people stay separate and unpublished facts are reported as absent.
   ========================================================================== */
const TEACHER_QUERY_FILLER = new Set([
  "who", "whom", "what", "whats", "when", "where", "wheres", "which", "how", "is", "are", "am", "was", "were", "be",
  "the", "a", "an", "of", "for", "to", "in", "on", "at", "and", "or", "with", "from", "by", "about", "me", "my", "our",
  "your", "you", "i", "we", "tell", "show", "give", "find", "search", "please", "can", "could", "do", "does", "did",
  "will", "would", "should", "has", "have", "had", "get", "got", "know", "list", "all", "any", "there", "this", "that",
  "teacher", "teachers", "faculty", "professor", "professors", "prof", "lecturer", "sir", "madam", "maam", "mam",
  "phone", "phones", "number", "numbers", "mobile", "landline", "contact", "contacts", "email", "mail", "call",
  "details", "detail", "profile", "information", "info", "record", "records", "college", "gndec", "campus",
  "office", "cabin", "room", "rooms", "lab", "labs", "block", "floor", "address", "location", "located", "place",
  "department", "dept", "designation", "designations", "role", "roles", "position", "positions", "experience",
  "qualification", "qualifications", "it", "s", "her", "his", "their", "he", "she", "they", "them",
  "subject", "subjects", "teach", "teaches", "teaching", "taught", "class", "classes", "lecture", "lectures",
  "timetable", "time", "table", "schedule", "weekly", "week", "today", "tomorrow", "now", "currently", "right", "live",
  "status", "busy", "free", "period", "periods", "bell", "next", "upcoming", "day", "days",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "mentor", "mentors", "mentoring", "mentee", "mentees", "group", "groups", "section", "sections", "subsection", "subsections",
  "working", "work", "works", "still", "doing", "available", "when", "where", "monday", "tuesday", "wednesday"
]);

function teacherNameCandidates(raw) {
  const words = String(raw || "").toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s.-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
  const runs = [];
  let current = [];
  for (const word of words) {
    if (TEACHER_QUERY_FILLER.has(word)) {
      if (current.length) { runs.push(current); current = []; }
    } else current.push(word);
  }
  if (current.length) runs.push(current);
  const candidates = [];
  for (const run of runs) {
    if (run.length === 1) {
      if (run[0].length >= 4) candidates.push(run[0]);
      continue;
    }
    for (let len = Math.min(5, run.length); len >= 2; len--) {
      for (let i = 0; i + len <= run.length; i++) candidates.push(run.slice(i, i + len).join(" "));
    }
  }
  return [...new Set(candidates)];
}

function resolveTeacherMatches(raw) {
  const candidates = teacherNameCandidates(raw);
  let best = [];
  let bestLen = 0;
  for (const phrase of candidates) {
    const key = normalizeTeacherName(phrase);
    if (!key) continue;
    const len = key.split(" ").filter(Boolean).length;
    if (len < bestLen) continue;
    let rows = findTeacherRowsByName(phrase, { limit: 12 });
    if (!rows.length) continue;
    if (len === 1) {
      rows = rows.filter((row) => (row.variants || []).some((v) => normalizeTeacherName(v) === key));
      if (!rows.length) continue;
    }
    if (len > bestLen) { bestLen = len; best = [...rows]; }
    else for (const row of rows) if (!best.some((r) => r.key === row.key)) best.push(row);
  }
  return best;
}

function teacherRowForPublishedLabel(label) {
  const key = normalizeTeacherName(label);
  if (!key) return null;
  const rows = findTeacherRowsByName(label, { limit: 8 });
  const exact = rows.filter((row) => (row.variants || []).some((v) => normalizeTeacherName(v) === key));
  if (exact.length === 1) return exact[0];
  if (rows.length === 1) return rows[0];
  return null;
}

function teacherPhoneEntries(row) {
  const out = [];
  const seen = new Set();
  const add = (value, label) => {
    const text = String(value || "").trim();
    if (!text) return;
    const key = text.replace(/\D/g, "") || text;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ value: text, label: label || "Published official contact" });
  };
  for (const p of row.phones || []) add(p.value, p.label || "Published official contact");
  for (const pos of row.positions || []) {
    if (pos.landline) add(pos.landline, `${pos.role} office line`);
    if (pos.phone) add(pos.phone, `${pos.role} contact number`);
  }
  return out;
}

function teacherSources(row, extra = []) {
  const list = [];
  if (row.hasDirectory) list.push(SRC.faculty());
  if (row.hasTimetable) list.push(SRC.timetable());
  if (row.hasMentoring) list.push(SRC.roster());
  for (const pos of row.positions || []) {
    if (pos.source) list.push(src(`Official role contact (${pos.role})`, pos.source));
    if (pos.conflictSource) list.push(src(`Conflicting official page (${pos.role})`, pos.conflictSource));
  }
  for (const o of row.offices || []) if (o.source) list.push(src("Official department office page", o.source));
  if (row.profileUrl) list.push(src("Official faculty profile", row.profileUrl));
  for (const s of extra) if (s) list.push(s);
  return dedupeSources(list);
}

function teacherActions(row, extra = []) {
  const actions = [{ label: "Open teacher profile", href: `#/teachers?q=${encodeURIComponent(row.name)}&open=${encodeURIComponent(row.key)}` }];
  if (row.profileUrl) actions.push({ label: "Official profile", href: row.profileUrl, external: true });
  for (const a of extra) actions.push(a);
  return actions.slice(0, 5);
}

function teacherMatchNote(row) {
  if (row.matchStatus === "ambiguous") return "The published timetable label matched more than one directory record and was not merged into a single faculty profile.";
  if (row.matchStatus === "ta") return "This published timetable label includes (TA), identifying a teaching assistant, and is kept separate from faculty directory records.";
  if (row.mentorOnly) return "Mentor/roster contact kept separate because no unambiguous directory record matched.";
  if (!row.hasDirectory) return "No verified faculty directory match was found for this published name; only timetable/roster data is shown.";
  return "";
}

function formatTeacherEntry(entry) {
  return `${entry.day} ${formatRange(entry.start, entry.end)} · ${entry.subject}${entry.group ? ` · ${entry.group}` : ""} · ${entry.room || "Room not listed"}${entry.type ? ` (${typeWord(entry.type)})` : ""}`;
}

function targetDayFromQuestion(q, now, info) {
  const n = norm(q);
  const explicit = extractDay(q);
  if (explicit) return explicit;
  if (/\btomorrow\b/.test(n)) return DAY_TITLES[(now.getDay() + 1) % 7];
  if (/\btoday\b/.test(n) || /\bnow\b/.test(n)) return info.dayName;
  return "";
}

function answerTeacherAmbiguous(rows) {
  const shown = rows.slice(0, 10);
  const facts = shown.map((row) => ({
    label: row.name,
    value: `${row.designation || (row.hasDirectory ? "Faculty" : "Timetable / roster name")}${row.department ? ` · ${row.department}` : ""}${row.matchStatus === "ta" ? " · (TA) timetable label" : ""}${row.hasMentoring ? " · mentor" : ""}`
  }));
  return baseAnswer("teachers", `That name matches ${rows.length} separate published record${rows.length === 1 ? "" : "s"} in the official directory, timetable or roster. Pulse did not merge them — ask with the full name (and department if needed) or open the teacher directory to pick the exact record.`,
    { facts, sources: [SRC.faculty(), SRC.timetable(), SRC.roster()], actions: [{ label: "Open teachers & mentors", href: "#/teachers" }, { label: "Open faculty directory", href: "#/faculty" }] });
}

function answerTeacherProfile(row, raw, now, info) {
  const q = raw;
  const n = norm(q);
  const dayHint = targetDayFromQuestion(q, now, info);
  const asksLive = /\b(right now|currently|at the moment|in class now|busy now|free now|available now|live status|doing now|doing right now)\b/.test(n);
  const mentionsFree = /\bfree\b/.test(n) || hasAny(q, ["free period", "free periods", "free time", "free bell"]);
  const asksNext = hasAny(q, ["next class", "next lecture", "next period", "upcoming class", "upcoming lecture"]);
  const asksRooms = hasAny(q, ["room", "rooms", "lab", "labs", "which room", "what room", "where does", "where do", "teach in", "teaching room"]) && !hasAny(q, ["office", "cabin"]);
  const asksMentor = hasAny(q, ["mentor", "mentoring", "mentee", "mentees"]);
  const asksRole = hasAny(q, ["role", "roles", "position", "positions", "designation", "administrative", "admin role", "official post"]);
  const asksSchedule = hasAny(q, ["timetable", "time table", "schedule", "classes", "class", "lecture", "lectures"]);
  const asksOffice = hasAny(q, ["office", "cabin", "sitting", "seat", "where is", "where does", "located", "location"]) && !asksRooms;
  const asksPhone = hasAny(q, ["phone", "phones", "number", "numbers", "mobile", "landline", "call", "contact"]);
  const asksEmail = hasAny(q, ["email", "e-mail", "mail id", "mail"]);
  const asksSubjects = hasAny(q, ["subject", "subjects", "teaches", "teach", "teaching"]);
  const asksQualifications = hasAny(q, ["qualification", "qualifications", "education", "educational qualification", "degree", "degrees"]);
  const asksExperience = hasAny(q, ["experience", "work experience", "teaching experience", "employment history"]);
  const asksResearch = hasAny(q, ["research", "research interest", "research interests", "research area", "research areas", "area of interest", "areas of interest"]);
  const asksPublications = hasAny(q, ["publication", "publications", "journal publication", "journal publications", "conference publication", "conference publications", "published papers", "research papers", "papers published"]);
  const asksMemberships = hasAny(q, ["membership", "memberships", "professional membership", "professional memberships", "professional body", "professional bodies"]);

  let focus = "summary";
  if (asksLive) focus = "live";
  else if (mentionsFree) focus = "free";
  else if (asksNext) focus = "next";
  else if (asksRooms) focus = "rooms";
  else if (asksMentor) focus = "mentor";
  else if (asksRole && !asksSchedule) focus = "role";
  else if (asksSchedule) focus = dayHint ? "day" : "timetable";
  else if (asksOffice) focus = "office";
  else if (asksPhone) focus = "phone";
  else if (asksEmail) focus = "email";
  else if (asksSubjects) focus = "subjects";
  else if (asksQualifications) focus = "qualifications";
  else if (asksExperience) focus = "experience";
  else if (asksResearch && !asksPublications) focus = "research";
  else if (asksPublications) focus = "publications";
  else if (asksMemberships) focus = "memberships";

  const phones = teacherPhoneEntries(row);
  const matchNote = teacherMatchNote(row);
  const identityFacts = [
    { label: "Designation", value: row.designation || (row.hasDirectory ? "Faculty" : "Published timetable/roster name") },
    ...(row.department ? [{ label: "Department", value: row.department }] : [])
  ];
  const baseExtra = (extraFacts = [], extraSources = [], extraActions = []) => ({
    facts: [...identityFacts, ...extraFacts],
    sources: teacherSources(row, extraSources),
    actions: teacherActions(row, extraActions)
  });
  const hint = (kind, res) => {
    res._hints = { teacherKey: row.key, teacherName: row.name, teacherFocus: kind };
    return res;
  };

  if (focus === "live") {
    if (!row.hasTimetable) {
      return hint("live", baseAnswer("teachers", `${row.name} has no class listed in the published timetable snapshot, so Pulse can't infer whether they are in class now.${matchNote ? ` ${matchNote}` : ""}`,
        baseExtra([{ label: "Timetable", value: "No class listed in published snapshot" }])));
    }
    const live = teacherLiveStatus(row.entries, now);
    const facts = [{ label: "Timetable status", value: live.label }];
    if (live.current) facts.push({ label: "Class listed now", value: formatTeacherEntry(live.current) });
    if (live.next) facts.push({ label: "Next listed class", value: formatTeacherEntry(live.next) });
    facts.push({ label: "Classes listed today", value: String((live.today || []).length) });
    facts.push({ label: "Free official bell periods today", value: `${(live.freeToday || []).length} of ${BELL_PERIODS.length}` });
    const text = `${row.name}: ${live.label}${live.detail ? ` — ${live.detail}` : ""} This is based only on the published timetable and official holidays; “No class listed” is not a claim that the teacher is physically available.`;
    return hint("live", baseAnswer("teachers", text, baseExtra(facts, live.holiday ? [SRC.holidays()] : [])));
  }

  if (focus === "free") {
    if (!row.hasTimetable) {
      return hint("free", baseAnswer("teachers", `${row.name} has no class listed in the published timetable snapshot, so there is no teacher timetable to compute free bell periods from.${matchNote ? ` ${matchNote}` : ""}`,
        baseExtra([{ label: "Timetable", value: "No class listed in published snapshot" }])));
    }
    const day = dayHint || info.dayName;
    if (day === "Sunday") {
      return hint("free", baseAnswer("teachers", `Sunday has no scheduled classes, so no class is listed for ${row.name} on Sunday.`,
        baseExtra([{ label: "Day", value: "Sunday" }])));
    }
    const holiday = day === info.dayName ? (data.campus?.holidays || []).find((h) => h.date === dateISO(now)) : null;
    const dayEntries = teacherEntriesOn(row.entries, day);
    const free = teacherFreeBellPeriods(row.entries, day);
    const facts = [
      ...dayEntries.map((e) => ({ label: `Class · ${formatRange(e.start, e.end)}`, value: `${e.subject} · ${e.group || ""} · ${e.room || "Room not listed"}` })),
      ...free.map((s) => ({ label: `No class listed · ${formatRange(s.start, s.end)}`, value: "Free official bell period" }))
    ];
    let text;
    if (holiday) {
      text = `${day} is ${holiday.name} (institute holiday), so no class is scheduled; all ${BELL_PERIODS.length} official bell periods have no class listed for ${row.name}.`;
    } else if (!dayEntries.length) {
      text = `No class is listed for ${row.name} on ${day} in the published timetable; all ${BELL_PERIODS.length} official bell periods have no class listed.`;
    } else {
      text = `${row.name} has ${dayEntries.length} class${dayEntries.length === 1 ? "" : "es"} listed on ${day} in the published timetable. ${free.length ? `${free.length} of ${BELL_PERIODS.length} official bell periods have no class listed: ${free.map((s) => formatRange(s.start, s.end)).join(", ")}.` : `Every official bell period has a class listed.`}`;
    }
    text += " “Free bell period” means no class is listed for that period — it is not a claim that the teacher is physically available.";
    return hint("free", baseAnswer("teachers", text, baseExtra(facts, holiday ? [SRC.holidays()] : [])));
  }

  if (focus === "next") {
    if (!row.hasTimetable) {
      return hint("next", baseAnswer("teachers", `${row.name} has no class listed in the published timetable snapshot.`, baseExtra()));
    }
    const sorted = [...row.entries].sort((a, b) => (DAYS.indexOf(a.day.toLowerCase()) - DAYS.indexOf(b.day.toLowerCase())) || a.start - b.start);
    const next = nextOccurrence(sorted, now);
    if (!next) {
      return hint("next", baseAnswer("teachers", `No upcoming class is listed for ${row.name} in the published timetable snapshot.`, baseExtra()))
    }
    const when = next.offsetDays === 0 ? "today" : next.offsetDays === 1 ? "tomorrow" : dateLabel(dateISO(next.date), { weekday: "long", day: "numeric", month: "short" });
    const e = next.entry;
    const holiday = (data.campus?.holidays || []).find((h) => h.date === dateISO(next.date));
    return hint("next", baseAnswer("teachers", `Next class listed for ${row.name} is ${when}: ${e.subject} at ${formatRange(e.start, e.end)} in ${e.room || "Room not listed"}${e.group ? ` for ${e.group}` : ""}.${holiday ? ` Note: ${holiday.name} falls on that date — verify with the official holiday list.` : ""}`,
      baseExtra([{ label: "Next listed class", value: formatTeacherEntry(e) }], holiday ? [SRC.holidays()] : [])));
  }

  if (focus === "day" || focus === "timetable") {
    if (!row.hasTimetable) {
      return hint(focus, baseAnswer("teachers", `${row.name} has no class listed in the published timetable snapshot.`,
        baseExtra([{ label: "Timetable", value: "No class listed in published snapshot" }])));
    }
    if (focus === "day") {
      const day = dayHint || info.dayName;
      if (day === "Sunday") {
        return hint("day", baseAnswer("teachers", `Sunday has no scheduled classes, so no class is listed for ${row.name} on Sunday.`,
          baseExtra([{ label: "Day", value: "Sunday" }])));
      }
      const dayEntries = teacherEntriesOn(row.entries, day);
      const freeCount = teacherFreeBellPeriods(row.entries, day).length;
      const facts = dayEntries.length
        ? dayEntries.map((e) => ({ label: formatRange(e.start, e.end), value: `${e.subject} · ${e.group || ""} · ${e.room || "Room not listed"}` }))
        : [{ label: day, value: "No class listed" }];
      facts.push({ label: "Free official bell periods", value: `${freeCount} of ${BELL_PERIODS.length} have no class listed` });
      const text = dayEntries.length
        ? `${row.name} has ${dayEntries.length} class${dayEntries.length === 1 ? "" : "es"} listed on ${day} in the published timetable (${freeCount} free official bell periods with no class listed):`
        : `No class is listed for ${row.name} on ${day} in the published timetable snapshot (${freeCount} of ${BELL_PERIODS.length} official bell periods have no class listed).${matchNote ? ` ${matchNote}` : ""}`;
      return hint("day", baseAnswer("teachers", text, baseExtra(facts)));
    }
    const days = COLLEGE_DAYS.map((day) => ({ day, list: teacherEntriesOn(row.entries, day) }));
    const offDays = days.filter((d) => !d.list.length).map((d) => d.day);
    const facts = days.map(({ day, list }) => ({
      label: day,
      value: list.length ? list.map((e) => `${formatRange(e.start, e.end)} ${e.subject} (${e.group || ""}${e.room ? `, ${e.room}` : ""})`).join(" · ") : "No class listed"
    }));
    const groups = (row.classGroups || []).join(", ");
    const years = (row.yearLabels || []).join(", ");
    const text = `${row.name} has ${row.entries.length} period${row.entries.length === 1 ? "" : "s"} listed per week in the published timetable${groups ? ` for class group${row.classGroups.length === 1 ? "" : "s"} ${groups}` : ""}${years ? ` (${years})` : ""}.${offDays.length ? ` No class is listed on ${offDays.join(", ")}.` : ""}${matchNote ? ` ${matchNote}` : ""}`;
    return hint("timetable", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "rooms") {
    const teaching = row.teachingRooms || [];
    if (!teaching.length) {
      return hint("rooms", baseAnswer("teachers", `${row.name} has no teaching room or lab listed in the published timetable snapshot.`,
        baseExtra([{ label: "Rooms / labs", value: "None listed in the published timetable" }])));
    }
    const facts = teaching.map((name) => {
      const found = roomLocationSummary(name);
      const periods = (row.rooms || []).find((r) => r.room === name)?.periods;
      let value;
      if (found) value = found.status === "published" ? `Published location: ${found.location}` : `${found.location}${found.note ? ` — ${found.note}` : ""}`;
      else value = "Floor/block not published in the verified location data";
      return { label: name, value: `${value}${periods ? ` · ${periods} period${periods === 1 ? "" : "s"} per week` : ""}` };
    });
    const text = `${row.name} has ${teaching.length} room/lab${teaching.length === 1 ? "" : "s"} listed in the published timetable: ${teaching.join(", ")}. Room location facts come only from verified GNDEC sources; where floor/block is not published, Pulse does not guess it.`;
    return hint("rooms", baseAnswer("teachers", text, baseExtra(facts, [], [{ label: "Open campus locations", href: "#/locations" }])));
  }

  if (focus === "mentor") {
    const mentoring = row.mentoring || [];
    if (!mentoring.length) {
      return hint("mentor", baseAnswer("teachers", `No first-year mentoring group is published for ${row.name} in the official roster summaries checked.`,
        baseExtra([{ label: "Mentoring", value: "No mentoring group published" }])));
    }
    const facts = mentoring.map((m) => ({
      label: m.academicGroup || "Mentoring group",
      value: `Sections: ${(m.sections || []).join(", ") || "—"} · Subsections: ${(m.subsections || []).join(", ") || "—"}${m.venue ? ` · Venue: ${m.venue}` : ""}${m.phone ? ` · Mentor phone: ${m.phone}` : ""}${m.students ? ` · ${m.students} students` : ""}`
    }));
    const groupNames = [...new Set(mentoring.map((m) => m.academicGroup).filter(Boolean))];
    const venues = [...new Set(mentoring.map((m) => m.venue).filter(Boolean))];
    const phoneList = [...new Set(mentoring.map((m) => m.phone).filter(Boolean))];
    const text = `${row.name} is published as a first-year mentor${groupNames.length ? ` for ${groupNames.join(", ")}` : ""}${venues.length ? ` at venue ${venues.join(", ")}` : ""}${phoneList.length ? `; roster mentor phone ${phoneList.join(", ")}` : ""} in the official Applied Sciences roster.${matchNote ? ` ${matchNote}` : ""}`;
    return hint("mentor", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "role") {
    const positions = row.positions || [];
    const facts = positions.map((pos) => ({
      label: pos.role,
      value: `${pos.name || row.name}${pos.landline ? ` · Office line: ${pos.landline}` : ""}${pos.phone ? ` · Phone: ${pos.phone}` : ""}${pos.email ? ` · ${pos.email}` : ""}${pos.contactScope ? ` · ${pos.contactScope}` : ""}${pos.conflict ? ` · Note: ${pos.conflict}` : ""}`
    }));
    const text = positions.length
      ? `${row.name} holds the official role${positions.length === 1 ? "" : "s"}: ${positions.map((p) => p.role).join(", ")}.${positions.some((p) => p.conflict) ? " One or more of these official pages list conflicting current holders — check the official source before relying on it." : ""}`
      : `${row.name} is listed as ${row.designation || "faculty"}${row.department ? ` in ${row.department}` : ""}. No administrative role is attached to this record in the cached official role contacts.`;
    return hint("role", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "office") {
    const offices = [];
    const seen = new Set();
    if (row.office) { seen.add(row.office); offices.push({ office: row.office, phone: "", phoneLabel: "", source: row.record?.officeSource || "" }); }
    for (const o of row.offices || []) {
      const key = `${o.office || ""}|${o.phone || ""}`;
      if (seen.has(key) || (o.office && seen.has(o.office))) continue;
      seen.add(key);
      if (o.office) seen.add(o.office);
      offices.push(o);
    }
    if (offices.length) {
      const facts = offices.map((o) => ({ label: "Published office", value: `${o.office || "Office address not printed"}${o.phone ? ` · ${o.phone}${o.phoneLabel ? ` (${o.phoneLabel})` : ""}` : ""}` }));
      const text = `${row.name}'s published office: ${offices.map((o) => o.office || "address not printed").join("; ")}.${offices.some((o) => o.phone) ? " The office contact number is published with this office." : ""}`;
      return hint("office", baseAnswer("teachers", text, baseExtra(facts)));
    }
    const deptLoc = row.department ? findLocationDepartment(row.department) : null;
    const facts = [{ label: "Individual office", value: "Not published in the checked official sources" }];
    if (deptLoc) facts.push({ label: `${deptLoc.short || deptLoc.name} department address`, value: `${deptLoc.address}${deptLoc.status === "partial" ? " (official department page; exact office room/floor/block not published)" : ""}` });
    const text = `No individual office address is published in the checked official sources for ${row.name}, so Pulse won't guess a cabin or room.${deptLoc ? ` The official ${deptLoc.name} department address is ${deptLoc.address}${deptLoc.status === "partial" ? " (exact office floor/block not published)" : ""}.` : ""}`;
    return hint("office", baseAnswer("teachers", text, baseExtra(facts, [], [{ label: "Open campus locations", href: "#/locations" }])));
  }

  if (focus === "phone") {
    const facts = phones.length
      ? phones.map((p) => ({ label: p.label, value: p.value }))
      : [{ label: "Phone", value: "Not published in official directory/roster/office sources" }];
    for (const pos of row.positions || []) {
      if (pos.email) facts.push({ label: `${pos.role} email`, value: pos.email });
    }
    if (row.office && !facts.some((f) => f.label === "Office")) facts.push({ label: "Office", value: row.office });
    if (row.email) facts.push({ label: "Email", value: row.email });
    const text = phones.length
      ? `Published official phone contact${phones.length === 1 ? "" : "s"} for ${row.name}: ${phones.map((p) => `${p.value} (${p.label})`).join("; ")}. Office/role numbers are office contacts, not necessarily direct personal lines.`
      : `No phone number is published in the official directory, first-year roster or office contacts for ${row.name}. Pulse does not guess phone numbers.${row.email ? ` Published email: ${row.email}.` : ""}`;
    return hint("phone", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "email") {
    const text = row.email
      ? `Published official email for ${row.name}: ${row.email}.`
      : `No official email address is published in the cached directory record for ${row.name}.`;
    return hint("email", baseAnswer("teachers", text, baseExtra([{ label: "Email", value: row.email || "Not published" }])));
  }

  if (focus === "subjects") {
    if (!row.hasTimetable || !(row.subjects || []).length) {
      return hint("subjects", baseAnswer("teachers", `No classes are listed for ${row.name} in the published timetable snapshot, so no taught subject is printed there.${matchNote ? ` ${matchNote}` : ""}`,
        baseExtra([{ label: "Subjects", value: "None listed in the published timetable" }])));
    }
    const facts = row.subjects.map((subject) => {
      const list = row.entries.filter((e) => e.subject === subject);
      const groups = [...new Set(list.map((e) => e.group).filter(Boolean))];
      const rooms = [...new Set(list.map((e) => e.room).filter(Boolean))];
      return { label: subject, value: `${list.length} period${list.length === 1 ? "" : "s"} per week · Groups: ${groups.join(", ") || "—"} · Rooms: ${rooms.join(", ") || "—"}` };
    });
    const text = `${row.name} teaches ${row.subjects.length} subject${row.subjects.length === 1 ? "" : "s"} in the published timetable: ${row.subjects.join("; ")}. Class groups: ${(row.classGroups || []).join(", ") || "—"}${(row.yearLabels || []).length ? ` · Years: ${row.yearLabels.join(", ")}` : ""}.`;
    return hint("subjects", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "qualifications") {
    const list = row.qualifications || [];
    if (!list.length) return hint("qualifications", baseAnswer("teachers", `No qualifications are published on the official directory record for ${row.name}.`, baseExtra([{ label: "Qualifications", value: "Not published in the cached directory profile" }])));
    const facts = list.map((x, i) => ({ label: `Qualification ${i + 1}`, value: x }));
    return hint("qualifications", baseAnswer("teachers", `Published qualifications for ${row.name}: ${list.map((x, i) => `${i + 1}. ${x}`).join(" ")}`, baseExtra(facts)));
  }

  if (focus === "experience") {
    const list = row.experience || [];
    if (!list.length) return hint("experience", baseAnswer("teachers", `No experience details are published on the official directory record for ${row.name}.`, baseExtra([{ label: "Experience", value: "Not published in the cached directory profile" }])));
    const facts = list.map((x, i) => ({ label: `Experience ${i + 1}`, value: x }));
    return hint("experience", baseAnswer("teachers", `Published experience for ${row.name}: ${list.map((x, i) => `${i + 1}. ${x}`).join(" ")}`, baseExtra(facts)));
  }

  if (focus === "research") {
    const research = row.researchInterests || "";
    const pubBits = [];
    if (row.journalPublications) pubBits.push(`journal publications: ${row.journalPublications}`);
    if (row.conferencePublications) pubBits.push(`conference publications: ${row.conferencePublications}`);
    if (!research && !pubBits.length) {
      return hint("research", baseAnswer("teachers", `No research interests or publication details are published on the official directory record for ${row.name}.`, baseExtra([{ label: "Research", value: "Not published in the cached directory profile" }])));
    }
    const facts = [];
    if (research) facts.push({ label: "Research interests", value: research });
    if (row.journalPublications) facts.push({ label: "Journal publications", value: row.journalPublications });
    if (row.conferencePublications) facts.push({ label: "Conference publications", value: row.conferencePublications });
    const text = `${research ? `${row.name}'s published research interests: ${research}.` : `No research-interest text is published for ${row.name}.`}${pubBits.length ? ` Directory profile also lists ${pubBits.join("; ")}.` : ""}`;
    return hint("research", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "publications") {
    const journal = row.journalPublications || "";
    const conference = row.conferencePublications || "";
    if (!journal && !conference) {
      return hint("publications", baseAnswer("teachers", `No journal or conference publication details are published on the official directory record for ${row.name}.`, baseExtra([{ label: "Publications", value: "Not published in the cached directory profile" }])));
    }
    const facts = [];
    if (journal) facts.push({ label: "Journal publications", value: journal });
    if (conference) facts.push({ label: "Conference publications", value: conference });
    const text = `Official directory profile publications for ${row.name}: ${journal ? `journal publications ${journal}` : "journal publications not published"}${conference ? `; conference publications ${conference}` : "; conference publications not published"}. Values are shown as recorded in the directory and not independently counted.`;
    return hint("publications", baseAnswer("teachers", text, baseExtra(facts)));
  }

  if (focus === "memberships") {
    const memberships = row.memberships || "";
    if (!memberships) {
      return hint("memberships", baseAnswer("teachers", `No professional memberships are published on the official directory record for ${row.name}.`, baseExtra([{ label: "Memberships", value: "Not published in the cached directory profile" }])));
    }
    return hint("memberships", baseAnswer("teachers", `Published professional memberships for ${row.name}: ${memberships}.`, baseExtra([{ label: "Memberships", value: memberships }])));
  }

  // Default: concise sourced summary of everything published for this record.
  const facts = [];
  if (phones.length) facts.push({ label: phones.length === 1 ? "Published phone" : "Published phones", value: phones.map((p) => `${p.value}${p.label ? ` (${p.label})` : ""}`).join("; ") });
  facts.push({ label: "Email", value: row.email || "Not published" });
  facts.push({ label: "Office", value: row.office || (row.offices || []).map((o) => o.office).filter(Boolean).join("; ") || "Not published in checked official sources" });
  if ((row.positions || []).length) facts.push({ label: "Administrative role(s)", value: row.positions.map((p) => p.role).join(", ") });
  if ((row.subjects || []).length) facts.push({ label: "Subjects", value: row.subjects.join(", ") });
  if ((row.classGroups || []).length) facts.push({ label: "Class groups", value: `${row.classGroups.join(", ")}${(row.yearLabels || []).length ? ` · ${row.yearLabels.join(", ")}` : ""}` });
  if (row.hasTimetable) facts.push({ label: "Timetable load", value: `${row.entries.length} period${row.entries.length === 1 ? "" : "s"} per week · ${(row.teachingRooms || []).length} room/lab${(row.teachingRooms || []).length === 1 ? "" : "s"}` });
  else facts.push({ label: "Timetable", value: "No class listed in the published snapshot" });
  if ((row.mentoring || []).length) facts.push({ label: "Mentoring", value: row.mentoring.map((m) => `${m.academicGroup || "group"}${m.venue ? ` at ${m.venue}` : ""}${m.phone ? ` · ${m.phone}` : ""}`).join("; ") });
  if ((row.qualifications || []).length) facts.push({ label: "Qualifications", value: row.qualifications.join(" · ") });
  if ((row.experience || []).length) facts.push({ label: "Experience", value: row.experience.join(" · ") });
  if (row.researchInterests) facts.push({ label: "Research interests", value: row.researchInterests });
  if (row.memberships) facts.push({ label: "Memberships", value: row.memberships });
  if (row.journalPublications || row.conferencePublications) facts.push({ label: "Publications", value: `${row.journalPublications ? `Journal: ${row.journalPublications}` : "Journal: not published"} · ${row.conferencePublications ? `Conference: ${row.conferencePublications}` : "Conference: not published"}` });
  if (row.vidwanUrl) facts.push({ label: "Vidwan profile", value: row.vidwanUrl, url: row.vidwanUrl });
  const parts = [];
  parts.push(`${row.name} — ${row.designation || (row.hasDirectory ? "Faculty" : "Published timetable/roster name")}${row.department ? `, ${row.department}` : ""}.`);
  if (phones.length) parts.push(`Published phone: ${phones.map((p) => `${p.value} (${p.label})`).join("; ")}.`);
  else parts.push("No phone number is published in the official sources checked.");
  if (row.email) parts.push(`Email: ${row.email}.`);
  if (row.office) parts.push(`Office: ${row.office}.`);
  if ((row.positions || []).length) parts.push(`Official role: ${row.positions.map((p) => p.role).join(", ")}.`);
  if (row.hasTimetable) parts.push(`Published timetable lists ${row.entries.length} period${row.entries.length === 1 ? "" : "s"} per week in ${(row.subjects || []).length} subject${(row.subjects || []).length === 1 ? "" : "s"}.`);
  else parts.push("No class is listed in the published timetable snapshot.");
  if ((row.mentoring || []).length) parts.push(`Mentors ${row.mentorGroups.join(", ")}${row.mentorVenues.length ? ` (venue ${row.mentorVenues.join(", ")})` : ""}.`);
  if ((row.qualifications || []).length) parts.push(`Qualifications published in the directory: ${row.qualifications[0]}${row.qualifications.length > 1 ? ` (+${row.qualifications.length - 1} more; ask for full qualifications)` : ""}.`);
  if (row.researchInterests) parts.push(`Research interests: ${row.researchInterests}.`);
  if (row.journalPublications || row.conferencePublications) parts.push(`Publications listed: ${[row.journalPublications ? `journal ${row.journalPublications}` : "", row.conferencePublications ? `conference ${row.conferencePublications}` : ""].filter(Boolean).join(", ")}.`);
  if (matchNote) parts.push(matchNote);
  return hint("summary", baseAnswer("teachers", parts.join(" "), baseExtra(facts)));
}

function answerTeacherMatches(rows, q, now, info) {
  if (rows.length > 1) return answerTeacherAmbiguous(rows);
  return answerTeacherProfile(rows[0], q, now, info);
}

/* Official administrative roles. Conflicting official pages stay flagged, never merged. */
const ROLE_QUERY_STOP = new Set([
  "who", "whom", "what", "whats", "when", "where", "which", "how", "is", "are", "am", "the", "a", "an", "of", "for",
  "to", "in", "on", "at", "and", "or", "with", "from", "by", "me", "my", "tell", "show", "give", "find", "please",
  "current", "currently", "now", "contact", "contacts", "phone", "number", "email", "address", "office", "details",
  "detail", "role", "roles", "position", "positions", "official", "list", "all", "gndec", "college", "campus",
  "holder", "holds", "about", "does", "do", "have", "has", "head", "of"
]);
const ROLE_TOKEN_ALIASES = {
  tpo: ["training", "placement", "officer"],
  coe: ["controller", "examination"],
  examinations: ["examination"],
  deans: ["dean"],
  wardens: ["warden"],
  principals: ["principal"],
  controllers: ["controller"]
};
function stemRoleToken(token) {
  return token.length > 3 && token.endsWith("s") ? token.slice(0, -1) : token;
}
function answerRoles(q) {
  const roles = officialRoleContacts();
  if (!roles.length) return null;
  const wantsAll = hasAny(q, ["official roles", "administrative roles", "admin roles", "roles and positions", "list roles", "list positions", "administrative positions", "official positions", "role contacts"]);
  let matches = [];
  if (wantsAll) matches = roles;
  else {
    if (hasAny(q, ["exam", "exams", "syllabus", "paper", "papers", "holiday", "timetable", "notice", "download", "form", "room", "library", "hostel", "canteen", "admission", "fees", "fee"])) return null;
    const rawTokens = norm(q).split(/[\s-]+/).filter((t) => t && !ROLE_QUERY_STOP.has(t));
    if (!rawTokens.length) return null;
    const expanded = [];
    for (const token of rawTokens) {
      const expandedSet = ROLE_TOKEN_ALIASES[token] || [token];
      expanded.push(expandedSet.map(stemRoleToken));
    }
    matches = roles.filter((role) => {
      const roleTokens = new Set(norm(role.role).replace(/hod/g, "hod").split(/[\s-]+/).filter(Boolean).map(stemRoleToken));
      if (roleTokens.has("hod")) roleTokens.add("hod");
      return expanded.every((alts) => alts.some((alt) => roleTokens.has(alt)));
    });
  }
  if (!matches.length) return null;
  const roleSourcesList = [];
  for (const role of matches) {
    if (role.source) roleSourcesList.push(src(`Official role contact: ${role.role}`, role.source));
    if (role.conflictSource) roleSourcesList.push(src(`Conflicting official page: ${role.role}`, role.conflictSource));
  }
  roleSourcesList.push(SRC.faculty());
  const facts = matches.map((role) => {
    const linked = role.teacherKey ? teacherByKey(role.teacherKey) : null;
    const bits = [role.name];
    if (role.landline) bits.push(`Office: ${role.landline}`);
    if (role.phone) bits.push(`Phone: ${role.phone}`);
    if (role.email) bits.push(role.email);
    if (linked) bits.push(`Directory: ${linked.name}${linked.department ? `, ${linked.department}` : ""}`);
    if (role.conflict) bits.push(`Note: ${role.conflict}`);
    return { label: role.role, value: bits.join(" · ") };
  });
  const lines = matches.map((role) => {
    const linked = role.teacherKey ? teacherByKey(role.teacherKey) : null;
    const contactBits = [role.landline ? `office ${role.landline}` : "", role.phone ? `phone ${role.phone}` : "", role.email ? `email ${role.email}` : ""].filter(Boolean).join(", ");
    let line = `${role.role} is ${role.name}${contactBits ? ` (${contactBits})` : ""} on the official GNDEC role contacts.`;
    if (linked) line += ` Linked to the directory record ${linked.name}${linked.department ? ` (${linked.department})` : ""}.`;
    else line += " This role contact is shown separately because it could not be unambiguously linked to a teacher directory record.";
    if (role.conflict) line += ` Note: ${role.conflict}`;
    return line;
  });
  const text = matches.length === 1
    ? lines[0] + " Details come verbatim from the official role pages; Pulse never guesses an office holder."
    : `Multiple official roles match: ${lines.join(" ")}`;
  const actions = [];
  const firstLinked = matches.map((r) => (r.teacherKey ? teacherByKey(r.teacherKey) : null)).find(Boolean);
  if (firstLinked) actions.push({ label: `Open ${firstLinked.name}`, href: `#/teachers?q=${encodeURIComponent(firstLinked.name)}&open=${encodeURIComponent(firstLinked.key)}` });
  actions.push({ label: "Teachers & mentors", href: "#/teachers" });
  if (matches.length === 1 && matches[0].source) actions.push({ label: "Official role source", href: matches[0].source, external: true });
  const res = baseAnswer("roles", text, { facts, sources: roleSourcesList, actions, followups: ["Who is the Principal?", "Who is the Dean Academics?", "List official roles"] });
  if (matches.length === 1) res._hints = { roleName: matches[0].role };
  return res;
}

function allTimetableEntries() {
  const entries = [];
  for (const [group, value] of Object.entries(data.timetable?.classGroups || {})) {
    for (const entry of value?.entries || []) if (entry?.subject) entries.push({ ...entry, timetableGroup: group });
  }
  for (const [group, value] of Object.entries(data.timetable?.subGroups || {})) {
    for (const entry of value?.entries || []) if (entry?.subject) entries.push({ ...entry, timetableGroup: group });
  }
  return entries;
}

function splitPublishedTeacherNames(label) {
  return String(label || "").split(/\s*,\s*/).map((name) => name.trim()).filter((name) => name && !/not listed/i.test(name));
}

const SUBJECT_TOKEN_ALIASES = Object.freeze({
  maths: "math", mathematics: "math",
  chem: "chemistry", phy: "physics", phys: "physics",
  econ: "economics", engg: "engineering", mgmt: "management"
});

function subjectLabelTokens(text) {
  const ignored = new Set(["the", "a", "an", "and", "for", "of", "in", "on", "to", "all", "teachers", "teacher", "faculty", "professors", "professor", "lecturers", "lecturer", "subject", "course"]);
  return norm(text).split(/[\s-]+/).map((token) => SUBJECT_TOKEN_ALIASES[token] || token).filter((token) => token && !ignored.has(token));
}

function timetableSubjectMatches(label, entries) {
  const queryTokens = subjectLabelTokens(label);
  if (!queryTokens.length) return [];
  const bySubject = new Map();
  for (const entry of entries) {
    const subject = entry?.subject;
    if (!subject) continue;
    if (!bySubject.has(subject)) bySubject.set(subject, subjectLabelTokens(subject));
  }
  const matchedSubjects = [...bySubject.entries()].filter(([, tokens]) => queryTokens.every((queryToken) =>
    tokens.some((subjectToken) => queryToken === subjectToken
      || (queryToken.length >= 4 && subjectToken.startsWith(queryToken))
      || (subjectToken.length >= 4 && queryToken.startsWith(subjectToken)))
  )).map(([subject]) => subject);
  if (!matchedSubjects.length) return [];
  const set = new Set(matchedSubjects);
  return entries.filter((entry) => set.has(entry.subject));
}

function answerSubjectTeacherList(rawLabel, q, profile) {
  const label = String(rawLabel || "").trim();
  if (!label) return null;
  const allEntries = allTimetableEntries();
  if (!allEntries.length) return null;
  const matched = timetableSubjectMatches(label, allEntries);
  if (!matched.length) {
    return baseAnswer("teachers", `No published timetable teacher row matched “${label}” in the current timetable snapshot. Subject-to-teacher mappings come only from published timetable rows, so Pulse will not substitute unrelated faculty records.`,
      { facts: [{ label: "Subject", value: label }], sources: [SRC.timetable(), SRC.faculty()],
        actions: [{ label: "Open teachers & mentors", href: "#/teachers" }, { label: "Open faculty directory", href: "#/faculty" }] });
  }
  const subjects = [...new Set(matched.map((entry) => entry.subject))];
  const selectedGroupForProfile = profile ? profileSelectionGroup(profile) : "";
  const matchedSubjectNames = new Set(subjects);
  const selectedRows = profile && selectedGroupForProfile
    ? (scheduleForGroup(selectedGroupForProfile, profile).entries || []).filter((entry) => matchedSubjectNames.has(entry.subject))
    : [];
  const selectedTeachers = [...new Set(selectedRows.flatMap((entry) => splitPublishedTeacherNames(entry.teacher)))];
  const teacherGroups = new Map();
  for (const entry of matched) {
    for (const teacher of splitPublishedTeacherNames(entry.teacher)) {
      if (!teacherGroups.has(teacher)) teacherGroups.set(teacher, new Set());
      teacherGroups.get(teacher).add(entry.timetableGroup);
    }
  }
  const allTeachers = [...teacherGroups.keys()];
  const orderedTeachers = [...selectedTeachers, ...allTeachers.filter((name) => !selectedTeachers.includes(name))];
  const selectedGroup = selectedGroupForProfile;
  const subjectLabel = subjects.join(", ");
  const facts = orderedTeachers.slice(0, 12).map((name) => ({
    label: name,
    value: `${subjectLabel} · published in ${teacherGroups.get(name).size} timetable section${teacherGroups.get(name).size === 1 ? "" : "s"}${selectedTeachers.includes(name) ? " · in your timetable" : ""}`
  }));
  const text = selectedTeachers.length
    ? `Your timetable${selectedGroup ? ` for ${selectedGroup}` : ""} lists ${selectedTeachers.join(", ")} for ${subjectLabel}. All teachers listed for ${subjectLabel} across published timetable sections: ${orderedTeachers.join(", ")}. Published timetable names only; confirm office contacts in the faculty directory.`
    : `All teachers listed for ${subjectLabel} across published timetable sections${orderedTeachers.length ? `: ${orderedTeachers.join(", ")}` : " are not listed in the official release"}.${selectedGroup ? ` Your selected timetable group ${selectedGroup} has no ${subjectLabel} class listed.` : ""} Published timetable names only; confirm office contacts in the faculty directory.`;
  return baseAnswer("teachers", text, {
    facts,
    sources: [SRC.timetable(), SRC.faculty()],
    actions: [
      { label: "Open teachers & mentors", href: `#/teachers?q=${encodeURIComponent(subjects[0])}` },
      { label: "Open faculty directory", href: "#/faculty" }
    ],
    followups: [`Who teaches ${subjects[0]} in my timetable?`]
  });
}

function answerTeacherList(q, profile = null) {
  const listPhrases = ["list teachers", "all teachers", "teachers list", "teacher list", "list faculty", "all faculty", "faculty list", "show teachers", "show faculty", "teachers in", "faculty in", "teachers of", "faculty of", "professors in", "professors of", "lecturers in", "faculty directory", "teacher directory", "teachers directory", "list mentors", "all mentors", "mentors list", "mentor directory"];
  if (!hasAny(q, listPhrases) || hasAny(q, ["who teaches", "which teacher", "who is teaching"])) return null;
  const LIST_STOP = new Set(["teacher", "teachers", "faculty", "professor", "professors", "lecturer", "lecturers", "directory", "list", "all", "show", "me", "in", "of", "department", "departments", "dept", "mentor", "mentors", "mentoring", "staff", "members", "people", "working", "teach", "teaching", "the", "for", "phone", "phones", "email", "contact", "contacts", "details", "information", "info", "their", "his", "her", "with", "and"]);
  const rest = tokens(q, true).filter((t) => !LIST_STOP.has(t) && !(STOP.has(t) && t !== "it"));
  const restText = rest.join(" ");
  const DEPT_ALIASES = [
    { re: /\b(cse|cs|computer science)\b/i, match: /computer science/i },
    { re: /\b(it|information technology|info tech)\b/i, match: /information technology/i },
    { re: /\b(ece|ec|electronics)\b/i, match: /electronics/i },
    { re: /\b(ee|electrical)\b/i, match: /electrical/i },
    { re: /\b(me|mechanical)\b/i, match: /mechanical engineering/i },
    { re: /\b(production)\b/i, match: /production engineering/i },
    { re: /\b(ce|civil)\b/i, match: /civil/i },
    { re: /\b(mba|business administration|business)\b/i, match: /business administration/i },
    { re: /\b(mca|computer applications)\b/i, match: /computer applications/i },
    { re: /\b(as|applied science|applied sciences)\b/i, match: /applied science/i },
    { re: /\b(architecture|arch)\b/i, match: /architecture/i },
    { re: /\b(workshops?)\b/i, match: /workshops/i },
    { re: /\b(sports)\b/i, match: /sports/i },
    { re: /\b(computer cent(?:re|er)|ccc)\b/i, match: /computer center/i }
  ];
  let deptName = "";
  if (restText) {
    for (const alias of DEPT_ALIASES) {
      if (!alias.re.test(restText)) continue;
      const found = teacherDepartments().find((d) => alias.match.test(d));
      if (found) { deptName = found; break; }
    }
  }
  const subjectPhrase = (/\b(?:teachers?|faculty|professors?)\s+(?:for|of)\s+(.+)$/i.exec(String(q || "").trim())?.[1] || restText).trim();
  if (subjectPhrase && !deptName && /\b(?:teachers?|faculty|professors?)\s+(?:for|of)\b/i.test(q)) {
    const subjectTeachers = answerSubjectTeacherList(subjectPhrase, q, profile);
    if (subjectTeachers) return subjectTeachers;
  }
  const filter = hasAny(q, ["mentor", "mentors", "mentoring"]) ? "mentoring" : "all";
  let rows;
  if (deptName) rows = searchTeachers("", { filter, department: deptName });
  else if (restText) rows = searchTeachers(restText, { filter });
  else rows = searchTeachers("", { filter });
  const shown = rows.slice(0, 12);
  const scope = deptName || restText || (filter === "mentoring" ? "mentoring" : "all");
  const facts = shown.map((row) => ({
    label: row.name,
    value: `${row.designation || (row.hasDirectory ? "Faculty" : "Timetable / roster name")}${row.department ? ` · ${row.department}` : ""}${row.hasTimetable ? ` · ${row.entries.length} periods/week` : ""}${row.hasMentoring ? " · mentor" : ""}`
  }));
  const text = rows.length
    ? `${rows.length} verified teacher/mentor record${rows.length === 1 ? "" : "s"} for ${scope}${rows.length > shown.length ? ` (showing the first ${shown.length})` : ""}. Names that match multiple directory records stay separate, and only published details are shown.`
    : `No verified teacher/mentor record matched ${scope}. Try a department name such as CSE, IT, ECE, EE, ME, CE, MBA, MCA or Applied Sciences.`;
  return baseAnswer("teachers", text, {
    facts,
    sources: [SRC.faculty(), SRC.timetable(), SRC.roster()],
    actions: [
      { label: "Open teachers & mentors", href: deptName ? `#/teachers?dept=${encodeURIComponent(deptName)}` : restText ? `#/teachers?q=${encodeURIComponent(restText)}` : "#/teachers" },
      { label: "Open faculty directory", href: "#/faculty" }
    ],
    followups: ["Who teaches BSC101?", "Who is Dr. Munish Rattan?", "Who is the mentor of ECBM1?"]
  });
}

function findMentorGroupToken(q) {
  const rows = teacherDirectory();
  const groups = new Set();
  const subs = new Set();
  const sections = new Set();
  for (const row of rows) {
    for (const g of row.mentorGroups || []) groups.add(g);
    for (const s of row.mentorSubsections || []) subs.add(s);
    for (const s of row.mentorSections || []) sections.add(s);
  }
  const upper = tokens(q, true).map((t) => t.toUpperCase());
  const stripped = upper.map((t) => (t.endsWith("S") ? t.slice(0, -1) : ""));
  const groupToken = upper.find((t) => groups.has(t)) || stripped.find((t) => t && groups.has(t));
  if (groupToken) return { token: groupToken, kind: "group" };
  const subToken = upper.find((t) => subs.has(t)) || stripped.find((t) => t && subs.has(t));
  if (subToken) return { token: subToken, kind: "subsection" };
  const secToken = upper.find((t) => sections.has(t)) || stripped.find((t) => t && sections.has(t));
  if (secToken) return { token: secToken, kind: "section" };
  return null;
}

function answerMentorGroup(q) {
  const found = findMentorGroupToken(q);
  if (!found) return null;
  const rows = teacherDirectory();
  const matchingRows = rows.filter((row) => {
    if (found.kind === "group") return (row.mentorGroups || []).includes(found.token);
    const pool = found.kind === "subsection" ? row.mentorSubsections : row.mentorSections;
    return (pool || []).includes(found.token);
  });
  if (!matchingRows.length) return null;
  const facts = [];
  for (const row of matchingRows) {
    const relevant = (row.mentoring || []).filter((m) => (found.kind === "group" ? m.academicGroup === found.token : found.kind === "subsection" ? (m.subsections || []).includes(found.token) : (m.sections || []).includes(found.token)));
    const detail = relevant.map((m) => `${m.academicGroup || "group"}${m.venue ? ` · venue ${m.venue}` : ""}${m.phone ? ` · mentor phone ${m.phone}` : ""}${(m.sections || []).length ? ` · sections ${m.sections.join(", ")}` : ""}${(m.subsections || []).length ? ` · subsections ${m.subsections.join(", ")}` : ""}`).join(" ; ");
    facts.push({ label: row.name, value: detail || "Mentoring group published in roster" });
  }
  const label = found.kind === "group" ? `mentoring group ${found.token}` : `${found.kind} ${found.token}`;
  const text = matchingRows.length === 1
    ? `${matchingRows[0].name} is the published first-year mentor for ${label}: ${facts[0].value}.`
    : `${label} has ${matchingRows.length} published mentor record${matchingRows.length === 1 ? "" : "s"} in the official roster. They are shown separately and not merged: ${matchingRows.map((r) => r.name).join(", ")}.`;
  return baseAnswer("mentor", text + " Mentor names, phones and venues come only from the official Applied Sciences section roster.",
    {
      facts,
      sources: [SRC.roster(), SRC.faculty()],
      actions: [
        ...matchingRows.slice(0, 3).map((row) => ({ label: `${row.name} profile`.slice(0, 32), href: `#/teachers?q=${encodeURIComponent(row.name)}&open=${encodeURIComponent(row.key)}` })),
        { label: "Student directory", href: "#/students" }
      ]
    });
}

/* Backwards-compatible entry point for mentor, subject-teacher and published-name lookups. */
function answerTeachers(q, profile, now, info) {
  const wantsMentor = hasAny(q, ["my mentor", "my menter", "mentor", "mentors", "mentoring"]);
  const mentorGroup = findMentorGroupToken(q);
  if (mentorGroup && (wantsMentor || hasAny(q, ["who is", "who are", "who mentors", "in charge"]))) {
    if (mentorGroup.token || hasAny(q, ["mentor", "mentors", "mentoring"])) {
      const res = answerMentorGroup(q);
      if (res) return res;
    }
  }
  if (wantsMentor && !(mentorGroup && hasAny(q, ["mentor of", "mentor for", "who mentors", "who is the mentor"]))) {
    if (!profile) return baseAnswer("mentor", "Set up your profile to see your mentor from the official first-year section list.", { actions: [{ label: "Set up profile", href: "#/welcome" }], sources: [SRC.roster()] });
    const mFacts = [];
    if (profile.mentor) mFacts.push({ label: "Mentor", value: profile.mentor });
    if (profile.mentorPhone) mFacts.push({ label: "Mentor phone", value: profile.mentorPhone });
    if (profile.venue) mFacts.push({ label: "Venue", value: profile.venue });
    if (profile.academicGroup || profile.group) mFacts.push({ label: "Mentoring group", value: profile.academicGroup || profile.group });
    mFacts.push({ label: "Source", value: "Official first-year section roster" });
    return baseAnswer("mentor", profile.mentor ? `Your mentor is ${profile.mentor}${profile.mentorPhone ? `, official roster phone ${profile.mentorPhone}` : ""}${profile.venue ? `, with mentor-group venue ${profile.venue}` : ""} (section ${profile.section || "—"}, group ${profile.academicGroup || profile.group || "—"}).` : "No mentor is stored in your profile yet. Look up your section in the student directory to fill it from the official roster.",
      { facts: profile.mentor ? mFacts : [], sources: [SRC.roster()], actions: [{ label: "Open student directory", href: "#/students" }] });
  }

  const toks = tokens(q, true);
  const explicitGroup = toks.map((t) => t.toUpperCase()).find((t) => data.timetable?.subGroups?.[t] || data.timetable?.classGroups?.[t]);
  if (mentorGroup && explicitGroup === mentorGroup.token && !wantsMentor) return null;
  const group = explicitGroup || (profile ? profileSelectionGroup(profile) : null);

  const scheduleEntries = group ? scheduleForGroup(group, profile).entries : [];
  const subj = pickSubjectEntries(scheduleEntries, q);
  if (subj.length) {
    const byTeacher = new Map();
    for (const e of subj) {
      if (!byTeacher.has(e.teacher)) byTeacher.set(e.teacher, []);
      byTeacher.get(e.teacher).push(e);
    }
    const subject = subj[0].subject;
    const phones = [];
    const teacherFacts = [...byTeacher.entries()].map(([t, list]) => {
      const row = teacherRowForPublishedLabel(t);
      const rowPhones = row ? teacherPhoneEntries(row) : [];
      if (rowPhones.length) phones.push({ name: row.name, phone: rowPhones.map((p) => p.value).join(", ") });
      const directoryNote = row && normalizeTeacherName(row.name) !== normalizeTeacherName(t) ? ` · Directory: ${row.name}` : "";
      return { label: t, value: list.map((e) => `${e.day} ${formatRange(e.start, e.end)} · ${e.room} · ${typeWord(e.type)}`).join("; ") + (rowPhones.length ? ` · Official phone: ${rowPhones.map((p) => p.value).join(", ")}` : "") + directoryNote };
    });
    const phoneText = phones.length ? ` Official published contact${phones.length === 1 ? "" : "s"}: ${phones.map((p) => `${p.name} ${p.phone}`).join("; ")}.` : "";
    const firstRow = teacherRowForPublishedLabel([...byTeacher.keys()][0]);
    const actions = [{ label: "Open teachers & mentors", href: "#/teachers?q=" + encodeURIComponent([...byTeacher.keys()][0]) }];
    if (firstRow) actions.unshift({ label: "Open teacher profile", href: `#/teachers?q=${encodeURIComponent(firstRow.name)}&open=${encodeURIComponent(firstRow.key)}` });
    actions.push({ label: "Open faculty directory", href: "#/faculty?q=" + encodeURIComponent([...byTeacher.keys()][0].split(/\s+/).pop()) });
    return baseAnswer("teachers", `${subject} for ${group} is taught by ${[...byTeacher.keys()].join(", ")} in the official timetable.${phoneText} Full office/roster contacts are in the faculty directory and Teachers & mentors view.`,
      { facts: teacherFacts, sources: [SRC.timetable(), SRC.faculty(), SRC.roster()], actions });
  }

  // "who teaches <subject>" without timetable match
  if (hasAny(q, ["who teaches", "who is teaching", "teacher of", "faculty for", "professor for"])) {
    const hints = subjectNamesFromQuestion(q);
    const code = extractCode(q);
    if (hints.length || code) {
      const course = code ? courseByCode(code) : null;
      const hintLabels = { chem: "Chemistry", phys: "Physics", physics: "Physics", math: "Mathematics", econ: "Economics", english: "English", comm: "Communication", electrical: "Electrical", drawing: "Engineering Graphics", workshop: "Workshop", manufacturing: "Manufacturing Practices", programming: "Programming", python: "Python", mentoring: "Mentoring", statistics: "Statistics", prob: "Probability" };
      const label = hintLabels[hints[0]] || hints[0] || `${code}${course?.title ? ` (${course.title})` : ""}`;
      const reason = code
        ? `The official timetable snapshot for ${group || "your group"} has no class listed under ${code}${course?.title ? ` (${course.title})` : ""}, so I can't name a teacher for it.`
        : `I can't map “${label}” to a teacher with certainty${group ? ` in group ${group}` : ""}.`;
      return baseAnswer("teachers", `${reason} Subject-to-teacher mappings come only from the timetable for your group; try asking with a subject listed in your timetable, or search the faculty directory by name or department.`,
        { facts: course ? [{ label: "Course", value: `${course.code} · ${course.title || ""}`.trim() }] : [],
          sources: [SRC.timetable(), SRC.faculty()], actions: [{ label: "Open faculty directory", href: "#/faculty" }, { label: "Open teachers & mentors", href: "#/teachers" }, ...(code ? [{ label: "Open syllabus", href: "#/syllabus?code=" + encodeURIComponent(code) }] : [])] });
    }
  }
  return null;
}

function hasExplicitTeacherCue(q) {
  const n = norm(q);
  return /(^|\s)(dr|prof|professor|er|teacher|teachers|faculty|mentor|mentors|lecturer)(\s|$)/.test(n);
}

function answerTeacherNotFound(q) {
  const label = String(q || "").replace(/\s+/g, " ").trim().slice(0, 90) || "that name";
  return baseAnswer("teachers",
    `No verified teacher/mentor record matched “${label}” in the official faculty directory, timetable snapshot or Applied Sciences mentor roster. Pulse won't guess a name, phone number, office or timetable. Try the full published name or browse Teachers & mentors.`,
    {
      facts: [{ label: "Teacher / mentor record", value: "No verified match in the local official sources" }],
      sources: [SRC.faculty(), SRC.timetable(), SRC.roster()],
      actions: [{ label: "Open teachers & mentors", href: "#/teachers" }, { label: "Open faculty directory", href: "#/faculty" }]
    });
}

function answerTeacherLookup(q, now, info, profile = null) {
  if (hasAny(q, ["my mentor", "my menter"])) return null;
  if (hasAny(q, ["who teaches", "who is teaching", "teacher of", "faculty for", "professor for"])) return null;
  const roleRes = answerRoles(q);
  if (roleRes) return roleRes;
  const listRes = answerTeacherList(q, profile);
  if (listRes) return listRes;
  const mentorGroup = findMentorGroupToken(q);
  if (mentorGroup && /\bmentor(?:s|ing)?\b/.test(norm(q))) {
    const res = answerMentorGroup(q);
    if (res) return res;
  }
  const rows = resolveTeacherMatches(q);
  if (rows.length) return answerTeacherMatches(rows, q, now, info);
  if (hasExplicitTeacherCue(q) && !hasAny(q, ["hod", "head of department", "head of the department", "department", "dept"])) return answerTeacherNotFound(q);
  return null;
}

async function answerPapers(q) {
  const wantsOfficial = hasAny(q, ["official", "question bank", "question banks", "qb"]);
  const askedCode = extractCode(q);
  const toks = askedCode ? [] : tokens(q).filter((t) => !["paper", "papers", "previous", "year", "years", "question", "questions", "bank", "banks", "pyq", "pyqs", "past", "old", "archive", "download", "find", "get", "for", "of", "subject", "exam", "official", "qb", "me", "show", "list"].includes(t));
  const query = askedCode || toks.join(" ");
  let arc;
  try { arc = await loadArchive(); } catch { arc = null; }
  const official = data.officialPapers?.papers || [];
  const oMatches = query ? official.filter((p) => `${p.title} ${p.department}`.toLowerCase().includes(query) || toks.every((t) => `${p.title} ${p.department}`.toLowerCase().includes(t))) : official;
  if (wantsOfficial && oMatches.length) {
    const top = oMatches.slice(0, 6);
    return baseAnswer("papers", `${oMatches.length} official question bank${oMatches.length === 1 ? "" : "s"} match${oMatches.length === 1 ? "es" : ""}${query ? ` “${query}”` : ""}. These are official department PDFs opened from their source.`,
      { facts: top.map((p) => ({ label: p.department, value: p.title })), sources: [SRC.papers()], actions: top.slice(0, 4).map((p) => ({ label: p.title.slice(0, 30), href: p.url, external: true })) });
  }
  if (arc && (toks.length || askedCode)) {
    const exact = [];
    const broad = [];
    const codeRe = askedCode ? new RegExp(`(^|[^a-z0-9])${askedCode}([^0-9]|$)`, "i") : null;
    for (const s of arc.sessions || []) {
      for (const [id, label] of s.items || []) {
        const hay = String(label).toLowerCase();
        const hit = codeRe ? codeRe.test(label) : toks.every((t) => hay.includes(t));
        if (!hit) continue;
        const rec = { id, label, session: s.name };
        if (codeRe) exact.push(rec); else broad.push(rec);
        if (broad.length + exact.length >= 60) break;
      }
      if (broad.length + exact.length >= 60) break;
    }
    const matches = codeRe && exact.length ? exact : (codeRe ? [] : broad);
    if (matches.length) {
      const top = matches.slice(0, 6);
      return baseAnswer("papers", `Found ${matches.length >= 60 ? "60+" : matches.length} matching paper${matches.length === 1 ? "" : "s"} in the previous-year archive for “${query}”. Papers open from the archive's public Drive snapshot; Pulse doesn't host copies.`,
        { facts: top.map((m) => ({ label: m.session, value: m.label })), sources: [SRC.archive(), SRC.papers()],
          actions: [{ label: "Open paper archive", href: "#/papers?q=" + encodeURIComponent(query) }, ...top.slice(0, 3).map((m) => ({ label: `Drive: ${m.label}`.slice(0, 34), href: `https://drive.google.com/file/d/${m.id}/view`, external: true }))] });
    }
  }
  if (!arc) return baseAnswer("papers", "The previous-year archive isn't loaded (you may be offline), so I can't search it right now. Official question banks and the syllabus remain available offline.", { sources: [SRC.papers()], actions: [{ label: "Open papers", href: "#/papers" }] });
  return baseAnswer("papers", query ? `No question-bank title or previous-year paper label matched “${query}”. Try a short course code like BSC101 or a subject keyword, or browse the archive by session.` : `${official.length} official question banks are indexed, and the previous-year archive holds ${arc.total || 0} papers across ${(arc.sessions || []).length} sessions.`,
    { sources: [SRC.papers(), SRC.archive()], actions: [{ label: "Browse papers", href: "#/papers" }] });
}

/* ==========================================================================
   Newer natural-language intents (all deterministic + data-backed)
   ========================================================================== */
function answerFreePeriods(q, profile, now, info) {
  const { group, entries } = scheduleFor(profile, q);
  if (!group) {
    return baseAnswer("timetable", "I need your timetable group to check free periods. Set up your profile, or ask with a group code like “ECB1 free periods today”.",
      { actions: [{ label: "Set up profile", href: "#/welcome" }, { label: "Open timetable", href: "#/timetable" }], sources: [SRC.timetable()] });
  }
  if (!entries.length) {
    return baseAnswer("timetable", `The official timetable snapshot has no readable entries for group ${group}, so I can't compute free periods for it.`,
      { sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }
  const todayIso = dateISO(now);
  const breakState = postExamBreak(profile, now);
  if (breakState?.active) {
    const facts = [{ label: "Classes", value: "Not in session" }];
    if (breakState.mode === "between") facts.push({ label: "College opens", value: breakState.startShort });
    return baseAnswer("timetable", `${breakScheduleText(breakState)} Classes are not in session, so there are no live between-class gaps today; the published weekly timetable for ${group} is reference only.`, {
      facts,
      sources: [SRC.timetable(), SRC.academicCalendar()],
      actions: [{ label: "Semester wrap-up", href: "#/exams" }, { label: "Academic calendar", href: "#/notices?tab=calendar" }],
      followups: ["When does next semester start?", "Latest notices"]
    });
  }
  const holidayToday = (data.campus?.holidays || []).find((h) => h.date === todayIso);
  if (holidayToday) return baseAnswer("timetable", `Today is ${holidayToday.name} (institute holiday), so no classes are scheduled and there are no class gaps.`, { sources: [SRC.holidays(), SRC.timetable()] });
  if (!info.isTeachingDay) return baseAnswer("timetable", `Today is ${info.dayName} — Sunday has no scheduled classes.`, { sources: [SRC.timetable()] });
  const today = classesOn(entries, info.dayName);
  if (!today.length) {
    return baseAnswer("timetable", `No classes are listed for ${group} on ${info.dayName}, so there are no between-class gaps today.`,
      { sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }] });
  }
  const gaps = [];
  for (let i = 0; i < today.length - 1; i++) {
    const a = today[i], b = today[i + 1];
    if (b.start - a.end >= 10) gaps.push({ start: a.end, end: b.start, after: a, before: b, minutes: b.start - a.end });
  }
  const facts = [
    ...gaps.map((g) => ({ label: `Free · ${Math.round(g.minutes)} min`, value: `${formatRange(g.start, g.end)} after ${g.after.subject} (${g.after.room}) · before ${g.before.subject} (${g.before.room})` })),
    ...today.map((e) => ({ label: `Class · ${formatRange(e.start, e.end)}`, value: `${e.subject} · ${e.room} · ${e.teacher}` }))
  ];
  const text = gaps.length
    ? `You have ${gaps.length} free gap${gaps.length === 1 ? "" : "s"} of 10 minutes or more between classes today for ${group} (${today.length} classes listed).`
    : `No gap of 10 minutes or more between classes is listed today for ${group} (${today.length} class${today.length === 1 ? "" : "es"}).`;
  return baseAnswer("timetable", text + " Only gaps between listed classes are inferred — time before the first class or after the last isn't treated as free.",
    { facts, sources: [SRC.timetable()], actions: [{ label: "Open timetable", href: "#/timetable" }], followups: ["What classes do I have today?", "When is my next class?", "Which day is lightest this week?"] });
}

function answerBriefing(q, profile, now, info) {
  const parts = [];
  const facts = [];
  const sources = [];
  const actions = [];
  const todayIso = dateISO(now);
  const holidayToday = (data.campus?.holidays || []).find((h) => h.date === todayIso);

  if (holidayToday) {
    parts.push(`Today is ${holidayToday.name} (institute holiday), so no classes are scheduled.`);
    facts.push({ label: "Today", value: `${holidayToday.name} · holiday` });
    sources.push(SRC.holidays());
  } else if (profile) {
    const breakState = postExamBreak(profile, now);
    if (breakState?.active) {
      parts.push(`${breakScheduleText(breakState)} No classes are in session, so the weekly timetable is reference only.`);
      facts.push({ label: "Classes", value: breakState.mode === "between" ? "Not in session — semester break" : "Not in session — exams complete" });
      if (breakState.mode === "between") {
        facts.push({ label: "College opens", value: breakState.startShort });
        parts.push(`College opens ${breakState.startLong}${breakState.daysToStart === 0 ? " (today)" : ` (in ${breakState.daysToStart} day${breakState.daysToStart === 1 ? "" : "s"})`}.`);
      }
      sources.push(SRC.timetable(), SRC.academicCalendar());
      actions.push({ label: "Semester wrap-up", href: "#/exams" }, { label: "Academic calendar", href: "#/notices?tab=calendar" });
    } else {
      const { group, entries } = scheduleFor(profile, q);
      if (!group) {
        parts.push("Set up your timetable group for class-specific items.");
        actions.push({ label: "Set up profile", href: "#/welcome" });
        sources.push(SRC.timetable());
      } else if (!entries.length) {
        parts.push(`The timetable snapshot has no readable entries for ${group}.`);
        sources.push(SRC.timetable());
      } else if (!info.isTeachingDay) {
        parts.push(`Today is ${info.dayName} — no classes are scheduled.`);
        sources.push(SRC.timetable());
      } else {
        const found = findClassNowOrNext(entries, now);
        const today = classesOn(entries, info.dayName);
        if (found.ongoing) {
          parts.push(`You're in ${found.ongoing.subject} now (${formatRange(found.ongoing.start, found.ongoing.end)}) in ${found.ongoing.room} with ${found.ongoing.teacher}.`);
          facts.push({ label: "Now", value: fmtEntryLine(found.ongoing) });
        } else if (found.next && found.next.offsetDays === 0) {
          parts.push(`Next up for ${group} today: ${found.next.entry.subject} at ${formatRange(found.next.entry.start, found.next.entry.end)} in ${found.next.entry.room} with ${found.next.entry.teacher}. ${today.length === 1 ? "1 class is" : `${today.length} classes are`} listed today.`);
          facts.push({ label: "Next class", value: fmtEntryLine(found.next.entry) });
        } else if (today.length) {
          parts.push(`Today's ${today.length} class${today.length === 1 ? "" : "es"} for ${group} are finished.`);
        } else {
          parts.push(`No classes are listed for ${group} today (${info.dayName}).`);
        }
        if (found.next && found.next.offsetDays > 0) {
          const when = found.next.offsetDays === 1 ? "tomorrow" : dateLabel(dateISO(found.next.date), { weekday: "long", day: "numeric", month: "short" });
          parts.push(`Your next class after today is ${found.next.entry.subject} ${when} at ${formatRange(found.next.entry.start, found.next.entry.end)} in ${found.next.entry.room}.`);
          facts.push({ label: "Next class", value: fmtEntryLine(found.next.entry) });
        }
        sources.push(SRC.timetable());
        actions.push({ label: "Open timetable", href: "#/timetable" });
      }
    }
  } else {
    parts.push("Set up your profile for class and exam personalisation.");
    actions.push({ label: "Set up profile", href: "#/welcome" });
    sources.push(SRC.timetable(), SRC.roster());
  }

  if (profile) {
    const ex = examsForProfile(profile);
    const nextExam = ex.provisional.filter((e) => e.date >= todayIso)[0] || null;
    if (nextExam) {
      const d = daysUntil(nextExam.date, now);
      const when = d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
      parts.push(`Next provisional exam: ${nextExam.subject}${nextExam.code ? ` (${nextExam.code})` : ""} ${when}${d > 0 ? ` on ${dateLabel(nextExam.date, { weekday: "short", day: "numeric", month: "short" })}` : ""}.`);
      facts.push({ label: "Next exam", value: `${nextExam.date} · ${nextExam.subject}${nextExam.code ? ` (${nextExam.code})` : ""} · ${nextExam.sessionRaw || nextExam.session || "session TBA"}` });
      sources.push(SRC.datesheet());
      actions.push({ label: "Open exams", href: "#/exams" });
    }
  }

  const hol = nextHoliday(now);
  if (hol) {
    const d = daysUntil(hol.date, now);
    parts.push(`Next holiday: ${hol.name} on ${dateLabel(hol.date, { weekday: "long", day: "numeric", month: "long" })}${d === 0 ? " (today)" : d > 0 ? ` (in ${d} day${d === 1 ? "" : "s"})` : ""}.`);
    facts.push({ label: "Next holiday", value: `${hol.date} · ${hol.name}` });
    sources.push(SRC.holidays());
    actions.push({ label: "Holiday list", href: "#/notices" });
  }

  const latest = [...(data.notices?.notices || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];
  if (latest) {
    parts.push(`Latest notice: “${latest.title}” (${latest.date || "date not printed"}, ${latest.source}).`);
    facts.push({ label: "Latest notice", value: latest.title });
    sources.push(SRC.notices());
    actions.push({ label: "Open notices", href: "#/notices" });
  }

  if (!parts.length) {
    return baseAnswer("briefing", "I don't have enough verified local data loaded to build a brief right now. Try refreshing the app while online.", { sources: [SRC.web()] });
  }
  const dateText = now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return baseAnswer("briefing", `Campus brief for ${dateText}: ${parts.join(" ")}`,
    { facts, sources: dedupeSources(sources), actions, followups: ["When is my next class?", "When is my next exam?", "Do I have free periods today?", "Latest notices"] });
}

function answerFirstYearOverview(q, profile) {
  const fy = data.firstYear;
  if (!fy || !fy.semesters) return null;
  const n = norm(q);
  const asksSem2 = /\bsem(ester)?[- ]?2\b/.test(n) || hasAny(q, ["second semester", "2nd sem"]);
  const asksSem1 = /\bsem(ester)?[- ]?1\b/.test(n) || hasAny(q, ["first semester", "1st sem"]);
  const broad = hasAny(q, ["first year", "first-year", "1st year", "fresher", "first year scheme"]);
  let sems = [];
  if (asksSem2) sems = [2];
  else if (asksSem1) sems = [1];
  else if (broad) sems = [1, 2];
  else if (profile?.semester && [1, 2].includes(Number(profile.semester))) sems = [Number(profile.semester)];
  else sems = [1, 2];

  const facts = [];
  const lines = [];
  for (const sem of sems) {
    const groups = fy.semesters[String(sem)] || {};
    for (const [gname, g] of Object.entries(groups)) {
      const codes = g.courses || [];
      const titles = codes.map((code) => {
        const c = courseByCode(code);
        return c ? `${code} ${c.title} (${c.credits} cr)` : code;
      });
      facts.push({ label: `Sem ${sem} · ${gname} group`, value: `${g.credits} credits · ${codes.length} courses · ${titles.join("; ")}` });
      lines.push(`Semester ${sem} ${gname} group: ${g.credits} credits across ${codes.length} courses (${codes.join(", ")}).`);
    }
  }
  if (!lines.length) return null;
  return baseAnswer("syllabus", `From the official first-year B.Tech scheme${fy.schemeYear ? ` (${fy.schemeYear})` : ""}: ${lines.join(" ")} Detailed pages for every course are in the syllabus view.`,
    { facts, sources: [SRC.scheme(), SRC.syllabus()], actions: [{ label: "Open first-year syllabus", href: "#/syllabus" }], followups: ["Syllabus of BSC101", "Syllabus of BSC102"] });
}

function answerIdentifiers(q, profile) {
  const asksIdCard = hasAny(q, ["id card", "identity card", "id-card"]);
  const verifiedUrn = profile ? urnForStudent({ crn: profile.crn, reg: profile.reg }) : "";
  const urnCount = Object.keys(data.roster?.urnMap || {}).length;
  const facts = [];
  if (profile) {
    facts.push({ label: "CRN (College Roll No.)", value: profile.crn || "Not saved" });
    facts.push({ label: "Registration number", value: profile.reg || "Not saved" });
    facts.push({ label: "URN (University Roll No.)", value: verifiedUrn || profile.urn || "Not published in verified sources — not guessed" });
  } else {
    facts.push({ label: "Verified URN mappings", value: `${urnCount} loaded in this snapshot` });
  }
  const base = "Registration number is issued at admission, CRN (College Roll No.) comes with your branch/section, and URN (University Roll Number) is assigned by the university (IKGPTU/PTU) after verification and printed on your ID card. They are three different identifiers — Pulse never derives one from another. ";
  const verifiedLine = urnCount
    ? `${urnCount} verified CRN→URN mapping${urnCount === 1 ? " is" : "s are"} included in this snapshot from verified sources; unmatched students stay "not published" and are never guessed. `
    : "No verified CRN→URN mapping is loaded in this snapshot; URNs are not guessed. ";
  const profileUrnLine = profile?.crn
    ? verifiedUrn
      ? `For your saved CRN ${profile.crn}, the verified URN is ${verifiedUrn}. `
      : `For your saved CRN ${profile.crn}, no verified URN is available (not published — left blank rather than guessed). `
    : "No profile is saved, so a personal URN cannot be looked up. ";
  if (asksIdCard) {
    return baseAnswer("identifiers", base + verifiedLine + profileUrnLine + "Check the official ID-card notices on the Notices page for ID-card status and instructions.",
      { facts, sources: [SRC.roster(), SRC.notices()], actions: [{ label: "Open notices", href: "#/notices" }, { label: "Student directory", href: "#/students" }], followups: ["Latest notices"] });
  }
  const askedUrn = hasAny(q, ["urn", "university roll"]);
  const text = base + (askedUrn
    ? verifiedLine + profileUrnLine
    : "Name, CRN, registration number and section can be searched in the student directory; URN lookup works only when a verified mapping exists in this snapshot.");
  return baseAnswer("identifiers", text, { facts, sources: [SRC.roster()], actions: [{ label: "Student directory", href: "#/students" }, profile ? { label: "Open settings", href: "#/settings" } : { label: "Set up profile", href: "#/welcome" }], followups: ["Latest notices", "Syllabus of BSC101"] });
}

function answerDepartment(q) {
  const depts = data.campus?.departments || [];
  if (!depts.length) return null;
  if (hasAny(q, ["departments", "department list", "all departments", "list of departments", "list departments"])) {
    const onlyList = tokens(q).every((t) => ["department", "departments", "list", "all", "show", "me", "the", "of"].includes(t));
    if (onlyList) {
      return baseAnswer("department", `The campus module lists ${depts.length} departments with official HoD/contact data from their department pages:`,
        { facts: depts.map((d) => ({ label: d.short || d.id, value: `${d.name} · HoD: ${d.hod?.name || "not printed"}` })),
          sources: [SRC.web()], actions: [{ label: "Open downloads/portals", href: "#/downloads" }] });
    }
  }
  const toks = tokens(q, true).filter((t) => !["hod", "hods", "head", "of", "department", "departments", "dept", "who", "is", "the", "contact", "email", "phone", "website", "about", "show", "me", "give", "details", "detail", "list", "all"].includes(t));
  const aliases = { ce: "ce", civil: "ce", cse: "cse", cs: "cse", computer: "cse", ece: "ece", ec: "ece", electronics: "ece", electrical: "ee", ee: "ee", it: "it", information: "it", me: "me", mechanical: "me", mba: "mba", mca: "mca", applied: "applied", as: "applied", science: "applied", architecture: "architecture", arch: "architecture" };
  let found = null;
  for (const t of toks) {
    const low = t.toLowerCase();
    if (aliases[low]) { found = depts.find((d) => d.id === aliases[low]); if (found) break; }
    const byShort = depts.find((d) => String(d.short || "").toLowerCase() === low);
    if (byShort) { found = byShort; break; }
    const byId = depts.find((d) => String(d.id || "").toLowerCase() === low);
    if (byId) { found = byId; break; }
  }
  if (!found) {
    for (const d of depts) {
      if (toks.some((t) => t.length >= 4 && (d.name.toLowerCase().includes(t) || d.id.toLowerCase().includes(t)))) { found = d; break; }
    }
  }
  if (!found) return null;
  const h = found.hod || {};
  const facts = [{ label: "HoD", value: h.name || "Not printed" }];
  if (h.email) facts.push({ label: "Email", value: h.email });
  if (h.phone) facts.push({ label: "Office phone", value: h.phone });
  const link = h.sourceUrl || found.homepage || "";
  if (link) facts.push({ label: "Department website", value: link, url: link });
  const asksContact = hasAny(q, ["contact", "email", "phone", "website", "homepage"]) && !hasAny(q, ["hod", "head", "who is", "who heads"]);
  const text = asksContact
    ? `Official contact details for ${found.name} (${found.short}): HoD ${h.name || "not printed"}${h.email ? `, email ${h.email}` : ""}${h.phone ? `, office phone ${h.phone}` : ""}. Links open the official department page; Pulse lists only officially published office/roster contacts.`
    : `${h.name || "The HoD"} is listed as HoD of ${found.name} (${found.short}) on the official department page${h.email ? ` (email ${h.email})` : ""}.`;
  return baseAnswer("department", text, { facts, sources: [src("Official department page", link || "https://gndec.ac.in/")], actions: [...(link ? [{ label: "Open department page", href: link, external: true }] : []), { label: "Faculty directory", href: "#/faculty" }], followups: ["Faculty directory", "Latest notices"] });
}

function answerDownloads(q) {
  const downloads = data.campus?.downloads || [];
  if (!downloads.length) return null;
  const toks = tokens(q).filter((t) => !["download", "downloads", "form", "forms", "link", "links", "where", "find", "get", "can", "i", "my", "official", "website", "online", "portal", "portals", "document", "documents", "pdf", "apply", "application", "available"].includes(t));
  let matches = downloads;
  if (toks.length) {
    const all = downloads.filter((d) => { const hay = `${d.title} ${d.category || ""}`.toLowerCase(); return toks.every((t) => hay.includes(t)); });
    const any = downloads.filter((d) => { const hay = `${d.title} ${d.category || ""}`.toLowerCase(); return toks.some((t) => hay.includes(t)); });
    matches = all.length ? all : any;
  }
  if (!matches.length) {
    return baseAnswer("downloads", `No official download title matched “${toks.join(" ")}”. Browse all ${downloads.length} forms/documents in the Downloads view; links open the official GNDEC source.`,
      { sources: [SRC.downloads()], actions: [{ label: "Open downloads", href: "#/downloads" }] });
  }
  const top = matches.slice(0, 6);
  const text = toks.length
    ? `Found ${matches.length} official download${matches.length === 1 ? "" : "s"} matching “${toks.join(" ")}”:`
    : `${downloads.length} official forms and documents are indexed; showing ${top.length}:`;
  return baseAnswer("downloads", text + " Links open the official GNDEC files — verify you have the latest version there.",
    { facts: top.map((d) => ({ label: d.category || "Official download", value: d.title, url: d.url })),
      sources: [SRC.downloads()], actions: [{ label: "Open downloads", href: "#/downloads" }, ...top.slice(0, 4).filter((d) => d.url).map((d) => ({ label: d.title.replace(/\s+/g, " ").slice(0, 34), href: d.url, external: true }))] });
}

/* ==========================================================================
   Verified campus locations
   Answers come only from public/data/locations.json (official pages/PDFs).
   Unknown, partial and unpublished locations are reported honestly.
   ========================================================================== */
const LOCATION_HARD_BLOCK = [
  "download", "downloads", "form", "forms", "bonafide", "certificate", "certificates", "proforma",
  "fee structure", "fees", "fee", "notice", "notices", "syllabus", "papers", "paper", "question bank",
  "datesheet", "date sheet", "result", "results", "holiday", "holidays", "calendar", "timetable", "time table",
  "schedule", "class", "classes", "lecture", "lectures", "free", "busy", "in use", "occupied",
  "vacant", "available", "status", "right now", "profile", "briefing", "brief me", "mentor", "who teaches"
];
const LOCATION_TOPIC_STOP = new Set([
  "where", "wheres", "is", "are", "the", "a", "an", "of", "in", "on", "at", "for", "to", "from",
  "located", "location", "address", "please", "tell", "me", "can", "i", "know", "find", "get",
  "exact", "college", "gndec", "campus"
]);
const LOCATION_INFO_CUES = [
  "phone", "phones", "number", "numbers", "contact", "contacts", "email", "timing", "timings",
  "hours", "open", "close", "closes", "warden", "caretaker", "mess", "food", "facility", "facilities",
  "what is", "whats", "tell me about", "details", "info", "information", "is there a", "is there any",
  "does the college have", "do we have"
];

function locationSourcesFromEvidence(evidence = [], fallbackIds = []) {
  const list = [];
  for (const e of evidence) if (e?.url) list.push(src(e.label || "GNDEC official source", e.url));
  for (const id of fallbackIds) {
    const s = locationSourceById(id);
    if (s?.url) list.push(src(s.label || "GNDEC official source", s.url));
  }
  if (!list.length) list.push(SRC.locations());
  return dedupeSources(list);
}

function locationTopicPhrase(raw) {
  return norm(raw).split(/\s+/).filter((t) => t && !LOCATION_TOPIC_STOP.has(t)).join(" ");
}

function hasLocationCue(q) {
  const n = norm(q);
  if (!n) return false;
  return /\b(where|wheres|located|location|address|floor|block|building|directions?|reach|map|maps|coordinates?|nearest|way|situated|route|routes|shortest|fastest|stairs?|staircase|lift|lifts|elevator|ramp|ramps|wheelchair|accessible|accessibility|step-?free|wayfinding|landmark|nearby)\b/.test(n) ||
    /\bhow (?:do|can|to) (?:i )?(?:reach|get to|go to|walk to|get)\b/.test(n) ||
    hasAny(q, ["how far", "campus map", "college map"]);
}

function isPureLocationQuestion(raw) {
  const n = norm(raw);
  if (!n || !hasLocationCue(raw)) return false;
  if (hasAny(raw, LOCATION_HARD_BLOCK)) return false;
  if (hasAny(raw, ["exam", "exams", "datesheet", "date sheet", "holiday", "holidays", "notice", "syllabus", "paper", "papers", "download", "downloads", "form", "forms", "merit", "result", "results"])) return false;
  return true;
}

function matchLocationPlace(raw) {
  const direct = findLocationPlace(raw);
  if (direct) return direct;
  const topic = locationTopicPhrase(raw);
  if (topic && topic !== norm(raw)) return findLocationPlace(topic);
  return null;
}

function findLocationRoomCandidate(raw) {
  const direct = findLocationRoom(raw);
  if (direct) return { room: direct };
  const cleaned = String(raw || "").replace(/\b(where|wheres|is|are|the|a|an|located|location|please|tell|me|about|of|in|on|at|room|classroom|class room|number|no|block|floor|building|exact|gndec|college|campus|can|i|find|get|to|know)\b/gi, " ").replace(/\s+/g, " ").trim();
  if (cleaned) {
    const r = findLocationRoom(cleaned);
    if (r) return { room: r };
  }
  const rawNorm = norm(raw);
  if (rawNorm) {
    for (const room of locationDataset().rooms) {
      const keys = [room.room, room.name, ...(room.aliases || []), ...(room.timetableRooms || [])].map((x) => norm(x)).filter(Boolean);
      if (keys.some((k) => k.length >= 3 && new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(rawNorm))) return { room };
    }
  }
  const codes = String(raw || "").toUpperCase().match(/\b[A-Z]{1,2}-?\d{1,3}[A-Z]?\b/g) || [];
  for (const code of codes) {
    const r = findLocationRoom(code);
    if (r) return { room: r };
  }
  const ttRoom = findRoomInQuestion(raw);
  if (ttRoom) {
    const mapped = findLocationByTimetableRoom(ttRoom);
    if (mapped) return { room: mapped, timetableName: ttRoom };
    return { timetableName: ttRoom };
  }
  return null;
}

function locationMapLinks(place) {
  const college = locationDataset().college;
  const list = (place?.mapLinks?.length ? place.mapLinks : college?.mapLinks) || [];
  return list.filter((m) => m?.url);
}

function answerPlaceLocation(place, q = "") {
  const college = locationDataset().college;
  const evidence = place.evidence || [];
  const sources = locationSourcesFromEvidence(evidence);
  const mapLinks = locationMapLinks(place);
  const facts = [];
  if (place.status === "not-published") {
    facts.push({ label: "Exact location / room / floor / block", value: "Not published in the checked official sources" });
  } else {
    facts.push({ label: "Published location", value: place.location || "See official source" });
  }
  for (const f of place.facts || []) facts.push({ label: f.label, value: f.value });
  const seenVals = new Set(facts.map((f) => String(f.value || "")));
  for (const c of place.contacts || []) {
    const val = String(c.value || "");
    if (!val || seenVals.has(val) || [...seenVals].some((v) => v.includes(val))) continue;
    seenVals.add(val);
    facts.push({ label: c.label || (c.type === "phone" ? "Phone" : c.type === "email" ? "Email" : "Link"), value: val, ...(c.type === "url" ? { url: val } : {}) });
  }
  if (place.id === "admission-cell" && college?.address) facts.push({ label: "Campus address", value: college.address });
  const phoneBits = [...new Set((place.contacts || []).filter((c) => c.type === "phone" && c.value).map((c) => `${c.value}${c.label ? ` (${c.label})` : ""}`))];
  let text;
  if (place.status === "not-published") {
    text = `${place.name}: ${place.summary || "Its exact location is not published in the checked official sources."}`;
    if (place.note) text += ` ${place.note}`;
    if (place.id === "admission-cell") {
      text += " Pulse will not guess a room, floor, gate side or block for the Admission Cell.";
      if (college?.address) text += ` The official campus address is ${college.address}.`;
    }
  } else {
    text = `${place.name}: ${place.location || place.summary}`;
    if (place.summary && !text.includes(place.summary)) text += ` ${place.summary}`;
    if (place.note) text += ` ${place.note}`;
  }
  if (phoneBits.length) text += ` Published phone contact${phoneBits.length === 1 ? "" : "s"}: ${phoneBits.join("; ")}.`;
  if (place.category === "hostel" && !/\b(1|2|4|5|one|two|four|five|boys|girls|tower)\b/.test(norm(q))) {
    text += " The published hostels are Hostel No. 1 (Boys), Hostel No. 2 (Boys), Hostel No. 4 (Girls) and Hostel No. 5 (Boys, Tower 1 & Tower 2) — ask by number for warden/caretaker contacts.";
  }
  const actions = [{ label: `Open ${place.name} in Locations`, href: `#/locations?place=${encodeURIComponent(place.id)}` }];
  for (const m of mapLinks.slice(0, 2)) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  const firstEv = evidence.find((e) => e?.url);
  if (firstEv && actions.length < 5) actions.push({ label: firstEv.label || "Official source", href: firstEv.url, external: true });
  const followups = place.id === "admission-cell"
    ? ["How do I reach GNDEC?", "Where is the Academic Section?", "Where is the Central Library?"]
    : ["Where is the admission cell?", "How do I reach GNDEC?", "Where is the Central Library?"];
  const res = baseAnswer("locations", text, { facts, sources, actions, followups });
  res._hints = { locationKind: "place", locationId: place.id, locationName: place.name };
  return res;
}

function answerDepartmentLocation(dept) {
  const evidence = dept.evidence || [];
  const sources = locationSourcesFromEvidence(evidence);
  const facts = [];
  if (dept.status === "published") {
    facts.push({ label: "Address", value: dept.address });
  } else {
    facts.push({ label: "Published address", value: dept.address });
    facts.push({ label: "Office room / floor / block", value: "Not published in the checked official sources" });
  }
  if (dept.floor) facts.push({ label: "Floor", value: dept.floor });
  if (dept.block) facts.push({ label: "Block", value: dept.block });
  for (const c of dept.contacts || []) {
    const val = String(c.value || "");
    if (!val) continue;
    const label = c.label || (c.type === "phone" ? "Phone" : c.type === "email" ? "Email" : "Link");
    facts.push({ label, value: val, ...(c.type === "url" ? { url: val } : {}) });
  }
  if (dept.website) facts.push({ label: "Department website", value: dept.website, url: dept.website });
  const phoneBits = [...new Set((dept.contacts || []).filter((c) => c.type === "phone" && c.value).map((c) => `${c.value}${c.label ? ` (${c.label})` : ""}`))];
  const emailBits = [...new Set((dept.contacts || []).filter((c) => c.type === "email" && c.value).map((c) => c.value))];
  let text;
  if (dept.status === "published") {
    text = `${dept.name} department${dept.short ? ` (${dept.short})` : ""} is at ${dept.address} according to its official department page.`;
  } else {
    text = `${dept.name} department${dept.short ? ` (${dept.short})` : ""}: the official sources publish “${dept.address}” and contact details, but do not publish an office room, floor or block. Pulse does not guess a floor or block.`;
  }
  if (phoneBits.length || emailBits.length) {
    const bits = [];
    if (phoneBits.length) bits.push(`phone ${phoneBits.join("; ")}`);
    if (emailBits.length) bits.push(`email ${emailBits.join(", ")}`);
    text += ` Published contact: ${bits.join("; ")}.`;
  }
  const actions = [{ label: `Open ${dept.name} in Locations`, href: `#/locations?dept=${encodeURIComponent(dept.id)}` }];
  if (dept.website) actions.push({ label: "Official department website", href: dept.website, external: true });
  const res = baseAnswer("locations", text, {
    facts, sources, actions,
    followups: ["Where is the Central Library?", "Where is the admission cell?", "How do I reach GNDEC?"]
  });
  res._hints = { locationKind: "department", locationId: dept.id, locationName: `${dept.name} department` };
  return res;
}

function roomDisplayLabel(room) {
  if (!room) return "";
  if (!room.room || room.room === room.name || norm(room.name).includes(norm(room.room))) return room.name;
  return `${room.name} (${room.room})`;
}

function answerRoomLocation(candidate) {
  const room = candidate.room;
  const label = roomDisplayLabel(room);
  const evidence = room.evidence || [];
  const sources = locationSourcesFromEvidence(evidence, room.source ? [room.source] : []);
  const evLabel = evidence[0]?.label || locationSourceById(room.source)?.label || "official GNDEC source";
  const facts = [{ label: "Room / lab", value: label }];
  if (room.status === "published") {
    facts.push({ label: "Location", value: room.location });
    if (room.floor) facts.push({ label: "Floor", value: room.floor });
    if (room.block) facts.push({ label: "Block", value: room.block });
  } else {
    facts.push({ label: "Published listing", value: room.location || "Listed in an official department source" });
    if (room.floor) facts.push({ label: "Floor", value: room.floor });
    if (room.block) facts.push({ label: "Block", value: room.block });
    facts.push({ label: "Complete floor / block position", value: "Not published in the checked official sources" });
  }
  if (room.kind) facts.push({ label: "Type", value: room.kind });
  if ((room.timetableRooms || []).length) facts.push({ label: "Timetable label(s)", value: room.timetableRooms.join(", ") });
  if (evidence[0]?.quote) facts.push({ label: "Published evidence", value: evidence[0].quote });
  let text;
  if (room.status === "published") {
    text = `${label} is at ${room.location} — published in the ${evLabel}.${room.note ? ` ${room.note}` : ""}`;
  } else {
    text = `${label}: ${room.location}.${room.details ? ` ${room.details}` : ""}${room.note ? ` ${room.note}` : ""} The checked official sources do not publish a complete floor/block position beyond this, so Pulse does not guess one.`;
  }
  const actions = [{ label: `Open ${room.name} in Locations`, href: `#/locations?room=${encodeURIComponent(room.id)}` }];
  const firstEv = evidence.find((e) => e?.url);
  if (firstEv) actions.push({ label: `Official source (${firstEv.label || "PDF"})`, href: firstEv.url, external: true });
  const res = baseAnswer("locations", text, {
    facts, sources, actions,
    followups: ["Where is the Central Library?", "Where is the admission cell?", "How do I reach GNDEC?"]
  });
  res._hints = { locationKind: "room", locationId: room.id, locationName: room.name };
  return res;
}

function answerTimetableRoomLocation(timetableName) {
  const locationRoom = findLocationByTimetableRoom(timetableName);
  if (locationRoom) return answerRoomLocation({ room: locationRoom, timetableName });
  const res = baseAnswer("locations",
    `${timetableName} is listed as a room in the official room timetable, but its floor, block or building is not published in the verified GNDEC campus-location sources checked. Pulse will not guess a direction.`,
    {
      facts: [
        { label: "Timetable room", value: timetableName },
        { label: "Floor / block / building", value: "Not published in the checked official location sources" }
      ],
      sources: [SRC.timetable(), SRC.locations()],
      actions: [
        { label: "Open campus locations", href: "#/locations" },
        { label: "Open room timetable", href: `#/rooms?q=${encodeURIComponent(timetableName)}` }
      ],
      followups: ["Where is the Central Library?", "How do I reach GNDEC?"]
    });
  res._hints = { locationKind: "room", locationName: timetableName };
  return res;
}

function answerCollegeLocation(flags = {}, q = "") {
  const college = locationDataset().college;
  if (!college) return null;
  const evidence = college.evidence || [];
  const sources = locationSourcesFromEvidence(evidence, ["contact", "prospectus"]);
  const facts = [{ label: "Address", value: college.address }];
  for (const p of college.phones || []) facts.push({ label: p.label || "College phone", value: p.value });
  if (college.principalEmail) facts.push({ label: "Principal email", value: college.principalEmail });
  let text;
  if (flags.reach) {
    text = `GNDEC is at ${college.address}. ${college.howToReach?.summary || ""}`.trim();
    if (college.howToReach?.train) text += ` ${college.howToReach.train}`;
    for (const d of college.howToReach?.distances || []) facts.push({ label: `Distance from ${d.from}`, value: d.distance });
  } else if (flags.phone) {
    text = `GNDEC's published campus contact: ${college.address}. Phones: ${(college.phones || []).map((p) => `${p.value}${p.label ? ` (${p.label})` : ""}`).join("; ")}.${college.principalEmail ? ` Principal email: ${college.principalEmail}.` : ""}`;
  } else {
    text = `GNDEC's published campus address is ${college.address}. Official phone numbers: ${(college.phones || []).map((p) => p.value).join(", ")}.${college.principalEmail ? ` Principal email: ${college.principalEmail}.` : ""} Two official map markers are published (Google and OpenStreetMap); use the map links below.`;
  }
  if ((flags.reach || flags.address) && (college.coordinates || []).length) {
    for (const c of college.coordinates) facts.push({ label: c.label || "Official map marker", value: `${c.lat}, ${c.lng}` });
  }
  if (hasAny(q, ["branch", "directory", "all phone", "phone list", "contact list", "all contact"])) {
    for (const b of college.branchContacts || []) facts.push({ label: b.label, value: b.phone });
  }
  const actions = [{ label: "Open campus locations", href: "#/locations" }];
  for (const m of (college.mapLinks || []).slice(0, 2)) if (m.url) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  const res = baseAnswer("locations", text, {
    facts, sources, actions,
    followups: ["How do I reach GNDEC?", "Where is the admission cell?", "Where is the Central Library?"]
  });
  res._hints = { locationKind: "college", locationName: "GNDEC campus" };
  return res;
}

/* ---------- Verified wayfinding / route honesty ---------- */
const LOCATION_WAYFINDING_NON_LOCATION = [
  "exam", "exams", "datesheet", "date sheet", "datesheets", "result", "results", "holiday", "holidays",
  "notice", "notices", "syllabus", "syllabi", "paper", "papers", "question bank", "download", "downloads",
  "form", "forms", "fee", "fees", "attendance", "timetable", "time table", "schedule", "free", "busy",
  "occupied", "vacant", "available", "status", "right now", "mentor", "profile", "briefing", "brief me", "who teaches"
];
const WAYFINDING_CUE_RE = /\b(?:route|routes|shortest|fastest|directions?|wayfinding|stairs?|staircase|lift|lifts|elevator|escalator|ramps?|wheelchair|accessible|accessibility|step-?free|which way|guide me|direct me)\b/;

function hasWayfindingCue(raw) {
  const n = norm(raw);
  if (!n) return false;
  if (hasAny(raw, LOCATION_WAYFINDING_NON_LOCATION)) return false;
  return WAYFINDING_CUE_RE.test(n) ||
    /\b(?:how (?:do|can|to) (?:i )?(?:get|go|walk)\s+to|how (?:do|can|to) (?:i )?reach|way\s+to|route\s+to|directions?\s+to)\b/.test(n) ||
    /\bfrom\s+.+\s+to\s+.+\b/.test(n) ||
    /\bbest\s+(?:way|route|path)\b/.test(n);
}

function locationPhraseIn(n, phrase) {
  const p = norm(phrase);
  if (!p) return false;
  return new RegExp(`(^|\\s)${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`).test(n);
}

function libraryLocationPlace() {
  return locationDataset().places.find((p) => p.id === "central-library") || null;
}

function matchLibraryAreas(raw) {
  const lib = libraryLocationPlace();
  if (!lib || !Array.isArray(lib.levels)) return [];
  const n = norm(raw);
  const hits = [];
  const seen = new Set();
  for (const level of lib.levels) {
    for (const area of level.areas || []) {
      const keys = [area.name, ...(area.aliases || [])].map(norm).filter(Boolean);
      const key = keys.find((k) => locationPhraseIn(n, k));
      if (!key) continue;
      const id = `${level.name}|${area.name}`;
      if (seen.has(id)) continue;
      seen.add(id);
      hits.push({ level: level.name, name: area.name, matched: key, note: area.note || "" });
    }
  }
  return hits;
}

function detectLibraryFloors(raw) {
  const n = norm(raw);
  const floors = [];
  if (/\bground floor\b|\bground level\b|\bground-floor\b/.test(n) ||
      (/\bground\b/.test(n) && /\b(?:library|opac|section|entrance|book|reference|reading)\b/.test(n) && !/\b(?:playground|grounds|football|hockey|cricket|sports|park)\b/.test(n))) {
    floors.push("Ground Floor");
  }
  if (/\b(?:first|1st) floor\b|\bground-first\b|\bupper floor\b/.test(n)) floors.push("First Floor");
  if (/\b(?:second|2nd) floor\b/.test(n)) floors.push("Second Floor");
  return [...new Set(floors)];
}

function isLibraryLocationContext(raw, context) {
  const n = norm(raw);
  if (matchLibraryAreas(raw).length) return true;
  if (/\b(?:central library|libraries|librarian|opac|reading room|book bank|e-library|elibrary|reading hall)\b/.test(n)) return true;
  if (/\blibrary\b/.test(n)) return true;
  if (/\b(?:ground floor|first floor|1st floor|second floor|2nd floor)\b/.test(n) && /\b(?:library|book|journal|reading|reference|periodical)\b/.test(n)) return true;
  if (context && (context.locationId === "central-library" || /\blibrary\b/i.test(String(context.locationName || "")))) return true;
  return false;
}

function stripRouteEndpoint(text) {
  return String(text || "")
    .replace(/[?.!,]+$/g, " ")
    .replace(/\b(?:from here|where i am|my current location|current location|right now|now)\b/gi, " ")
    .replace(/\b(?:please|pulse|tell me|show me|for me)\b/gi, " ")
    .replace(/^(?:(?:the|a|an)\s+)?(?:to|towards|into)\s+/i, "")
    .replace(/^(?:here|my location|current location)\b/i, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/\s+/g, " ").trim();
}

function resolveLibraryEndpoint(text, context) {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const cleaned = stripRouteEndpoint(text);
  if (!cleaned) return null;
  const n = norm(cleaned);
  const areas = matchLibraryAreas(cleaned);
  const floors = detectLibraryFloors(cleaned);
  if (areas.length) {
    return {
      kind: "libraryArea", place: lib, name: areas[0].name, floor: areas[0].level,
      areas, floors: [...new Set(areas.map((a) => a.level))]
    };
  }
  if (floors.length && (/\b(?:library|central library)\b/.test(n) || (/\bfloor\b/.test(n) && isLibraryLocationContext(cleaned, context)))) {
    return { kind: "libraryFloor", place: lib, name: `Central Library ${floors[0]}`, floor: floors[0], floors };
  }
  if (/\b(?:central library|library)\b/.test(n)) return { kind: "library", place: lib, name: lib.name, floor: "", floors: [] };
  return null;
}

function resolveLocationEndpoint(text, context) {
  const cleaned = stripRouteEndpoint(text);
  if (!cleaned) return null;
  const libEp = resolveLibraryEndpoint(cleaned, context);
  if (libEp) return libEp;
  const place = matchLocationPlace(cleaned);
  if (place) return { kind: "place", place, name: place.name, floor: place.floor || "", block: place.block || "" };
  const dept = findLocationDepartment(cleaned);
  if (dept) return { kind: "department", dept, name: `${dept.name} department`, floor: dept.floor || "", block: dept.block || "" };
  const room = findLocationRoom(cleaned);
  if (room) return { kind: "room", room, name: roomDisplayLabel(room), floor: room.floor || "", block: room.block || "" };
  const cand = findLocationRoomCandidate(cleaned);
  if (cand?.room) return { kind: "room", room: cand.room, name: roomDisplayLabel(cand.room), floor: cand.room.floor || "", block: cand.room.block || "" };
  if (cand?.timetableName) return { kind: "timetableRoom", name: cand.timetableName, floor: "", block: "" };
  return null;
}

function resolveMentionedLocation(raw, context) {
  const areas = matchLibraryAreas(raw);
  const lib = libraryLocationPlace();
  if (areas.length && lib) return { kind: "libraryArea", place: lib, name: areas[0].name, floor: areas[0].level, areas, floors: [...new Set(areas.map((a) => a.level))] };
  if (lib && isLibraryLocationContext(raw, context)) {
    const floors = detectLibraryFloors(raw);
    if (floors.length) return { kind: "libraryFloor", place: lib, name: `Central Library ${floors[0]}`, floor: floors[0], floors };
  }
  const cleaned = norm(raw)
    .replace(/\b(?:is|are|there|any|a|an|the|of|in|on|at|to|for|from|can|i|do|does|how|get|go|reach|route|routes|shortest|fastest|best|way|path|directions?|stairs?|staircase|lift|lifts|elevator|escalator|ramps?|wheelchair|accessible|accessibility|step|free|which|where|what|tell|me|about|check|need|use|using|take|block|floor|building|room|located|location)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  const probe = cleaned || raw;
  const place = matchLocationPlace(probe);
  if (place) return { kind: "place", place, name: place.name, floor: place.floor || "", block: place.block || "" };
  const dept = findLocationDepartment(probe);
  if (dept) return { kind: "department", dept, name: `${dept.name} department`, floor: dept.floor || "", block: dept.block || "" };
  const room = findLocationRoom(probe);
  if (room) return { kind: "room", room, name: roomDisplayLabel(room), floor: room.floor || "", block: room.block || "" };
  const cand = findLocationRoomCandidate(raw);
  if (cand?.room) return { kind: "room", room: cand.room, name: roomDisplayLabel(cand.room), floor: cand.room.floor || "", block: cand.room.block || "" };
  return null;
}

function isLibraryEndpoint(ep) {
  return Boolean(ep && (ep.kind === "library" || ep.kind === "libraryArea" || ep.kind === "libraryFloor"));
}

function splitRouteEndpoints(raw) {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  const patterns = [
    ["originToDest", /\bfrom\s+(.+?)\s+(?:to|towards|into)\s+(.+?)(?:[?.!]|$)/i],
    ["destFromOrigin", /\b(?:to|towards|into)\s+(.+?)\s+from\s+(.+?)(?:[?.!]|$)/i],
    ["between", /\bbetween\s+(.+?)\s+and\s+(.+?)(?:[?.!]|$)/i],
    ["destOnly", /(?:how\s+(?:do|can|to)\s+(?:i\s+)?(?:get|go|walk|reach)|route\s+to|directions?\s+to|way\s+to|path\s+to|guide\s+me\s+to|direct\s+me\s+to)\s+(.+?)(?:[?.!]|$)/i]
  ];
  for (const [kind, re] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    if (kind === "originToDest") return { origin: stripRouteEndpoint(m[1]), dest: stripRouteEndpoint(m[2]) };
    if (kind === "destFromOrigin") return { origin: stripRouteEndpoint(m[2]), dest: stripRouteEndpoint(m[1]) };
    if (kind === "between") return { origin: stripRouteEndpoint(m[1]), dest: stripRouteEndpoint(m[2]) };
    return { origin: "", dest: stripRouteEndpoint(m[1]) };
  }
  return null;
}

function endpointDetails(ep) {
  if (!ep) return null;
  if (ep.kind === "libraryArea") {
    return {
      name: ep.name, floor: ep.floor, block: "",
      where: `${ep.floor}, Central Library (official library layout plan)`,
      notes: [...new Set((ep.areas || []).map((a) => a.note).filter(Boolean))],
      sourcePlace: ep.place
    };
  }
  if (ep.kind === "libraryFloor") {
    return {
      name: `Central Library ${ep.floor}`, floor: ep.floor, block: "",
      where: `Central Library ${ep.floor} sections (official library layout plan)`,
      notes: [], sourcePlace: ep.place
    };
  }
  if (ep.kind === "library") {
    return {
      name: ep.place.name, floor: "", block: "",
      where: ep.place.location || "Central Library, GNDEC, Ludhiana-141006",
      notes: [ep.place.summary, ep.place.note].filter(Boolean), sourcePlace: ep.place
    };
  }
  if (ep.kind === "place") {
    return {
      name: ep.place.name, floor: ep.place.floor || "", block: ep.place.block || "",
      where: ep.place.status === "not-published" ? "Exact room/floor/block not published in the checked official sources" : (ep.place.location || "See official source"),
      notes: [ep.place.summary, ep.place.note].filter(Boolean), sourcePlace: ep.place
    };
  }
  if (ep.kind === "department") {
    return {
      name: `${ep.dept.name} department`, floor: ep.dept.floor || "", block: ep.dept.block || "",
      where: ep.dept.address || "Address not published", notes: [ep.dept.note].filter(Boolean), sourceDept: ep.dept
    };
  }
  if (ep.kind === "room") {
    const published = ep.room.status === "published";
    return {
      name: roomDisplayLabel(ep.room), floor: ep.room.floor || "", block: ep.room.block || "",
      where: published ? ep.room.location : (ep.room.location || "Floor/block not published in checked official sources"),
      notes: [ep.room.details, ep.room.note].filter(Boolean), sourceRoom: ep.room
    };
  }
  if (ep.kind === "timetableRoom") {
    return {
      name: ep.name, floor: "", block: "",
      where: "Listed in the official room timetable; floor/block/building not published in the checked location sources",
      notes: [], sourceTimetable: true
    };
  }
  return null;
}

function endpointEvidenceSources(ep) {
  const list = [];
  const add = (items) => { for (const e of items || []) if (e?.url) list.push(src(e.label || "GNDEC official source", e.url)); };
  if (isLibraryEndpoint(ep)) {
    const layout = locationSourceById("libraryLayout");
    const guide = locationSourceById("libraryFloors");
    if (layout) list.push(src(layout.label, layout.url));
    if (guide) list.push(src(guide.label, guide.url));
  }
  if (ep?.place) {
    add(ep.place.evidence);
    for (const c of ep.place.contacts || []) if (c.url) list.push(src(c.label || "Official link", c.url));
  }
  if (ep?.dept) add(ep.dept.evidence);
  if (ep?.room) { add(ep.room.evidence); if (ep.room.source) { const s = locationSourceById(ep.room.source); if (s) list.push(src(s.label, s.url)); } }
  if (ep?.kind === "timetableRoom") list.push(SRC.timetable());
  if (!list.length) list.push(SRC.locations());
  return dedupeSources(list);
}

function libraryLayoutSources(extra = []) {
  const list = [];
  const layout = locationSourceById("libraryLayout");
  const guide = locationSourceById("libraryFloors");
  if (layout) list.push(src(layout.label, layout.url));
  if (guide) list.push(src(guide.label, guide.url));
  list.push(SRC.locations());
  for (const e of extra) if (e) list.push(e);
  return dedupeSources(list);
}

function libraryLayoutActions() {
  const actions = [{ label: "Open Central Library in Locations", href: "#/locations?place=central-library" }];
  const layout = locationSourceById("libraryLayout");
  const guide = locationSourceById("libraryFloors");
  if (layout) actions.push({ label: "Official library layout plan (PDF)", href: layout.url, external: true });
  if (guide) actions.push({ label: "Library floor guide", href: guide.url, external: true });
  return actions;
}

function answerLibraryArea(raw, areas) {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const hits = areas;
  const names = [...new Set(hits.map((h) => h.name))];
  let text;
  if (names.length === 1) {
    const h = hits[0];
    const levels = [...new Set(hits.map((x) => x.level))];
    const levelText = levels.length === 1 ? `the ${levels[0]}` : levels.map((l) => `the ${l}`).join(" and ");
    text = `${h.name} is shown on ${levelText} of Central Library in the official library layout plan.${h.note ? ` ${h.note}` : ""}`;
  } else {
    text = `The official Central Library layout plan shows ${hits.map((h) => `${h.name} on the ${h.level}`).join("; ")}.`;
  }
  const stairs = lib.stairs?.value || "Stair symbols are marked on both the Ground Floor and First Floor plans; no lift, ramp or step-free route is shown.";
  text += ` ${stairs} The library building/block number and coordinates are not published in the checked sources.`;
  const facts = [
    ...hits.map((h) => ({ label: "Published floor", value: `${h.name} — ${h.level} (official library layout plan)` })),
    { label: "Stairs / lift / ramp", value: stairs },
    { label: "Building / block / coordinates", value: "Not published in the checked official sources (layout plan covers Ground and First Floor sections)" }
  ];
  const res = baseAnswer("locations", text, {
    facts, sources: libraryLayoutSources(),
    actions: libraryLayoutActions(),
    followups: ["How do I get to the first floor of the library?", "Is there a lift in the library?", "Where is the Central Library?"]
  });
  res._hints = { locationKind: "place", locationId: "central-library", locationName: "Central Library", libraryArea: names.join(", ") };
  return res;
}

function answerLibraryFloorOverview(raw, floors) {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const byName = new Map((lib.levels || []).map((l) => [l.name, (l.areas || []).map((a) => a.name)]));
  const parts = [];
  const facts = [];
  for (const floor of floors) {
    if (floor === "Ground Floor" || floor === "First Floor") {
      const list = byName.get(floor) || [];
      parts.push(`Central Library ${floor} (official layout plan): ${list.join(", ")}.`);
      facts.push({ label: `${floor} sections`, value: list.join(", ") });
    } else {
      parts.push(`For a Second Floor, the library website floor guide only says that bound periodicals published in 1959 and before are archived on the Ground, First and Second Floors; the official layout plan covers Ground and First Floor sections and publishes no Second Floor layout or stair/lift details.`);
      facts.push({ label: "Second Floor", value: "Only mentioned by the library website floor guide for older bound periodicals; no layout, stairs or lift details published" });
    }
  }
  const stairs = lib.stairs?.value || "Stair symbols are marked on both the Ground Floor and First Floor plans; no lift, ramp or step-free route is shown.";
  parts.push(`${stairs} The library building/block number and coordinates are not published in the checked sources.`);
  facts.push({ label: "Stairs / lift / ramp", value: stairs });
  const res = baseAnswer("locations", parts.join(" "), {
    facts, sources: libraryLayoutSources(),
    actions: libraryLayoutActions(),
    followups: ["Where is the Reference Section?", "Where is the OPAC / Reference Desk?", "Is there a lift in the library?"]
  });
  res._hints = { locationKind: "place", locationId: "central-library", locationName: "Central Library", libraryFloor: floors.join(", ") };
  return res;
}

function answerLibraryStairs(raw, destination = null) {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const n = norm(raw);
  const asksLift = /\b(?:lift|lifts|elevator|escalator)\b/.test(n);
  const asksAccessible = /\b(?:accessible|accessibility|wheelchair|step[-\s]?free|ramps?|divyang|disabled)\b/.test(n);
  const asksStairs = /\b(?:stairs?|staircase)\b/.test(n);
  const stairs = lib.stairs?.value || "Stair symbols are marked on both the Ground Floor and First Floor plans; no lift, ramp or step-free route is shown.";
  const bits = [];
  if (asksLift) bits.push("The official Central Library layout plan does not show a lift or escalator.");
  if (asksAccessible) bits.push("No accessible, wheelchair or step-free route is published in the checked official library sources, and the plan marks no ramp.");
  if (asksStairs || (!asksLift && !asksAccessible)) bits.push(stairs);
  let destBit = "";
  if (destination && (destination.kind === "libraryArea" || destination.kind === "libraryFloor")) {
    const label = destination.kind === "libraryArea" ? destination.name : `the ${destination.floor}`;
    destBit = ` ${label} is on the ${destination.floor} of the library (official layout plan).`;
  }
  bits.push("The plan does not rank multiple stairs or publish step counts/a shortest path, so Pulse won't guess a specific stair or direction.");
  const facts = [
    { label: "Stairs", value: stairs },
    { label: "Lift / ramp / step-free route", value: "Not shown on the official library layout plan or published in the checked official library sources" },
    { label: "Building / block / coordinates", value: "Not published in the checked official sources" }
  ];
  if (destination && (destination.kind === "libraryArea" || destination.kind === "libraryFloor")) {
    facts.unshift({ label: "Destination floor", value: `${destination.kind === "libraryArea" ? destination.name : destination.floor} — ${destination.floor} (official library layout plan)` });
  }
  const res = baseAnswer("locations", `${bits.filter(Boolean).join(" ")}${destBit}`, {
    facts, sources: libraryLayoutSources(),
    actions: libraryLayoutActions(),
    followups: ["How do I get to the Reference Section?", "What is on the first floor of the library?", "Where is the OPAC / Reference Desk?"]
  });
  res._hints = { locationKind: "place", locationId: "central-library", locationName: "Central Library" };
  return res;
}

function answerLibraryRoute(origin, dest, raw, originText = "") {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const n = norm(raw);
  const d = endpointDetails(dest);
  const o = endpointDetails(origin);
  const stairs = lib.stairs?.value || "Stair symbols are marked on both the Ground Floor and First Floor plans; no lift, ramp or step-free route is shown.";
  const limitText = "The plan does not rank multiple stairs, publish step counts or show a lift/ramp/step-free route, so Pulse won't guess which stair is shortest or invent turn-by-turn directions.";
  const buildingNote = "The library building/block number and coordinates are not published in the checked sources.";
  const facts = [];
  let text;
  if (!origin) {
    const asksCurrent = /\b(?:from here|where i am|my current location|current location|which stairs?|which stair|nearest stairs?|nearest stair|where am i)\b/.test(n);
    if (asksCurrent && (dest.kind === "libraryArea" || dest.kind === "libraryFloor")) {
      const destLabel = dest.kind === "libraryArea" ? dest.name : `the ${dest.floor}`;
      text = `The ${destLabel} is on the ${dest.floor} of Central Library (official layout plan). To choose whether you need the stairs or are already on the right floor, tell me your current labelled library area or floor (for example Library Entrance or OPAC on the Ground Floor, or Reference Section on the First Floor). I won't guess a route from an unknown position; the official layout plan marks stairs on both the Ground Floor and First Floor, with no lift, ramp or step-free route shown.`;
      facts.push({ label: "Destination", value: `${destLabel} — ${dest.floor} (official library layout plan)` });
      facts.push({ label: "Why Pulse asks", value: "Current labelled area/floor only decides whether stairs are needed or you are already on the same floor" });
    } else if (dest.kind === "libraryArea" || dest.kind === "libraryFloor") {
      const destLabel = dest.kind === "libraryArea" ? dest.name : `the ${dest.floor}`;
      const originBit = originText ? `Your starting point “${stripRouteEndpoint(originText)}” is not a verified published campus location, so Pulse can't use it or invent a route from it. ` : "";
      text = `${originBit}To reach ${destLabel}: it is on the ${dest.floor} of Central Library (official layout plan). If you are already on that floor no stairs are needed; if changing floors, stair symbols are marked on both the Ground Floor and First Floor plans — use a marked stair. ${limitText} ${buildingNote} Tell me your current labelled library area or floor (for example Library Entrance or OPAC on the Ground Floor) if you want the stairs-vs-same-floor check.`;
      facts.push({ label: "Destination", value: `${destLabel} — ${dest.floor} (official library layout plan)` });
      if (originText) facts.push({ label: "Start", value: `“${stripRouteEndpoint(originText)}” — not matched to a verified published campus location` });
    } else {
      text = `Central Library: ${lib.location || "Central Library, GNDEC, Ludhiana-141006"} The official library layout plan covers Ground and First Floor sections and marks stairs on both floors, with no lift, ramp or step-free route shown. Official GNDEC sources checked do not publish a campus route graph or turn-by-turn directions from other campus locations to the library, so Pulse won't invent a route. ${buildingNote}`;
      if (originText) text += ` Your starting point “${stripRouteEndpoint(originText)}” is not a verified published campus location in the checked sources either.`;
      facts.push({ label: "Published location", value: lib.location || "Central Library, GNDEC, Ludhiana-141006" });
      facts.push({ label: "Campus route graph", value: "Not published in the checked official sources" });
      if (originText) facts.push({ label: "Start", value: `“${stripRouteEndpoint(originText)}” — not matched to a verified published campus location` });
    }
    if (d?.notes?.length) facts.push({ label: "Published note", value: d.notes.join(" ") });
  } else {
    const originNames = origin.kind === "libraryArea" ? origin.name : (origin.kind === "libraryFloor" ? `Central Library ${origin.floor}` : o?.name || "start");
    const destNames = dest.kind === "libraryArea" ? dest.name : (dest.kind === "libraryFloor" ? `Central Library ${dest.floor}` : d?.name || "destination");
    const oFloor = origin.floor || "";
    const dFloor = dest.floor || "";
    if (oFloor && dFloor && oFloor === dFloor) {
      text = `Start: ${originNames} — ${oFloor}. Destination: ${destNames} — ${dFloor} (official library layout plan). Both are on the ${dFloor}, so no stairs are needed for this move. The plan is schematic and publishes no room-to-room step counts, corridor distances or turn-by-turn directions, so Pulse won't invent a shortest path.`;
      facts.push({ label: "Start", value: `${originNames} — ${oFloor}` });
      facts.push({ label: "Destination", value: `${destNames} — ${dFloor}` });
      facts.push({ label: "Stairs needed", value: `No — both are on the ${dFloor}` });
    } else if (oFloor && dFloor) {
      text = `Start: ${originNames} — ${oFloor}. Destination: ${destNames} — ${dFloor} (official library layout plan). Stair symbols are marked on both floors, so use a marked stair to change floors. ${limitText} ${buildingNote}`;
      facts.push({ label: "Start", value: `${originNames} — ${oFloor}` });
      facts.push({ label: "Destination", value: `${destNames} — ${dFloor}` });
    } else {
      text = `Start: ${originNames}. Destination: ${destNames} (official library layout plan). ${stairs} ${limitText} ${buildingNote}`;
      facts.push({ label: "Start", value: originNames });
      facts.push({ label: "Destination", value: destNames });
    }
  }
  facts.push({ label: "Stairs / lift / ramp", value: stairs });
  facts.push({ label: "Shortest route / step counts", value: "Not published in the checked official library sources" });
  const res = baseAnswer("locations", text, {
    facts, sources: libraryLayoutSources(),
    actions: libraryLayoutActions(),
    followups: ["Where is the Reference Section?", "What is on the first floor of the library?", "Is there a lift in the library?"]
  });
  res._hints = { locationKind: "place", locationId: "central-library", locationName: "Central Library", libraryArea: dest.kind === "libraryArea" ? dest.name : "" };
  return res;
}

function locationHashForEndpoint(ep) {
  if (!ep) return "#/locations";
  if (ep.kind === "place") return `#/locations?place=${encodeURIComponent(ep.place.id)}`;
  if (ep.kind === "department") return `#/locations?dept=${encodeURIComponent(ep.dept.id)}`;
  if (ep.kind === "room") return `#/locations?room=${encodeURIComponent(ep.room.id)}`;
  if (isLibraryEndpoint(ep)) return "#/locations?place=central-library";
  return "#/locations";
}

function endpointHints(ep) {
  if (!ep) return { locationKind: "route", locationName: "route" };
  if (ep.kind === "place") return { locationKind: "place", locationId: ep.place.id, locationName: ep.place.name };
  if (ep.kind === "department") return { locationKind: "department", locationId: ep.dept.id, locationName: `${ep.dept.name} department` };
  if (ep.kind === "room") return { locationKind: "room", locationId: ep.room.id, locationName: ep.room.name };
  if (isLibraryEndpoint(ep)) return { locationKind: "place", locationId: "central-library", locationName: "Central Library" };
  return { locationKind: "route", locationName: ep.name || "route" };
}

function endpointFactRows(prefix, details) {
  const facts = [];
  if (!details) return facts;
  facts.push({ label: `${prefix} location`, value: details.where });
  if (details.floor) facts.push({ label: `${prefix} floor`, value: details.floor });
  if (details.block) facts.push({ label: `${prefix} block`, value: details.block });
  if (details.sourcePlace) {
    for (const f of (details.sourcePlace.facts || []).slice(0, 4)) {
      if (/Nearby|Published floor|Published rooms|Inside the library|Other floors|Other published/i.test(f.label || "")) {
        facts.push({ label: `${prefix} · ${f.label}`, value: f.value });
      }
    }
  }
  if (details.sourceDept?.note) facts.push({ label: `${prefix} note`, value: details.sourceDept.note });
  if (details.sourceRoom && (details.sourceRoom.details || details.sourceRoom.note)) facts.push({ label: `${prefix} note`, value: [details.sourceRoom.details, details.sourceRoom.note].filter(Boolean).join(" — ") });
  if (details.notes?.length) facts.push({ label: `${prefix} published note`, value: details.notes.join(" ") });
  return facts;
}

function answerCampusRoute(raw, origin, dest, routeInfo = {}) {
  const o = endpointDetails(origin);
  const d = endpointDetails(dest);
  const facts = [];
  const textParts = [];
  if (o) {
    const locBit = `${o.name} — ${o.where}${o.floor || o.block ? ` (${[o.floor, o.block].filter(Boolean).join(", ")})` : ""}.`;
    textParts.push(`Start: ${locBit}`);
    facts.push(...endpointFactRows("Start", o));
  } else if (routeInfo?.origin) {
    facts.push({ label: "Start", value: `“${routeInfo.origin}” — not matched to a verified published campus location` });
  }
  if (d) {
    const locBit = `${d.name} — ${d.where}${d.floor || d.block ? ` (${[d.floor, d.block].filter(Boolean).join(", ")})` : ""}.`;
    textParts.push(`Destination: ${locBit}`);
    facts.push(...endpointFactRows("Destination", d));
  } else if (routeInfo?.dest) {
    facts.push({ label: "Destination", value: `“${routeInfo.dest}” — not matched to a verified published campus location` });
  }
  if (o && d && o.floor && d.floor && norm(o.floor) === norm(d.floor)) {
    const sameBlock = o.block && d.block && norm(o.block) === norm(d.block);
    textParts.push(`Both are published on ${d.floor}${sameBlock ? `, ${d.block}` : ""}; corridor/room-to-room directions are still not published.`);
  }
  textParts.push("Official GNDEC location sources checked do not publish a surveyed campus route graph, turn-by-turn directions, room-to-room step counts or distances, building-to-building shortest paths, lift locations or a step-free/accessible route map, so Pulse won't guess a direction or shortest route.");
  textParts.push("Pulse asks for your current landmark only when it can choose between verified published route/floor options (for example the library layout plan); for campus routes there is no verified route data to choose from.");
  facts.push({ label: "Campus route graph", value: "Not published in the checked official sources" });
  facts.push({ label: "Lifts / accessible step-free route", value: "Not published in the checked official sources" });

  const sources = dedupeSources([
    ...endpointEvidenceSources(origin),
    ...endpointEvidenceSources(dest),
    SRC.locations()
  ]);
  const actions = [];
  if (dest) actions.push({ label: `Open ${d?.name || "destination"} in Locations`, href: locationHashForEndpoint(dest) });
  if (origin && origin.kind !== dest?.kind || origin && locationHashForEndpoint(origin) !== locationHashForEndpoint(dest)) {
    actions.push({ label: `Open ${o?.name || "start"} in Locations`, href: locationHashForEndpoint(origin) });
  }
  const mapLinks = locationMapLinks(dest?.place || origin?.place || null);
  for (const m of mapLinks.slice(0, 2)) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  const firstEv = (dest?.place?.evidence || dest?.room?.evidence || dest?.dept?.evidence || [])[0];
  if (firstEv?.url && actions.length < 5) actions.push({ label: firstEv.label || "Official source", href: firstEv.url, external: true });
  if (!actions.length) actions.push({ label: "Open campus locations", href: "#/locations" });

  const res = baseAnswer("locations", textParts.join(" "), {
    facts, sources, actions,
    followups: ["Where is the Central Library?", "Where is the admission cell?", "How do I reach GNDEC?"]
  });
  res._hints = endpointHints(dest || origin);
  return res;
}

function answerRouteUnknown(raw, routeInfo = {}, context = null) {
  const originText = stripRouteEndpoint(routeInfo.origin || "");
  const rawDest = stripRouteEndpoint(routeInfo.dest || "");
  const destText = rawDest || locationTopicPhrase(raw) || "that destination";
  const facts = [
    { label: "Destination", value: `“${destText}” — not matched to a verified published campus location` },
    ...(originText ? [{ label: "Start", value: `“${originText}” — not matched to a verified published campus location` }] : []),
    { label: "Campus route graph", value: "Not published in the checked official sources" },
    { label: "Lifts / accessible step-free route", value: "Not published in the checked official sources" }
  ];
  let text = `I can't compute a route${originText ? ` from “${originText}”` : ""} to “${destText}” because the checked official GNDEC sources do not publish a verified location for it or a campus route graph/turn-by-turn directions; Pulse won't guess a block, floor or direction.`;
  if (isLibraryLocationContext(raw, context)) {
    text += " The official Central Library layout plan marks stairs on both the Ground Floor and First Floor, but no lift, ramp or step-free route is shown.";
  }
  const college = locationDataset().college;
  if (college?.address) {
    text += ` The official campus address is ${college.address}.`;
    facts.push({ label: "Campus address", value: college.address });
  }
  const actions = [{ label: "Open campus locations", href: "#/locations" }];
  for (const m of (college?.mapLinks || []).slice(0, 2)) if (m.url) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  const res = baseAnswer("locations", text, {
    facts,
    sources: [SRC.locations(), SRC.web()],
    actions,
    followups: ["Where is the Central Library?", "Where is the admission cell?", "How do I reach GNDEC?"]
  });
  res._hints = { locationKind: "route", locationName: destText };
  return res;
}

function answerCampusRouteLimits(raw, mention = null) {
  const d = endpointDetails(mention);
  const facts = [
    ...(d ? endpointFactRows("Destination", d) : []),
    { label: "Campus route graph", value: "Not published in the checked official sources" },
    { label: "Lifts / stairs / accessible step-free route", value: "Not published in the checked official sources (except stairs marked on the official Central Library layout plan)" }
  ];
  let text = "";
  if (d) text += `${d.name}: ${d.where}${d.floor || d.block ? ` (${[d.floor, d.block].filter(Boolean).join(", ")})` : ""}. `;
  text += "Official GNDEC location sources checked do not publish a campus route graph, turn-by-turn directions, building-to-building distances/shortest paths, lift locations or a step-free/accessible route map, so Pulse won't invent a route or direction.";
  text += " Tell me a verified place, department, room or block and I can give its published building/floor/department details (and the library layout plan's marked stairs if relevant).";
  const college = locationDataset().college;
  const actions = [{ label: "Open campus locations", href: "#/locations" }];
  for (const m of (college?.mapLinks || []).slice(0, 2)) if (m.url) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  const res = baseAnswer("locations", text, {
    facts,
    sources: dedupeSources([...endpointEvidenceSources(mention), SRC.locations(), SRC.web()]),
    actions,
    followups: ["Where is the Central Library?", "Where is Block-3?", "How do I reach GNDEC?"]
  });
  res._hints = endpointHints(mention || null);
  if (!mention) res._hints = { locationKind: "route", locationName: "route" };
  return res;
}

function answerWayfinding(raw, context = null) {
  if (!hasWayfindingCue(raw)) return null;
  const loc = locationDataset();
  if (!loc.places.length && !loc.college) return null;
  const q = norm(raw);
  const libContext = isLibraryLocationContext(raw, context);
  const asksLift = /\b(?:lift|lifts|elevator|escalator)\b/.test(q);
  const asksAccessible = /\b(?:accessible|accessibility|wheelchair|step[-\s]?free|ramps?|divyang|disabled)\b/.test(q);
  const routeInfo = splitRouteEndpoints(raw);
  let origin = routeInfo?.origin ? resolveLocationEndpoint(routeInfo.origin, context) : null;
  let dest = routeInfo?.dest ? resolveLocationEndpoint(routeInfo.dest, context) : null;
  if (!dest && libContext) {
    const areas = matchLibraryAreas(raw);
    if (areas.length) {
      dest = { kind: "libraryArea", place: libraryLocationPlace(), name: areas[0].name, floor: areas[0].level, areas, floors: [...new Set(areas.map((a) => a.level))] };
    } else if (detectLibraryFloors(raw).length) {
      const floors = detectLibraryFloors(raw);
      dest = { kind: "libraryFloor", place: libraryLocationPlace(), name: `Central Library ${floors[0]}`, floor: floors[0], floors };
    }
  }

  // Keep the college-level "how to reach GNDEC" answer (address, city distances, maps) intact.
  const destKey = routeInfo?.dest ? stripRouteEndpoint(routeInfo.dest).toLowerCase().replace(/^the\s+/, "") : "";
  const isCollegeText = (value) => /^(?:gndec|gndec college|college|campus|gndec campus|our college|gndec ludhiana|gndec main campus)(?: campus)?$/.test(value);
  if (destKey && isCollegeText(destKey)) return null;
  if (routeInfo?.origin && isCollegeText(stripRouteEndpoint(routeInfo.origin).toLowerCase())) return null;
  if (dest && dest.kind === "place" && /gndec/i.test(dest.place.name) && !/campus/i.test(dest.place.name)) return null;

  // Library stairs / lifts / accessible route queries (official layout plan is the only verified stairs source).
  if (libContext && (asksLift || asksAccessible) && !(isLibraryEndpoint(origin) && isLibraryEndpoint(dest))) {
    return answerLibraryStairs(raw, dest);
  }

  if (isLibraryEndpoint(dest) && (!origin || isLibraryEndpoint(origin))) {
    return answerLibraryRoute(origin, dest, raw, routeInfo?.origin && !origin ? routeInfo.origin : "");
  }
  if (isLibraryEndpoint(origin) && !dest && !routeInfo?.dest) return answerLibraryRoute(origin, null, raw);
  if (libContext && !origin && !dest && !routeInfo?.dest) {
    if (asksLift || asksAccessible || /\b(?:stairs?|staircase)\b/.test(q)) return answerLibraryStairs(raw, null);
  }

  if (dest || origin) return answerCampusRoute(raw, origin, dest, routeInfo || {});
  if (routeInfo?.dest || routeInfo?.origin) return answerRouteUnknown(raw, routeInfo || {}, context);

  if (libContext && /\b(?:stairs?|staircase|lift|lifts|elevator|ramp|accessible|step-?\s*free)\b/.test(q)) return answerLibraryStairs(raw, null);
  const mention = resolveMentionedLocation(raw, context);
  return answerCampusRouteLimits(raw, mention);
}

function answerLibraryLocationQuestion(raw, context = null) {
  const lib = libraryLocationPlace();
  if (!lib) return null;
  const areas = matchLibraryAreas(raw);
  const floors = detectLibraryFloors(raw);
  const libContext = isLibraryLocationContext(raw, context);
  if (!libContext && !areas.length) return null;
  if (hasAny(raw, LOCATION_HARD_BLOCK)) return null;
  if (areas.length) return answerLibraryArea(raw, areas);
  if (floors.length && (hasLocationCue(raw) || /\b(?:what|which|inside|sections?|areas?|floors?|entrance|contain|has|on|show|list)\b/.test(norm(raw)))) {
    return answerLibraryFloorOverview(raw, floors);
  }
  return null;
}

function answerLocation(q, context = null) {
  const loc = locationDataset();
  if (!loc.college && !loc.places.length && !loc.departments.length && !loc.rooms.length) return null;
  const raw = String(q || "").trim();
  const n = norm(raw);
  if (!n) return null;

  const wayfinding = answerWayfinding(raw, context);
  if (wayfinding) return wayfinding;

  if (hasAny(raw, LOCATION_HARD_BLOCK)) return null;

  const libraryQuestion = answerLibraryLocationQuestion(raw, context);
  if (libraryQuestion) return libraryQuestion;
  const cue = hasLocationCue(raw);
  const infoCue = hasAny(raw, LOCATION_INFO_CUES);
  const topic = locationTopicPhrase(raw);

  // 1) Named campus places / facilities
  const place = matchLocationPlace(raw);
  if (place) {
    const exact = [place.name, ...(place.aliases || [])].some((x) => norm(x) === n);
    if (cue || infoCue || exact || (topic && norm(place.name) === topic)) return answerPlaceLocation(place, raw);
  }

  // 2) Official department addresses (only on explicit location cues)
  if (cue) {
    const dept = findLocationDepartment(topic || raw) || findLocationDepartment(raw);
    if (dept) return answerDepartmentLocation(dept);
  }

  // 3) Published rooms / labs (or timetable rooms whose floor is unpublished)
  const roomCand = findLocationRoomCandidate(raw);
  const shortRoomQuery = cue || (!infoCue && n.split(" ").length <= 4 && !/\b(what|which|when|today|tomorrow|week|now|free|busy|exam|exams)\b/.test(n));
  if (roomCand?.room && shortRoomQuery) return answerRoomLocation(roomCand);
  if (roomCand?.timetableName && cue) return answerTimetableRoomLocation(roomCand.timetableName);

  // 4) College address, contact and how-to-reach
  if (loc.college) {
    const whereCollege = /\bwhere (?:is|are) (?:the )?(?:gndec(?: college)?(?: campus)?|college(?: campus)?|campus)(?: located| situated)?\??$/.test(n);
    const asksReach = /\b(?:how (?:do|can|to) (?:i )?(?:reach|get to|go to)|directions to|how far is|distance (?:to|from))\b/.test(n) ||
      hasAny(raw, ["how to reach", "reach gndec", "reach college", "nearest railway", "nearest bus", "nearest airport", "how do i get to gndec", "how can i reach gndec", "how to get to gndec"]);
    const asksAddress = /\b(?:college|gndec|campus)(?:'s)? (?:address|location|coordinates|map)\b/.test(n) ||
      /\baddress of (?:the )?(?:college|gndec|campus)\b/.test(n) ||
      hasAny(raw, ["college address", "gndec address", "campus address", "address of college", "address of gndec", "college location", "gndec location", "campus location", "gndec coordinates", "college coordinates", "gndec map", "college map", "campus map", "map of gndec", "map of college", "where is gndec", "where is the college", "where is college", "where is gndec located"]);
    const asksPhone = /\b(?:college|gndec|campus)(?:'s)? (?:phone|contact|email)\b/.test(n) ||
      hasAny(raw, ["college phone", "college contact", "college phone number", "college contact number", "gndec phone", "gndec contact", "gndec phone number", "gndec contact number", "campus phone", "campus contact", "main phone number", "college email", "gndec email"]);
    if (asksReach || whereCollege || asksAddress || asksPhone) {
      return answerCollegeLocation({ reach: asksReach, address: whereCollege || asksAddress, phone: asksPhone }, raw);
    }
  }
  return null;
}

function answerLocationUnknown(raw) {
  if (!isPureLocationQuestion(raw)) return null;
  const loc = locationDataset();
  const topic = locationTopicPhrase(raw) || "that place";
  const hits = searchLocations(topic, { limit: 3 }).filter((h) => h.title);
  const facts = [{ label: "Location", value: "Not published in the verified GNDEC location sources checked" }];
  let text = `I don't have a verified published location for “${topic}” in the official GNDEC sources checked, so Pulse won't guess a block, floor or direction.`;
  if (hits.length) {
    text += ` Closest verified records in the locations dataset: ${hits.map((h) => h.title).join(", ")}.`;
    facts.push({ label: "Closest verified records", value: hits.map((h) => `${h.title} — ${h.subtitle || h.status}`).join("; ") });
  }
  if (loc.college?.address) {
    text += ` The official campus address is ${loc.college.address}.`;
    facts.push({ label: "Campus address", value: loc.college.address });
  }
  const actions = [{ label: "Open campus locations", href: "#/locations" }];
  const maps = loc.college?.mapLinks || [];
  for (const m of maps.slice(0, 2)) if (m.url) actions.push({ label: m.label || "Official campus map", href: m.url, external: true });
  return baseAnswer("locations", text, {
    facts,
    sources: [SRC.locations(), SRC.web()],
    actions,
    followups: ["Where is the admission cell?", "Where is the Central Library?", "How do I reach GNDEC?"]
  });
}

/* ---------- Follow-up / conversation context ---------- */
function mergeContext(base, part) {
  const out = { ...(base || {}) };
  if (!part) return out;
  for (const [k, v] of Object.entries(part)) {
    if (v !== "" && v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

function resolveFollowup(raw, context) {
  if (!context || typeof context !== "object") return raw;
  const n = norm(raw);
  if (!n) return raw;
  const toks = n.split(/\s+/).filter(Boolean);
  if (toks.length > 9) return raw;
  const last = context.lastClass || null;
  const ref = context.subject || context.code || "";
  const wantsWhere = /\b(where|which room|what room|location)\b/.test(n);
  const wantsTeacher = /\b(who teaches|who is teaching|teacher|faculty|professor|taught by)\b/.test(n);
  const wantsCredits = /\b(credits?|marks|units|syllabus)\b/.test(n);
  const wantsPapers = /\b(papers?|pyqs?|question banks?)\b/.test(n);
  const wantsExam = /\b(exams?|date ?sheet|datesheet)\b/.test(n);
  const hasPronoun = /\b(it|its|that|this|them|same|her|his|their)\b/.test(n);
  // "my ..." always refers to the active device profile, never the previously discussed teacher.
  const asksOwnProfile = /\b(my|mine)\b/.test(n);

  // Teacher profile follow-ups (free periods, day timetable, rooms, office, phone...)
  if (context.teacherName && !asksOwnProfile && toks.length <= 8) {
    const tn = context.teacherName;
    const teacherDay = n.match(/^(?:(?:and|also|what about|how about)\s+)?(?:on\s+)?(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\??$/);
    if (teacherDay) {
      const focus = context.teacherFocus === "free" ? "free" : "timetable";
      return `${tn} ${focus} ${teacherDay[1]}`;
    }
    if (/^(?:(?:and|also|what about|how about)\s+)?(this week|weekly|full week|all week|week|whole week)\??$/.test(n)) return `${tn} timetable`;
    const short = hasPronoun || toks.length <= 5;
    if (short) {
      if (wantsWhere) return /\b(office|cabin)\b/.test(n) ? `${tn} office` : `${tn} rooms`;
      if (/\b(free|busy|available)\b/.test(n)) return /\b(right now|currently|now|live|status)\b/.test(n) ? `${tn} live status` : `${tn} free`;
      if (/\b(office|cabin)\b/.test(n)) return `${tn} office`;
      if (/\b(phone|phones|mobile|number|numbers|contact|call)\b/.test(n)) return `${tn} phone`;
      if (/\b(email|e-mail|mail)\b/.test(n)) return `${tn} email`;
      if (/\b(mentor|mentoring|mentee|mentees)\b/.test(n)) return `${tn} mentor`;
      if (/\b(role|roles|position|positions|designation)\b/.test(n)) return `${tn} role`;
      if (/\b(subject|subjects|teaches|teaching)\b/.test(n)) return `${tn} subjects`;
      if (/\b(timetable|schedule|classes|lectures)\b/.test(n)) return `${tn} timetable`;
      if (/\b(live|right now|currently|busy now|free now)\b/.test(n)) return `${tn} live status`;
    }
  }

  // Location follow-ups (phone, hours, repeat "where is it?")
  if (context.intent === "locations" && context.locationName && (hasPronoun || toks.length <= 6)) {
    if (/\b(phone|phones|number|numbers|contact|contacts|email|timing|timings|hours|open|close|warden|caretaker)\b/.test(n)) {
      const cleaned = n.replace(/\b(its|it|the|is|are|what|whats|of|for|please|tell|me|give|can|i|have|has|a|an)\b/g, " ").replace(/\s+/g, " ").trim() || "contact";
      return `${context.locationName} ${cleaned}`;
    }
    if (/\b(where|located|location|address)\b/.test(n) && (hasPronoun || toks.length <= 3)) return `where is ${context.locationName}`;
  }

  if (last && (wantsWhere || wantsTeacher) && (hasPronoun || toks.length <= 3)) {
    return wantsWhere ? `${last.subject} class on ${last.day}` : `who teaches ${last.subject}`;
  }
  if (ref && (hasPronoun || toks.length <= 4)) {
    if (wantsCredits && (hasPronoun || /^(its )?(credits?|marks|units|syllabus)\??$/.test(n))) return `syllabus of ${context.code || ref}`;
    if (wantsPapers && (hasPronoun || /^(its )?(papers?|pyqs?)\??$/.test(n))) return `papers for ${context.code || ref}`;
    if (wantsTeacher && (hasPronoun || /^(who teaches( it| that)?|teacher|faculty)\??$/.test(n))) return `who teaches ${context.code || ref}`;
    if (wantsExam && (hasPronoun || /^(its )?exams?\??$/.test(n))) return `exam for ${context.code || ref}`;
    if (wantsWhere && (hasPronoun || /^(where( is it| is that)?|which room)\??$/.test(n))) return `${ref} class`;
  }

  // Academic calendar follow-ups: "and second year?", "what about its exams?", "and preparatory leave?"
  if (context.intent === "calendar" && context.calendarKind && toks.length <= 8) {
    const kindWord = context.calendarKind;
    if (/^(?:(?:and|also|what about|how about)\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|final|leet|b\.?voc|b\.?com)(?:\s+year)?\??$/.test(n)) {
      return `academic calendar ${n.replace(/^(?:and|also|what about|how about)\s+/, "")}`;
    }
    if (/^(?:(?:and|also|what about|how about)\s+)?(?:its |their |the )?(?:exams?|classes|semester|prep(?:aratory)? leave)\??$/.test(n)) {
      return `academic calendar ${kindWord} ${n.includes("prep") ? "preparatory leave" : n.includes("class") || n.includes("semester") ? "semester start" : "exams start"}`;
    }
  }

  const dayMatch = n.match(/^(?:and |what about |how about |also )?(?:on )?(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\??$/);
  if (dayMatch) {
    const dw = dayMatch[1];
    if (context.intent === "exams" && (dw === "today" || dw === "tomorrow")) return `exam ${dw}`;
    if (context.intent === "rooms" && context.room) return `${context.room} classes ${dw}`;
    if (context.intent === "timetable" || context.subject) return context.subject ? `${context.subject} class ${dw}` : `classes ${dw}`;
  }
  if (/^(?:and |what about |how about |also )?(this week|weekly|full week|all week|week|whole week)\??$/.test(n)) {
    if (context.intent === "rooms" && context.room) return `${context.room} classes this week`;
    if (context.intent === "timetable" || context.subject) return context.subject ? `${context.subject} class this week` : "classes this week";
  }
  if (context.intent === "department") {
    const dm = n.match(/^(?:and |what about |how about |also |for )?(civil|cse|cs|computer science|computer|ece|electronics|ee|electrical|it|information technology|me|mechanical|mba|mca|applied science|applied|as|architecture|ce)(?: department| dept)?\??$/);
    if (dm) return `hod of ${dm[1]}`;
  }
  return raw;
}

function attachContext(res, q, profile, now) {
  const ctx = { intent: res.intent || "" };
  if (res._hints && typeof res._hints === "object") Object.assign(ctx, res._hints);
  delete res._hints;
  const baseGroup = profile ? profileSelectionGroup(profile) : null;
  let group = baseGroup;
  let entries = [];
  if (res.intent === "timetable" || res.intent === "briefing") {
    // Only timetable-like answers may switch the conversation to an explicitly named group.
    const scoped = scheduleFor(profile, q);
    if (scoped.group) { group = scoped.group; entries = scoped.entries || []; }
  } else if (res.intent === "teachers" && baseGroup) {
    entries = scheduleForGroup(baseGroup, profile).entries;
  }
  if (group) ctx.group = group;
  const code = extractCode(q);
  if (code) ctx.code = code;
  const day = extractDay(q);
  if (day) ctx.day = day;
  const room = findRoomInQuestion(q);
  if (room) ctx.room = room;
  if (res.intent === "timetable" && entries.length) {
    const subj = pickSubjectEntries(entries, q);
    if (subj.length) ctx.subject = subj[0].subject;
    else {
      const found = findClassNowOrNext(entries, now);
      const e = found.ongoing || found.next?.entry || null;
      if (e) ctx.lastClass = { subject: e.subject, day: e.day, room: e.room, start: e.start, end: e.end, teacher: e.teacher };
    }
  }
  if (res.intent === "teachers" && !ctx.subject && !ctx.teacherKey && entries.length) {
    const subj = pickSubjectEntries(entries, q);
    if (subj.length) ctx.subject = subj[0].subject;
  }
  res.context = ctx;
  return res;
}

function splitCompound(raw) {
  if (/\b(difference|between|vs\.?|versus)\b/i.test(raw)) return null;
  // A syllabus question naming two branches/programmes is one scope question, not two independent questions.
  if (/\b(?:syllabus|syllabi|subjects?|courses?|curriculum|scheme)\b/i.test(raw)
    && /\b(?:cse|cs|ece|ec|ee|me|ce|it|rai|bba|bca|mca|mba|bcom|b\.?\s?arch|arch|mechanical|civil|electrical|electronics|computer\s+science|computer\s+applications|applied\s+sciences|information\s+technology|business\s+administration)\b[^?]*?\b(?:and|&)\b[^?]*?\b(?:cse|cs|ece|ec|ee|me|ce|it|rai|bba|bca|mca|mba|bcom|b\.?\s?arch|arch|mechanical|civil|electrical|electronics|computer\s+science|computer\s+applications|applied\s+sciences|information\s+technology|business\s+administration)\b/i.test(raw)) return null;
  // Protect fixed official names that contain "and"/"&" from being split into separate questions.
  const protectedRaw = String(raw || "")
    .replace(/\b(training)\s+(?:and|&)\s+(placement)\b/gi, "$1 \u0001 $2")
    .replace(/\b(mechanical)\s+(?:and|&)\s+(production)\b/gi, "$1 \u0001 $2")
    .replace(/\b(electronics)\s+(?:and|&)\s+(communication)\b/gi, "$1 \u0001 $2")
    .replace(/\b(drawing)\s+(?:and|&)\s+(graphics)\b/gi, "$1 \u0001 $2")
    .replace(/\b(electrical)\s+(?:and|&)\s+(electronics)\b/gi, "$1 \u0001 $2")
    .replace(/\b(computer science)\s+(?:and|&)\s+(engineering)\b/gi, "$1 \u0001 $2")
    .replace(/\b(research)\s+(?:and|&)\s+(consultancy)\b/gi, "$1 \u0001 $2")
    .replace(/\b(computer applications)\s+(?:and|&)\s+(computer cent(?:re|er))\b/gi, "$1 \u0001 $2");
  if (!/\s+(?:and|also|plus|&)\s+/i.test(protectedRaw)) return null;
  const parts = protectedRaw.split(/\s+(?:and|also|plus|&)\s+/i).map((s) => s.replace(/\u0001/g, "and").trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts.some((p) => p.length < 4)) return null;
  return parts;
}

function combineResults(parts) {
  const facts = [];
  const seenF = new Set();
  for (const p of parts) {
    for (const f of p.facts || []) {
      const k = `${f.label}|${f.value}`;
      if (!seenF.has(k)) { seenF.add(k); facts.push(f); }
    }
  }
  const sources = dedupeSources(parts.flatMap((p) => p.sources || []));
  const actions = [];
  const seenA = new Set();
  for (const p of parts) {
    for (const a of p.actions || []) {
      const k = `${a.label}|${a.href}`;
      if (!seenA.has(k) && actions.length < 6) { seenA.add(k); actions.push(a); }
    }
  }
  const followups = [];
  for (const p of parts) {
    for (const f of p.followups || []) if (!followups.includes(f) && followups.length < 6) followups.push(f);
  }
  const text = parts.map((p, i) => `(${i + 1}) ${p.text}`).join(" ");
  return baseAnswer("combined", text, { facts, sources, actions, followups });
}

/* ==========================================================================
   Main entry
   ========================================================================== */
export async function answer(question, { profile = null, now = new Date(), context = null, noCompound = false } = {}) {
  try {
    const rawInput = normalizeCampusQuery(String(question || "").trim());
    if (!rawInput) {
      return baseAnswer("empty", "Ask me about your timetable, rooms and room-source conflicts, exams and the Even Semester 2026–27 calendar, holiday dates and lists, notices, syllabus, teachers, mentors, official roles, campus locations or previous-year papers. I answer only from verified local GNDEC data and the profile saved on this device.",
        { sources: [SRC.timetable(), SRC.notices(), SRC.scheme()], followups: ["When is my next class?", "Which rooms are free now?", "Which rooms have timetable conflicts?", "When is my next exam?"] });
    }
    let raw = resolveFollowup(rawInput, context);
    const q = norm(raw);
    const info = nowInfo(now);
    const finish = (res) => attachContext(res, raw, profile, now);
    const hasCode = Boolean(extractCode(q)) || tokens(q, true).some((t) => /^[a-z]{2,5}\d{2,4}$/i.test(t));
    const firstYearMention = /\b(first[- ]year|1st year|fresher|sem(ester)?[- ]?[12]|1st sem|2nd sem|first semester|second semester)\b/.test(q);
    const firstYearProfile = Boolean(profile && isFirstYear(profile) && ["1", "2", 1, 2].map(String).includes(String(profile.semester)));
    const asksScheme = hasAny(q, ["syllabus", "syllabi", "credit", "credits", "subject", "subjects", "course", "courses", "scheme", "overview", "curriculum", "list", "units", "marks"]) &&
      !hasAny(q, ["timetable", "class", "classes", "room", "rooms", "exam", "exams", "paper", "papers", "teacher", "who teaches", "notice", "notices", "holiday", "holidays", "download", "downloads", "mentor", "fee"]);

    // Small talk / help
    if (/^(hi|hii|hello|hey|namaste|sat sri akal)\b/.test(q) && tokens(raw).length <= 3) {
      const name = profile?.name ? `, ${String(profile.name).split(/\s+/)[0]}` : "";
      return baseAnswer("greeting", `Hello${name}! Ask me about today's classes, a room or room-source conflict, exam and Even Semester dates, holidays, the syllabus, a brief of your day, or notices — I answer only from verified campus data.`,
        { sources: [SRC.timetable()], followups: ["Brief me for today", "When is my next class?", "When is my next exam?", "Do I have free periods today?"] });
    }
    if (/^(thanks|thank you|thx|ok thanks|great)\b/.test(q)) {
      return baseAnswer("thanks", "Happy to help. Everything I answer comes from the local official-data snapshot with sources listed.", { sources: [SRC.timetable()] });
    }
    if (hasAny(q, ["what can you do", "help me", "how do you work", "what do you know", "commands"])) {
      return baseAnswer("help", "I'm Compass Brain, a deterministic assistant that reads only the local GNDEC data snapshot and your saved profile — no LLM, no external inference. Ask me for: a daily brief, next class or any day's classes, free gaps between classes, weekly stats (busiest/lightest day), any room's weekly timetable or live status, the aggregated room-timetable stats, zero-class rooms, room-source conflicts, which official department exports a room comes from, aliases, or the MBA room-schedule limit, exams by date/subject/code, the Even Semester 2026–27 B.Tech Semester 2 calendar (start, last class, teaching days, MSE-I/II, preparatory holidays, ESE, evaluation, training), holiday dates or full holiday lists by month/year, notices, first-year semester subjects, syllabus/credits by course code, who teaches a subject, any teacher or mentor's published profile/phone/office/subjects/timetable/free periods/rooms, official administrative roles, verified campus locations and routes, official downloads, URN/CRN/registration explanations, or previous-year papers. I also remember context for short follow-ups like “and tomorrow?” or “where is it?”.",
        { sources: [SRC.timetable(), SRC.notices(), SRC.scheme()], followups: ["Brief me for today", "Which rooms have timetable conflicts?", "When are B.Tech Semester 2 exams?", "List all holidays in 2027", "Where is the admission cell?", "Syllabus of BSC101"] });
    }

    if (/^(what is todays date|whats todays date|what is the date( today)?|whats the date( today)?|what is todays day|what day is (it|today)|what date is it( today)?|what is today|whats today|todays date|today date|today s date|what is the day today)\??$/.test(q)) {
      const dateText = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      return baseAnswer("date", `Today is ${dateText} (from your device clock).`,
        { facts: [{ label: "Today", value: dateText }], sources: [src("Device clock", "")], followups: ["Brief me for today", "When is my next class?"] });
    }

    // Deterministic academic calculators (arithmetic over the numbers the user supplies only).
    const calcAnswer = answerCalculator(raw, q);
    if (calcAnswer) {
      if (!calcAnswer.sources || !calcAnswer.sources.length) {
        calcAnswer.sources = [src("Deterministic calculator — arithmetic on values you supplied", "")];
      }
      return finish(calcAnswer);
    }

    // Compound questions: answer each clear part with its own sources, safely bounded.
    if (!noCompound) {
      const segments = splitCompound(raw);
      if (segments) {
        let running = context;
        const parts = [];
        let allOk = true;
        for (const seg of segments) {
          const part = await answer(seg, { profile, now, context: running, noCompound: true });
          if (!part || part.ok !== true || ["fallback", "empty", "thanks", "greeting", "help"].includes(part.intent)) { allOk = false; break; }
          parts.push(part);
          running = mergeContext(running, part.context || { intent: part.intent });
        }
        if (allOk && parts.length >= 2) {
          const combined = combineResults(parts);
          combined.context = running || {};
          return combined;
        }
      }
    }

    // URN / CRN / registration / ID card explainer (never derived or guessed)
    if (!hasAny(q, ["download", "form", "proforma", "duplicate", "reissue", "apply"]) &&
      (hasAny(q, ["urn", "university roll", "university roll number", "crn", "college roll", "registration number", "registration no", "id card", "identity card", "id-card"]) ||
        /\b(my|what|difference|vs)\b/.test(q) && hasAny(q, ["registration", "reg no"]))) {
      return finish(answerIdentifiers(q, profile));
    }

    // Admission process/eligibility questions are not location lookups; answer with the official guidance.
    const admissionGuidance = answerCollegeAdmissions(raw, q);
    if (admissionGuidance) return finish(admissionGuidance);

    // Department / HoD contacts (explicit "where is the X department?" goes to verified locations)
    const locationLookup = hasLocationCue(q) &&
      !hasAny(q, ["hod", "head of department", "head of the department", "department head", "who heads", "who is", "contact", "email", "phone", "website", "homepage"]);
    if (hasAny(q, ["hod", "head of department", "head of the department", "department head", "who heads", "department", "departments", "dept"]) &&
      !locationLookup && !hasAny(q, ["exam", "syllabus", "paper", "notice", "timetable", "class"])) {
      const d = answerDepartment(q);
      if (d) return finish(d);
    }

    // Personal profile fields (unless this is a first-year course/subject overview or exam-centre question)
    if (/\b(my|mine)\b/.test(q) && !(firstYearProfile && asksScheme && !hasCode) && !isExamCentreQuery(q) &&
      hasAny(q, ["section", "subsection", "group", "crn", "roll", "registration", "semester", "branch", "urn", "mentor", "venue", "profile"])) {
      if (hasAny(q, ["mentor"]) && profile?.mentor) return finish(answerTeachers(q, profile, now, info));
      if (hasAny(q, ["mentor"]) && !hasAny(q, ["section", "subsection", "group", "crn", "roll", "registration", "semester", "branch", "urn", "venue", "profile"])) {
        return finish(answerTeachers(q, profile, now, info));
      }
      return finish(answerProfile(q, profile));
    }

    // Daily briefing
    if (hasAny(q, ["brief me", "briefing", "daily brief", "campus brief", "catch me up", "daily digest", "what should i know today", "whats happening today", "what is happening today", "summary of today", "my day at a glance", "overview of today", "whats up today", "what is up today"])) {
      return finish(answerBriefing(q, profile, now, info));
    }

    // Teacher / mentor / official role lookup (strict names, never fuzzy-merged)
    const teacherLookup = answerTeacherLookup(q, now, info, profile);
    if (teacherLookup) return finish(teacherLookup);

    // Free gaps between classes
    if (hasAny(q, ["free period", "free periods", "free time", "free class", "free classes", "gap between", "gaps between", "gaps", "break between", "when am i free", "when do i have free", "when are we free", "between classes"])) {
      return finish(answerFreePeriods(q, profile, now, info));
    }

    // Previous-year papers
    if (hasAny(q, ["paper", "papers", "question bank", "question banks", "previous year", "previous year papers", "previous-year", "pyq", "pyqs", "past year", "past papers"])) {
      return finish(await answerPapers(q));
    }

    // Verified campus locations (places, department addresses, rooms, address/map/how-to-reach)
    const locationAnswer = answerLocation(q);
    if (locationAnswer) return finish(locationAnswer);

    // Curated, dated college-wide facts (history, programmes, fees, hostels, facilities…)
    const collegeAnswer = answerCollegeKnowledge(raw, q, profile, now);
    if (collegeAnswer) return finish(collegeAnswer);

    // Rooms (specific room schedule/status, metadata, conflicts, sources, zero-class rooms or MBA limit)
    const mentionedRoom = findRoomInQuestion(raw);
    const roomStatusWords = ["free", "busy", "in use", "occupied", "available", "status", "right now", "now", "vacant"];
    const roomScheduleWords = ["what classes", "which classes", "classes in", "class in", "classes are", "schedule", "timetable", "when", "today", "tomorrow", "this week", "weekly", "list", "class", "classes", "entries", "scheduled"];
    const roomMetaWords = ["conflict", "conflicts", "disagree", "clash", "mismatch", "source", "sources", "export", "exports", "provenance", "alias", "aliases", "aka", "department", "departments", "generated", "updated", "snapshot", "mba", "no classes", "zero classes", "empty"];
    if (!isPureLocationQuestion(raw) && (hasAny(q, ["room", "rooms", "free now", "vacant", "occup", "g6", "f1", "lab", "classroom"]) ||
      (mentionedRoom && (hasAny(q, roomStatusWords) || hasAny(q, roomScheduleWords) || hasAny(q, roomMetaWords) || Boolean(extractDay(q)))))) {
      const r = answerRooms(q, now, info, profile);
      if (r) return finish(r);
    }

    // Mentor / teacher / faculty
    if (hasAny(q, ["mentor", "who teaches", "who is teaching", "teacher", "teachers", "faculty", "professor", "professors", "contact", "email"]) &&
      !hasAny(q, ["exam", "exams", "syllabus", "paper", "papers", "download", "form"])) {
      const t = answerTeachers(q, profile, now, info);
      if (t) return finish(t);
    }

    // Academic calendar periods (official Jul–Dec 2026 calendar) — routed before syllabus/exams/holidays/downloads
    // so semester-start, preparatory-leave and exam-period planning questions use the verified calendar,
    // while individual "my/next exam" and date-sheet queries continue to the exam handlers.
    const calendarAnswer = answerAcademicCalendar(q, profile, now);
    if (calendarAnswer) return finish(calendarAnswer);

    // Deterministic syllabus/scheme knowledge (first-year scheme + all indexed department courses).
    // Routed before exams so scheme facts (ESE/MSE/CA marks, credits, units) are answered from verified
    // syllabus text instead of exam-date handlers; genuine exam logistics return null and fall through.
    const syllabusKnowledge = sylSmartAnswer(raw, q, profile, context);
    if (syllabusKnowledge) return finish(syllabusKnowledge);

    // Exams (including transcribed MSE-II notices and ESE centre allocations)
    if (/\b(?:mse|midterm|mid-term)\b/.test(q) || /\bmse[\s-]*(?:2|ii|two)\b/.test(q) ||
      hasAny(q, ["exam", "exams", "date sheet", "date sheets", "datesheet", "datesheets", "ese", "mid term", "midterm", "test", "tests", "workshop exam", "exam centre", "exam center"])) {
      if (isExamCentreQuery(q)) {
        const centre = answerExamCentre(raw, q, profile);
        if (centre) return finish(centre);
      }
      if (isMseNoticeQuery(q)) {
        const mse = answerMseNotices(raw, q, profile, now);
        if (mse) return finish(mse);
      }
      return finish(answerExams(raw, profile, now, info));
    }

    // Holidays (including named festivals/dates like "When is Holi?")
    if (hasAny(q, ["holiday", "holidays", "vacation", "off day", "closed", "leave"]) ||
      (asksNamedHoliday(q) && !hasAny(q, ["who", "where", "exam", "class", "room", "teacher", "syllabus", "paper", "result"]))) {
      return finish(answerHoliday(q, now));
    }

    // Timetable / class / weekly stats
    if (hasAny(q, ["class", "classes", "lecture", "lectures", "lab", "labs", "timetable", "time table", "schedule", "period", "today", "tomorrow", "next up", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "busiest", "lightest", "heaviest", "freest", "most classes", "least classes", "how many classes"]) || extractDay(q)) {
      return finish(answerNextClass(q, profile, now, info));
    }

    // Notices
    if (hasAny(q, ["notice", "notices", "announcement", "announcements", "circular", "circulars", "news"])) {
      return finish(answerNotices(q));
    }

    // Official downloads / forms
    if (hasAny(q, ["download", "downloads", "form", "forms", "bonafide", "transcript", "migration", "bus pass", "gate pass", "duplicate", "reissue", "fee structure", "academic calendar", "proforma"])) {
      const dl = answerDownloads(q);
      if (dl) return finish(dl);
    }

    // Papers fallback for "question bank" phrasing without other intent
    if (hasAny(q, ["question bank", "question banks", "pyq", "pyqs", "previous year", "previous years"])) {
      return finish(await answerPapers(q));
    }

    // Safe location fallback for explicit "where is X" questions with no verified record
    const unknownLocation = answerLocationUnknown(raw);
    if (unknownLocation) return finish(unknownLocation);

    // Bare/topic queries (e.g. "physics", "dbms", "computer networks") resolve only to a verified course.
    const bareTopic = sylBareTopicAnswer(raw, q, profile);
    if (bareTopic) return finish(bareTopic);

    return finish(fallback(raw, profile));
  } catch (err) {
    console.error("Compass Brain failed, using safe fallback:", err);
    return baseAnswer("fallback", "Something went wrong while reading the local campus data, so I can't answer that safely right now. No facts were guessed — please try again or browse the relevant section.",
      { sources: [SRC.timetable(), SRC.notices()], actions: [{ label: "Open timetable", href: "#/timetable" }, { label: "Open notices", href: "#/notices" }] });
  }
}

/* Suggested questions shown in the Ask view and dashboard. */
export function suggestedQuestions(profile) {
  const base = [
    "Brief me for today",
    "When is my next class?",
    "When is my next exam?",
    "Which rooms are free now?",
    "Next holiday",
    "Which rooms have timetable conflicts?",
    "When does college open?",
    "Latest notices",
    "When are B.Tech Semester 2 exams?",
    "List all holidays in 2027",
    "Syllabus of BSC101",
    "Papers for BSC101",
    "Where is the admission cell?"
  ];
  if (profile?.mentor) return ["Who is my mentor?", "Brief me for today", "When is my next class?", "When is my next exam?", "Which rooms have timetable conflicts?", "Next holiday", "When does college open?", "Latest notices"];
  return base;
}

export const brainMeta = {
  engine: "Compass Brain (deterministic rules over local official data)",
  usesLLM: false,
  usesEmbeddings: false,
  usesExternalInference: false
};
