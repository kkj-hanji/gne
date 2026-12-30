/**
 * GNDEC Pulse - official departmental room timetable aggregator.
 *
 * Reads the published FET "rooms_days_horizontal" HTML exports from eight
 * official GNDEC department sites, normalises room labels across sources,
 * merges the same class listed by multiple departments and keeps genuine
 * source disagreements visible instead of inventing a winner.
 *
 * No live network call is required when the checked-in build cache exists:
 * the builder tries the official URL first and falls back to the cache.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(__dirname, "..");
const OUT = path.join(APP, "public", "data");
const CACHE = path.join(__dirname, "_cache", "rooms");

export const ROOM_SOURCES = [
  {
    id: "appsc", short: "APS", department: "Applied Sciences", label: "Applied Sciences (first year)",
    page: "https://appsc.gndec.ac.in/time_tables",
    url: "https://appsc.gndec.ac.in/sites/default/files/2026-09/17_09_2026_rooms_days_horizontal.html"
  },
  {
    id: "cse", short: "CSE", department: "Computer Science & Engineering", label: "CSE",
    page: "https://cse.gndec.ac.in/",
    url: "https://cse.gndec.ac.in/sites/default/files/TT%20July%20December%202026_rooms_days_horizontal%20%283%29.html"
  },
  {
    id: "ece", short: "ECE", department: "Electronics & Communication Engineering", label: "ECE",
    page: "https://ece.gndec.ac.in/",
    url: "https://ece.gndec.ac.in/sites/default/files/rooms%20tt_4.html"
  },
  {
    id: "ee", short: "EE", department: "Electrical Engineering", label: "EE",
    page: "https://ee.gndec.ac.in/",
    url: "https://ee.gndec.ac.in/sites/default/files/Rooms%20TT_1.html"
  },
  {
    id: "me", short: "ME", department: "Mechanical & Production Engineering", label: "ME",
    page: "https://me.gndec.ac.in/",
    url: "https://me.gndec.ac.in/sites/default/files/july%20to%20dec%202026_rooms_days_horizontal%20%281%29_0.html"
  },
  {
    id: "ce", short: "CE", department: "Civil Engineering", label: "CE",
    page: "https://ce.gndec.ac.in/",
    url: "https://ce.gndec.ac.in/sites/default/files/TT_07_09_26_rooms_days_horizontal.html"
  },
  {
    id: "it", short: "IT", department: "Information Technology", label: "IT",
    page: "https://it.gndec.ac.in/",
    url: "https://it.gndec.ac.in/sites/default/files/july-dec%202026-27final26-27-8_rooms_days_horizontal.html"
  },
  {
    id: "mca", short: "MCA", department: "Computer Applications", label: "MCA",
    page: "https://mca.gndec.ac.in/",
    url: "https://mca.gndec.ac.in/sites/default/files/ca_July26_rooms_days_horizontal_0.html"
  }
];

const SOURCE_ORDER = Object.fromEntries(ROOM_SOURCES.map((s, i) => [s.id, i]));
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();

const DAY_MAP = {
  m: "Monday", mon: "Monday", monday: "Monday",
  t: "Tuesday", tue: "Tuesday", tues: "Tuesday", tuesday: "Tuesday",
  w: "Wednesday", wed: "Wednesday", wednesday: "Wednesday",
  th: "Thursday", thu: "Thursday", thur: "Thursday", thurs: "Thursday", thursday: "Thursday",
  f: "Friday", fri: "Friday", friday: "Friday",
  sat: "Saturday", saturday: "Saturday",
  sun: "Sunday", sunday: "Sunday"
};
const dayName = (label) => DAY_MAP[clean(label).toLowerCase().replace(/\./g, "")] || null;

function toMinutes(h, m, meridiem) {
  if (m > 59) return null;
  if (meridiem) {
    const p = meridiem.toLowerCase();
    if (p === "pm" && h < 12) h += 12;
    if (p === "am" && h === 12) h = 0;
    return h * 60 + m;
  }
  // GNDEC room exports run roughly 08:30-17:30: 1:30..7:30 means afternoon.
  if (h >= 1 && h <= 7) h += 12;
  return h * 60 + m;
}
function parseTimeLabel(value) {
  const s = clean(value);
  const range = s.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm)?\s*(?:-|to)\s*(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm)?/i);
  if (range) {
    const start = toMinutes(Number(range[1]), Number(range[2]), range[3]);
    const end = toMinutes(Number(range[4]), Number(range[5]), range[6]);
    return { start, end };
  }
  const m = s.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm)?/i);
  if (!m) return null;
  return { start: toMinutes(Number(m[1]), Number(m[2]), m[3]), end: null };
}

function splitLines(td) {
  const copy = td.cloneNode(true);
  copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  return copy.textContent.split(/\n/).map(clean).filter(Boolean);
}
function isEmptyCell(td) {
  const txt = clean(td.textContent);
  if (!txt || /^[-]+$/.test(txt) || txt === "-x-") return true;
  return false;
}
function tableName(table) {
  const cap = clean(table.querySelector("caption .name")?.textContent || "");
  if (cap) return cap;
  const th = [...table.querySelectorAll("thead th")].find((x) => !x.classList.contains("xAxis") && clean(x.textContent));
  return clean(th?.textContent || "");
}

/* Subject + activity tail recognition. GNDEC departments use L/T/P plus a few
   combined or parenthesised FET tags; the EE export writes "Tu" for tutorial. */
