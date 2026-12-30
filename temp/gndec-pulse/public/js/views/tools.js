/* Study tools: local attendance tracker, free-section finder, offline calendar export.
   Everything is computed from the bundled snapshot or the user's own entries.
   No accounts, no server calls, no fabricated records. */
import { data, nowInfo, allGroups, getGroupSchedule, scheduleForGroup, profileAppliesToGroup, holidayOn, formatRange, minutesToTime, postExamBreak, guestBreakState } from "../data.js";
import { store } from "../store.js";
import { attendanceStats } from "../calculators.js";
import {
  FREE_DAY_ORDER, dayBounds, freeWindows, sharedFreeWindows, isFreeAt,
  normalizeLeadMinutes, normalizeWeeks, parseAttendanceInput, markAttendanceSubject,
  attendanceOverall, buildTimetableIcs
} from "../study.js";
import { icon, esc, emptyState, toast } from "../ui.js";
import { parseHash } from "../router.js";

const TABS = [
  { id: "attendance", label: "Attendance", icon: "check" },
  { id: "free", label: "Free sections", icon: "users" },
  { id: "calendar", label: "Calendar export", icon: "calendar" }
];
const state = { tab: "attendance", day: null, a: "", b: "", calGroup: "" };

let allEntriesCache = null;
const boundsCache = new Map();

function allTimetableEntries() {
  if (allEntriesCache) return allEntriesCache;
  const out = [];
  const tt = data.timetable || {};
  for (const group of Object.values(tt.classGroups || {})) out.push(...(group.entries || []));
  for (const group of Object.values(tt.subGroups || {})) out.push(...(group.entries || []));
  allEntriesCache = out;
  return out;
}

function boundsForDay(day) {
  if (!boundsCache.has(day)) boundsCache.set(day, dayBounds(allTimetableEntries(), day));
  return boundsCache.get(day) || null;
}

function studyState() {
  const study = store.get().study || {};
  return {
    attendance: study.attendance || { target: 75, subjects: [] },
    reminders: study.reminders || { leadMinutes: 10, weeks: 8 }
  };
}

function saveStudy(patch) {
  const cur = store.get().study || {};
  store.update({ study: { ...cur, ...patch } });
}

function saveAttendance(patch) {
  const att = studyState().attendance;
  saveStudy({ attendance: { target: 75, subjects: [], ...att, ...patch } });
}

function saveReminders(patch) {
  const rem = studyState().reminders;
  saveStudy({ reminders: { leadMinutes: 10, weeks: 8, ...rem, ...patch } });
}

function groupLists() {
  const all = allGroups();
  const sections = all.subs.map((x) => x.group).filter((g) => g && !/Automatic Subgroup/i.test(g)).sort((a, b) => a.localeCompare(b));
  const classes = all.classes.map((x) => x.group).filter(Boolean).sort((a, b) => a.localeCompare(b));
  return { sections, classes };
}

function allGroupNames() {
  const { sections, classes } = groupLists();
  return [...new Set([...sections, ...classes])];
}

function defaultGroup(profile) {
  const names = allGroupNames();
  for (const candidate of [profile?.subsection, profile?.group, profile?.section]) {
    if (candidate && names.includes(candidate)) return candidate;
  }
  return "";
}

function optionsHtml(selected, { includeBlank = true, blankLabel = "Choose a group..." } = {}) {
  const { sections, classes } = groupLists();
  return `${includeBlank ? `<option value="" ${selected ? "" : "selected"}>${esc(blankLabel)}</option>` : ""}
    <optgroup label="Sections & subgroups">${sections.map((g) => `<option value="${esc(g)}" ${g === selected ? "selected" : ""}>${esc(g)}</option>`).join("")}</optgroup>
    <optgroup label="Class groups">${classes.map((g) => `<option value="${esc(g)}" ${g === selected ? "selected" : ""}>${esc(g)}</option>`).join("")}</optgroup>`;
}

