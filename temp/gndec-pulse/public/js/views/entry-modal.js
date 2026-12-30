import { openModal, esc, icon } from "../ui.js";
import { formatRange, classTypeLabel, daysUntil } from "../data.js";
import { navigate } from "../router.js";

export function openClassModal(entry, { group = "" } = {}) {
  const cohorts = entry.cohorts ? esc(entry.cohorts) : "—";
  const body = `
    <div class="row wrap" style="gap:8px">
      <span class="chip brand">${esc(entry.day)}</span>
      <span class="chip">${esc(formatRange(entry.start, entry.end))}</span>
      <span class="chip teal">${esc(classTypeLabel(entry.type))}</span>
    </div>
    <div class="detail-list">
      <div class="detail-row"><span class="dl">Teacher</span><span class="dv">${esc(entry.teacher || "Teacher not listed")}</span></div>
      <div class="detail-row"><span class="dl">Room</span><span class="dv">${esc(entry.room || "Room not listed")}</span></div>
      <div class="detail-row"><span class="dl">Group</span><span class="dv">${esc(group || "—")}</span></div>
      <div class="detail-row"><span class="dl">Cohort on sheet</span><span class="dv">${cohorts}</span></div>
      ${entry.mentoringOverlay ? `<div class="detail-row"><span class="dl">Mentoring details</span><span class="dv">Missing teacher/venue filled from your saved official roster profile; printed timetable details are never replaced.</span></div>` : ""}
      <div class="detail-row"><span class="dl">Source</span><span class="dv">Official GNDEC FET timetable export (parsed with verification, 0 unreadable cells)</span></div>
    </div>
    <div class="source-note">${icon("info", 12)} Timetable is a static official snapshot; room or time changes appear on the notice board.</div>`;
  const footer = `
    <button class="btn btn-soft" type="button" data-ask-class>${icon("sparkles", 15)} Ask Pulse about this</button>
    <button class="btn btn-outline" type="button" data-modal-close>Close</button>`;
  openModal({
    title: entry.subject,
    body,
    footer,
    onMount(dialog, close) {
      dialog.querySelector("[data-ask-class]")?.addEventListener("click", () => {
        close();
        const q = `Where is ${entry.subject} class on ${entry.day}?`;
        navigate(`ask?q=${encodeURIComponent(q)}`);
      });
    }
  });
}

export function examRow(entry, { showDate = true, upcoming = false, note = "" } = {}) {
  const d = entry.date ? new Date(entry.date + "T00:00:00") : null;
  const dateText = d ? d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "";
  const time = entry.sessionRaw || entry.session || "Session not printed";
  const days = entry.date ? daysUntil(entry.date) : null;
  const badge = upcoming && days != null && days >= 0
    ? `<span class="chip ${days === 0 ? "rose" : "brand"}">${days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`}</span>`
    : "";
  return `<div class="exam-row ${upcoming ? "next-exam" : ""}">
    <div class="er-time">${showDate ? `${esc(formatDayShort(entry.date))}<small>${esc(formatMonthDay(entry.date))}</small>` : esc(time)}</div>
    <div class="grow">
      <div class="er-subject">${esc(entry.subject)}</div>
      <div class="er-meta">${entry.code ? `<span class="mono">${esc(entry.code)}</span>` : ""}${entry.semester ? `<span>Sem ${esc(entry.semester)}</span>` : ""}${showDate ? `<span>${esc(time)}</span>` : ""}${note ? `<span>${esc(note)}</span>` : ""}</div>
    </div>
    <div class="er-side row">${badge}</div>
  </div>`;
}

function formatDayShort(iso) {
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { weekday: "short" });
}
function formatMonthDay(iso) {
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
