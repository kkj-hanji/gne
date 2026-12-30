/* Teacher & mentor directory: timetable-backed classes, free bell periods,
   directory profiles, offices, roles and mentoring details. Deterministic data only. */
import {
  BELL_PERIODS, COLLEGE_DAYS, data,
  teacherDirectory, teacherByKey, officialRoleContacts, searchTeachers, teacherDepartments,
  teacherEntriesOn, teacherFreeBellPeriods, teacherLiveStatus, teacherDirectoryData,
  formatRange, roomLocationSummary
} from "../data.js";
import { icon, esc, emptyState, openModal, debounce, initials, safeUrl, sourceLink, telHref, toast } from "../ui.js";

const state = { q: "", filter: "all", dept: "", limit: 60 };

function linkifyEscaped(text) {
  const source = String(text || "");
  let out = "", last = 0;
  const re = /https?:\/\/[^\s<>"']+/g;
  let m;
  while ((m = re.exec(source))) {
    out += esc(source.slice(last, m.index));
    const safe = safeUrl(m[0]);
    out += safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(m[0])}</a>` : esc(m[0]);
    last = m.index + m[0].length;
  }
  out += esc(source.slice(last));
  return out;
}

function teacherPhoto(row, cls = "") {
  const url = row.photoUrl || row.record?.photoUrl;
  const safe = url ? safeUrl(url) : "";
  const fallback = `<span class="avatar-fallback"${safe ? " hidden" : ""}>${esc(initials(row.name))}</span>`;
  if (!safe) return `<span class="avatar ${cls}" aria-hidden="true">${fallback}</span>`;
  return `<span class="avatar ${cls} has-photo"><img src="${esc(safe)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.hidden=false" />${fallback}</span>`;
}

function phoneChip(value, cls = "chip teal", label = "") {
  const text = String(value || "").trim();
  if (!text) return "";
  const href = telHref(text);
  const inner = `${icon("phone", 11)} ${esc(text)}`;
  const title = label ? ` title="${esc(label)}"` : "";
  return href ? `<a class="${cls}" href="${esc(href)}"${title}>${inner}</a>` : `<span class="${cls}"${title}>${inner}</span>`;
}

function telText(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const href = telHref(text);
  return href ? `<a href="${esc(href)}">${icon("phone", 12)} ${esc(text)}</a>` : `<span>${icon("phone", 12)} ${esc(text)}</span>`;
}

function statusChips(row) {
  const chips = [];
  if (row.hasTimetable) chips.push(`<span class="chip teal">${icon("calendar", 11)} Classes</span>`);
  if (row.hasMentoring) chips.push(`<span class="chip amber">${icon("users", 11)} Mentor</span>`);
  if (row.hasDirectory && !row.hasTimetable) chips.push(`<span class="chip outline">${icon("idcard", 11)} Directory</span>`);
  if (row.matchStatus === "ambiguous") chips.push(`<span class="chip rose">${icon("alert", 11)} Ambiguous name</span>`);
  else if (row.matchStatus === "ta") chips.push(`<span class="chip outline">TA</span>`);
  else if (row.matchStatus === "unmatched") chips.push(`<span class="chip amber">No directory match</span>`);
  return chips.join("");
}

function matchNote(row) {
  if (row.matchStatus === "ambiguous") {
    const cands = Array.isArray(row.matchCandidates) ? row.matchCandidates : [];
    return `<div class="tch-warning">${icon("alert", 15)} <div><strong>Name needs disambiguation.</strong> The published label <em>${esc(row.name)}</em> matches ${cands.length || "more than one"} directory ${cands.length === 1 ? "record" : "records"}. Pulse did not merge them.
      ${cands.length ? `<ul class="tch-cand-list">${cands.map((c) => `<li><button type="button" class="link-btn" data-close-and-search="${esc(c.name)}">${esc(c.name)}</button> <span class="muted">· ${esc(c.department || "")}${c.designation ? ` · ${esc(c.designation)}` : ""}</span></li>`).join("")}</ul>` : ""}
      <div class="tiny faint" style="margin-top:4px">Search a candidate name above to open that directory record separately.</div></div></div>`;
  }
  if (row.matchStatus === "ta") {
    return `<div class="source-note">${icon("info", 12)} This timetable label includes (TA) and identifies a teaching assistant. It is kept separate from faculty directory records.</div>`;
  }
  if (row.matchStatus === "unmatched") {
    return `<div class="source-note">${icon("info", 12)} No verified faculty directory match was found for this published ${row.hasTimetable ? "timetable" : "roster"} name. Only the fields published in the timetable/roster are shown; nothing has been guessed.</div>`;
  }
  if (row.hasDirectory && row.record) {
    const via = row.matchStatus === "exact" ? "an exact directory name match"
      : row.matchStatus === "alias" ? "a verified alias"
      : row.matchStatus === "partial" ? "a unique verified name match"
      : "official records";
    return `<div class="source-note">${icon("shield", 12)} Linked to the official GNDEC faculty directory via ${esc(via)}.</div>`;
  }
  if (row.mentorOnly) {
    return `<div class="source-note">${icon("info", 12)} Mentor/roster contact kept separate because the name could not be unambiguously linked to a directory record.</div>`;
  }
  return "";
}

function sameDayEntries(row, day) {
  return teacherEntriesOn(row.entries, day);
}

function entryLine(entry) {
  return `<div class="tch-entry">
    <span class="te-time">${esc(formatRange(entry.start, entry.end))}</span>
    <span class="te-main"><strong>${esc(entry.subject)}</strong>${entry.type ? ` <span class="tiny faint">(${esc(entry.type)})</span>` : ""}</span>
    <span class="te-meta">${esc(entry.group || entry.cohorts || "")}${entry.group ? " · " : ""}${esc(entry.room || "Room not listed")}</span>
  </div>`;
}

function groupWeek(row) {
  if (!row.hasTimetable) {
    return `<div class="tch-empty-card">${icon("calendar", 16)} No classes are listed for this teacher in the published timetable snapshot.</div>`;
  }
  return `<div class="tch-week" role="list" aria-label="Weekly published timetable">
    ${COLLEGE_DAYS.map((day) => {
      const list = sameDayEntries(row, day);
      return `<div class="tch-day" role="listitem">
        <div class="tch-day-head"><span>${esc(day)}</span>${list.length ? `<span class="tiny faint">${list.length} listed</span>` : ""}</div>
        ${list.length ? list.map(entryLine).join("") : `<div class="tch-day-empty">No class listed</div>`}
      </div>`;
    }).join("")}
  </div>`;
}

function dayPanelHtml(row, day) {
  const list = sameDayEntries(row, day);
  const free = new Set(teacherFreeBellPeriods(row.entries, day).map((slot) => `${slot.start}-${slot.end}`));
  const slots = BELL_PERIODS.map((slot) => {
    const matched = list.filter((entry) => entry.start < slot.end && entry.end > slot.start);
    const isFree = free.has(`${slot.start}-${slot.end}`);
    return `<div class="tch-bell ${matched.length ? "busy" : isFree ? "free" : "none"}">
      <div class="tb-time">${esc(formatRange(slot.start, slot.end))}</div>
      <div class="tb-info">${matched.length
        ? matched.map((e) => `<div><strong>${esc(e.subject)}</strong> <span class="muted">· ${esc(e.group || e.cohorts || "")} · ${esc(e.room || "Room not listed")}</span></div>`).join("")
        : `<span class="muted">${isFree ? "No class listed · free bell period" : "No class listed"}</span>`}</div>
    </div>`;
  }).join("");
  const extra = list.filter((entry) => !BELL_PERIODS.some((slot) => entry.start < slot.end && entry.end > slot.start));
  return `
    <div class="tch-day-summary">
      <span class="chip outline">${icon("calendar", 11)} ${esc(day)}</span>
      <span class="chip ${list.length ? "teal" : "outline"}">${list.length} class${list.length === 1 ? "" : "es"} listed</span>
      <span class="chip ${teacherFreeBellPeriods(row.entries, day).length ? "green" : "outline"}">${teacherFreeBellPeriods(row.entries, day).length} free bell period${teacherFreeBellPeriods(row.entries, day).length === 1 ? "" : "s"}</span>
    </div>
    <div class="tch-bells">${slots}</div>
    ${extra.length ? `<div class="tch-extra"><div class="eyebrow">Other listed times outside the official bell periods</div>${extra.map(entryLine).join("")}</div>` : ""}
    <div class="source-note" style="margin-top:6px">${icon("info", 12)} “No class listed” / “free bell period” means no class is listed in the published timetable for that official period. It is not a claim that the teacher is physically available.</div>`;
}

function teacherModal(row) {
  const live = teacherLiveStatus(row.entries, new Date());
  const todayName = live.info.dayName;
  const defaultDay = COLLEGE_DAYS.includes(todayName) ? todayName : "Monday";
  const phones = Array.isArray(row.phones) ? row.phones : [];
  const positions = Array.isArray(row.positions) ? row.positions : [];
  const offices = Array.isArray(row.offices) ? row.offices : [];
  const mentoring = Array.isArray(row.mentoring) ? row.mentoring : [];
  const rooms = Array.isArray(row.rooms) ? row.rooms : [];
  const teachingRooms = Array.isArray(row.teachingRooms) ? row.teachingRooms : [];
  const years = Array.isArray(row.yearLabels) ? row.yearLabels : [];
  const groups = Array.isArray(row.classGroups) ? row.classGroups : [];
  const subjects = Array.isArray(row.subjects) ? row.subjects : [];
  const variants = Array.isArray(row.variants) ? row.variants : [];

  const phoneRows = phones.length
    ? `<div class="row wrap" style="gap:6px">${phones.map((p) => `<span class="tch-contact-item">${phoneChip(p.value, "chip teal")}<span class="tiny faint">${esc(p.label || "")}${p.source ? ` ${sourceLink("source", p.source)}` : ""}</span></span>`).join("")}</div>`
    : `<div class="small muted">No phone number is published in the official directory/roster for this record.</div>`;

  const positionRows = positions.length
    ? positions.map((p) => `<div class="tch-pos">
        <div class="strong small">${esc(p.role)}${p.name ? ` · ${esc(p.name)}` : ""}</div>
        <div class="small muted" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">${p.landline ? telText(p.landline) : ""}${p.phone ? telText(p.phone) : ""}${p.email ? `<a href="mailto:${esc(p.email)}">${icon("mail", 12)} ${esc(p.email)}</a>` : ""}${p.source ? sourceLink("source", p.source) : ""}</div>
        ${p.contactScope ? `<div class="tiny faint" style="margin-top:3px">${esc(p.contactScope)}</div>` : ""}
        ${p.conflict ? `<div class="tch-conflict">${icon("alert", 12)} ${esc(p.conflict)} ${p.conflictSource ? sourceLink("conflicting official page", p.conflictSource) : ""}</div>` : ""}
      </div>`).join("")
    : `<div class="small muted">No administrative role is attached to this record in the cached official role list.</div>`;

  const directoryOffice = row.office
    ? `<div class="tch-office">
        <div class="small strong">${icon("pin", 13)} ${esc(row.office)}</div>
        <div class="small muted" style="margin-top:3px">${row.profileUrl ? sourceLink("official faculty directory", row.profileUrl) : "Official faculty directory"}</div>
      </div>`
    : "";
  const officeContactRows = offices
    .filter((o) => !(row.office && o.office === row.office && !o.phone))
    .map((o) => `<div class="tch-office">
        <div class="small strong">${icon("pin", 13)} ${esc(o.office || "Office not listed")}</div>
        <div class="small muted" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">${o.phone ? telText(o.phone) : ""}${o.phoneLabel ? `<span class="tiny faint">${esc(o.phoneLabel)}</span>` : ""}${o.source ? sourceLink("source", o.source) : ""}</div>
      </div>`).join("");
  const officeRows = directoryOffice || officeContactRows
    ? `${directoryOffice}${officeContactRows}`
    : `<div class="small muted">No individual office address is published in the checked official sources for this record.</div>`;

  const quals = Array.isArray(row.qualifications) ? row.qualifications : [];
  const experience = Array.isArray(row.experience) ? row.experience : [];
  const profileDetailRows = [];
  if (quals.length) profileDetailRows.push({ label: "Qualifications", values: quals, ordered: true });
  if (experience.length) profileDetailRows.push({ label: "Experience", values: experience, ordered: true });
  if (row.researchInterests) profileDetailRows.push({ label: "Research interests", values: [row.researchInterests] });
  if (row.memberships) profileDetailRows.push({ label: "Memberships", values: [row.memberships] });
  if (row.journalPublications) profileDetailRows.push({ label: "Journal publications", values: [row.journalPublications] });
  if (row.conferencePublications) profileDetailRows.push({ label: "Conference publications", values: [row.conferencePublications] });
  const profileHtml = profileDetailRows.length
    ? `<section class="tch-section">
        <h3 class="tch-h">${icon("idcard", 15)} Faculty directory profile</h3>
        <div class="detail-list">
          ${profileDetailRows.map((r) => `<div class="detail-row"><span class="dl">${esc(r.label)}</span><span class="dv">${r.ordered
            ? `<ul class="tch-detail-list">${r.values.map((v) => `<li>${linkifyEscaped(v)}</li>`).join("")}</ul>`
            : linkifyEscaped(r.values[0])}</span></div>`).join("")}
        </div>
        <div class="tiny faint" style="margin-top:6px">These details are published on the official GNDEC faculty directory profile${row.profileUrl ? ` (${sourceLink("source", row.profileUrl)})` : ""}; blank fields are omitted rather than guessed.</div>
      </section>`
    : "";

  const mentorHtml = mentoring.length
    ? mentoring.map((m) => `<div class="tch-mentor-row">
        <div class="row wrap" style="gap:6px">
          <span class="chip amber">${icon("users", 11)} ${esc(m.academicGroup || "Group not listed")}</span>
          ${m.venue ? `<span class="chip outline">${icon("pin", 11)} ${esc(m.venue)}</span>` : ""}
          ${m.phone ? phoneChip(m.phone, "chip teal", "Mentoring phone published in roster") : ""}
          ${m.students ? `<span class="chip outline">${esc(String(m.students))} students</span>` : ""}
        </div>
        <div class="small muted" style="margin-top:4px">Sections: ${esc((m.sections || []).join(", ") || "—")} · Subsections: ${esc((m.subsections || []).join(", ") || "—")}${(m.branches || []).length ? ` · Branch: ${esc((m.branches || []).join(", "))}` : ""}</div>
      </div>`).join("")
    : `<div class="small muted">No mentoring group is published for this record in the official first-year roster summaries.</div>`;

  const roomChips = teachingRooms.length
    ? teachingRooms.map((name) => {
        const loc = roomLocationSummary(name);
        const extra = loc ? (loc.published ? `${loc.floor || ""}${loc.floor && loc.block ? ", " : ""}${loc.block || ""}` : "floor/block not published") : "";
        return `<a class="chip outline" href="#/locations?q=${encodeURIComponent(name)}" data-close-modal title="Open campus locations for ${esc(name)}">${icon("pin", 11)} ${esc(name)}${extra ? ` <span class="faint">· ${esc(extra)}</span>` : ""}</a>`;
      }).join("")
    : `<div class="small muted">No teaching room is listed in the published timetable snapshot.</div>`;

  const roomUsage = rooms.length
    ? `<div class="tch-room-grid">${rooms.map((rm) => `<div class="tch-room-card">
        <div class="strong small">${icon("building", 13)} ${esc(rm.room || "")}</div>
        <div class="tiny muted" style="margin-top:2px">${esc(String(rm.periods || 0))} period${rm.periods === 1 ? "" : "s"} per week${(rm.groups || []).length ? ` · ${esc((rm.groups || []).join(", "))}` : ""}</div>
      </div>`).join("")}</div>`
    : "";

  const body = `
    <div class="row" style="align-items:flex-start;gap:14px">
      ${teacherPhoto(row, "lg")}
      <div class="grow" style="min-width:0">
        <div class="strong" style="font-size:17px;overflow-wrap:anywhere">${esc(row.name)}</div>
        <div class="small muted">${esc(row.designation || (row.hasDirectory ? "Faculty" : "Published timetable/roster name"))}${row.department ? ` · ${esc(row.department)}` : ""}</div>
        <div class="row wrap" style="margin-top:6px;gap:6px">${statusChips(row)}${(row.sourceKinds || []).length ? `<span class="chip outline">${esc((row.sourceKinds || []).join(" + "))}</span>` : ""}</div>
        <div class="row wrap" style="margin-top:6px;gap:6px">
          ${row.email ? `<a class="chip teal" href="mailto:${esc(row.email)}">${icon("mail", 12)} ${esc(row.email)}</a>` : ""}
          ${row.profileUrl ? `<a class="chip outline" href="${esc(safeUrl(row.profileUrl))}" target="_blank" rel="noopener noreferrer">Official directory profile ${icon("external", 11)}</a>` : ""}
          ${row.vidwanUrl ? `<a class="chip outline" href="${esc(safeUrl(row.vidwanUrl))}" target="_blank" rel="noopener noreferrer">Vidwan ${icon("external", 11)}</a>` : ""}
        </div>
      </div>
    </div>
    ${matchNote(row)}
    ${variants.length > 1 ? `<div class="source-note">${icon("list", 12)} Published name variants: ${esc(variants.join("; "))}</div>` : ""}

    <section class="tch-section">
      <h3 class="tch-h">${icon("calendar", 15)} Live timetable status</h3>
      <div class="tch-live ${esc(live.state)}">
        <div class="strong small">${esc(live.label)}</div>
        <div class="small muted" style="margin-top:2px">${esc(live.detail || "No timetable entry for this teacher in the published snapshot.")}</div>
        <div class="tiny faint" style="margin-top:4px">Based only on the published timetable and official holidays. Pulse never claims a teacher is physically available.</div>
      </div>
    </section>

    <section class="tch-section">
      <h3 class="tch-h">${icon("users", 15)} Phones, roles & offices</h3>
      <div class="detail-list">
        <div class="detail-row"><span class="dl">Published phones</span><span class="dv">${phoneRows}</span></div>
        <div class="detail-row"><span class="dl">Subjects</span><span class="dv">${subjects.length ? subjects.map((s) => `<span class="chip outline">${esc(s)}</span>`).join(" ") : `<span class="muted">No subject listed in the timetable snapshot.</span>`}</span></div>
        <div class="detail-row"><span class="dl">Years / groups</span><span class="dv">${years.length ? years.map((y) => `<span class="chip brand">${esc(y)}</span>`).join(" ") : ""}${groups.length ? `<div class="row wrap" style="gap:5px;margin-top:${years.length ? "6px" : "0"}">${groups.map((g) => `<a class="chip outline" href="#/timetable?g=${encodeURIComponent(g)}" data-close-modal>${esc(g)}</a>`).join(" ")}</div>` : ""}${!years.length && !groups.length ? `<span class="muted">No published class group for this record.</span>` : ""}</span></div>
        <div class="detail-row"><span class="dl">Administrative roles</span><span class="dv">${positionRows}</span></div>
        <div class="detail-row"><span class="dl">Office</span><span class="dv">${officeRows}</span></div>
        <div class="detail-row"><span class="dl">Rooms / labs</span><span class="dv"><div class="row wrap" style="gap:5px">${roomChips}</div></span></div>
      </div>
      ${roomUsage}
    </section>

    ${profileHtml}

    <section class="tch-section">
      <h3 class="tch-h">${icon("idcard", 15)} Mentoring</h3>
      ${mentorHtml}
      ${row.mentorOnly ? `<div class="tiny faint" style="margin-top:6px">Mentor-only record: contact and group details are from the official Applied Sciences roster; no directory record was merged.</div>` : ""}
    </section>

    <section class="tch-section">
      <h3 class="tch-h">${icon("grid", 15)} Weekly timetable</h3>
      ${groupWeek(row)}
    </section>

    <section class="tch-section" id="tchDaySection">
      <div class="row between wrap" style="gap:8px;margin-bottom:8px">
        <h3 class="tch-h" style="margin:0">${icon("clock", 15)} Day & free bell periods</h3>
        <label class="small muted" for="tchDaySelect">Day
          <select id="tchDaySelect" class="select" style="width:auto;min-width:120px;margin-left:6px">
            ${COLLEGE_DAYS.map((d) => `<option value="${esc(d)}" ${d === defaultDay ? "selected" : ""}>${esc(d)}</option>`).join("")}
          </select>
        </label>
      </div>
      <div id="tchDayPanel">${dayPanelHtml(row, defaultDay)}</div>
    </section>

    <div class="source-note">${icon("shield", 12)} Timetable rows: official FET timetable exports. Directory details: official GNDEC faculty directory${row.phone ? "; phones only where published in an official directory/roster/office source" : ""}. Mentoring: official first-year section PDFs. No student phone or personal data is shown.</div>`;

  const footer = [
    phones[0]?.value && telHref(phones[0].value) ? `<a class="btn btn-outline" href="${esc(telHref(phones[0].value))}">${icon("phone", 15)} Call</a>` : "",
    row.email ? `<a class="btn btn-primary" href="mailto:${esc(row.email)}">${icon("mail", 15)} Email</a>` : "",
    row.profileUrl ? `<a class="btn btn-outline" href="${esc(safeUrl(row.profileUrl))}" target="_blank" rel="noopener noreferrer">Official profile ${icon("external", 13)}</a>` : "",
    `<button class="btn btn-ghost" type="button" data-modal-close>Close</button>`
  ].join("");

  openModal({
    title: row.name, body, footer, wide: true, className: "xwide",
    onMount(dialog, close) {
      const select = dialog.querySelector("#tchDaySelect");
      const panel = dialog.querySelector("#tchDayPanel");
      select?.addEventListener("change", () => { if (panel) panel.innerHTML = dayPanelHtml(row, select.value); });
      dialog.querySelectorAll("[data-close-modal]").forEach((el) => el.addEventListener("click", () => close()));
      dialog.querySelectorAll("[data-close-and-search]").forEach((el) => el.addEventListener("click", () => {
        close();
        state.q = el.getAttribute("data-close-and-search") || "";
        state.filter = "all";
        state.limit = 60;
        const root = document.getElementById("view");
        if (root) root.dispatchEvent(new CustomEvent("tch:search", { bubbles: false, detail: state.q }));
        location.hash = `#/teachers?q=${encodeURIComponent(state.q)}`;
      }));
    }
  });
}

