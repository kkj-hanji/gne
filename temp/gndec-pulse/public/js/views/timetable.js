import { data, nowInfo, allGroups, getWeekDays, formatRange, classTypeLabel, classTypeShort, classesOn, dateLabel, dateISO, scheduleForGroup, profileAppliesToGroup, postExamBreak, guestBreakState } from "../data.js";
import { store, activeGroup } from "../store.js";
import { icon, esc, subjectHue, emptyState, formatDate } from "../ui.js";
import { openClassModal } from "./entry-modal.js";

const state = { mode: "week", weekOffset: 0, day: null };

function groupOptions(selected, active = "", activeCount = 0) {
  const { subs, classes } = allGroups();
  const opt = (g, kind, n) => {
    const count = active && g === active && activeCount ? activeCount : n;
    return `<option value="${esc(g)}" ${g === selected ? "selected" : ""}>${esc(g)}${kind === "subgroup" ? "" : " (class)"} · ${count}</option>`;
  };
  return `<option value="" ${selected ? "" : "selected"}>Choose a group…</option>
    <optgroup label="Subgroups (sections & mentoring groups)">${subs.sort((a, b) => a.group.localeCompare(b.group)).map((x) => opt(x.group, "subgroup", x.count)).join("")}</optgroup>
    <optgroup label="Class groups">${classes.sort((a, b) => a.group.localeCompare(b.group)).map((x) => opt(x.group, "class", x.count)).join("")}</optgroup>`;
}

