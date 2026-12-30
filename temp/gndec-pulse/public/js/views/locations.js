/* Verified campus locations, offices, facilities and rooms.
   Every card is source-cited and explicitly states when a room/floor/block is not published. */
import { locationDataset, searchLocations } from "../data.js";
import { icon, esc, emptyState, debounce, safeUrl, sourceLink, telHref } from "../ui.js";

const state = { q: "", category: "all", limitRooms: 12, focusId: "" };

const STATUS = {
  published: { cls: "green", icon: "check", label: "Location published" },
  partial: { cls: "amber", icon: "info", label: "Partly published" },
  "not-published": { cls: "rose", icon: "alert", label: "Exact location not published" }
};

const CATEGORY_ICON = {
  admission: "idcard", library: "book", hostel: "home", academic: "cap", sports: "star",
  facility: "building", administration: "shield", department: "building", room: "pin", block: "building"
};

function statusChip(status) {
  const meta = STATUS[status] || STATUS.partial;
  return `<span class="chip ${meta.cls}">${icon(meta.icon, 11)} ${esc(meta.label)}</span>`;
}

function contactChip(c, srcById) {
  const value = String(c.value || "").trim();
  if (!value) return "";
  const sourceLabel = c.source && srcById.get(c.source) ? srcById.get(c.source).label : "";
  const title = [c.label, sourceLabel ? `Source: ${sourceLabel}` : ""].filter(Boolean).join(" · ");
  if (c.type === "phone") {
    const href = telHref(value);
    return href
      ? `<a class="chip teal" href="${esc(href)}" title="${esc(title)}">${icon("phone", 11)} ${esc(value)}</a>`
      : `<span class="chip teal" title="${esc(title)}">${icon("phone", 11)} ${esc(value)}</span>`;
  }
  if (c.type === "email") {
    return `<a class="chip teal" href="mailto:${esc(value)}" title="${esc(title)}">${icon("mail", 11)} ${esc(value)}</a>`;
  }
  const href = safeUrl(value);
  return href
    ? `<a class="chip outline" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${icon("link", 11)} ${esc(value.replace(/^https?:\/\//, "").replace(/\/$/, ""))} ${icon("external", 10)}</a>`
    : `<span class="chip outline">${esc(value)}</span>`;
}

function contactsRow(contacts, srcById) {
  if (!Array.isArray(contacts) || !contacts.length) return "";
  const seen = new Set();
  const chips = contacts.map((c) => {
    const key = `${c.type}:${c.value}`;
    if (seen.has(key)) return "";
    seen.add(key);
    return contactChip(c, srcById);
  }).filter(Boolean);
  if (!chips.length) return "";
  return `<div class="row wrap loc-contacts" style="gap:6px;margin-top:8px">${chips.join("")}</div>`;
}

function evidenceBlock(evidence) {
  const list = Array.isArray(evidence) ? evidence.filter((e) => e && (e.quote || e.url)) : [];
  if (!list.length) return "";
  return `<details class="loc-evidence">
    <summary>${icon("shield", 12)} Official evidence (${list.length})</summary>
    <ul>${list.map((e) => `<li>
      ${e.quote ? `<div class="small">“${esc(e.quote)}”</div>` : ""}
      <div class="tiny faint">${esc(e.label || e.source || "Official source")} ${e.url ? sourceLink("open source", e.url) : ""}</div>
    </li>`).join("")}</ul>
  </details>`;
}

function factsList(facts) {
  const list = Array.isArray(facts) ? facts.filter((f) => f && f.value) : [];
  if (!list.length) return "";
  return `<div class="detail-list loc-facts">${list.map((f) => `<div class="detail-row"><span class="dl">${esc(f.label || "")}</span><span class="dv">${esc(f.value)}</span></div>`).join("")}</div>`;
}

