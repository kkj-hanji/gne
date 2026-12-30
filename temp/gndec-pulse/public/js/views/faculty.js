import { data } from "../data.js";
import { icon, esc, emptyState, openModal, debounce, initials, safeUrl, sourceLink, telHref } from "../ui.js";

const state = { q: "", dept: "", limit: 60 };

function facPhoto(f, cls = "") {
  const url = f.photoUrl ? safeUrl(f.photoUrl) : "";
  const fallback = `<span class="avatar-fallback"${url ? " hidden" : ""}>${esc(initials(f.name))}</span>`;
  if (!url) return `<span class="avatar ${cls}" aria-hidden="true">${fallback}</span>`;
  return `<span class="avatar ${cls} has-photo"><img src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.hidden=false" />${fallback}</span>`;
}

function phoneChip(value, cls = "chip teal") {
  const text = String(value || "").trim();
  if (!text) return "";
  const href = telHref(text);
  const inner = `${icon("phone", 11)} ${esc(text)}`;
  return href ? `<a class="${cls}" href="${esc(href)}">${inner}</a>` : `<span class="${cls}">${inner}</span>`;
}

function telText(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const href = telHref(text);
  return href ? `<a href="${esc(href)}">${icon("phone", 12)} ${esc(text)}</a>` : `<span>${icon("phone", 12)} ${esc(text)}</span>`;
}

function facModal(f) {
  const rows = [
    ["Designation", f.designation], ["Department", f.department], ["Email", f.email],
    ["Phone", f.phone ? `${f.phone}${f.phoneLabel ? ` (${f.phoneLabel})` : ""}` : ""],
    ["Office", f.office], ["Experience", f.experience], ["Qualifications", f.qualifications],
    ["Research interests", f.researchInterests], ["Memberships", f.memberships],
    ["Journal publications", f.journalPublications && f.journalPublications !== "0" ? f.journalPublications : ""],
    ["Conference publications", f.conferencePublications && f.conferencePublications !== "0" ? f.conferencePublications : ""]
  ].filter(([, v]) => v && String(v).trim() && String(v).trim() !== "0");
  const body = `
    <div class="row" style="align-items:flex-start;gap:14px">
      ${facPhoto(f, "lg")}
      <div class="grow"><div class="strong" style="font-size:16px">${esc(f.name)}</div><div class="small muted">${esc(f.designation || "Faculty")} · ${esc(f.department || "")}</div>
      <div class="row wrap" style="margin-top:6px">${f.email ? `<a class="chip teal" href="mailto:${esc(f.email)}">${icon("mail", 12)} ${esc(f.email)}</a>` : ""}${phoneChip(f.phone)}${f.profileUrl ? `<a class="chip outline" href="${esc(safeUrl(f.profileUrl))}" target="_blank" rel="noopener noreferrer">Directory profile ${icon("external", 11)}</a>` : ""}${f.vidwanUrl ? `<a class="chip outline" href="${esc(safeUrl(f.vidwanUrl))}" target="_blank" rel="noopener noreferrer">Vidwan ${icon("external", 11)}</a>` : ""}</div></div>
    </div>
    <div class="detail-list">${rows.map(([l, v]) => `<div class="detail-row"><span class="dl">${esc(l)}</span><span class="dv">${esc(v)}</span></div>`).join("")}</div>
    <div class="source-note">${icon("shield", 12)} From the official GNDEC faculty directory${f.phoneSource ? ` · phone source: ${esc(f.phoneSource)}` : ""}. ${f.phone ? "This phone number is published in an official GNDEC source; use it only for legitimate academic contact." : "No phone number is published in the official directory/roster for this record."}</div>`;
  openModal({
    title: f.name, body, wide: true,
    footer: `${f.phone && telHref(f.phone) ? `<a class="btn btn-outline" href="${esc(telHref(f.phone))}">${icon("phone", 15)} Call</a>` : ""}${f.email ? `<a class="btn btn-primary" href="mailto:${esc(f.email)}">${icon("mail", 15)} Email</a>` : ""}${f.profileUrl ? `<a class="btn btn-outline" href="${esc(safeUrl(f.profileUrl))}" target="_blank" rel="noopener noreferrer">Official profile ${icon("external", 13)}</a>` : ""}<button class="btn btn-ghost" type="button" data-modal-close>Close</button>`
  });
}