function weekRangeLabel(offset) {
  const days = getWeekDays(offset);
  const a = days[0].date, b = days[5].date;
  const sameMonth = a.getMonth() === b.getMonth();
  const fmtA = a.toLocaleDateString("en-IN", sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" });
  const fmtB = b.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `${fmtA} – ${fmtB}`;
}

function eventHtml(entry, idx, minStart, hourH) {
  const hue = subjectHue(entry.subject);
  const top = ((entry.start - minStart) / 60) * hourH;
  const height = Math.max(26, ((entry.end - entry.start) / 60) * hourH - 3);
  const compact = height < 54 ? "compact" : "";
  const type = classTypeShort(entry.type);
  return `<button type="button" class="tt-event ${compact}" style="top:${top}px;height:${height}px;--ev-h:${hue}" data-ev-idx="${idx}" title="${esc(`${entry.subject} · ${formatRange(entry.start, entry.end)} · ${entry.room} · ${entry.teacher}`)}">
    <span class="ev-sub">${esc(entry.subject)}${type ? ` <span class="ev-type">${esc(type)}</span>` : ""}</span>
    <span class="ev-meta">${esc(entry.room)} · ${esc(entry.teacher)}</span>
  </button>`;
}

function breakTimetableNote(b) {
  if (!b?.active) return "";
  if (b.mode === "between") {
    const lead = b.guest ? "Regular classes are not in session for the Jul–Dec 2026 end-semester exams and semester break" : "Exams complete — classes are not in session";
    return `${lead}. This is the published Jul–Dec 2026 weekly timetable shown for reference only; B.Tech Semester 2 classes begin ${b.startLong}${b.evSem?.reference ? ` (Ref ${b.evSem.reference})` : ""}. Verify on official notices.`;
  }
  if (b.mode === "new-term") {
    return `${b.guest ? "The verified B.Tech Semester 2 start date" : "Exams complete and the verified next-term date"} (${b.startLong}) has passed. This snapshot still contains the Jul–Dec 2026 timetable; check official notices for the current section timetable — it is not shown as a live class day.`;
  }
  return "Your listed ESE Dec 2026 exams are complete and next-term dates are not published in this snapshot. The weekly timetable is shown for reference only, not as live classes.";
}

function weekViewHtml(entries, info, weeks, paused = false) {
  const days = getWeekDays(state.weekOffset);
  const pad = 60;
  const minStart = Math.floor((Math.min(510, ...entries.map((e) => e.start)) || 510) / pad) * pad;
  const maxEnd = Math.ceil((Math.max(990, ...entries.map((e) => e.end)) || 990) / pad) * pad;
  const hourH = 68;
  const totalH = ((maxEnd - minStart) / 60) * hourH;
  const hours = [];
  for (let m = minStart; m <= maxEnd; m += 60) hours.push(m);

  const head = `<div class="tt-head">
    <div class="tt-head-cell" style="border-left:0"><span class="d-day">Time</span></div>
    ${days.map((d) => `<div class="tt-head-cell ${d.isToday && state.weekOffset === 0 ? "today" : ""}"><span class="d-day">${esc(d.name.slice(0, 3))}</span><span class="d-date">${d.date.getDate()} ${esc(d.date.toLocaleDateString("en-IN", { month: "short" }))}</span></div>`).join("")}
  </div>`;

  const times = `<div class="tt-times" style="height:${totalH}px">${hours.map((m) => `<span class="tt-time-label" style="top:${((m - minStart) / 60) * hourH}px">${esc(fmtHour(m))}</span>`).join("")}</div>`;

  const cols = days.map((d) => {
    const dayEntries = entries.filter((e) => e.day === d.name).sort((a, b) => a.start - b.start);
    const isToday = d.isToday && state.weekOffset === 0;
    const nowLine = !paused && isToday && info.minutes >= minStart && info.minutes <= maxEnd
      ? `<span class="tt-now-line" style="top:${((info.minutes - minStart) / 60) * hourH}px"></span>` : "";
    const blocks = dayEntries.map((e) => eventHtml(e, entries.indexOf(e), minStart, hourH)).join("");
    return `<div class="tt-col ${isToday ? "today" : ""}" style="height:${totalH}px;--hour-h:${hourH}px">${blocks}${nowLine}</div>`;
  }).join("");

  return `<div class="tt-grid-scroll"><div class="tt-grid" style="--hour-h:${hourH}px">
    ${head}
    <div class="tt-body">${times}${cols}</div>
  </div></div>
  <div class="row between wrap" style="margin-top:12px">
    <div class="tt-legend">${[...new Set(entries.map((e) => e.subject))].sort().map((s) => `<span class="chip outline"><span class="legend-dot" style="background:hsl(${subjectHue(s)} 68% 52%)"></span>${esc(s)}</span>`).join("")}</div>
    <div class="source-note">${icon("info", 12)} Static snapshot from the official FET export · ${entries.length} classes/week · 0 unreadable cells${paused ? " · reference only (semester break)" : ""}</div>
  </div>`;
}

function fmtHour(m) {
  const h = Math.floor(m / 60), mm = m % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return mm ? `${h12}:${String(mm).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
}

function dayViewHtml(entries, info, days, paused = false) {
  const selected = state.day || (info.isTeachingDay ? info.dayName : "Monday");
  const dayObj = days.find((d) => d.name === selected) || days[0];
  const list = classesOn(entries, selected);
  const holiday = (data.campus?.holidays || []).find((h) => h.date === dayObj.iso);
  const isToday = dayObj.isToday && state.weekOffset === 0;
  const tabs = days.map((d) => `<button type="button" class="btn btn-sm ${d.name === selected ? "btn-primary" : "btn-ghost"}" data-day="${esc(d.name)}">${esc(d.name.slice(0, 3))} <span class="small" style="opacity:.75">${d.date.getDate()}</span></button>`).join("");

  let body = "";
  if (holiday) {
    const regular = list.length;
    body = `<div class="banner" style="margin-bottom:12px">${icon("star", 16)}<div><strong>${esc(holiday.name)}</strong><br/>Institute holiday on ${esc(formatDate(holiday.date, { weekday: "long", day: "numeric", month: "long" }))} — no classes are held.${regular ? ` Showing the regular ${esc(selected)} timetable below for reference; these ${regular} class${regular === 1 ? "" : "es"} are not held on this holiday.` : ""}</div></div>`;
  }
  if (!list.length) {
    if (!holiday) body = `<div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>No classes on ${esc(selected)}</strong><p>Nothing is scheduled for this group on ${esc(selected)}.</p></div>`;
  } else {
    body += `<div class="day-list${holiday ? " holiday-list" : ""}">${list.map((entry) => {
      const hue = subjectHue(entry.subject);
      let cls = "", chip = "";
      if (holiday) {
        cls = "not-held";
        chip = `<span class="chip amber">Not held</span>`;
      } else if (isToday && !paused) {
        if (info.minutes >= entry.end) { cls = "done"; chip = `<span class="chip">Done</span>`; }
        else if (info.minutes >= entry.start) { cls = "now"; chip = `<span class="chip rose">Now</span>`; }
        else if (entry === list.find((x) => x.start > info.minutes)) { cls = "next"; chip = `<span class="chip brand">Up next</span>`; }
      } else if (isToday && paused) {
        chip = `<span class="chip outline">Reference</span>`;
      }
      return `<div class="class-card ${cls}" style="--ev-solid:hsl(${hue} 66% 54%)" role="button" tabindex="0" data-ev-idx="${entries.indexOf(entry)}">
        <div class="cc-time">${esc(fmtHour(entry.start))}<small>${esc(fmtHour(entry.end))}</small></div>
        <div class="cc-bar"></div>
        <div class="grow">
          <div class="cc-subject">${esc(entry.subject)} <span class="chip outline">${esc(classTypeLabel(entry.type))}</span></div>
          <div class="cc-meta"><span>${icon("pin", 12)} ${esc(entry.room)}</span><span>${icon("user", 12)} ${esc(entry.teacher)}</span>${entry.cohorts ? `<span>${icon("users", 12)} ${esc(entry.cohorts)}</span>` : ""}</div>
        </div>
        <div class="cc-side">${chip}</div>
      </div>`;
    }).join("")}</div>`;
  }
  const dateHead = `${dayObj.name}, ${dayObj.date.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}`;
  const footer = holiday
    ? `${list.length} class${list.length === 1 ? "" : "es"} in the regular ${esc(selected)} timetable · none held on this holiday`
    : `${list.length} class${list.length === 1 ? "" : "es"} shown`;
  return `<div class="row wrap between" style="margin-bottom:14px">
      <div class="seg" role="tablist" aria-label="Day of week">${tabs}</div>
      <div class="row"><span class="chip outline">${esc(dateHead)}</span>${dayObj.isToday && state.weekOffset === 0 ? `<span class="chip brand">Today</span>` : ""}</div>
    </div>
    ${body}
    <div class="source-note" style="margin-top:12px">${icon("info", 12)} Static snapshot from the official FET export · ${footer}</div>`;
}

export async function render(root) {
  const profile = store.get().profile;
  const { parseHash } = await import("../router.js");
  const ctxQuery = parseHash().query;
  const selected = ctxQuery.g || activeGroup(profile) || "";
  const now = new Date();
  const info = nowInfo(now);
  const schedule = scheduleForGroup(selected, profile);
  const entries = schedule.entries || [];
  const active = profile ? activeGroup(profile) : "";
  const activeCount = profile && active ? scheduleForGroup(active, profile).entries.length : 0;
  const isMine = profile && selected && (selected === activeGroup(profile) || profileAppliesToGroup(profile, selected));
  const breakState = postExamBreak(profile, now) || guestBreakState(now);
  const paused = Boolean(breakState?.active);

  const draw = () => {
    const days = getWeekDays(state.weekOffset);
    const weekLabel = state.weekOffset === 0 ? `This week · ${weekRangeLabel(0)}` : `${weekRangeLabel(state.weekOffset)}`;
    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Timetable</div>
          <h1>${paused ? "Timetable preview" : "Your week, block by block"}</h1>
          <p class="sub">${paused ? `Published Jul–Dec 2026 weekly timetable, kept as a preview while classes are not in session.${breakState.mode === "between" ? ` College opens ${esc(breakState.startShort)}.` : ""}` : "Official GNDEC FET timetable, pre-parsed into a fast weekly grid. Pick any subgroup or class group to browse."}</p>
        </div>
        <div class="head-actions">
          <div class="seg" role="tablist" aria-label="Timetable view">
            <button type="button" class="${state.mode === "week" ? "active" : ""}" data-mode="week">${icon("grid", 14)} Week</button>
            <button type="button" class="${state.mode === "day" ? "active" : ""}" data-mode="day">${icon("list", 14)} Day</button>
          </div>
        </div>
      </div>

      ${paused ? `<div class="banner info">${icon("info", 16)}<div><strong>Semester break</strong> — ${esc(breakTimetableNote(breakState))}</div></div>` : ""}

      <section class="card">
        <div class="toolbar">
          <div class="field grow" style="min-width:220px">
            <label for="ttGroup">Timetable group</label>
            <select id="ttGroup" class="select">${groupOptions(selected, active, activeCount)}</select>
          </div>
          ${selected ? `<div class="row wrap" style="align-self:flex-end;padding-bottom:2px">
            ${isMine ? `<span class="chip green">${icon("check", 12)} Your group</span>` : `<span class="chip outline">Viewing group</span>`}
            <span class="chip">${entries.length} classes/week</span>
            ${entries.length ? `<span class="chip teal">${new Set(entries.map((e) => e.subject)).size} subjects</span>` : ""}
            ${schedule.kind === "profile" && schedule.overlayCount ? `<span class="chip brand">${esc(schedule.baseGroup)}${schedule.subgroup ? ` · ${esc(schedule.subgroup)}` : ""} + ${esc(schedule.academicGroup)} mentoring</span>` : ""}
          </div>` : ""}
        </div>
        ${!selected ? "" : `<div class="row between wrap" style="margin-top:14px">
          <div class="row">
            <button class="btn btn-ghost btn-sm" type="button" data-week="-1" aria-label="Previous week">${icon("chevronLeft", 16)}</button>
            <button class="btn btn-outline btn-sm" type="button" data-today>Today</button>
            <button class="btn btn-ghost btn-sm" type="button" data-week="1" aria-label="Next week">${icon("chevronRight", 16)}</button>
            <span class="strong small" style="margin-left:4px">${state.mode === "week" ? esc(weekLabel) : esc(days[0].date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })) + " week"}</span>
          </div>
          ${state.mode === "week" ? `<span class="source-note">${icon("info", 12)} Highlighted column = today</span>` : ""}
        </div>`}
      </section>

      ${!selected ? `<section class="card">${emptyState("Choose a timetable group", "Select your subsection (e.g. ECB1) or class group (e.g. ECB) above, or set up your profile once and Pulse remembers it on this device.", "calendar", `<a class="btn btn-primary btn-sm" href="#/welcome">Set up profile</a>`)}</section>`
        : !entries.length ? `<section class="card">${emptyState(`No classes listed for ${selected}`, "The official timetable snapshot has no readable entries for this group. If this is your group, verify with the department timetable notice.", "calendar")}</section>`
        : `<section class="card flush" style="padding:14px">${state.mode === "week" ? weekViewHtml(entries, info, days, paused) : dayViewHtml(entries, info, days, paused)}</section>
          ${schedule.kind === "profile" && schedule.overlayCount ? `<div class="source-note" style="margin-top:10px">${icon("info", 12)} Merged from the official ${esc(schedule.baseGroup)} class timetable${schedule.subgroup ? ` filtered for ${esc(schedule.subgroup)}` : ""} (${schedule.baseCount} rows) plus ${schedule.overlayCount} official ${esc(schedule.academicGroup)} mentoring row${schedule.overlayCount === 1 ? "" : "s"}; missing mentoring teacher/venue only is filled from your saved roster profile.</div>` : ""}`}
    </div>`;

    // group select
    const sel = root.querySelector("#ttGroup");
    if (sel) sel.addEventListener("change", () => {
      if (sel.value) location.hash = `#/timetable?g=${encodeURIComponent(sel.value)}`;
      else location.hash = "#/timetable";
    });
    root.querySelectorAll("[data-mode]").forEach((btn) => btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode; draw();
    }));
    root.querySelectorAll("[data-week]").forEach((btn) => btn.addEventListener("click", () => {
      state.weekOffset += Number(btn.dataset.week); draw();
    }));
    root.querySelector("[data-today]")?.addEventListener("click", () => {
      state.weekOffset = 0; state.day = info.isTeachingDay ? info.dayName : null; draw();
    });
    root.querySelectorAll("[data-day]").forEach((btn) => btn.addEventListener("click", () => {
      state.day = btn.dataset.day; draw();
    }));
    root.querySelectorAll("[data-ev-idx]").forEach((el) => {
      const open = () => openClassModal(entries[Number(el.dataset.evIdx)], { group: selected });
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });
  };
  draw();
}