function pageHead(profile) {
  return `<div class="page-head">
    <div>
      <div class="eyebrow">Study tools</div>
      <h1>Tools that stay on your device</h1>
      <p class="sub">Track your own attendance, find when sections are free from the official timetable snapshot, and export your classes to your phone calendar - offline, no account, no data leaves this browser.</p>
    </div>
    <div class="head-actions">
      ${profile ? `<span class="chip outline">${icon("user", 12)} ${esc(profile.subsection || profile.group || profile.branch || "Profile")}${profile.semester ? ` - Sem ${esc(profile.semester)}` : ""}</span>` : `<a class="btn btn-soft btn-sm" href="#/welcome">${icon("user", 14)} Set up profile</a>`}
    </div>
  </div>`;
}

function tabsHtml(counts = {}) {
  return `<div class="seg tools-tabs" role="tablist" aria-label="Study tools">
    ${TABS.map((t) => `<button type="button" role="tab" id="tool-tab-${t.id}" aria-selected="${state.tab === t.id ? "true" : "false"}" aria-controls="toolPanel" class="${state.tab === t.id ? "active" : ""}" data-tool-tab="${t.id}">${icon(t.icon, 14)} ${esc(t.label)}${counts[t.id] ? ` <span class="count">${esc(String(counts[t.id]))}</span>` : ""}</button>`).join("")}
  </div>`;
}

/* ---------- Attendance ---------- */