const PLAIN_TYPE_RE = /^(?:[LTP](?:\s*\([^)]*\))?|\([LTP]\)|E\s*\([LTP]\)|MC|Tu|L\s*\+\s*[TP])$/i;
function normalizePlainType(raw) {
  const t = clean(raw);
  if (!PLAIN_TYPE_RE.test(t)) return "";
  if (/^Tu$/i.test(t)) return "T";
  if (/^L\s*\+\s*[TP]$/i.test(t)) return t.replace(/\s+/g, "");
  if (/^\([LTP]\)$/i.test(t)) return t.slice(1, -1);
  if (/^E\s*\([LTP]\)$/i.test(t)) return t.replace(/\s+/g, "");
  return t.toUpperCase();
}
function parseSubjectLine(line) {
  const s = clean(line);
  const m = s.match(/^(.+?)\s+([A-Za-z()+]+(?:\s*\([^)]*\))?)$/);
  if (m) {
    const type = normalizePlainType(m[2]);
    if (type) return { subject: clean(m[1]), type };
  }
  return { subject: s, type: "" };
}

function parsePlainCell(td, group, day, start, end, sourceId) {
  const lines = splitLines(td);
  const cleanedLines = lines.filter((l) => !isEmptyCell({ textContent: l }));
  if (!cleanedLines.length) return null;
  const subjectLine = cleanedLines[cleanedLines.length - 1];
  let cohort = "";
  let teacher = "";
  if (cleanedLines.length >= 3) {
    cohort = cleanedLines[0];
    teacher = cleanedLines.slice(1, -1).join(" ");
  } else if (cleanedLines.length === 2) {
    cohort = cleanedLines[0];
  } else {
    return { unparsed: cleanedLines.join(" | ") };
  }
  const subj = parseSubjectLine(subjectLine);
  return {
    entry: {
      id: `${sourceId}-${group}-${day}-${start}-${subj.subject}-${cohort}`,
      group, day, start, end,
      subject: subj.subject, type: subj.type, teacher: teacher || "",
      cohorts: cohort, room: group, sourceId
    }
  };
}
function parseSemanticCell(td, group, day, start, end, sourceId) {
  const subjectEl = td.querySelector(".subject");
  if (!subjectEl) return null;
  const subject = clean(subjectEl.textContent);
  const activityEl = td.querySelector(".activitytag") || subjectEl.querySelector(".activitytag");
  const teacher = clean(td.querySelector(".teacher")?.textContent || "");
  const cohorts = clean(td.querySelector(".studentsset")?.textContent || "");
  const type = normalizePlainType(activityEl?.textContent || "");
  return {
    entry: {
      id: `${sourceId}-${group}-${day}-${start}-${subject}-${cohorts}`,
      group, day, start, end,
      subject, type, teacher, cohorts, room: group, sourceId
    }
  };
}

