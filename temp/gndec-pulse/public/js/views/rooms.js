/* Rooms — aggregated official departmental room timetables.
   One canonical list of rooms from the 8 official GNDEC department FET room
   exports, with alias-aware search, day/time selection, live status, visible
   source conflicts and full per-room weekday grid + provenance. */
import {
  nowInfo, roomList, roomInfo, resolveRoomName, roomAliases, roomConflicts,
  roomSources, roomSource, roomDaySlots, roomTimetableMeta, roomEntrySources,
  roomStateAt, formatRange, minutesToTime, classTypeLabel, COLLEGE_DAYS, dateISO, holidayOn, postExamBreak, guestBreakState
} from "../data.js";
import { store } from "../store.js";
import { icon, esc, emptyState, openModal, debounce, safeUrl } from "../ui.js";
import { navigate } from "../router.js";

const state = { q: "", filter: "all", day: "", slot: "live" };
const DEFAULT_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
let hayCache = { source: null, map: new Map() };

function compact(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
}
function dayShort(day) { return String(day || "").slice(0, 3); }
function sourceShort(id) {
  const s = roomSource(id);
  return s ? (s.short || s.label || id) : String(id || "").toUpperCase();
}
function sourceLabel(id) {
  const s = roomSource(id);
  return s ? `${s.label}${s.department && s.department !== s.label ? ` · ${s.department}` : ""}` : String(id || "");
}
function nowClockText(date = new Date()) {
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
function fmtBuild(iso) {
  if (!iso) return "snapshot date not recorded";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}
function publishedDays() {
  const meta = roomTimetableMeta();
  const days = Array.isArray(meta?.stats?.days) ? meta.stats.days : [];
  return DEFAULT_DAYS.filter((d) => !days.length || days.includes(d)).concat(days.filter((d) => !DEFAULT_DAYS.includes(d)));
}
function roomShorts(room) {
  const ids = room?.sourceIds?.length ? room.sourceIds : [...new Set((room?.entries || []).map((e) => e.sourceId).filter(Boolean))];
  return [...new Set(ids.map(sourceShort).filter(Boolean))];
}
function meaningfulAliases(name, room) {
  const normName = compact(name);
  return [...new Set([...(room?.aliases || []), ...(room?.rawNames || [])].filter((a) => a && a !== name && compact(a) !== normName))];
}
function haystackFor(name) {
  if (hayCache.source !== data.roomTimetables) hayCache = { source: data.roomTimetables, map: new Map() };
  if (hayCache.map.has(name)) return hayCache.map.get(name);
  const room = roomInfo(name);
  const raw = Object.values(room?.rawBySource || {}).flat();
  const srcText = (room?.sourceIds || []).map((id) => {
    const s = roomSource(id);
    return s ? `${s.short} ${s.label} ${s.department || ""}` : id;
  });
  const hay = [name, ...(room?.aliases || []), ...(room?.rawNames || []), ...raw, ...srcText].join(" ").toLowerCase();
  hayCache.map.set(name, hay);
  return hay;
}

function matchQuery(name, q) {
  if (!q) return true;
  const hay = haystackFor(name);
  const chay = compact(hay);
  return q.split(/\s+/).filter(Boolean).every((t) => hay.includes(t) || chay.includes(compact(t)));
}

function currentContext() {
  const now = new Date();
  const info = nowInfo(now);
  const slots = roomDaySlots();
  if (state.slot === "live") {
    return { live: true, day: info.dayName, minutes: info.minutes, now, info, slots, slot: null };
  }
  const start = Number(state.slot);
  const slot = slots.find((s) => s.start === start) || slots[0];
  const fallbackDay = COLLEGE_DAYS.includes(info.dayName) ? info.dayName : DEFAULT_DAYS[0];
  const day = state.day && COLLEGE_DAYS.includes(state.day) ? state.day : fallbackDay;
  return { live: false, day, minutes: slot.start, now, info, slots, slot };
}

function rowFor(name, ctx) {
  const st = roomStateAt(name, ctx.day, ctx.minutes);
  const room = st.roomInfo || {};
  return {
    name, room, st,
    entries: st.entries || [],
    today: st.today || [],
    busy: st.busy,
    next: st.nextToday,
    vacant: (st.today || []).length === 0,
    shorts: roomShorts(room),
    aliases: meaningfulAliases(name, room),
    conflicts: st.conflicts || []
  };
}

function statusChip(row, ctx) {
  if (row.busy) return ctx.reference
    ? `<span class="chip amber"><span class="status-dot busy"></span>Class listed</span>`
    : `<span class="chip rose"><span class="status-dot busy"></span>In class</span>`;
  if (row.vacant) return `<span class="chip green"><span class="status-dot free"></span>${ctx.reference ? "No class listed" : "Free all day"}</span>`;
  return `<span class="chip green"><span class="status-dot free"></span>${ctx.reference ? "No class at this time" : "Free"}</span>`;
}

function cardHtml(row, ctx) {
  const room = row.room || {};
  const dayCount = row.today.length;
  const busy = row.busy;
  const next = row.next;
  const ref = Boolean(ctx.reference);
  let main = "";
  let sub = "";
  if (busy) {
    main = ref ? `Listed until ${minutesToTime(busy.end)}` : `In class until ${minutesToTime(busy.end)}`;
    sub = `${busy.subject || "Class"} · ${busy.teacher || "Teacher not listed"}${busy.cohorts ? ` · ${busy.cohorts}` : ""}`;
  } else if (next) {
    main = `${ref ? "Next listed" : "Next"}: ${next.subject || "Class"} at ${minutesToTime(next.start)}`;
    sub = `${next.teacher || "Teacher not listed"}${next.cohorts ? ` · ${next.cohorts}` : ""} · until ${minutesToTime(next.end)}`;
  } else {
    main = dayCount ? `No more classes listed ${ctx.live ? "today" : `on ${ctx.day}`}` : `No classes listed ${ctx.live ? "today" : `on ${ctx.day}`}`;
    sub = `${row.entries.length} class${row.entries.length === 1 ? "" : "es"}/week`;
  }
  const src = row.shorts.slice(0, 3).map((s) => `<span class="rc-src" title="${esc("Official room export: " + s)}">${esc(s)}</span>`).join("");
  const moreSrc = row.shorts.length > 3 ? `<span class="rc-src rc-src-more" title="${esc(row.shorts.join(", "))}">+${row.shorts.length - 3}</span>` : "";
  const alias = row.aliases.length ? `<span class="rc-alias" title="${esc(row.aliases.join(" · "))}">aka ${esc(row.aliases[0])}</span>` : "";
  const conflict = row.conflicts.length ? `<span class="rc-flag" title="Official sources disagree for this room">${icon("alert", 11)} Conflict</span>` : "";
  return `<button type="button" class="room-card ${busy ? "is-busy" : "is-free"}" data-room="${esc(row.name)}">
    <div class="row between rc-head">
      <span class="rc-name">${esc(row.name)}</span>
      ${statusChip(row, ctx)}
    </div>
    <div class="rc-meta rc-main">${esc(main)}</div>
    <div class="rc-meta small faint">${esc(sub)}</div>
    <div class="rc-tags">${alias}${conflict}${src}${moreSrc}</div>
    <div class="rc-foot">
      <span class="small faint">${dayCount} class${dayCount === 1 ? "" : "es"} ${ctx.live ? (ref ? "today (reference)" : "today") : dayShort(ctx.day)} · ${row.entries.length}/wk</span>
      <span class="ico-link">Details ${icon("arrowRight", 13)}</span>
    </div>
  </button>`;
}

function conflictEntryHtml(entry) {
  const srcIds = roomEntrySources(entry);
  const chips = srcIds.map((id) => `<span class="chip outline">${esc(sourceShort(id))}</span>`).join("");
  return `<div class="room-conflict-entry">
    <div class="row wrap" style="gap:6px">${chips}<span class="strong">${esc(entry.subject || "Class")}</span>${entry.type ? `<span class="chip">${esc(classTypeLabel(entry.type))}</span>` : ""}</div>
    <div class="small muted">${esc(entry.teacher || "Teacher not listed")}${entry.cohorts ? ` · ${esc(entry.cohorts)}` : ""} · ${esc(formatRange(entry.start, entry.end))}</div>
  </div>`;
}

function openConflictsModal(ctx) {
  const conflicts = roomConflicts();
  const body = `<p class="small muted" style="line-height:1.55">These are genuine disagreements between official departmental room exports for the same room, day and time. Pulse keeps every side visible and never silently picks a winner. Where two exports list the same class (matching teacher or cohort), the duplicate is merged instead — those are not conflicts.</p>
    <div class="room-conflict-list">
      ${conflicts.map((c) => `<button type="button" class="room-conflict-item" data-conflict-room="${esc(c.room)}">
        <div class="row between wrap" style="gap:6px">
          <span class="strong">${esc(c.room)}</span>
          <span class="chip amber">${icon("alert", 12)} ${esc(c.day)} · ${esc(formatRange(c.start, c.end))}</span>
        </div>
        <div class="room-conflict-entries">${(c.entries || []).map((e) => conflictEntryHtml(e)).join("")}</div>
      </button>`).join("")}
    </div>`;
  openModal({
    title: `${conflicts.length} official source conflict${conflicts.length === 1 ? "" : "s"} preserved`,
    wide: true,
    className: "room-conflict-modal",
    body,
    footer: `<button class="btn btn-outline" type="button" data-modal-close>Close</button>`,
    onMount(dialog, close) {
      dialog.querySelectorAll("[data-conflict-room]").forEach((btn) => btn.addEventListener("click", () => {
        close();
        openRoomModal(btn.dataset.conflictRoom, ctx);
      }));
    }
  });
}

function openRoomModal(roomName, ctx) {
  const resolved = resolveRoomName(roomName) || roomName;
  const room = roomInfo(resolved);
  if (!room) {
    openModal({
      title: "Room not found",
      body: `<p class="muted">Pulse has no official room timetable entry for “${esc(roomName)}”. It will not guess a room schedule.</p>`,
      footer: `<button class="btn btn-outline" type="button" data-modal-close>Close</button>`
    });
    return;
  }
  const st = roomStateAt(resolved, ctx.day, ctx.minutes);
  const entries = st.entries || [];
  const today = st.today || [];
  const busy = st.busy;
  const aliases = roomAliases(resolved);
  const rawNames = room.rawNames || [];
  const conflicts = roomConflicts().filter((c) => c.room === resolved);
  const sourceIds = room.sourceIds || [...new Set(entries.map((e) => e.sourceId).filter(Boolean))];
  const sources = sourceIds.map((id) => roomSource(id)).filter(Boolean);
  const shorts = roomShorts(room);
  const days = [...new Set([...publishedDays(), ...entries.map((e) => e.day)])].sort((a, b) => COLLEGE_DAYS.indexOf(a) - COLLEGE_DAYS.indexOf(b));
  const statusText = busy
    ? (ctx.reference ? `Class listed until ${minutesToTime(busy.end)}` : `In class until ${minutesToTime(busy.end)}`)
    : today.length ? (ctx.reference ? "No class listed at this time" : "Free at this time") : "No classes listed";

  const timeline = today.length
    ? `<div class="timeline">${today.map((e) => {
      const isNow = ctx.reference ? false : ctx.live ? (e.start <= ctx.minutes && ctx.minutes < e.end) : busy === e;
      return `<div class="tl-item ${isNow ? "now" : ""}" style="cursor:default">
        <div class="tl-time">${esc(minutesToTime(e.start))}<small>${esc(minutesToTime(e.end))}</small></div>
        <div class="tl-rail"><span class="tl-dot"></span></div>
        <div class="tl-body">
          <div class="tl-subject">${esc(e.subject || "Class")} <span class="chip outline">${esc(classTypeLabel(e.type))}</span>${e.conflictId ? `<span class="chip amber">${icon("alert", 11)} Source conflict</span>` : ""}</div>
          <div class="tl-meta"><span>${icon("user", 12)} ${esc(e.teacher || "Teacher not listed")}</span><span>${icon("users", 12)} ${esc(e.cohorts || "—")}</span><span>${icon("clock", 12)} ${esc(formatRange(e.start, e.end))}</span></div>
          <div class="tl-meta">${roomEntrySources(e).map((id) => `<span class="rc-src" title="${esc(sourceLabel(id))}">${esc(sourceShort(id))}</span>`).join("")}</div>
        </div>
        <div class="tl-status"></div>
      </div>`;
    }).join("")}</div>`
    : `<div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>No classes listed on ${esc(ctx.day)}</strong><p>This room has no scheduled classes in the official room exports for ${esc(ctx.day)}.</p></div>`;

  const week = days.map((d) => {
    const list = entries.filter((e) => e.day === d).sort((a, b) => a.start - b.start);
    return `<div class="room-week-col ${d === ctx.day ? "is-selected" : ""}" role="listitem">
      <div class="room-week-head"><span>${esc(dayShort(d))}</span><small>${list.length}</small></div>
      ${list.length ? list.map((e) => `<div class="room-week-ev ${busy === e && !ctx.reference ? "is-now" : ""} ${e.conflictId ? "has-conflict" : ""}" title="${esc(sourceShort(e.sourceId))}">
        <div class="rwe-time">${esc(formatRange(e.start, e.end))}${e.conflictId ? ` ${icon("alert", 11)}` : ""}</div>
        <div class="rwe-sub">${esc(e.subject || "Class")}</div>
        <div class="rwe-meta">${esc(e.teacher || "Teacher not listed")}${e.cohorts ? ` · ${esc(e.cohorts)}` : ""}</div>
      </div>`).join("") : `<div class="room-week-empty">—</div>`}
    </div>`;
  }).join("");

  const aliasChips = [...new Set([...rawNames, ...aliases])].filter((a) => a && a !== resolved);
  const conflictHtml = conflicts.length
    ? `<div class="room-modal-conflicts">
        <div class="small faint" style="margin-bottom:6px">Official source conflicts for this room</div>
        ${conflicts.map((c) => `<div class="room-conflict-inline">
          <div class="row between wrap" style="gap:6px"><span class="chip amber">${icon("alert", 12)} ${esc(c.day)} · ${esc(formatRange(c.start, c.end))}</span></div>
          <div class="room-conflict-entries">${(c.entries || []).map((e) => conflictEntryHtml(e)).join("")}</div>
        </div>`).join("")}
      </div>`
    : "";

  const sourceHtml = sources.length
    ? sources.map((s) => {
      const raw = room.rawBySource?.[s.id] || [];
      return `<div class="room-src-row">
        <div class="row wrap" style="gap:6px">
          <span class="chip brand">${esc(s.short)}</span>
          <span class="strong">${esc(s.label)}</span>
          <span class="small muted">${esc(s.department || "")}</span>
        </div>
        ${raw.length ? `<div class="small muted">Official label${raw.length === 1 ? "" : "s"}: ${raw.map((r) => `<span class="mono">${esc(r)}</span>`).join(", ")}</div>` : ""}
        <div class="small faint">FET ${esc(s.fetVersion || "—")} · export dated ${esc(s.generatedLabel || s.generatedAt || "not printed")} · ${s.tables || 0} room tables / ${s.entries || 0} parsed entries</div>
        <div class="row wrap" style="gap:6px;margin-top:2px">
          ${s.url ? `<a class="chip outline" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">Official room export ${icon("external", 11)}</a>` : ""}
          ${s.page ? `<a class="chip outline" href="${esc(safeUrl(s.page))}" target="_blank" rel="noopener noreferrer">Department timetable page ${icon("external", 11)}</a>` : ""}
        </div>
      </div>`;
    }).join("")
    : `<div class="small muted">This room comes from the earlier combined timetable snapshot; no departmental room export link is recorded.</div>`;

  const body = `
    <div class="row wrap" style="gap:6px">
      <span class="chip ${busy ? "rose" : "green"}">${busy ? icon("clock", 12) + " " + esc(statusText) : `<span class="status-dot free"></span>${esc(statusText)}`}</span>
      <span class="chip outline">${icon("calendar", 12)} ${esc(ctx.day)}${ctx.live && ctx.day === ctx.info.dayName ? " · today" : ""}</span>
      <span class="chip outline">${icon("clock", 12)} ${esc(ctx.live ? (ctx.reference ? `Reference at ${nowClockText(ctx.now)}` : `Live at ${nowClockText(ctx.now)}`) : formatRange(ctx.slot?.start ?? ctx.minutes, ctx.slot?.end ?? (ctx.minutes + 60)))}</span>
      <span class="chip">${entries.length} class${entries.length === 1 ? "" : "es"}/week</span>
      ${shorts.map((s) => `<span class="chip outline">${esc(s)} export</span>`).join("")}
      ${conflicts.length ? `<span class="chip amber">${icon("alert", 12)} ${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}</span>` : ""}
    </div>
    ${aliasChips.length ? `<div class="room-alias-box"><span class="small faint">Also published as</span><div class="row wrap" style="gap:6px;margin-top:4px">${aliasChips.map((a) => `<span class="chip outline">${esc(a)}</span>`).join("")}</div></div>` : ""}
    <div class="room-modal-section">
      <h3>${esc(ctx.day)} schedule${ctx.live && ctx.day === ctx.info.dayName ? (ctx.reference ? " · today · reference" : " · today") : ""}</h3>
      ${timeline}
    </div>
    ${conflictHtml}
    <div class="room-modal-section">
      <h3>Full week <span class="small muted" style="font-weight:500">· official exports list Monday–Friday</span></h3>
      <div class="room-week" role="list">${week}</div>
    </div>
    <div class="room-modal-section">
      <h3>Room names &amp; official sources</h3>
      <div class="room-alias-box">
        <div class="small faint">Canonical name in Pulse</div>
        <div class="strong">${esc(resolved)}</div>
        ${rawNames.length ? `<div class="small muted" style="margin-top:6px">Printed in official exports as: ${rawNames.map((r) => `<span class="mono">${esc(r)}</span>`).join(", ")}</div>` : ""}
        ${aliases.length ? `<div class="small muted" style="margin-top:4px">Search aliases: ${aliases.map((a) => `<span class="mono">${esc(a)}</span>`).join(", ")}</div>` : ""}
      </div>
      <div class="room-src-list">${sourceHtml}</div>
    </div>
    <div class="source-note">${icon("shield", 12)} Built from official GNDEC department room exports.${ctx.reference ? " Classes are not in session — this weekly schedule is shown for reference only." : ""} Room use can change ad hoc for events, exams or maintenance — confirm physically or on the notice board.</div>`;

  openModal({
    title: resolved,
    wide: true,
    className: "room-modal",
    body,
    footer: `<button class="btn btn-soft" type="button" data-ask-room>${icon("sparkles", 15)} Ask Pulse about this room</button><button class="btn btn-outline" type="button" data-modal-close>Close</button>`,
    onMount(dialog, close) {
      dialog.querySelector("[data-ask-room]")?.addEventListener("click", () => {
        close();
        navigate(`ask?q=${encodeURIComponent(`What classes are in ${resolved} on ${ctx.day}?`)}`);
      });
    }
  });
}

export async function render(root, ctx) {
  if (ctx.query.q != null && ctx.query.q !== "") state.q = ctx.query.q;
  else if (ctx.query.q === "") state.q = "";
  if (ctx.query.day && COLLEGE_DAYS.includes(ctx.query.day)) state.day = ctx.query.day;
  if (ctx.query.slot != null && ctx.query.slot !== "") {
    if (ctx.query.slot === "live") state.slot = "live";
    else if (roomDaySlots().some((s) => String(s.start) === String(ctx.query.slot))) state.slot = String(ctx.query.slot);
  }
  if (ctx.query.filter && ["all", "free", "busy", "vacant"].includes(ctx.query.filter)) state.filter = ctx.query.filter;

  const rooms = roomList();
  const conflicts = roomConflicts();
  const sources = roomSources();
  const meta = roomTimetableMeta() || { stats: {} };
  const stats = meta.stats || {};

  const draw = () => {
    const c = currentContext();
    const allRows = rooms.map((name) => rowFor(name, c));
    const counts = {
      all: allRows.length,
      free: allRows.filter((r) => !r.busy).length,
      busy: allRows.filter((r) => Boolean(r.busy)).length,
      vacant: allRows.filter((r) => r.vacant).length
    };
    const q = state.q.trim().toLowerCase();
    const matched = allRows.filter((r) => matchQuery(r.name, q));
    const filterCounts = {
      all: matched.length,
      free: matched.filter((r) => !r.busy).length,
      busy: matched.filter((r) => Boolean(r.busy)).length,
      vacant: matched.filter((r) => r.vacant).length
    };
    const rank = (r) => (r.busy ? 2 : r.vacant ? 0 : 1);
    const filtered = matched
      .filter((r) => {
        if (state.filter === "free") return !r.busy;
        if (state.filter === "busy") return Boolean(r.busy);
        if (state.filter === "vacant") return r.vacant;
        return true;
      })
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));

    const breakState = postExamBreak(store.get().profile, c.now) || guestBreakState(c.now);
    c.reference = Boolean(breakState?.active);
    const days = COLLEGE_DAYS.slice();
    if (!days.includes(c.day) && c.day) days.unshift(c.day);
    const timeLabel = nowClockText(c.now);
    const slotLabel = c.live
      ? (c.reference ? `Current time · ${timeLabel} (reference)` : `Live now · ${timeLabel}`)
      : formatRange(c.slot.start, c.slot.end);
    const moment = c.live
      ? (c.reference ? `at ${timeLabel} · ${c.day} (reference)` : `right now (${timeLabel})`)
      : `at ${minutesToTime(c.minutes)} · ${c.day}`;
    const holiday = holidayOn(dateISO(c.now));
    const notes = [];
    if (breakState?.active) {
      const breakCopy = breakState.mode === "between"
        ? breakState.guest
          ? `Regular classes are not in session for the Jul–Dec 2026 end-semester exams and semester break — room status reflects the published weekly timetables for reference only. B.Tech Semester 2 classes begin ${breakState.startLong}${breakState.evSem?.reference ? ` (Ref ${breakState.evSem.reference})` : ""}.`
          : `Your listed ESE Dec 2026 exams are complete and classes are not in session — room status reflects the published weekly timetables for reference only. B.Tech Semester 2 classes begin ${breakState.startLong}${breakState.evSem?.reference ? ` (Ref ${breakState.evSem.reference})` : ""}.`
        : breakState.mode === "new-term"
          ? breakState.guest
            ? `The verified B.Tech Semester 2 start date (${breakState.startLong}) has passed. Room status reflects the published weekly timetables for reference only — check official notices for the current timetable.`
            : `Your listed ESE Dec 2026 exams are complete and the verified next-term date (${breakState.startLong}) has passed. Room status reflects the published weekly timetables for reference only — check official notices for the current timetable.`
          : "Your listed ESE Dec 2026 exams are complete and classes are not in session; next-term dates are not published in this snapshot. Room status reflects the published weekly timetables for reference only.";
      notes.push(breakCopy);
    }
    if (c.live && !c.info.isTeachingDay) notes.push(`Today is ${c.info.dayName} — the eight official room exports list no ${c.info.dayName} classes.`);
    if (c.live && holiday) notes.push(`Today is listed as a holiday (${holiday.name}) — classes may not run. This view still reflects the published weekly room timetables.`);
    const slotBounds = c.slots.length ? [c.slots[0].start, c.slots[c.slots.length - 1].end] : [510, 1050];
    if (c.live && c.info.isTeachingDay && (c.info.minutes < slotBounds[0] || c.info.minutes >= slotBounds[1])) {
      notes.push(`It's outside published room timetable hours (${minutesToTime(slotBounds[0])} – ${minutesToTime(slotBounds[1])}). Free/busy reflects the published weekly schedules only.`);
    }
    if (!c.live && c.day === "Saturday") notes.push("The eight official room exports list Monday–Friday classes only. Saturday shows no listed room classes.");
    const emptyRooms = allRows.filter((r) => r.entries.length === 0).length;
    if (emptyRooms) notes.push(`${emptyRooms} official room label${emptyRooms === 1 ? " has" : "s have"} zero classes in the exports — they are kept and shown as free rather than hidden.`);
    if (!publishedDays().includes("Saturday")) notes.push("MBA room schedules are not published on the official MBA site and are not invented; department exports cover Applied Sciences, CE, CSE, ECE, EE, IT, ME and MCA.");

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Rooms</div>
          <h1>${c.reference ? "Room timetable reference" : "Find a room that's free"}</h1>
          <p class="sub">${counts.all} rooms merged from ${sources.length} official departmental room exports — alias-aware search, ${c.reference ? "published weekly schedules in reference mode" : "live status"} and every source linked. Showing ${esc(moment)}.</p>
        </div>
        <div class="head-actions">
          <span class="chip outline">${icon("clock", 13)} ${esc(timeLabel)}</span>
          <span class="chip outline">${icon("calendar", 13)} ${esc(c.day)}</span>
          <span class="chip brand">${icon("shield", 13)} ${sources.length} official exports</span>
        </div>
      </div>

      <div class="grid cols-4 room-stats">
        <div class="card soft"><div class="stat-box" style="background:transparent;padding:0"><div class="sb-label">Rooms tracked</div><div class="room-stat-value">${counts.all}</div><div class="small muted">${stats.entries || 0} parsed entries · ${stats.mergedEntries || 0} duplicates merged</div></div></div>
        <div class="card soft"><div class="stat-box" style="background:transparent;padding:0"><div class="sb-label">${c.reference ? "No class" : "Free"} ${c.live ? (c.reference ? "at this time" : "right now") : esc(dayShort(c.day) + " " + minutesToTime(c.minutes))}</div><div class="room-stat-value is-good">${counts.free}</div><div class="small muted">${c.reference ? "Published schedule reference" : "No class listed at this time"}</div></div></div>
        <div class="card soft"><div class="stat-box" style="background:transparent;padding:0"><div class="sb-label">${c.reference ? "Class listed" : "In class"} ${c.live ? (c.reference ? "at this time" : "right now") : esc(minutesToTime(c.minutes))}</div><div class="room-stat-value is-busy">${counts.busy}</div><div class="small muted">${c.reference ? "Published schedule reference" : "Occupied in the published timetable"}</div></div></div>
        <div class="card soft"><div class="stat-box" style="background:transparent;padding:0"><div class="sb-label">Vacant all ${esc(dayShort(c.day))}</div><div class="room-stat-value is-teal">${counts.vacant}</div><div class="small muted">Zero classes listed on ${esc(c.day)}</div></div></div>
      </div>

      <section class="card room-controls">
        <div class="toolbar room-toolbar">
          <div class="search-field grow">
            <span class="search-ico">${icon("search", 16)}</span>
            <input class="input" id="roomSearch" type="search" placeholder="Search room, alias, lab or block (e.g. A9, G6, COMP LAB, S204)…" value="${esc(state.q)}" aria-label="Search rooms by name or alias" autocomplete="off" />
          </div>
          <label class="room-pick"><span class="room-pick-label">Day</span>
            <select class="select" id="roomDay" aria-label="Timetable day">
              ${days.map((d) => `<option value="${esc(d)}" ${d === c.day ? "selected" : ""}>${esc(d)}${c.live && d === c.info.dayName ? " · today" : ""}</option>`).join("")}
            </select>
          </label>
          <label class="room-pick"><span class="room-pick-label">Time</span>
            <select class="select" id="roomSlot" aria-label="Timetable time">
              <option value="live" ${c.live ? "selected" : ""}>${c.reference ? "Current time" : "Live now"} · ${esc(timeLabel)}${c.reference ? " (reference)" : ""}</option>
              ${c.slots.map((s) => `<option value="${s.start}" ${!c.live && c.slot.start === s.start ? "selected" : ""}>${esc(formatRange(s.start, s.end))}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="row between wrap room-filter-row">
          <div class="seg" role="tablist" aria-label="Filter rooms">
            <button type="button" role="tab" aria-selected="${state.filter === "all"}" class="${state.filter === "all" ? "active" : ""}" data-filter="all">All <span class="count">${filterCounts.all}</span></button>
            <button type="button" role="tab" aria-selected="${state.filter === "free"}" class="${state.filter === "free" ? "active" : ""}" data-filter="free">${c.reference ? "No class" : "Free"} <span class="count">${filterCounts.free}</span></button>
            <button type="button" role="tab" aria-selected="${state.filter === "busy"}" class="${state.filter === "busy" ? "active" : ""}" data-filter="busy">${c.reference ? "Class listed" : "In class"} <span class="count">${filterCounts.busy}</span></button>
            <button type="button" role="tab" aria-selected="${state.filter === "vacant"}" class="${state.filter === "vacant" ? "active" : ""}" data-filter="vacant">Vacant all day <span class="count">${filterCounts.vacant}</span></button>
          </div>
          <div class="small muted" id="roomCountLabel" aria-live="polite">Showing ${filtered.length} of ${allRows.length} rooms · ${esc(slotLabel)}</div>
        </div>
        ${notes.length ? `<div class="room-notes">${notes.map((n) => `<div class="source-note">${icon("info", 12)} ${esc(n)}</div>`).join("")}</div>` : ""}
      </section>

      ${conflicts.length ? `<section class="card room-conflict-card">
        <div class="row between wrap" style="gap:10px;align-items:flex-start">
          <div class="row" style="gap:10px;align-items:flex-start">
            <span class="room-conflict-ico">${icon("alert", 18)}</span>
            <div>
              <div class="strong">${conflicts.length} official source conflicts are preserved, not hidden</div>
              <div class="small muted">When departments disagree about the same room, day and time, Pulse keeps each version and flags the clash. Identical classes (matching teacher or cohort) are merged; the newest export wins only for those duplicates.</div>
            </div>
          </div>
          <button class="btn btn-outline btn-sm" type="button" data-open-conflicts>${icon("list", 14)} View ${conflicts.length} conflicts</button>
        </div>
      </section>` : ""}

      ${filtered.length ? `<div class="grid cols-auto room-grid">
        ${filtered.map((r) => cardHtml(r, c)).join("")}
      </div>` : `<section class="card">${emptyState("No rooms match", "Try a different room name or alias, clear the search, or switch the day/time or filter. Rooms include lecture halls (G6, F101…), labs, workshops and official generic labels.", "building", `<button class="btn btn-outline btn-sm" type="button" data-clear-room-filters>Clear room filters</button>`)}</section>`}

      <details class="card room-src-card">
        <summary>${icon("shield", 16)} <span>Official room sources &amp; snapshot</span><span class="chip outline">${sources.length} dept exports · ${sources.reduce((n, s) => n + (s.entries || 0), 0)} parsed entries</span></summary>
        <div class="room-src-stats small muted">
          ${stats.uniqueRooms || counts.all} canonical rooms · ${stats.entries || 0} entries kept · ${stats.mergedEntries || 0} duplicate matches merged · ${stats.conflicts || 0} conflicts flagged · ${stats.emptyRooms || 0} zero-class rooms kept · ${stats.unparsedCells || 0} unparsed cells · ${stats.rawTables || 0} room tables parsed
        </div>
        <div class="room-src-grid">
          ${sources.map((s) => `<div class="room-src-item">
            <div class="row between wrap" style="gap:6px"><span class="chip brand">${esc(s.short)}</span><span class="small muted">FET ${esc(s.fetVersion || "—")}</span></div>
            <div class="strong" style="margin-top:4px">${esc(s.label)}</div>
            <div class="small muted">${esc(s.department || "")}</div>
            <div class="small faint">Export dated ${esc(s.generatedLabel || s.generatedAt || "not printed")} · ${s.tables || 0} tables · ${s.entries || 0} entries</div>
            <div class="row wrap" style="gap:6px;margin-top:6px">
              ${s.url ? `<a class="chip outline" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">Room export ${icon("external", 11)}</a>` : ""}
              ${s.page ? `<a class="chip outline" href="${esc(safeUrl(s.page))}" target="_blank" rel="noopener noreferrer">Department page ${icon("external", 11)}</a>` : ""}
            </div>
          </div>`).join("")}
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} Snapshot built ${esc(fmtBuild(meta.generatedAt))}. ${esc(meta.note || "Parsed from official GNDEC departmental FET room exports.")}</div>
      </details>

      <div class="source-note">${icon("info", 12)} ${c.reference ? "Classes are not in session — this is the published weekly room timetable in reference mode; a room with no listed class has no class in that schedule." : "Vacancy is inferred only from published room timetables — a room with no listed class is shown as free."} Pulse never invents occupancy, rooms or MBA schedules; always confirm physically or on the notice board.</div>
    </div>`;

    const search = root.querySelector("#roomSearch");
    const focusSearch = () => {
      const el = root.querySelector("#roomSearch");
      if (!el) return;
      el.focus();
      try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* ignore */ }
    };
    const onSearch = debounce(() => {
      const current = root.querySelector("#roomSearch");
      state.q = current ? current.value : "";
      draw();
      focusSearch();
    }, 120);
    search?.addEventListener("input", onSearch);
    search?.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && search.value) {
        e.preventDefault();
        state.q = "";
        draw();
        focusSearch();
      }
    });

    root.querySelector("#roomDay")?.addEventListener("change", (e) => {
      state.day = e.target.value;
      if (state.slot === "live") {
        const live = nowInfo(new Date());
        const slots = roomDaySlots();
        if (state.day === live.dayName) {
          const current = slots.find((s) => live.minutes >= s.start && live.minutes < s.end);
          state.slot = String((current || slots[0]).start);
        } else {
          state.slot = String(slots[0].start);
        }
      }
      draw();
    });
    root.querySelector("#roomSlot")?.addEventListener("change", (e) => {
      state.slot = e.target.value;
      if (state.slot === "live") {
        const live = nowInfo(new Date());
        if (COLLEGE_DAYS.includes(live.dayName)) state.day = live.dayName;
      }
      draw();
    });
    root.querySelectorAll("[data-filter]").forEach((btn) => btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      draw();
    }));
    root.querySelector("[data-open-conflicts]")?.addEventListener("click", () => openConflictsModal(c));
    root.querySelector("[data-clear-room-filters]")?.addEventListener("click", () => {
      state.q = "";
      state.filter = "all";
      state.slot = "live";
      draw();
    });
    root.querySelectorAll("[data-room]").forEach((btn) => btn.addEventListener("click", () => {
      openRoomModal(btn.dataset.room, c);
    }));

    if (ctx.query.room) {
      const requested = ctx.query.room;
      ctx.query.room = "";
      openRoomModal(requested, c);
    }
  };

  draw();
}