function rolesCard() {
  const roles = officialRoleContacts();
  if (!roles.length) return "";
  const rows = roles.map((r) => {
    const attached = r.teacherKey && teacherByKey(r.teacherKey);
    return `<div class="tch-role-row">
      <div class="grow" style="min-width:0">
        <div class="strong small">${esc(r.role)}${r.name ? ` · ${esc(r.name)}` : ""}</div>
        <div class="small muted" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">${r.landline ? telText(r.landline) : ""}${r.phone ? telText(r.phone) : ""}${r.email ? `<a href="mailto:${esc(r.email)}">${icon("mail", 12)} ${esc(r.email)}</a>` : ""}${r.source ? sourceLink("source", r.source) : ""}</div>
        ${r.contactScope ? `<div class="tiny faint" style="margin-top:3px">${esc(r.contactScope)}</div>` : ""}
        ${r.conflict ? `<div class="tch-conflict">${icon("alert", 12)} ${esc(r.conflict)} ${r.conflictSource ? sourceLink("conflicting official page", r.conflictSource) : ""}</div>` : ""}
      </div>
      <div class="tch-role-side">${attached ? `<button type="button" class="chip brand link-btn" data-open-teacher="${esc(r.teacherKey)}">${icon("user", 11)} ${esc(attached.name)}</button>` : `<span class="chip outline">${icon("alert", 11)} Separate role contact</span>`}</div>
    </div>`;
  }).join("");
  return `<section class="card" id="tchRoles">
    <div class="card-title"><h2>${icon("shield", 18)} Official roles & administrative positions</h2><span class="chip outline">${roles.length} roles · ${roles.filter((r) => r.teacherKey).length} linked</span></div>
    <p class="small muted" style="margin-bottom:8px">Roles are shown exactly as published on official GNDEC contact pages. A role is linked to a teacher record only through a verified profile ID or a unique name match; conflicting official holders and unresolved roles stay visible and are never merged silently.</p>
    <div class="tch-roles">${rows}</div>
  </section>`;
}

