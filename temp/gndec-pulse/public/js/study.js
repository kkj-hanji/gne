/* ==========================================================================
   Deterministic study-tool helpers shared by the Tools view and self-tests.
   Pure functions only: no DOM, no network, no storage, no fabricated facts.
   - Timetable free-window maths (from the bundled official FET snapshot)
   - Local attendance input validation (arithmetic lives in calculators.js)
   - Offline .ics calendar export (with public-holiday skips and alarms)
   ========================================================================== */
import { attendanceStats } from "./calculators.js";

export const FREE_DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const MIN_WINDOW_MINUTES = 5;
const DEFAULT_LEAD = 10;
const LEAD_OPTIONS = [0, 5, 10, 15, 30];
const WEEK_OPTIONS = [4, 8, 12];

export function normalizeLeadMinutes(value) {
  const n = Number(value);
  return LEAD_OPTIONS.includes(n) ? n : DEFAULT_LEAD;
}

export function normalizeWeeks(value) {
  const n = Number(value);
  return WEEK_OPTIONS.includes(n) ? n : 8;
}

export function mergeIntervals(intervals) {
  const list = (intervals || [])
    .map((iv) => [Number(iv?.[0]), Number(iv?.[1])])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [start, end] of list) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/* Bounds of the regular college timetable for a weekday across all bundled groups. */
export function dayBounds(entries, day) {
  let start = Infinity, end = -Infinity, count = 0;
  for (const entry of entries || []) {
    if (!entry || entry.day !== day) continue;
    const s = Number(entry.start), e = Number(entry.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
    if (s < start) start = s;
    if (e > end) end = e;
    count++;
  }
  return count ? { start, end } : null;
}

/* Free windows inside the given bounds for one group's entries on one weekday. */
export function freeWindows(entries, day, bounds) {
  if (!bounds || !Number.isFinite(bounds.start) || !Number.isFinite(bounds.end) || bounds.end <= bounds.start) return [];
  const busy = mergeIntervals((entries || [])
    .filter((e) => e && e.day === day && Number.isFinite(Number(e.start)) && Number.isFinite(Number(e.end)))
    .map((e) => [
      Math.max(bounds.start, Number(e.start)),
      Math.min(bounds.end, Number(e.end))
    ])
    .filter(([a, b]) => b > a));
  const free = [];
  let cursor = bounds.start;
  for (const [start, end] of busy) {
    if (start - cursor >= MIN_WINDOW_MINUTES) free.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  }
  if (bounds.end - cursor >= MIN_WINDOW_MINUTES) free.push({ start: cursor, end: bounds.end });
  return free;
}

/* Common free windows between two groups on one weekday. */
export function sharedFreeWindows(entriesA, entriesB, day, bounds) {
  const a = freeWindows(entriesA, day, bounds);
  const b = freeWindows(entriesB, day, bounds);
  const out = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i].start, b[j].start);
    const end = Math.min(a[i].end, b[j].end);
    if (end - start >= MIN_WINDOW_MINUTES) out.push({ start, end });
    if (a[i].end < b[j].end) i++;
    else j++;
  }
  return out;
}

export function isFreeAt(entries, day, minutes) {
  const t = Number(minutes);
  if (!Number.isFinite(t)) return true;
  return !(entries || []).some((e) => e && e.day === day && Number(e.start) <= t && t < Number(e.end));
}

/* ---------- Attendance input helpers ---------- */

export function parseAttendanceInput(name, attendedText, totalText) {
  const cleanName = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
  if (!cleanName) return { ok: false, error: "Enter a subject name." };
  if (cleanName.length > 60) return { ok: false, error: "Keep the subject name under 60 characters." };
  const aText = String(attendedText == null ? "" : attendedText).trim();
  const tText = String(totalText == null ? "" : totalText).trim();
  if (!/^\d+$/.test(aText) || !/^\d+$/.test(tText)) return { ok: false, error: "Attended and total must be whole numbers." };
  const attended = Number(aText), total = Number(tText);
  if (total < 1 || total > 500) return { ok: false, error: "Total classes must be between 1 and 500." };
  if (attended < 0 || attended > total) return { ok: false, error: "Attended cannot exceed total classes." };
  return { ok: true, name: cleanName, attended, total };
}

export function markAttendanceSubject(subject, mark) {
  const attended = Math.max(0, Number(subject?.attended) || 0);
  const total = Math.max(0, Number(subject?.total) || 0);
  if (mark === "present") return { ...subject, attended: attended + 1, total: total + 1 };
  if (mark === "absent") return { ...subject, total: total + 1 };
  return subject;
}

export function attendanceOverall(subjects, target = 75) {
  const list = Array.isArray(subjects) ? subjects : [];
  const attended = list.reduce((sum, s) => sum + Math.max(0, Number(s?.attended) || 0), 0);
  const total = list.reduce((sum, s) => sum + Math.max(0, Number(s?.total) || 0), 0);
  if (!total) return null;
  const stats = attendanceStats(attended, total, target);
  return stats.ok ? stats : null;
}

/* ---------- Offline calendar export (.ics) ---------- */