function hoursBlock(hours, srcById) {
  const list = Array.isArray(hours) ? hours : [];
  if (!list.length) return "";
  return `<div class="loc-hours">${list.map((h) => {
    const src = h.source && srcById.get(h.source);
    return `<div class="small"><span class="strong">${esc(h.label || "Hours")}:</span> ${esc(h.value || "")}${src ? ` ${sourceLink(src.label, src.url)}` : ""}</div>`;
  }).join("")}</div>`;
}

function placeCard(place, srcById) {
  const levels = Array.isArray(place.levels) ? place.levels : [];
  const levelsHtml = levels.length ? `<div class="loc-levels" style="margin-top:8px">${levels.map((level) => `<div class="loc-level" style="margin-top:6px">
    <div class="eyebrow">${esc(level.name)}</div>
    <div class="row wrap" style="gap:5px;margin-top:4px">${(level.areas || []).map((area) => `<span class="chip outline" title="${esc(area.note || "")}">${esc(area.name)}</span>`).join("")}</div>
  </div>`).join("")}</div>` : "";
  const stairsHtml = place.stairs?.value ? `<div class="loc-note">${icon("info", 12)} ${esc(place.stairs.value)}</div>` : "";
  const locationText = place.locationPublished && place.location
    ? `<div class="loc-where published">${icon("pin", 14)} <span>${esc(place.location)}</span></div>`
    : `<div class="loc-where unpublished">${icon("alert", 14)} <span>Exact room, floor, block or coordinates not published in the checked official sources.</span></div>`;
  return `<article class="loc-card" id="loc-${esc(place.id)}" data-loc-id="${esc(place.id)}">
    <div class="loc-card-head">
      <span class="loc-ico">${icon(CATEGORY_ICON[place.category] || "pin", 18)}</span>
      <div class="grow" style="min-width:0">
        <h3>${esc(place.name)}</h3>
        <div class="row wrap" style="gap:5px;margin-top:5px">${statusChip(place.status)}<span class="chip outline">${esc(place.category || "place")}</span></div>
      </div>
    </div>
    <p class="loc-summary">${esc(place.summary || "")}</p>
    ${locationText}
    ${levelsHtml}
    ${stairsHtml}
    ${factsList(place.facts)}
    ${contactsRow(place.contacts, srcById)}
    ${hoursBlock(place.hours, srcById)}
    ${place.note ? `<div class="loc-note">${icon("info", 12)} ${esc(place.note)}</div>` : ""}
    ${evidenceBlock(place.evidence)}
  </article>`;
}

function deptCard(dept, srcById) {
  return `<article class="loc-card" id="loc-${esc(dept.id)}" data-loc-id="${esc(dept.id)}">
    <div class="loc-card-head">
      <span class="loc-ico">${icon("building", 18)}</span>
      <div class="grow" style="min-width:0">
        <h3>${esc(dept.name)} Department</h3>
        <div class="row wrap" style="gap:5px;margin-top:5px">${statusChip(dept.status)}${dept.short ? `<span class="chip outline">${esc(dept.short)}</span>` : ""}</div>
      </div>
    </div>
    <div class="loc-where ${dept.floor || dept.block || dept.status === "published" ? "published" : "unpublished"}">${icon("pin", 14)} <span>${esc(dept.address || "Address not published")}</span></div>
    ${dept.note ? `<div class="loc-note">${icon("info", 12)} ${esc(dept.note)}</div>` : ""}
    ${dept.facilitiesNote ? `<div class="small muted" style="margin-top:6px">${esc(dept.facilitiesNote)}</div>` : ""}
    ${contactsRow(dept.contacts, srcById)}
    ${dept.website ? `<div class="row wrap" style="gap:6px;margin-top:8px">${sourceLink("Department website", dept.website)}</div>` : ""}
    ${evidenceBlock(dept.evidence)}
  </article>`;
}