function readQuery(ctx) {
  if (ctx.query.q != null) state.q = ctx.query.q;
  if (ctx.query.filter && ["all", "timetable", "mentoring", "directory"].includes(ctx.query.filter)) state.filter = ctx.query.filter;
  if (ctx.query.dept != null) state.dept = ctx.query.dept;
}

export async function render(root, ctx) {
  readQuery(ctx);
  const rows = teacherDirectory();
  const meta = teacherDirectoryData();
  const depts = teacherDepartments();
  const counts = {
    all: rows.length,
    timetable: rows.filter((r) => r.hasTimetable).length,
    mentoring: rows.filter((r) => r.hasMentoring).length,
    directory: rows.filter((r) => r.hasDirectory && !r.hasTimetable).length
  };
  const roles = meta.roles || officialRoleContacts();

  const draw = () => {
    const list = searchTeachers(state.q, { filter: state.filter, department: state.dept });
    const shown = list.slice(0, state.limit);
    const filterDefs = [
      ["all", "All records", counts.all],
      ["timetable", "With classes", counts.timetable],
      ["mentoring", "Mentoring", counts.mentoring],
      ["directory", "Directory only", counts.directory]
    ];
    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Teachers & mentors</div>
          <h1>Published classes, rooms, free periods & contacts</h1>
          <p class="sub">${rows.length} teacher/mentor records built from ${counts.timetable} timetable identities, ${rows.filter((r) => r.hasDirectory).length} directory profiles and ${rows.filter((r) => r.hasMentoring).length} mentoring records. Names that match multiple directory profiles stay separate; no contact or schedule is guessed.</p>
        </div>
        <div class="head-actions"><span class="chip outline">${icon("users", 13)} ${rows.length} records</span><span class="chip outline">${icon("shield", 13)} ${roles.filter((r) => r.teacherKey).length}/${roles.length} roles linked</span></div>
      </div>

      <section class="card">
        <div class="toolbar">
          <div class="search-field grow">
            <span class="search-ico">${icon("search", 16)}</span>
            <input class="input" id="tchSearch" type="search" placeholder="Search teacher, subject, group, room, phone or mentoring group…" value="${esc(state.q)}" aria-label="Search teachers and mentors" />
          </div>
          <select id="tchDept" class="select" aria-label="Filter by department" style="min-width:220px">
            <option value="">All departments (${depts.length})</option>
            ${depts.map((d) => `<option value="${esc(d)}" ${state.dept === d ? "selected" : ""}>${esc(d)} (${rows.filter((r) => r.department === d).length})</option>`).join("")}
          </select>
        </div>
        <div class="toolbar" style="margin-top:10px">
          <div class="seg" role="tablist" aria-label="Filter teacher records">
            ${filterDefs.map(([id, label, n]) => `<button type="button" role="tab" aria-selected="${state.filter === id}" class="${state.filter === id ? "active" : ""}" data-tch-filter="${id}">${esc(label)} <span class="count">${n}</span></button>`).join("")}
          </div>
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${list.length} of ${rows.length} records · “No class listed” means the published timetable has no class for that period, not a physical-availability claim.</div>
      </section>

      ${shown.length ? `<div class="grid cols-3">
        ${shown.map((row) => `<div class="fac-card tch-card">
          <button type="button" class="fac-open" data-teacher-key="${esc(row.key)}">
            ${teacherPhoto(row)}
            <span class="grow">
              <span class="fc-name" style="display:block">${esc(row.name)}</span>
              <span class="fc-role" style="display:block">${esc(row.designation || (row.hasDirectory ? "Faculty" : "Timetable / roster name"))}${row.department ? ` · ${esc(row.department)}` : ""}</span>
              <span class="fc-dept" style="display:block">${row.hasTimetable ? `${row.entries.length} timetable entries · ${esc((row.subjects || []).slice(0, 3).join(", "))}` : (row.hasMentoring ? "Mentoring details published" : "Faculty directory record")}</span>
              <span class="row wrap" style="gap:4px;margin-top:6px">${statusChips(row)}</span>
            </span>
          </button>
          <div class="fac-contact-row">
            ${(row.phones || []).slice(0, 2).map((p) => phoneChip(p.value, "chip teal", p.label || "")).join("")}
            ${row.mentorGroups?.length ? `<span class="chip amber">${icon("users", 11)} ${esc(row.mentorGroups.slice(0, 3).join(", "))}${row.mentorGroups.length > 3 ? "…" : ""}</span>` : ""}
            ${row.yearLabels?.length ? `<span class="chip outline">${esc(row.yearLabels[0])}</span>` : ""}
          </div>
        </div>`).join("")}
      </div>
      ${list.length > shown.length ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="tchMore">Show 60 more (${list.length - shown.length} remaining) ${icon("chevronDown", 15)}</button></div>` : ""}`
      : `<section class="card">${emptyState("No teacher records match", state.q ? `Nothing matched “${state.q}” with the current filters. Try a shorter name, subject, group or room code.` : "Try clearing the department or status filter.", "users")}</section>`}

      ${state.q || state.dept || state.filter !== "all" ? "" : rolesCard()}
      <div class="source-note">${icon("shield", 12)} Published professional details only: official timetable labels, official faculty directory, official administrative roles and official first-year roster mentoring summaries. Records without a published phone omit it; ambiguous names are never merged.</div>
    </div>`;

    const search = root.querySelector("#tchSearch");
    const run = debounce(() => {
      state.q = search.value;
      state.limit = 60;
      draw();
      const el = root.querySelector("#tchSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 190);
    search?.addEventListener("input", run);
    root.querySelector("#tchDept")?.addEventListener("change", (e) => { state.dept = e.target.value; state.limit = 60; draw(); });
    root.querySelectorAll("[data-tch-filter]").forEach((btn) => btn.addEventListener("click", () => { state.filter = btn.dataset.tchFilter; state.limit = 60; draw(); }));
    root.querySelector("#tchMore")?.addEventListener("click", () => { state.limit += 60; draw(); });
    root.querySelectorAll("[data-teacher-key]").forEach((btn) => btn.addEventListener("click", () => {
      const row = teacherByKey(btn.dataset.teacherKey);
      if (row) teacherModal(row);
    }));
    root.querySelectorAll("[data-open-teacher]").forEach((btn) => btn.addEventListener("click", () => {
      const row = teacherByKey(btn.dataset.openTeacher);
      if (row) teacherModal(row);
    }));
  };
  draw();
  const openKey = ctx.query.open ? String(ctx.query.open) : "";
  if (openKey) {
    const row = (openKey.startsWith("fac:") || openKey.startsWith("tt:") || openKey.startsWith("mentor:")) ? teacherByKey(openKey) : null;
    if (row) teacherModal(row);
  }
}