export function icsEscape(value) {
  return String(value == null ? "" : value)
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function pad(n, width = 2) { return String(n).padStart(width, "0"); }

function localStamp(date, minutes) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const total = Math.max(0, Number(minutes) || 0);
  d.setMinutes(d.getMinutes() + total);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

function compactDate(date) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function foldLine(line) {
  const text = String(line);
  if (text.length <= 73) return text;
  const parts = [];
  let rest = text;
  parts.push(rest.slice(0, 73));
  rest = rest.slice(73);
  while (rest.length) {
    parts.push(" " + rest.slice(0, 72));
    rest = rest.slice(72);
  }
  return parts.join("\r\n");
}

function weekdayName(date) {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function sanitizeId(value) {
  return String(value || "group").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "group";
}

/* Build a deterministic multi-week weekly class calendar. Public holidays in the
   bundled official holiday list are skipped; half-day/restricted days stay as
   regular timetable rows because the snapshot cannot know the shortened bell. */
export function buildTimetableIcs(entries, options = {}) {
  const group = String(options.group || "").trim();
  const weeks = normalizeWeeks(options.weeks);
  const leadMinutes = normalizeLeadMinutes(options.leadMinutes);
  const holidays = Array.isArray(options.holidays) ? options.holidays : [];
  const startInput = options.startDate instanceof Date && !Number.isNaN(options.startDate.getTime())
    ? options.startDate : new Date();
  const start = startOfDay(startInput);
  const end = addDays(start, weeks * 7);
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : startInput;
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const holidayByDate = new Map();
  for (const h of holidays) if (h?.date) holidayByDate.set(h.date, h);
  const safeEntries = (entries || [])
    .filter((e) => e && e.day && Number.isFinite(Number(e.start)) && Number.isFinite(Number(e.end)) && Number(e.end) > Number(e.start))
    .slice()
    .sort((a, b) => (a.day || "").localeCompare(b.day || "") || a.start - b.start);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GNDEC Pulse//Study Tools//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(`GNDEC Pulse${group ? ` - ${group}` : ""}`)}`,
    "X-WR-TIMEZONE:Asia/Kolkata",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Kolkata",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0530",
    "TZOFFSETTO:+0530",
    "TZNAME:IST",
    "END:STANDARD",
    "END:VTIMEZONE"
  ];
  let eventCount = 0;
  let skippedHolidays = 0;
  const skippedDates = new Set();
  for (let day = 0; day < weeks * 7; day++) {
    const date = addDays(start, day);
    const iso = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const name = weekdayName(date);
    const holiday = holidayByDate.get(iso);
    const fullHoliday = Boolean(holiday && holiday.category === "Public holiday");
    const dayEntries = safeEntries.filter((e) => e.day === name);
    if (!dayEntries.length) continue;
    if (fullHoliday) { skippedDates.add(iso); continue; }
    for (const entry of dayEntries) {
      const typeLabel = entry.type === "L" ? "Lecture" : entry.type === "T" ? "Tutorial" : entry.type === "P" ? "Practical" : entry.type || "Class";
      const title = `${entry.subject || "Class"}${entry.type ? ` (${typeLabel})` : ""}`;
      const room = entry.room && !/not listed/i.test(entry.room) ? entry.room : "";
      const descriptionParts = [
        entry.teacher && !/not listed/i.test(entry.teacher) ? `Teacher: ${entry.teacher}` : "",
        entry.cohorts ? `Cohorts: ${entry.cohorts}` : "",
        group ? `Group: ${group}` : "",
        "Source: official GNDEC FET timetable snapshot bundled in GNDEC Pulse",
        "Verify changes and half-day holiday notices with the institute; Pulse is not an official calendar."
      ].filter(Boolean);
      const uid = `pulse-${sanitizeId(group)}-${compactDate(date)}-${Number(entry.start)}-${eventCount}@gndec-pulse.local`;
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;TZID=Asia/Kolkata:${localStamp(date, entry.start)}`);
      lines.push(`DTEND;TZID=Asia/Kolkata:${localStamp(date, entry.end)}`);
      lines.push(`SUMMARY:${icsEscape(title)}`);
      if (room) lines.push(`LOCATION:${icsEscape(room)}`);
      lines.push(`DESCRIPTION:${icsEscape(descriptionParts.join("\n"))}`);
      if (leadMinutes > 0) {
        lines.push("BEGIN:VALARM");
        lines.push("ACTION:DISPLAY");
        lines.push(`DESCRIPTION:${icsEscape(`${entry.subject || "Class"} starts in ${leadMinutes} minutes`)}`);
        lines.push(`TRIGGER:-PT${leadMinutes}M`);
        lines.push("END:VALARM");
      }
      lines.push("END:VEVENT");
      eventCount++;
    }
  }
  skippedHolidays = skippedDates.size;
  lines.push("END:VCALENDAR");
  const ics = lines.map(foldLine).join("\r\n") + "\r\n";
  return { ok: eventCount > 0, ics, eventCount, skippedHolidays, weeks, leadMinutes, group, start: compactDate(start), end: compactDate(end) };
}