function rolesCard() {
  const roles = data.campus?.contacts?.roles || [];
  const people = data.campus?.contacts?.people || [];
  const byId = new Map((data.faculty?.records || []).map((f) => [String(f.id), f]));
  const roleRows = roles.map((r) => `<div class="tl-item" style="grid-template-columns:minmax(0,1fr);padding:9px 2px;border-bottom:1px dashed var(--line)">
      <div><div class="strong small">${esc(r.role)}${r.name ? ` · ${esc(r.name)}` : ""}</div>
      <div class="small muted" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">${r.landline ? telText(r.landline) : ""}${r.phone ? telText(r.phone) : ""}${r.email ? `<a href="mailto:${esc(r.email)}">${icon("mail", 12)} ${esc(r.email)}</a>` : ""}${r.source ? sourceLink("source", r.source) : ""}</div></div>
    </div>`).join("");
  const peopleRows = people.map((p) => {
    const f = byId.get(String(p.profileId));
    if (!f) return "";
    return `<div class="small" style="padding:8px 2px;border-bottom:1px dashed var(--line)"><span class="strong">${esc(f.name)}</span> <span class="muted">· ${esc(f.designation || f.department)}</span><div class="muted" style="margin-top:2px;display:flex;gap:10px;flex-wrap:wrap">${p.office ? `<span>${icon("pin", 12)} ${esc(p.office)}</span>` : ""}${p.phone ? telText(p.phone) : ""}${p.phoneLabel ? `<span class="tiny faint">${esc(p.phoneLabel)}</span>` : ""}${p.source ? sourceLink("department page", p.source) : ""}</div></div>`;
  }).join("");
  if (!roles.length && !peopleRows) return "";
  return `<section class="card">
    <div class="card-title"><h2>${icon("phone", 18)} Offices & administrative contacts</h2><span class="chip outline">${roles.length} roles · ${people.filter((p) => byId.get(String(p.profileId))).length} offices</span></div>
    <p class="small muted" style="margin-bottom:8px">All office, role and department contacts cached from official GNDEC pages and the official first-year roster. Numbers are shown only where an official source publishes them.</p>
    <div class="split-even" style="gap:20px">
      <div><div class="eyebrow" style="margin-bottom:6px">Role contacts (${roles.length})</div>${roleRows || `<div class="small muted">No role contacts cached.</div>`}</div>
      <div><div class="eyebrow" style="margin-bottom:6px">Department offices (${people.filter((p) => byId.get(String(p.profileId))).length})</div>${peopleRows || `<div class="small muted">No department office contacts cached.</div>`}</div>
    </div>
  </section>`;
}

export async function render(root, ctx) {
  state.q = ctx.query.q || state.q || "";
  state.dept = ctx.query.dept || "";
  const records = data.faculty?.records || [];
  const depts = [...new Set(records.map((r) => r.department).filter(Boolean))].sort();

  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const toks = q.split(/\s+/).filter(Boolean);
    const list = records.filter((f) => {
      if (state.dept && f.department !== state.dept) return false;
      if (!toks.length) return true;
      const hay = `${f.name} ${f.department} ${f.designation} ${f.email || ""} ${f.qualifications || ""} ${f.researchInterests || ""}`.toLowerCase();
      return toks.every((t) => hay.includes(t));
    });
    const shown = list.slice(0, state.limit);

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Faculty</div>
          <h1>Who teaches what, and how to reach them</h1>
          <p class="sub">${records.length} faculty records from the official GNDEC directory across ${depts.length} departments, with published photos, email, phone and office contacts where available. Office/role lines are listed separately.</p>
        </div>
        <div class="head-actions"><span class="chip outline">${icon("users", 13)} ${records.length} faculty</span><a class="btn btn-outline btn-sm" href="#/teachers">${icon("calendar", 14)} Teachers & mentors</a><a class="btn btn-outline btn-sm" href="#/locations">${icon("pin", 14)} Locations</a></div>
      </div>

      <section class="card">
        <div class="toolbar">
          <div class="search-field grow">
            <span class="search-ico">${icon("search", 16)}</span>
            <input class="input" id="facSearch" type="search" placeholder="Search faculty by name, designation, qualification or research area…" value="${esc(state.q)}" aria-label="Search faculty" />
          </div>
          <select id="facDept" class="select" aria-label="Filter by department" style="min-width:230px">
            <option value="">All departments (${depts.length})</option>
            ${depts.map((d) => `<option value="${esc(d)}" ${state.dept === d ? "selected" : ""}>${esc(d)} (${records.filter((r) => r.department === d).length})</option>`).join("")}
          </select>
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${list.length} of ${records.length} records · source ${sourceLink("gndec.ac.in/faculty", data.faculty?.source || "https://gndec.ac.in/faculty/")} · checked ${esc(new Date(data.faculty?.checkedAt || data.meta?.builtAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))}</div>
      </section>

      ${shown.length ? `<div class="grid cols-3">
        ${shown.map((f) => `<div class="fac-card">
          <button type="button" class="fac-open" data-fac="${records.indexOf(f)}">
            ${facPhoto(f)}
            <span class="grow"><span class="fc-name" style="display:block">${esc(f.name)}</span><span class="fc-role" style="display:block">${esc(f.designation || "Faculty")}</span><span class="fc-dept" style="display:block">${esc(f.department || "")}</span>${f.email ? `<span class="chip teal" style="margin-top:6px">${icon("mail", 11)} ${esc(f.email)}</span>` : ""}</span>
          </button>
          ${f.phone ? `<div class="fac-contact-row">${phoneChip(f.phone)}</div>` : ""}
        </div>`).join("")}
      </div>
      ${list.length > shown.length ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="facMore">Show 60 more (${list.length - shown.length} remaining) ${icon("chevronDown", 15)}</button></div>` : ""}`
      : `<section class="card">${emptyState("No faculty match that search", "Try a surname, department or shorter keyword. You can also clear the department filter.", "users")}</section>`}

      ${q || state.dept ? "" : rolesCard()}
      <div class="source-note">${icon("shield", 12)} Pulse shows only official published professional details: directory/roster phones where published, office/role lines separately, and no personal student data. Records without a published phone simply omit it.</div>
    </div>`;

    const search = root.querySelector("#facSearch");
    const run = debounce(() => {
      state.q = search.value; state.limit = 60; draw();
      const el = root.querySelector("#facSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 190);
    search?.addEventListener("input", run);
    root.querySelector("#facDept")?.addEventListener("change", (e) => { state.dept = e.target.value; state.limit = 60; draw(); });
    root.querySelector("#facMore")?.addEventListener("click", () => { state.limit += 60; draw(); });
    root.querySelectorAll("[data-fac]").forEach((btn) => btn.addEventListener("click", () => {
      const f = records[Number(btn.dataset.fac)];
      if (f) facModal(f);
    }));
  };
  draw();
}