function attendanceTab(profile, focusSel) {
  const att = studyState().attendance;
  const target = Number(att.target) || 75;
  const subjects = Array.isArray(att.subjects) ? att.subjects : [];
  const overall = attendanceOverall(subjects, target);

  // Quick-add names from the active timetable (only names, never attendance data).
  const group = defaultGroup(profile);
  const mine = group && profile ? (profileAppliesToGroup(profile, group) ? scheduleForGroup(group, profile).entries : getGroupSchedule(group).entries) : [];
  const suggestions = [...new Set((mine || []).map((e) => String(e.subject || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const existingNames = new Set(subjects.map((s) => s.name.toLowerCase()));
  const quick = suggestions.filter((name) => !existingNames.has(name.toLowerCase())).slice(0, 12);

  const cards = subjects.map((s) => {
    const stats = attendanceStats(s.attended, s.total, target);
    const hasData = stats.ok;
    const pct = hasData ? Math.max(0, Math.min(100, stats.currentPercent)) : 0;
    const ok = hasData && stats.meets;
    let guidance = "Mark a class present or absent as it happens to start tracking.";
    if (hasData) {
      if (ok) {
        const skip = stats.skipAllowed;
        guidance = skip > 0 ? `You can still miss ${skip} class${skip === 1 ? "" : "es"} and stay at ${target}%.` : `You meet ${target}% right now, but the next missed class drops you below it.`;
      } else if (stats.possible && stats.attendNeeded != null) {
        guidance = `Attend the next ${stats.attendNeeded} class${stats.attendNeeded === 1 ? "" : "es"} to reach ${target}%.`;
      } else {
        guidance = `At a ${target}% target, missed classes cannot be recovered by this arithmetic - check the official attendance policy.`;
      }
    }
    return `<div class="att-card ${ok ? "is-ok" : hasData ? "is-low" : ""}" data-subject-id="${esc(s.id)}">
      <div class="row between wrap att-head">
        <div class="grow" style="min-width:0">
          <div class="att-name">${esc(s.name)}</div>
          <div class="tiny faint">${esc(String(s.attended))} attended out of ${esc(String(s.total))} classes</div>
        </div>
        <div class="row wrap att-actions">
          <button type="button" class="btn btn-soft btn-sm" data-mark="present" data-id="${esc(s.id)}">${icon("check", 13)} Present</button>
          <button type="button" class="btn btn-outline btn-sm" data-mark="absent" data-id="${esc(s.id)}">Absent</button>
          <button type="button" class="btn btn-ghost btn-sm" data-delete-subject="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">${icon("trash", 14)}</button>
        </div>
      </div>
      <div class="att-meter" role="img" aria-label="${hasData ? `${stats.currentFormatted} percent attendance` : "No attendance marked yet"}"><span class="${ok ? "ok" : "low"}" style="width:${pct}%"></span></div>
      <div class="row between wrap att-foot">
        <span class="att-pct ${ok ? "ok" : hasData ? "low" : ""}">${hasData ? `${esc(stats.currentFormatted)}%` : "0%"}</span>
        <span class="${ok ? "chip green" : hasData ? "chip amber" : "chip outline"}">${hasData ? (ok ? `On track for ${target}%` : `Below ${target}%`) : "Not started"}</span>
      </div>
      <div class="tiny faint">${esc(guidance)}</div>
    </div>`;
  }).join("");

  return `<div class="stack tools-stack" role="tabpanel" id="toolPanel" aria-labelledby="tool-tab-attendance">
    <section class="card">
      <div class="card-title">
        <h2>${icon("check", 18)} Attendance tracker <span class="chip outline">Local only</span></h2>
        <div class="row wrap" style="gap:8px">
          <label class="small strong" for="attTarget">Target %</label>
          <input id="attTarget" class="input att-target" type="number" inputmode="numeric" min="1" max="100" step="1" value="${esc(String(target))}" aria-label="Attendance target percentage" />
        </div>
      </div>
      ${overall ? `<div class="att-overall">
        <div><div class="rhythm-k">Across your logged subjects</div><div class="rhythm-v">${esc(overall.currentFormatted)}% <span class="tiny faint">(${esc(String(overall.attended))} / ${esc(String(overall.total))} classes, simple sum)</span></div></div>
        <span class="${overall.meets ? "chip green" : "chip amber"}">${overall.meets ? `On track for ${target}%` : `Below ${target}%`}</span>
      </div>` : ""}
      <form class="att-form" id="attForm" novalidate>
        <div class="field grow" style="min-width:170px"><label for="attName">Subject</label><input id="attName" name="name" class="input" type="text" maxlength="60" placeholder="e.g. PHYSICS" autocomplete="off" /></div>
        <div class="field att-num"><label for="attAttended">Attended</label><input id="attAttended" name="attended" class="input" type="number" inputmode="numeric" min="0" max="500" step="1" placeholder="0" /></div>
        <div class="field att-num"><label for="attTotal">Total</label><input id="attTotal" name="total" class="input" type="number" inputmode="numeric" min="1" max="500" step="1" placeholder="0" /></div>
        <button class="btn btn-primary" type="submit">${icon("check", 14)} Add subject</button>
      </form>
      <div class="field-error" id="attError" role="alert" hidden></div>
      ${quick.length ? `<div class="att-quick"><span class="tiny faint">Quick add from your timetable:</span><div class="row wrap">${quick.map((n) => `<button type="button" class="chip outline att-suggest" data-quick-subject="${esc(n)}">+ ${esc(n)}</button>`).join("")}</div></div>` : ""}
    </section>
    ${subjects.length ? `<section class="stack tools-stack">${cards}</section>`
      : `<section class="card">${emptyState("No subjects tracked yet", "Add a subject above or pick one from your timetable. Attendance is calculated only from the present/absent marks you enter on this device.", "check")}</section>`}
    <div class="source-note">${icon("shield", 12)} Your attendance entries stay in this browser's local storage and are never uploaded. Calculations use your own numbers and may differ from official records or rounding rules - always verify on the institute portal.</div>
  </div>`;
}

/* ---------- Free sections ---------- */

function freeTab(profile, focusSel) {
  const now = new Date();
  const info = nowInfo(now);
  const breakState = postExamBreak(profile, now) || guestBreakState(now);
  const { sections } = groupLists();
  const todayDay = FREE_DAY_ORDER.includes(info.dayName) ? info.dayName : null;
  if (!state.day || !FREE_DAY_ORDER.includes(state.day)) state.day = todayDay || "Monday";
  if (!state.a) state.a = defaultGroup(profile);
  const day = state.day;
  const bounds = boundsForDay(day);
  const holidayToday = holidayOn(info.iso);
  const fullHolidayToday = holidayToday?.category === "Public holiday";
  const todayBounds = todayDay ? boundsForDay(todayDay) : null;

  const entriesCache = new Map();
  const entriesOf = (g) => {
    if (!entriesCache.has(g)) {
      const entries = profile && profileAppliesToGroup(profile, g)
        ? scheduleForGroup(g, profile).entries
        : getGroupSchedule(g).entries;
      entriesCache.set(g, entries || []);
    }
    return entriesCache.get(g);
  };

  const windowsA = state.a ? freeWindows(entriesOf(state.a), day, bounds) : [];
  const windowsB = state.b && state.b !== state.a ? freeWindows(entriesOf(state.b), day, bounds) : [];
  const shared = state.a && state.b && state.b !== state.a ? sharedFreeWindows(entriesOf(state.a), entriesOf(state.b), day, bounds) : [];

  const dayButtons = FREE_DAY_ORDER.map((d) => `<button type="button" role="tab" aria-selected="${d === day ? "true" : "false"}" class="btn btn-sm ${d === day ? "btn-primary" : "btn-ghost"}" data-free-day="${d}">${esc(d.slice(0, 3))}${d === todayDay ? ` <span class="tiny">today</span>` : ""}</button>`).join("");

  // "Free right now" is only meaningful inside the regular college timetable window.
  const inWindow = todayDay && todayBounds && info.minutes >= todayBounds.start && info.minutes <= todayBounds.end;
  let holidayBanner = "";
  if (fullHolidayToday) {
    holidayBanner = `<div class="banner" style="margin-bottom:12px">${icon("star", 16)}<div><strong>${esc(holidayToday.name)}</strong> is a public holiday on ${esc(info.dayName)}, ${esc(now.toLocaleDateString("en-IN", { day: "numeric", month: "long" }))} - no classes are scheduled, so every section is free today.</div></div>`;
  } else if (holidayToday) {
    holidayBanner = `<div class="banner" style="margin-bottom:12px;background:var(--amber-soft);color:var(--amber)">${icon("alert", 16)}<div><strong>${esc(holidayToday.name)}</strong> (${esc(holidayToday.category || "holiday")}) is listed for today. The timetable snapshot still shows regular rows; verify any shortened timing on the official notice.</div></div>`;
  }
  let nowCard = "";
  let freeNowChips = "";
  if (breakState?.active) {
    nowCard = `<div class="tiny faint">${breakState.guest ? "Classes are not in session" : "Semester break — classes are not in session"}${breakState.mode === "between" ? `; B.Tech Semester 2 begins ${esc(breakState.startLong)}` : ""}. Free windows below are derived from the published Jul–Dec 2026 timetable for reference only, not a live class day.</div>`;
  } else if (fullHolidayToday) {
    nowCard = "";
  } else if (!todayDay) {
    nowCard = `<div class="tiny faint">It's ${esc(info.dayName)} - no regular classes are scheduled today. Pick a weekday below to explore free windows.</div>`;
  } else if (!inWindow) {
    const b = todayBounds || { start: 510, end: 980 };
    nowCard = `<div class="tiny faint">It's outside the regular timetable window today (${esc(minutesToTime(b.start))} - ${esc(minutesToTime(b.end))}). Pick a weekday below to explore free windows.</div>`;
  } else {
    const free = sections.filter((g) => isFreeAt(entriesOf(g), todayDay, info.minutes));
    freeNowChips = free.length
      ? `<div class="free-now-head"><strong>${free.length}</strong> section${free.length === 1 ? "" : "s"} free right now <span class="chip outline">${esc(minutesToTime(Math.round(info.minutes)))}</span></div>
        <div class="free-chip-wrap">${free.map((g) => `<button type="button" class="chip outline free-chip" data-free-group="${esc(g)}" title="Set as section B">${esc(g)}</button>`).join("")}</div>
        <div class="tiny faint" style="margin-top:6px">Tap a section to set it as section B for comparison.</div>`
      : `<div class="tiny faint">No sections are listed as free at this minute in the timetable snapshot.</div>`;
  }

  const winList = (wins, emptyLabel) => wins.length
    ? `<div class="row wrap free-windows">${wins.map((w) => `<span class="chip green free-window">${icon("clock", 12)} ${esc(formatRange(w.start, w.end))}</span>`).join("")}</div>`
    : `<div class="tiny faint">${esc(emptyLabel)}</div>`;

  const aLabel = state.a ? state.a : "Section A";
  let compareBody = "";
  if (!bounds) {
    compareBody = `<div class="tiny faint">No classes are listed for ${esc(day)} in the timetable snapshot.</div>`;
  } else {
    compareBody = `<div class="free-block">
      <div class="rhythm-k">${esc(aLabel)} free windows on ${esc(day)}</div>
      ${state.a ? winList(windowsA, `No free window for ${state.a} on ${day} within ${formatRange(bounds.start, bounds.end)}.`) : `<div class="tiny faint">Pick section A to see its free windows.</div>`}
    </div>
    ${state.a && state.b && state.b !== state.a ? `<div class="free-block">
      <div class="rhythm-k">Common free time: ${esc(state.a)} + ${esc(state.b)} on ${esc(day)}</div>
      ${winList(shared, `No common free window on ${day} within ${formatRange(bounds.start, bounds.end)}.`)}
    </div>` : state.a && state.b && state.b === state.a ? `<div class="tiny faint">Pick a different section B to compare common free time.</div>` : ""}`;
  }

  return `<div class="stack tools-stack" role="tabpanel" id="toolPanel" aria-labelledby="tool-tab-free">
    <section class="card">
      <div class="card-title"><h2>${icon("clock", 18)} Free sections <span class="chip outline">Timetable derived</span></h2></div>
      <div class="row wrap between" style="gap:10px;margin-bottom:12px">
        <div class="seg" role="tablist" aria-label="Weekday">${dayButtons}</div>
        <span class="tiny faint">Snapshot window on ${esc(day)}: ${bounds ? esc(formatRange(bounds.start, bounds.end)) : "-"}</span>
      </div>
      ${holidayBanner}
      ${nowCard}
      ${freeNowChips}
    </section>
    <section class="card">
      <div class="card-title"><h2>${icon("users", 18)} Compare sections</h2></div>
      <div class="free-selects">
        <div class="field"><label for="freeA">Section A</label><select id="freeA" class="select">${optionsHtml(state.a, { blankLabel: "Choose section A..." })}</select></div>
        <div class="field"><label for="freeB">Section B <span class="tiny faint">(optional)</span></label><select id="freeB" class="select">${optionsHtml(state.b, { blankLabel: "Compare with another section..." })}</select></div>
      </div>
      <div style="margin-top:12px">${compareBody}</div>
    </section>
    <div class="source-note">${icon("info", 12)} Free windows are computed from the bundled official FET timetable snapshot (${esc(day)} college hours ${bounds ? esc(formatRange(bounds.start, bounds.end)) : "not listed"}). Mentoring or extra department classes not in the snapshot and half-day holiday changes may differ - verify with the section notice.</div>
  </div>`;
}

/* ---------- Calendar export ---------- */

function calendarTab(profile, focusSel) {
  const rem = studyState().reminders;
  const leadMinutes = normalizeLeadMinutes(rem.leadMinutes);
  const weeks = normalizeWeeks(rem.weeks);
  const breakState = postExamBreak(profile, new Date()) || guestBreakState(new Date());
  const active = defaultGroup(profile);
  const group = state.calGroup || active || "";
  const entries = group ? (profile && profileAppliesToGroup(profile, group) ? scheduleForGroup(group, profile).entries : getGroupSchedule(group).entries) : [];
  const preview = group && entries.length
    ? buildTimetableIcs(entries, { group, weeks, leadMinutes, holidays: data.campus?.holidays || [], startDate: new Date(), now: new Date() })
    : null;
  const leadOptions = [0, 5, 10, 15, 30].map((m) => `<option value="${m}" ${m === leadMinutes ? "selected" : ""}>${m === 0 ? "No alarm" : `${m} minutes before`}</option>`).join("");
  const weekOptions = [4, 8, 12].map((w) => `<option value="${w}" ${w === weeks ? "selected" : ""}>${w} weeks</option>`).join("");

  return `<div class="stack tools-stack" role="tabpanel" id="toolPanel" aria-labelledby="tool-tab-calendar">
    <section class="card">
      <div class="card-title"><h2>${icon("calendar", 18)} Export timetable to your calendar</h2></div>
      ${breakState?.active ? `<div class="banner info" style="margin-bottom:10px">${icon("info", 16)}<div><strong>${breakState.guest ? "Classes not in session" : "Semester break"}</strong> — classes are not in session. This export is generated from the published Jul–Dec 2026 snapshot and may not match the next semester's section timetable; verify the updated timetable before relying on reminders.</div></div>` : ""}
      <div class="cal-grid">
        <div class="field"><label for="calGroup">Timetable group</label><select id="calGroup" class="select">${optionsHtml(group, { blankLabel: "Choose a group..." })}</select></div>
        <div class="field"><label for="calLead">Reminder</label><select id="calLead" class="select">${leadOptions}</select></div>
        <div class="field"><label for="calWeeks">Repeat</label><select id="calWeeks" class="select">${weekOptions}</select></div>
      </div>
      ${!group ? `<div style="margin-top:12px">${emptyState("Choose a timetable group", "Pick your section above to prepare a calendar file from the bundled official timetable snapshot.", "calendar")}</div>`
        : !entries.length ? `<div style="margin-top:12px">${emptyState(`No classes listed for ${group}`, "The timetable snapshot has no readable rows for this group, so there is nothing to export.", "calendar")}</div>`
          : `<div class="row wrap" style="margin-top:12px;gap:8px">
              <span class="chip">${entries.length} classes/week</span>
              <span class="chip teal">${preview?.eventCount || 0} events over ${weeks} weeks</span>
              <span class="chip outline">${leadMinutes > 0 ? `${leadMinutes}-min reminder in each event` : "No alarm"}</span>
              ${preview?.skippedHolidays ? `<span class="chip amber">${preview.skippedHolidays} public holiday date${preview.skippedHolidays === 1 ? "" : "s"} skipped</span>` : ""}
            </div>
            <div class="row wrap" style="margin-top:14px;gap:10px">
              <button type="button" class="btn btn-primary" id="calDownload" data-cal-group="${esc(group)}">${icon("download", 15)} Download .ics calendar file</button>
              <a class="btn btn-soft" href="#/timetable?g=${encodeURIComponent(group)}">${icon("calendar", 15)} Open timetable</a>
            </div>
            <ol class="cal-steps">
              <li>Download the <code>.ics</code> file - it is created on this device from the already-bundled timetable, so it works offline.</li>
              <li>Open the downloaded file with Google Calendar, Apple Calendar, Outlook, Samsung Calendar or your phone's calendar app and import it.</li>
              <li>Each event carries its ${leadMinutes > 0 ? `${leadMinutes}-minute display reminder` : "class details without an alarm"}; allow calendar notifications on your phone. Re-import a fresh file if the timetable changes.</li>
            </ol>`}
    </section>
    <div class="source-note">${icon("shield", 12)} Events use the bundled official FET timetable snapshot and floating Asia/Kolkata times. Public holidays from the bundled official GNDEC holiday list are skipped; half-day and restricted holiday timings stay as regular rows, and personal electives or later changes may not appear - verify with the official timetable and notices.</div>
  </div>`;
}

/* ---------- View ---------- */

export async function render(root, ctx = {}) {
  const q = parseHash().query || ctx.query || {};
  if (["attendance", "free", "calendar"].includes(q.tab)) state.tab = q.tab;
  if (q.day && FREE_DAY_ORDER.includes(q.day)) state.day = q.day;
  if (q.a) state.a = q.a;
  if (q.b) state.b = q.b;
  if (q.g) state.calGroup = q.g;

  let first = true;
  const draw = (focusSel = "") => {
    const profile = store.get().profile || null;
    const att = studyState().attendance;
    const counts = { attendance: Array.isArray(att.subjects) && att.subjects.length ? att.subjects.length : 0 };
    const breakState = postExamBreak(profile, new Date()) || guestBreakState(new Date());
    let panel = "";
    if (state.tab === "attendance") panel = attendanceTab(profile);
    else if (state.tab === "free") panel = freeTab(profile);
    else panel = calendarTab(profile);
    const breakNote = breakState?.active
      ? (breakState.mode === "between"
        ? `${breakState.guest ? "Regular classes are not in session for the Jul–Dec 2026 end-semester exams and semester break" : "Classes are not in session"}; B.Tech Semester 2 begins ${breakState.startLong}. Attendance stays local-only and free windows/calendar export come from the published Jul–Dec 2026 timetable as reference only.`
        : breakState.mode === "new-term"
          ? `${breakState.guest ? "The verified B.Tech Semester 2 start date" : "The verified next-term date"} (${breakState.startLong}) has passed; this snapshot still contains the Jul–Dec 2026 timetable, so free windows and calendar export are reference only.`
          : "Your listed ESE Dec 2026 exams are complete and next-term dates are not published in this snapshot; free windows and calendar export come from the published Jul–Dec 2026 timetable as reference only.")
      : "";

    root.innerHTML = `<div class="page">
      ${pageHead(profile)}
      ${breakNote ? `<div class="banner info">${icon("info", 16)}<div><strong>Semester break</strong> — ${esc(breakNote)}</div></div>` : ""}
      ${tabsHtml(counts)}
      <div id="toolsBody">${panel}</div>
    </div>`;

    // Tabs
    root.querySelectorAll("[data-tool-tab]").forEach((btn) => btn.addEventListener("click", () => {
      state.tab = btn.dataset.toolTab;
      try { history.replaceState(null, "", `#/tools?tab=${state.tab}`); } catch { /* ignore */ }
      draw(`#tool-tab-${state.tab}`);
    }));

    if (state.tab === "attendance") bindAttendance(root, profile, draw);
    else if (state.tab === "free") bindFree(root, profile, draw);
    else bindCalendar(root, profile, draw);

    if (focusSel) {
      const target = root.querySelector(focusSel);
      if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
    }
    if (first) first = false;
  };

  draw();
}