function parseFooterTimestamp(html) {
  const plain = String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");
  const m = plain.match(/FET\s+([\d.]+)\s+on\s+(\d{1,2})\/(\d{1,2})\/(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return null;
  const [, version, mm, dd, yy, hh, min, ap] = m;
  const year = 2000 + Number(yy);
  let hour = Number(hh);
  const upper = ap.toUpperCase();
  if (upper === "PM" && hour < 12) hour += 12;
  if (upper === "AM" && hour === 12) hour = 0;
  const p2 = (n) => String(n).padStart(2, "0");
  const date = `${year}-${p2(Number(mm))}-${p2(Number(dd))}`;
  const time = `${p2(hour)}:${p2(Number(min))}`;
  return {
    fetVersion: version,
    generatedAt: `${date}T${time}:00+05:30`,
    generatedLabel: `${Number(dd)}/${Number(mm)}/${year} ${hour % 12 || 12}:${p2(Number(min))} ${upper}`
  };
}

/** Parse one official rooms_days_horizontal HTML export. */
export function parseRoomHtml(html, source) {
  const { document } = parseHTML(html);
  const tables = [...document.querySelectorAll("table")].filter((t) => t.querySelector("thead") && t.querySelector("tbody"));
  const outTables = [];
  const entries = [];
  const unparsed = [];
  let emptyTables = 0;
  let xCells = 0;

  for (const table of tables) {
    const group = tableName(table);
    if (!group) continue;
    const headers = [...table.querySelectorAll("thead .xAxis")].map((h) => dayName(h.textContent));
    const rows = [...table.querySelectorAll("tbody tr")].filter((r) => r.querySelector("th.yAxis"));
    const rawTimes = rows.map((r) => parseTimeLabel(r.querySelector("th.yAxis")?.textContent || ""));
    const starts = rawTimes.map((t) => t?.start ?? null);
    const ends = [];
    for (let i = 0; i < rows.length; i++) {
      const explicit = rawTimes[i]?.end;
      if (explicit && starts[i] != null && explicit > starts[i]) { ends[i] = explicit; continue; }
      let next = null;
      for (let j = i + 1; j < rows.length; j++) {
        if (starts[j] != null) { next = starts[j]; break; }
      }
      ends[i] = starts[i] == null ? null : (next && next > starts[i] ? next : starts[i] + 60);
    }
    const activeSpans = Array(headers.length).fill(0);
    let tableEntries = 0;
    rows.forEach((row, rowIndex) => {
      const start = starts[rowIndex];
      const cells = [...row.children].filter((x) => x.tagName === "TD");
      let nextCell = 0;
      for (let col = 0; col < headers.length; col++) {
        if (activeSpans[col] > 0) { activeSpans[col] -= 1; continue; }
        const td = cells[nextCell++];
        if (!td) continue;
        const rowSpan = Number(td.getAttribute("rowspan") || 1);
        const colSpan = Number(td.getAttribute("colspan") || 1);
        const end = ends[rowIndex + rowSpan - 1] != null && ends[rowIndex + rowSpan - 1] > start ? ends[rowIndex + rowSpan - 1] : start + 60;
        const day = headers[col];
        if (clean(td.textContent) === "-x-") xCells += 1;
        if (start != null && day && !isEmptyCell(td)) {
          const parsed = td.querySelector(".subject")
            ? parseSemanticCell(td, group, day, start, end, source.id)
            : parsePlainCell(td, group, day, start, end, source.id);
          if (parsed?.entry) {
            const entry = { ...parsed.entry, dept: source.label, sourceId: source.id };
            entries.push(entry);
            tableEntries += 1;
          } else if (parsed?.unparsed) {
            unparsed.push({ sourceId: source.id, group, day, time: clean(rows[rowIndex].querySelector("th.yAxis").textContent), text: parsed.unparsed });
          } else {
            unparsed.push({ sourceId: source.id, group, day, time: clean(rows[rowIndex].querySelector("th.yAxis").textContent), text: clean(td.textContent) });
          }
        }
        for (let span = 0; span < colSpan; span++) if (rowSpan > 1) activeSpans[col + span] = rowSpan - 1;
        col += colSpan - 1;
      }
    });
    if (!tableEntries) emptyTables += 1;
    outTables.push({
      sourceId: source.id, dept: source.label, group, rawName: group,
      headers: headers.filter(Boolean), rows: rows.length,
      entries: tableEntries, starts: starts.filter((x) => x != null)
    });
  }
  return { tables: outTables, entries, unparsed, emptyTables, xCells };
}

/* ------------------------------------------------------------------ */
/* Canonical room aliases across official department exports           */
/* ------------------------------------------------------------------ */
const CANON = new Map(Object.entries({
  "A9(AUTOMOBILE BLOCK)": "A9 (AUTOMOBILE BLOCK)",
  "ADV. MEAS. LAB": "ADVANCE MEASUREMENT LAB",
  "MEAS. LAB": "MEASUREMENT LAB",
  "F102 AUTO BLK": "F102 (AUTOMOBILE BLOCK)",
  "F102(AUTOMOBILE BLOCK)": "F102 (AUTOMOBILE BLOCK)",
  "MBA COMP LAB": "COMP LAB MBA",
  "COMP LAB": "COMP LAB CE",
  "COMP. LAB EE": "COMP LAB EE",
  "COMP/L(EE)": "COMP LAB EE",
  "COMP/L(EC)": "COMP LAB EC",
  "DBMS_Lab": "DBMS LAB IT DEPT",
  "OS_Lab": "OS LAB IT DEPT",
  "OS1 LAB IT DEPT": "OS LAB IT DEPT",
  "PL_Lab": "PL LAB IT DEPT",
  "PL1 LAB IT DEPT": "PL LAB IT DEPT",
  "WD_Lab": "WD LAB IT DEPT",
  "WD LAB IT DEPT": "WD LAB IT DEPT",
  "HPC_Lab": "HPC LAB IT DEPT",
  "HPC LAB IT DEPT": "HPC LAB IT DEPT",
  "HW_Lab": "HW LAB IT DEPT",
  "HW Lab (IT DEPT.)": "HW LAB IT DEPT",
  "IOT_Lab": "IOT LAB IT DEPT",
  "IoT Lab (IT DEPT.)": "IOT LAB IT DEPT",
  "OS LAB": "OS LAB CSE DEPT",
  "PL LAB": "PL LAB CSE DEPT",
  "R LAB": "R LAB CSE DEPT",
  "SL-II LAB": "SL-II LAB CSE DEPT",
  "SL-III LAB": "SL-III LAB CSE",
  "SL-IV LAB": "SL-IV LAB CSE",
  "G10 (MPE Dept.)": "G10",
  "G10 (MPE DEPT)": "G10",
  "G11 B (MPE Dept.)": "G11B",
  "G11B (MPE DEPT)": "G11B",
  "G11 C (MPE Dept.)": "G11C",
  "G11C (MPE DEPT)": "G11C",
  "G-3A (NR)": "G 3A",
  "PE LAB (BEE LAB 2)": "BEE LAB 2",
  "PE LAB/ BEE LAB 2": "BEE LAB 2",
  "HE LAB (ME)": "HE LAB",
  "HT LAB (ME)": "HT LAB",
  "FM LAB": "FM LAB (ME)",
  "FM LAB(ME)": "FM LAB (ME)",
  "TnP Seminar Hall": "TNP SEMINAR HALL",
  "TNP Seminar hall 1": "TNP SEMINAR HALL 1",
  "WS SEMINAR HALL": "W/S SEMINAR HALL",
  "SEMINAR HALL W/S": "W/S SEMINAR HALL",
  "f104": "F104",
  "f105": "F105",
  "r2": "R2",
  "dpt lib": "DPT LIB",
  "faculty Room": "Faculty Room",
  "Teach Office1": "Teach Office 1"
}));
const SCOPED_GENERIC = ["CG LAB", "CAD LAB", "SOM LAB"];
const SHORT = Object.fromEntries(ROOM_SOURCES.map((s) => [s.id, s.short]));

export function canonicalRoom(raw, sourceId) {
  const value = clean(raw);
  if (SCOPED_GENERIC.includes(value)) return `${value} (${SHORT[sourceId] || sourceId})`;
  if (CANON.has(value)) return CANON.get(value);
  const m = value.match(/^([FSG])-(\d+[A-Z]?)( \(.*\))?$/);
  if (m) return `${m[1]}${m[2]}${m[3] || ""}`;
  return value;
}

/* ------------------------------------------------------------------ */
/* Duplicate-class matching (same room, overlapping day/time)          */
/* ------------------------------------------------------------------ */
const TITLES = new Set(["MR", "MS", "MRS", "DR", "ER", "PF", "PROF", "SH", "SHRI"]);
const DEPTS = new Set(["APPSC", "APS", "MPE", "ME", "CE", "CSE", "CS", "ECE", "EC", "EE", "IT", "MCA", "MBA", "PHD", "APPL", "SCI"]);
const WEAK_SURNAMES = new Set(["KAUR", "SINGH", "KUMAR", "SHARMA"]);

function normText(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}
function compact(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}
function normalizeCohortSingle(raw, sourceId) {
  let s = compact(raw);
  if (!s) return "";
  // Applied Sciences omits the D1 prefix on first-semester cohorts (CEB2) while ME writes D1 CE B2.
  s = s.replace(/^D1(?=[A-Z])/, "");
  // CE writes CSE as D3CSEA and ECE as EC in cohort codes.
  s = s.replace(/^D(\d)CSE(?=[A-F])/, "D$1CS");
  s = s.replace(/^D(\d)ECE(?=[A-F])/, "D$1EC");
  // EE omits its own branch code (D2A -> D2EEA).
  if (sourceId === "ee" && /^D(\d)([A-F])\d*$/.test(s)) s = s.replace(/^(D\d)([A-F])/, "$1EE$2");
  return s;
}
function cohortTokens(raw, sourceId) {
  return String(raw || "").split(",").map((part) => normalizeCohortSingle(part, sourceId)).filter(Boolean);
}
function teacherTokens(teacher) {
  const t = String(teacher || "").toUpperCase().replace(/[_/&()]+/g, " ").replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { words: [], codes: [] };
  const rawTokens = t.split(" ").filter(Boolean);
  const words = [];
  const codes = [];
  for (const tok of rawTokens) {
    if (TITLES.has(tok) || DEPTS.has(tok) || /^\d+$/.test(tok)) continue;
    if (tok.length <= 3 && /^[A-Z]+$/.test(tok)) codes.push(tok);
    else words.push(tok);
  }
  return { words, codes };
}
function isSubsequence(code, name) {
  let i = 0;
  for (const ch of name) {
    if (ch === code[i]) i += 1;
    if (i === code.length) return true;
  }
  return i === code.length;
}
function teacherMatch(a, b) {
  const A = teacherTokens(a.teacher);
  const B = teacherTokens(b.teacher);
  if (!A.words.length && !A.codes.length) return false;
  if (!B.words.length && !B.codes.length) return false;
  const common = A.words.filter((w) => B.words.includes(w) && w.length >= 4 && !WEAK_SURNAMES.has(w));
  if (common.length) {
    if (A.words.length >= 2 && B.words.length >= 2) {
      return common.length >= 1 && A.words.some((w) => w.length >= 4 && !WEAK_SURNAMES.has(w)) &&
        B.words.some((w) => w.length >= 4 && !WEAK_SURNAMES.has(w));
    }
    return true;
  }
  const matchCode = (code, nameWords) => {
    if (code.length < 2) return false;
    const name = nameWords.join("");
    if (!name) return false;
    const initials = nameWords.map((w) => w[0]).join("");
    if (code.length === 2) return initials === code;
    if (initials === code) return true;
    return isSubsequence(code, name);
  };
  for (const code of A.codes) if (matchCode(code, B.words)) return true;
  for (const code of B.codes) if (matchCode(code, A.words)) return true;
  for (const ca of A.codes) for (const cb of B.codes) if (ca === cb && ca.length >= 2) return true;
  return false;
}
const SUBJECT_STOP = new Set(["AND", "OF", "THE", "TO", "IN", "FOR", "A", "AN"]);
function subjectWords(s) {
  return normText(s).split(" ").filter((w) => w && !SUBJECT_STOP.has(w));
}
function subjectAcronym(s) {
  return subjectWords(s).map((w) => w[0]).join("");
}
function subjectMatch(a, b) {
  const sa = compact(a.subject);
  const sb = compact(b.subject);
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  const aa = subjectAcronym(a.subject);
  const ab = subjectAcronym(b.subject);
  if (aa && ab && aa === ab && Math.min(aa.length, ab.length) >= 2) return true;
  if ((aa === sb || ab === sa) && Math.min(aa.length, sb.length) >= 3) return true;
  const wa = subjectWords(a.subject).filter((w) => w.length >= 4);
  const wb = subjectWords(b.subject).filter((w) => w.length >= 4);
  return wa.some((w) => wb.includes(w));
}
function cohortMatch(a, b) {
  const ca = cohortTokens(a.cohorts, a.sourceId);
  const cb = cohortTokens(b.cohorts, b.sourceId);
  if (!ca.length || !cb.length) return false;
  return ca.some((x) => cb.includes(x));
}
function matchReason(a, b) {
  if (teacherMatch(a, b)) return "teacher";
  if (subjectMatch(a, b) && cohortMatch(a, b)) return "subject+cohort";
  if (subjectMatch(a, b)) {
    const ta = teacherTokens(a.teacher);
    const tb = teacherTokens(b.teacher);
    if (!ta.words.length && !ta.codes.length) return "subject";
    if (!tb.words.length && !tb.codes.length) return "subject";
    return "";
  }
  if (cohortMatch(a, b)) return "cohort";
  return "";
}

function summarizeEntry(e) {
  return {
    sourceId: e.sourceId,
    day: e.day, start: e.start, end: e.end,
    subject: e.subject, type: e.type || "",
    teacher: e.teacher || "", cohorts: e.cohorts || ""
  };
}

/* ------------------------------------------------------------------ */
/* Aggregate parsed exports into the app snapshot                      */
/* ------------------------------------------------------------------ */
export function aggregateRoomData({ documents, builtAt }) {
  const tables = [];
  const rawEntries = [];
  const unparsed = [];
  const sources = [];

  for (const doc of documents) {
    const source = doc.source;
    const meta = parseFooterTimestamp(doc.html) || {};
    const parsed = parseRoomHtml(doc.html, source);
    tables.push(...parsed.tables);
    rawEntries.push(...parsed.entries);
    unparsed.push(...parsed.unparsed);
    sources.push({
      id: source.id, short: source.short, department: source.department, label: source.label,
      page: source.page, url: source.url,
      fetVersion: meta.fetVersion || "",
      generatedAt: meta.generatedAt || "",
      generatedLabel: meta.generatedLabel || "",
      fetchedAt: doc.fetchedAt || "",
      fetchStatus: doc.status || "cached",
      tables: parsed.tables.length,
      entries: parsed.entries.length,
      emptyTables: parsed.emptyTables,
      unparsedCells: parsed.unparsed.length
    });
  }

  const sourceGeneratedAt = Object.fromEntries(sources.map((s) => [s.id, Date.parse(s.generatedAt || "") || 0]));
  const roomsMap = new Map();
  for (const t of tables) {
    const name = canonicalRoom(t.group, t.sourceId);
    if (!roomsMap.has(name)) {
      roomsMap.set(name, {
        name,
        rawNames: new Set(),
        rawBySource: new Map(),
        sourceIds: new Set(),
        entries: [],
        blankTables: 0
      });
    }
    const room = roomsMap.get(name);
    room.rawNames.add(t.group);
    if (!room.rawBySource.has(t.sourceId)) room.rawBySource.set(t.sourceId, new Set());
    room.rawBySource.get(t.sourceId).add(t.group);
    room.sourceIds.add(t.sourceId);
    if (!t.entries) room.blankTables += 1;
  }

  const byRoom = new Map();
  for (const raw of rawEntries) {
    const name = canonicalRoom(raw.group, raw.sourceId);
    if (!byRoom.has(name)) byRoom.set(name, []);
    byRoom.get(name).push({ ...raw, canon: name });
  }

  const dayOrder = (d) => { const i = DAYS.indexOf(d); return i < 0 ? 99 : i; };
  const compareEntries = (a, b) =>
    dayOrder(a.day) - dayOrder(b.day) ||
    a.start - b.start ||
    (sourceGeneratedAt[b.sourceId] || 0) - (sourceGeneratedAt[a.sourceId] || 0) ||
    (SOURCE_ORDER[a.sourceId] ?? 99) - (SOURCE_ORDER[b.sourceId] ?? 99) ||
    a.end - b.end ||
    String(a.subject).localeCompare(String(b.subject)) ||
    String(a.cohorts).localeCompare(String(b.cohorts));

  const duplicates = [];
  const conflicts = [];
  const keptByRoom = new Map();

  for (const [name, list] of byRoom) {
    list.sort(compareEntries);
    const kept = [];
    for (const entry of list) {
      const overlap = kept.filter((k) => k.day === entry.day && k.start < entry.end && entry.start < k.end);
      if (!overlap.length) { kept.push(entry); continue; }
      let matched = null;
      let reason = "";
      for (const k of overlap) {
        const r = matchReason(k, entry);
        if (r) { matched = k; reason = r; break; }
      }
      if (matched) {
        const also = [...new Set([...(matched.alsoFrom || []), entry.sourceId])];
        matched.alsoFrom = also;
        duplicates.push({ room: name, day: entry.day, start: entry.start, end: entry.end, reason, winner: matched.sourceId, other: entry.sourceId });
      } else {
        const conflictId = `conflict-${conflicts.length + 1}`;
        conflicts.push({
          id: conflictId,
          room: name,
          day: entry.day,
          start: entry.start,
          end: entry.end,
          entries: [summarizeEntry(overlap[0]), summarizeEntry(entry)]
        });
        entry.conflictId = conflictId;
        for (const k of overlap) if (!k.conflictId) k.conflictId = conflictId;
        kept.push(entry);
      }
    }
    kept.sort(compareEntries);
    keptByRoom.set(name, kept);
  }

  const rooms = {};
  let keptEntries = 0;
  let emptyRooms = 0;
  for (const name of [...roomsMap.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const room = roomsMap.get(name);
    const entries = (keptByRoom.get(name) || []).map((e) => {
      const out = {
        day: e.day, start: e.start, end: e.end,
        subject: e.subject, type: e.type || "",
        teacher: e.teacher || "", cohorts: e.cohorts || "",
        sourceId: e.sourceId,
        room: name
      };
      if (e.alsoFrom?.length) out.alsoFrom = [...new Set(e.alsoFrom)].sort((a, b) => (SOURCE_ORDER[a] ?? 99) - (SOURCE_ORDER[b] ?? 99));
      if (e.conflictId) out.conflictId = e.conflictId;
      return out;
    });
    if (!entries.length) emptyRooms += 1;
    keptEntries += entries.length;
    const sourceIds = [...room.sourceIds].sort((a, b) => (SOURCE_ORDER[a] ?? 99) - (SOURCE_ORDER[b] ?? 99));
    const rawBySource = {};
    for (const sid of sourceIds) rawBySource[sid] = [...room.rawBySource.get(sid) || []].sort();
    const rawNames = [...room.rawNames].sort();
    rooms[name] = {
      name,
      aliases: rawNames.filter((x) => x !== name),
      rawNames,
      rawBySource,
      sourceIds,
      entries,
      conflictIds: [...new Set(entries.map((e) => e.conflictId).filter(Boolean))]
    };
  }

  // Hourly room-day grid: 08:30-17:30 from the published exports.
  const allStarts = rawEntries.map((e) => e.start).filter(Number.isFinite);
  const allEnds = rawEntries.map((e) => e.end).filter(Number.isFinite);
  const firstSlot = Math.min(510, ...allStarts);
  const lastEnd = Math.max(1050, ...allEnds);
  const daySlots = [];
  for (let t = firstSlot; t < lastEnd; t += 60) daySlots.push({ start: t, end: Math.min(t + 60, lastEnd) });

  const dedupeReasons = {};
  for (const d of duplicates) dedupeReasons[d.reason] = (dedupeReasons[d.reason] || 0) + 1;

  return {
    generatedAt: builtAt,
    title: "Official departmental room timetable aggregation",
    note: "Parsed from the eight official GNDEC departmental FET room exports. Same-room overlapping classes listed by multiple departments are merged when they match; genuine source disagreements stay visible as flagged conflicts. A room with no listed class is shown as free only because the published timetable lists no class there; confirm physically before relying on it. MBA room schedules are not published on the official MBA site and are not invented.",
    sources,
    stats: {
      sources: sources.length,
      rawTables: tables.length,
      rawRooms: new Set(tables.map((t) => t.group)).size,
      rawEntries: rawEntries.length,
      unparsedCells: unparsed.length,
      uniqueRooms: Object.keys(rooms).length,
      entries: keptEntries,
      mergedEntries: duplicates.length,
      emptyRooms,
      conflicts: conflicts.length,
      days: DAYS,
      daySlots: daySlots.length,
      dedupeReasons
    },
    daySlots,
    rooms,
    conflicts,
    duplicates: duplicates.length ? duplicates : undefined
  };
}

/* ------------------------------------------------------------------ */
/* Fetch/cache + build entrypoint                                      */
/* ------------------------------------------------------------------ */
function cachePath(cacheDir, id) {
  return path.join(cacheDir, `${id}.html`);
}

async function loadSourceDocument(source, { cacheDir, fetchImpl, timeoutMs = 30000 }) {
  const file = cachePath(cacheDir, source.id);
  let cached = "";
  if (fs.existsSync(file)) cached = fs.readFileSync(file, "utf8");
  if (process.env.PULSE_ROOMS_CACHE_ONLY !== "1") {
    try {
      const res = await fetchImpl(source.url, {
        headers: { "User-Agent": "GNDEC-Pulse-Build/1.0 (official room timetable snapshot)" },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (!/<table/i.test(html) || !/FET\s+[\d.]+\s+on/i.test(html.replace(/<[^>]*>/g, " "))) {
        throw new Error("response does not look like a FET room export");
      }
      fs.mkdirSync(cacheDir, { recursive: true });
      if (html.replace(/\r\n/g, "\n") !== cached.replace(/\r\n/g, "\n")) fs.writeFileSync(file, html);
      return { html, status: "live", fetchedAt: new Date().toISOString() };
    } catch (err) {
      if (!cached) throw new Error(`Could not fetch ${source.id} room export (${source.url}): ${err.message}`);
      const stat = fs.statSync(file);
      return { html: cached, status: "cached", fetchedAt: stat.mtime.toISOString(), warning: err.message };
    }
  }
  if (!cached) throw new Error(`No cached room export for ${source.id} at ${file}`);
  const stat = fs.statSync(file);
  return { html: cached, status: "cached", fetchedAt: stat.mtime.toISOString() };
}

export async function buildRoomTimetables({
  builtAt = new Date().toISOString(),
  cacheDir = CACHE,
  sources = ROOM_SOURCES,
  fetchImpl = globalThis.fetch
} = {}) {
  const docs = [];
  for (const source of sources) {
    const loaded = await loadSourceDocument(source, { cacheDir, fetchImpl });
    if (loaded.warning) console.warn(`  ! ${source.id} live fetch failed (${loaded.warning}); using cached export`);
    docs.push({ source, ...loaded });
  }
  return aggregateRoomData({ documents: docs, builtAt });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const data = await buildRoomTimetables();
  fs.mkdirSync(OUT, { recursive: true });
  const fp = path.join(OUT, "room-timetables.json");
  fs.writeFileSync(fp, JSON.stringify(data));
  console.log(`rooms: ${data.stats.uniqueRooms} unique from ${data.stats.rawRooms} raw labels across ${data.stats.sources} sources`);
  console.log(`entries: ${data.stats.entries} kept from ${data.stats.rawEntries} (${data.stats.mergedEntries} merged, ${data.stats.conflicts} conflicts, ${data.stats.unparsedCells} unparsed)`);
  console.log(`wrote ${path.relative(process.cwd(), fp)} (${(fs.statSync(fp).size / 1024).toFixed(1)} KB)`);
}