function roomCard(room, srcById, deptNames) {
  const deptName = deptNames.get(room.departmentId) || "";
  return `<article class="loc-card loc-room" id="loc-${esc(room.id)}" data-loc-id="${esc(room.id)}">
    <div class="loc-card-head">
      <span class="loc-ico small">${icon(room.kind === "lab" ? "grid" : "pin", 15)}</span>
      <div class="grow" style="min-width:0">
        <h3>${esc(room.name || room.room)}</h3>
        <div class="row wrap" style="gap:5px;margin-top:4px">${statusChip(room.status)}${deptName ? `<span class="chip outline">${esc(deptName)}</span>` : ""}${room.kind ? `<span class="chip outline">${esc(room.kind)}</span>` : ""}</div>
      </div>
    </div>
    <div class="loc-where ${room.status === "published" ? "published" : "unpublished"}">${icon("pin", 13)} <span>${esc(room.location || "Floor/block not published")}</span></div>
    ${room.details ? `<div class="small muted" style="margin-top:5px">${esc(room.details)}</div>` : ""}
    ${room.note ? `<div class="loc-note">${icon("info", 12)} ${esc(room.note)}</div>` : ""}
    ${evidenceBlock(room.evidence)}
  </article>`;
}

function readQuery(ctx) {
  const q = ctx.query.q;
  if (q != null) { state.q = q; state.focusId = ""; }
  if (ctx.query.category && ["all", "places", "departments", "rooms"].includes(ctx.query.category)) state.category = ctx.query.category;
  const loc = locationDataset();
  if (ctx.query.place) {
    const p = loc.places.find((x) => x.id === ctx.query.place);
    if (p) { state.q = p.name; state.focusId = p.id; state.category = "all"; }
  } else if (ctx.query.dept) {
    const d = loc.departments.find((x) => x.id === ctx.query.dept);
    if (d) { state.q = d.name; state.focusId = d.id; state.category = "all"; }
  } else if (ctx.query.room) {
    const r = loc.rooms.find((x) => x.id === ctx.query.room);
    if (r) { state.q = r.room || r.name; state.focusId = r.id; state.category = "all"; }
  }
}