function bindAttendance(root, profile, draw) {
  const errorBox = root.querySelector("#attError");
  const showError = (msg) => {
    if (!errorBox) return;
    errorBox.textContent = msg || "";
    errorBox.hidden = !msg;
  };
  root.querySelector("#attTarget")?.addEventListener("change", (e) => {
    const n = Number(e.target.value);
    if (!Number.isFinite(n) || n <= 0 || n > 100) {
      toast("Target must be between 1 and 100", "error");
      draw("#attTarget");
      return;
    }
    saveAttendance({ target: Math.round(n) });
    draw("#attTarget");
  });
  root.querySelector("#attForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const parsed = parseAttendanceInput(form.elements.name?.value, form.elements.attended?.value, form.elements.total?.value);
    if (!parsed.ok) { showError(parsed.error); return; }
    const att = studyState().attendance;
    const subjects = Array.isArray(att.subjects) ? att.subjects.slice() : [];
    if (subjects.some((s) => s.name.toLowerCase() === parsed.name.toLowerCase())) {
      showError(`"${parsed.name}" is already in your tracker.`); return;
    }
    if (subjects.length >= 30) { showError("You can track up to 30 subjects."); return; }
    let n = subjects.length + 1;
    let id = `s${n}`;
    while (subjects.some((s) => s.id === id)) { n++; id = `s${n}`; }
    subjects.push({ id, name: parsed.name, attended: parsed.attended, total: parsed.total });
    saveAttendance({ subjects });
    toast(`Added ${parsed.name}`, "success");
    draw(`[data-subject-id="${id}"] [data-mark="present"]`);
  });
  root.querySelectorAll("[data-quick-subject]").forEach((btn) => btn.addEventListener("click", () => {
    const name = String(btn.dataset.quickSubject || "").trim();
    if (!name) return;
    const att = studyState().attendance;
    const subjects = Array.isArray(att.subjects) ? att.subjects.slice() : [];
    if (subjects.length >= 30) { toast("You can track up to 30 subjects.", "error"); return; }
    if (subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    let n = subjects.length + 1;
    let id = `s${n}`;
    while (subjects.some((s) => s.id === id)) { n++; id = `s${n}`; }
    subjects.push({ id, name, attended: 0, total: 0 });
    saveAttendance({ subjects });
    toast(`Added ${name} - mark your first class`, "success");
    draw(`[data-subject-id="${id}"] [data-mark="present"]`);
  }));
  root.querySelectorAll("[data-mark]").forEach((btn) => btn.addEventListener("click", () => {
    const id = btn.dataset.id;
    const mark = btn.dataset.mark;
    const att = studyState().attendance;
    const subjects = (Array.isArray(att.subjects) ? att.subjects : []).map((s) => (s.id === id ? markAttendanceSubject(s, mark) : s));
    saveAttendance({ subjects });
    draw(`[data-subject-id="${id}"] [data-mark="present"]`);
  }));
  root.querySelectorAll("[data-delete-subject]").forEach((btn) => btn.addEventListener("click", () => {
    const id = btn.dataset.deleteSubject;
    const att = studyState().attendance;
    const target = (Array.isArray(att.subjects) ? att.subjects : []).find((s) => s.id === id);
    const subjects = (Array.isArray(att.subjects) ? att.subjects : []).filter((s) => s.id !== id);
    saveAttendance({ subjects });
    toast(target ? `Removed ${target.name}` : "Subject removed", "success");
    draw("#attName");
  }));
  // Keep the profile variable referenced for future timetable-aware additions.
  void profile;
}

function bindFree(root, profile, draw) {
  root.querySelectorAll("[data-free-day]").forEach((btn) => btn.addEventListener("click", () => {
    state.day = btn.dataset.freeDay;
    draw(`[data-free-day="${state.day}"]`);
  }));
  const selA = root.querySelector("#freeA");
  if (selA) selA.addEventListener("change", () => {
    state.a = selA.value;
    draw("#freeA");
  });
  const selB = root.querySelector("#freeB");
  if (selB) selB.addEventListener("change", () => {
    state.b = selB.value;
    draw("#freeB");
  });
  root.querySelectorAll("[data-free-group]").forEach((btn) => btn.addEventListener("click", () => {
    state.b = btn.dataset.freeGroup;
    draw("#freeB");
  }));
  void profile;
}

function bindCalendar(root, profile, draw) {
  const selGroup = root.querySelector("#calGroup");
  if (selGroup) selGroup.addEventListener("change", () => {
    state.calGroup = selGroup.value;
    draw("#calGroup");
  });
  const selLead = root.querySelector("#calLead");
  if (selLead) selLead.addEventListener("change", () => {
    saveReminders({ leadMinutes: normalizeLeadMinutes(selLead.value) });
    draw("#calLead");
  });
  const selWeeks = root.querySelector("#calWeeks");
  if (selWeeks) selWeeks.addEventListener("change", () => {
    saveReminders({ weeks: normalizeWeeks(selWeeks.value) });
    draw("#calWeeks");
  });
  root.querySelector("#calDownload")?.addEventListener("click", () => {
    const group = state.calGroup || defaultGroup(profile) || "";
    if (!group) { toast("Choose a timetable group first", "error"); return; }
    const entries = profile && profileAppliesToGroup(profile, group) ? scheduleForGroup(group, profile).entries : getGroupSchedule(group).entries;
    if (!entries.length) { toast("No classes listed for this group", "error"); return; }
    const rem = studyState().reminders;
    const result = buildTimetableIcs(entries, {
      group,
      weeks: normalizeWeeks(rem.weeks),
      leadMinutes: normalizeLeadMinutes(rem.leadMinutes),
      holidays: data.campus?.holidays || [],
      startDate: new Date(),
      now: new Date()
    });
    if (!result.ok) { toast("No events could be created from this timetable", "error"); return; }
    try {
      const blob = new Blob([result.ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gndec-pulse-${String(group).replace(/[^A-Za-z0-9]+/g, "-")}-next${result.weeks}weeks.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast(`Calendar file ready: ${result.eventCount} classes over ${result.weeks} weeks`, "success");
    } catch {
      toast("Couldn't create the calendar file on this device", "error");
    }
  });
}

/* Kept exported for self-tests and future deep links. */
export const toolsState = state;