export async function render(root, ctx) {
  readQuery(ctx);
  const loc = locationDataset();
  const srcById = new Map(loc.sources.map((s) => [s.id, s]));
  const deptNames = new Map(loc.departments.map((d) => [d.id, d.short || d.name]));
  const counts = { places: loc.places.length, departments: loc.departments.length, rooms: loc.rooms.length };

  const draw = () => {
    const q = state.q.trim();
    const hits = q ? searchLocations(q, { limit: 500 }) : null;
    const hitIds = hits ? {
      place: new Set(hits.filter((h) => h.kind === "place").map((h) => h.id)),
      department: new Set(hits.filter((h) => h.kind === "department").map((h) => h.id)),
      room: new Set(hits.filter((h) => h.kind === "room").map((h) => h.id))
    } : null;

    const showPlaces = state.category === "all" || state.category === "places";
    const showDepts = state.category === "all" || state.category === "departments";
    const showRooms = state.category === "all" || state.category === "rooms";

    const places = loc.places.filter((p) => !hitIds || hitIds.place.has(p.id));
    const depts = loc.departments.filter((d) => !hitIds || hitIds.department.has(d.id));
    const allRooms = loc.rooms.filter((r) => !hitIds || hitIds.room.has(r.id));
    const roomLimit = q ? allRooms.length : state.limitRooms;
    const rooms = allRooms.slice(0, roomLimit);
    const totalHits = (hitIds ? places.length + depts.length + allRooms.length : -1);

    const college = loc.college || {};
    const filterDefs = [
      ["all", "Everything", counts.places + counts.departments + counts.rooms],
      ["places", "Places & facilities", counts.places],
      ["departments", "Departments", counts.departments],
      ["rooms", "Rooms & labs", counts.rooms]
    ];

    const collegeCard = college.name ? `<section class="card loc-college">
      <div class="card-title"><h2>${icon("building", 18)} ${esc(college.name)}</h2><span class="chip outline">${icon("shield", 12)} Official campus facts</span></div>
      <div class="split-even">
        <div>
          <div class="loc-where published">${icon("pin", 15)} <span>${esc(college.address || "")}</span></div>
          <div class="row wrap" style="gap:6px;margin-top:8px">${(college.phones || []).map((p) => contactChip({ type: "phone", value: p.value, label: p.label, source: p.source }, srcById)).join("")}${college.email ? contactChip({ type: "email", value: college.email, label: "Principal email", source: "contact" }, srcById) : ""}</div>
          <div class="loc-howto">
            <div class="eyebrow">How to reach</div>
            <p class="small" style="margin:4px 0 6px">${esc(college.howToReach?.summary || "")}</p>
            <div class="row wrap" style="gap:5px">${(college.howToReach?.distances || []).map((d) => `<span class="chip outline">${esc(d.from)}: ${esc(d.distance)}</span>`).join("")}</div>
            ${college.howToReach?.train ? `<div class="small muted" style="margin-top:6px">${esc(college.howToReach.train)}</div>` : ""}
          </div>
        </div>
        <div>
          <div class="eyebrow">Official map links & markers</div>
          <div class="row wrap" style="gap:6px;margin:6px 0 8px">${(college.mapLinks || []).map((m) => `<a class="btn btn-outline btn-sm" href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">${icon("pin", 13)} ${esc(m.label)} ${icon("external", 11)}</a>`).join("")}</div>
          <div class="small muted">${esc(college.note || "")}</div>
          <div class="loc-coords">${(college.coordinates || []).map((c) => `<div class="small"><span class="strong">${esc(c.label)}:</span> <code>${esc(String(c.lat))}, ${esc(String(c.lng))}</code></div>`).join("")}</div>
          <details class="loc-evidence" style="margin-top:8px">
            <summary>${icon("phone", 12)} Branch & department phone directory (${(college.branchContacts || []).length})</summary>
            <div class="loc-branch-list">${(college.branchContacts || []).map((b) => `<div class="small"><span class="strong">${esc(b.label)}</span> · ${esc(b.phone)}</div>`).join("")}</div>
          </details>
          ${evidenceBlock(college.evidence)}
        </div>
      </div>
    </section>` : "";

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Campus locations</div>
          <h1>Where things are, only where GNDEC publishes it</h1>
          <p class="sub">${counts.places} verified places/facilities, ${counts.departments} department office addresses and ${counts.rooms} room/lab entries from official GNDEC pages and official department PDFs. When an exact room, floor or block is not published, Pulse says so instead of guessing.</p>
        </div>
        <div class="head-actions"><span class="chip outline">${icon("shield", 13)} ${loc.sources.length} official sources</span><span class="chip outline">${icon("alert", 13)} ${loc.notPublished.length} explicit limits</span></div>
      </div>

      <section class="card">
        <div class="toolbar">
          <div class="search-field grow">
            <span class="search-ico">${icon("search", 16)}</span>
            <input class="input" id="locSearch" type="search" placeholder="Search admission cell, library, hostel, lab, G-12, department…" value="${esc(state.q)}" aria-label="Search verified campus locations" />
          </div>
        </div>
        <div class="toolbar" style="margin-top:10px">
          <div class="seg" role="tablist" aria-label="Filter location types">
            ${filterDefs.map(([id, label, n]) => `<button type="button" role="tab" aria-selected="${state.category === id}" class="${state.category === id ? "active" : ""}" data-loc-cat="${id}">${esc(label)} <span class="count">${n}</span></button>`).join("")}
          </div>
          ${q ? `<button type="button" class="btn btn-ghost btn-sm" id="locClear">${icon("x", 13)} Clear search</button>` : ""}
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${q ? `${totalHits} matching entr${totalHits === 1 ? "y" : "ies"} for “${esc(q)}”.` : `Showing ${rooms.length} of ${allRooms.length} rooms & labs; places and departments are all listed.`} Locations are text facts from official sources, not an interactive map; map buttons open official links.</div>
      </section>

      ${collegeCard}

      ${q && totalHits === 0 ? `<section class="card">${emptyState("No verified location matches that search", "Try a place name, department, room code (for example G-12 or F-107), or a facility such as library or hostel. If a location is not published, Pulse will say so rather than guess.", "pin")}</section>` : ""}

      ${showPlaces && places.length ? `<section class="loc-section" id="locPlaces">
        <div class="row between wrap" style="gap:8px"><h2 class="loc-h2">${icon("pin", 18)} Places, facilities & services <span class="count-pill">${places.length}</span></h2><span class="small muted">Exact location shown only when officially published</span></div>
        <div class="grid cols-2">${places.map((p) => placeCard(p, srcById)).join("")}</div>
      </section>` : ""}

      ${showDepts && depts.length ? `<section class="loc-section" id="locDepartments">
        <div class="row between wrap" style="gap:8px"><h2 class="loc-h2">${icon("building", 18)} Department offices & addresses <span class="count-pill">${depts.length}</span></h2><span class="small muted">From official department pages and contact pages</span></div>
        <div class="grid cols-2">${depts.map((d) => deptCard(d, srcById)).join("")}</div>
      </section>` : ""}

      ${showRooms && rooms.length ? `<section class="loc-section" id="locRooms">
        <div class="row between wrap" style="gap:8px"><h2 class="loc-h2">${icon("grid", 18)} Rooms & labs <span class="count-pill">${allRooms.length}</span></h2><span class="small muted">Floor/block only from official department infrastructure PDFs</span></div>
        <div class="grid cols-3">${rooms.map((r) => roomCard(r, srcById, deptNames)).join("")}</div>
        ${allRooms.length > roomLimit ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="locMoreRooms">Show all ${allRooms.length} rooms & labs (${allRooms.length - roomLimit} more) ${icon("chevronDown", 15)}</button></div>` : ""}
      </section>` : ""}

      ${state.category === "all" && !q ? `<section class="card" id="locLimits">
        <div class="card-title"><h2>${icon("alert", 18)} What official sources do not publish</h2><span class="chip rose">${loc.notPublished.length} explicit limits</span></div>
        <div class="loc-limits">${loc.notPublished.map((n) => `<div class="loc-limit"><div class="strong small">${esc(n.topic)}</div><div class="small muted" style="margin-top:2px">${esc(n.summary)}</div></div>`).join("")}</div>
        <p class="small muted" style="margin-top:10px">Pulse does not estimate locations from satellite images, does not copy directions from unofficial apps, and does not turn nearby landmarks into a room assignment.</p>
      </section>` : ""}

      <details class="card loc-sources">
        <summary>${icon("shield", 16)} Official sources used (${loc.sources.length})</summary>
        <ul>${loc.sources.map((s) => `<li class="small"><span class="strong">${esc(s.label)}</span> ${sourceLink("open source", s.url)}</li>`).join("")}</ul>
        <div class="source-note">${icon("info", 12)} ${esc(loc.note || "")}</div>
      </details>
    </div>`;

    const search = root.querySelector("#locSearch");
    const run = debounce(() => {
      state.q = search.value;
      // A new text query searches every category; category tabs still narrow results afterwards.
      if (state.q.trim()) state.category = "all";
      state.limitRooms = 12;
      state.focusId = "";
      draw();
      const el = root.querySelector("#locSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 180);
    search?.addEventListener("input", run);
    root.querySelectorAll("[data-loc-cat]").forEach((btn) => btn.addEventListener("click", () => { state.category = btn.dataset.locCat; state.limitRooms = 12; draw(); }));
    root.querySelector("#locClear")?.addEventListener("click", () => { state.q = ""; state.category = "all"; state.focusId = ""; state.limitRooms = 12; draw(); });
    root.querySelector("#locMoreRooms")?.addEventListener("click", () => { state.limitRooms = loc.rooms.length; draw(); });
  };
  draw();
  if (state.focusId) {
    const target = root.querySelector(`[data-loc-id="${CSS.escape ? CSS.escape(state.focusId) : state.focusId}"]`);
    if (target) target.classList.add("focused");
  }
  if (state.focusId) {
    setTimeout(() => {
      const target = root.querySelector(`[data-loc-id="${CSS.escape ? CSS.escape(state.focusId) : state.focusId}"]`);
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 140);
  }
}
