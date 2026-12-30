import { data, urnForStudent, sectionInfo } from "../data.js";
import { icon, esc, emptyState, openModal, debounce, safeUrl, sourceLink, telHref } from "../ui.js";

const state = { q: "", branch: "", section: "", limit: 40 };

function studentModal(s) {
  const urn = s.urn || urnForStudent(s);
  const rows = [
    ["Name", s.name], ["CRN (College Roll No.)", s.crn], ["Registration no.", s.reg],
    ["Branch", s.branch], ["Section", s.section], ["Subsection", s.sub],
    ["Academic / mentoring group", s.academicGroup || s.group], ["Mentor", s.mentor],
    ["Mentor phone", s.mentorPhone], ["Mentor venue", s.mentorVenue || s.venue]
  ];
  const body = `
    <div class="row" style="align-items:center;gap:12px">
      <span class="avatar lg">${esc((s.name || "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase())}</span>
      <div><div class="strong" style="font-size:16px">${esc(s.name)}</div><div class="small muted">${esc(s.branch)} · ${esc(s.sub)} · Semester 1</div></div>
    </div>
    <div class="detail-list">${rows.map(([l, v]) => {
      const href = l === "Mentor phone" ? telHref(v) : "";
      const val = href ? `<a href="${esc(href)}">${esc(v)}</a>` : esc(v || "—");
      return `<div class="detail-row"><span class="dl">${esc(l)}</span><span class="dv">${val}</span></div>`;
    }).join("")}
      <div class="detail-row"><span class="dl">URN</span><span class="dv">${urn ? esc(urn) : `<span class="muted">Not published in verified sources - not guessed</span>`}</span></div>
    </div>
    <div class="banner info">${icon("shield", 16)}<div>This record comes from the official Department of Applied Sciences first-year section PDF. The mentor phone shown is the contact printed for that mentor in the official roster; personal student phone numbers, dates of birth and other sensitive data are never included.</div></div>`;
  openModal({
    title: s.name, body, wide: true,
    footer: `<button class="btn btn-outline" type="button" data-copy-crn="${esc(s.crn)}">${icon("idcard", 14)} Copy CRN</button><button class="btn btn-ghost" type="button" data-modal-close>Close</button>`,
    onMount(dialog, close) {
      dialog.querySelector("[data-copy-crn]")?.addEventListener("click", async (e) => {
        try { await navigator.clipboard.writeText(s.crn); e.currentTarget.textContent = "CRN copied"; } catch { e.currentTarget.textContent = s.crn; }
      });
    }
  });
}

export async function render(root, ctx) {
  const students = data.roster?.students || [];
  const sections = data.roster?.sections || [];
  const branches = [...new Set(sections.map((s) => s.branch))];
  state.q = ctx.query.q || state.q || "";
  state.branch = ctx.query.branch || "";
  state.section = ctx.query.section || "";
  state.limit = 40;

  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const toks = q.split(/\s+/).filter(Boolean);
    const filtered = students.filter((s) => {
      if (state.branch && s.branch !== state.branch) return false;
      if (state.section && s.sub !== state.section) return false;
      if (!toks.length) return true;
      const urn = urnForStudent(s);
      const hay = `${s.name} ${s.crn} ${s.reg} ${urn} ${s.branch} ${s.section} ${s.sub} ${s.group} ${s.academicGroup || ""} ${s.mentor} ${s.mentorPhone || ""} ${s.venue}`.toLowerCase();
      return toks.every((t) => hay.includes(t));
    });
    const shown = filtered.slice(0, state.limit);
    const branchSections = sections.filter((s) => !state.branch || s.branch === state.branch).sort((a, b) => a.subsection.localeCompare(b.subsection));
    const urnCount = Object.keys(data.roster?.urnMap || {}).length;
    const exact = toks.length && filtered.length === 1 ? filtered[0] : null;
    const source = data.roster?.source || {};

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Student directory</div>
          <h1>First-year sections &amp; roll numbers</h1>
          <p class="sub">${students.length.toLocaleString("en-IN")} first-year students across ${sections.length} official sections from the Department of Applied Sciences permanent-section PDFs. Search by name, CRN, registration number or verified URN.</p>
        </div>
        <div class="head-actions"><span class="chip outline">${icon("idcard", 13)} ${students.length.toLocaleString("en-IN")} records</span><span class="chip outline">${sections.length} sections</span></div>
      </div>

      <div class="banner">${icon("info", 16)}<div><strong>URN lookup status:</strong> the official section PDFs publish CRN (<em>College Roll No.</em>) and registration number, but no URN column. Pulse shows URNs only from a verified source — currently <strong>${urnCount} verified URN${urnCount === 1 ? "" : "s"}</strong> — and never derives or guesses a URN from other numbers. Search works fully by name, CRN, registration number, section or verified URN.</div></div>

      <section class="card">
        <div class="toolbar">
          <div class="search-field grow">
            <span class="search-ico">${icon("search", 16)}</span>
            <input class="input" id="stuSearch" type="search" autocomplete="off" placeholder="Search by name, CRN (e.g. 2617070), registration no. (e.g. 26011000) or verified URN…" value="${esc(state.q)}" aria-label="Search students" />
          </div>
          <select id="stuBranch" class="select" aria-label="Filter by branch" style="min-width:140px">
            <option value="">All branches (${branches.length})</option>
            ${branches.map((b) => `<option value="${esc(b)}" ${state.branch === b ? "selected" : ""}>${esc(b)}</option>`).join("")}
          </select>
          <select id="stuSection" class="select" aria-label="Filter by section" style="min-width:160px">
            <option value="">All sections (${branchSections.length})</option>
            ${branchSections.map((s) => `<option value="${esc(s.subsection)}" ${state.section === s.subsection ? "selected" : ""}>${esc(s.subsection)} · ${s.count} students</option>`).join("")}
          </select>
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${filtered.length} match${filtered.length === 1 ? "" : "es"}${toks.length ? ` for “${esc(state.q.trim())}”` : ""} · Source: ${source.page ? sourceLink("Applied Sciences time tables & section lists", source.page) : "official section PDFs"} · ${(data.roster?.pdfSources || []).length} PDF${(data.roster?.pdfSources || []).length === 1 ? "" : "s"} parsed</div>
      </section>

      ${exact ? `<section class="card" style="border-color:color-mix(in srgb, var(--brand) 34%, var(--line))">
        <div class="card-title"><h2>${icon("idcard", 18)} Match found</h2><span class="chip brand">Exact single result</span></div>
        <div class="row wrap" style="gap:14px;align-items:flex-start">
          <span class="avatar lg">${esc(exact.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase())}</span>
          <div class="grow" style="min-width:220px">
            <div class="strong" style="font-size:17px">${esc(exact.name)}</div>
            <div class="small muted">${esc(exact.branch)} · Section ${esc(exact.section)} / ${esc(exact.sub)} · Group ${esc(exact.group)}</div>
            <div class="row wrap" style="margin-top:8px"><span class="chip outline">CRN ${esc(exact.crn)}</span><span class="chip outline">Reg ${esc(exact.reg)}</span><span class="chip ${urnForStudent(exact) ? "teal" : ""}">URN ${esc(urnForStudent(exact) || "not published")}</span></div>
          </div>
          <div class="stack" style="align-items:flex-end">
            <span class="small"><span class="muted">Mentor:</span> <strong>${esc(exact.mentor || "—")}</strong></span>
            <span class="small"><span class="muted">Mentor phone:</span> ${telHref(exact.mentorPhone) ? `<a href="${esc(telHref(exact.mentorPhone))}"><strong>${esc(exact.mentorPhone)}</strong></a>` : `<strong>${esc(exact.mentorPhone || "Not published")}</strong>`}</span>
            <span class="small"><span class="muted">Venue:</span> <strong>${esc(exact.mentorVenue || exact.venue || "—")}</strong></span>
            <div class="row" style="margin-top:4px"><button class="btn btn-primary btn-sm" type="button" data-use-student="${esc(exact.crn)}">${icon("user", 14)} Use as my profile</button><button class="btn btn-outline btn-sm" type="button" data-open-student="${esc(exact.crn)}">Details</button></div>
          </div>
        </div>
      </section>` : ""}

      <div class="grid cols-auto-sm">
        ${branchSections.slice(0, 12).map((s) => `<button type="button" class="section-tile ${state.section === s.subsection ? "" : ""}" data-setsection="${esc(s.subsection)}" style="${state.section === s.subsection ? "border-color:var(--brand);background:var(--brand-soft)" : ""}">
          <span class="row between"><span class="st-code">${esc(s.subsection)}</span><span class="chip outline">${s.count}</span></span>
          <span class="st-meta">${esc(s.branch)} · ${esc((s.mentors || []).slice(0, 2).join(", ") || "Mentor not listed")}</span>
          <span class="st-meta faint">${esc((s.venues || []).join(", ") || "—")}</span>
        </button>`).join("")}
      </div>
      ${branchSections.length > 12 ? `<div class="source-note">${icon("info", 12)} Showing first 12 sections; use the section filter above to reach all ${branchSections.length}.</div>` : ""}

      ${shown.length ? `<div class="table-wrap">
        <table class="table">
          <thead><tr><th>Name</th><th>CRN</th><th>Registration</th><th>Branch</th><th>Subsection</th><th>Group</th><th>Mentor</th><th>Mentor phone</th><th>Venue</th><th>URN</th></tr></thead>
          <tbody>${shown.map((s) => {
            const urn = urnForStudent(s);
            const tel = telHref(s.mentorPhone);
            return `<tr data-open-student="${esc(s.crn)}" tabindex="0">
              <td class="t-name">${esc(s.name)}</td>
              <td class="mono">${esc(s.crn)}</td>
              <td class="mono">${esc(s.reg)}</td>
              <td>${esc(s.branch)}</td>
              <td><span class="chip brand">${esc(s.sub)}</span></td>
              <td class="small">${esc(s.academicGroup || s.group)}</td>
              <td class="small">${esc(s.mentor || "—")}</td>
              <td class="small">${tel ? `<a href="${esc(tel)}">${esc(s.mentorPhone)}</a>` : esc(s.mentorPhone || "—")}</td>
              <td class="small">${esc(s.mentorVenue || s.venue || "—")}</td>
              <td class="small ${urn ? "mono" : "faint"}">${esc(urn || "Not published")}</td>
            </tr>`;
          }).join("")}</tbody>
        </table>
      </div>
      ${filtered.length > shown.length ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="stuMore">Show 40 more (${filtered.length - shown.length} remaining) ${icon("chevronDown", 15)}</button></div>` : ""}`
      : `<section class="card">${emptyState("No student matched", "Check the spelling or try just the last 4 digits of a CRN/registration number. If you entered a URN, Pulse can only match URNs in its verified mapping; unmatched URNs remain not published.", "idcard")}</section>`}

      <section class="card">
        <div class="card-title"><h2>${icon("shield", 18)} Data &amp; privacy</h2></div>
        <div class="small muted" style="line-height:1.6">
          <p>Records are parsed from the public first-year permanent-section PDFs linked on the ${source.page ? sourceLink("Applied Sciences site", source.page) : "Applied Sciences site"}. They include only name, CRN, registration number, branch, section, subsection, mentoring group, mentor, the mentor contact phone published in that roster, mentor venue and the original file. URNs are shown only where a verified CRN↔URN mapping exists (${urnCount} records); personal student phone numbers, dates of birth and marks are never included, and URNs are never fabricated.</p>
          <p style="margin-top:6px">Branches not covered by those PDFs (BBA, BCA, B.Com, B.Voc, MBA, MCA, Architecture) are not listed here until an official roster is available.</p>
        </div>
      </section>
      <div class="source-note">${icon("info", 12)} Tip: press ${"Ctrl K"} and type any CRN, name, room or course code to jump straight there.</div>
    </div>`;

    const search = root.querySelector("#stuSearch");
    const run = debounce(() => {
      state.q = search.value; state.limit = 40; draw();
      const el = root.querySelector("#stuSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 180);
    search?.addEventListener("input", run);
    search?.addEventListener("keydown", (e) => { if (e.key === "Enter") search.blur(); });
    root.querySelector("#stuBranch")?.addEventListener("change", (e) => { state.branch = e.target.value; state.section = ""; state.limit = 40; draw(); });
    root.querySelector("#stuSection")?.addEventListener("change", (e) => { state.section = e.target.value; state.limit = 40; draw(); });
    root.querySelector("#stuMore")?.addEventListener("click", () => { state.limit += 40; draw(); });
    root.querySelectorAll("[data-setsection]").forEach((b) => b.addEventListener("click", () => {
      state.section = state.section === b.dataset.setsection ? "" : b.dataset.setsection;
      state.limit = 40; draw();
    }));
    root.querySelectorAll("[data-open-student]").forEach((el) => {
      const open = () => {
        const s = students.find((x) => x.crn === el.dataset.openStudent);
        if (s) studentModal({ ...s, urn: urnForStudent(s) });
      };
      el.addEventListener("click", (e) => { if (e.target.closest("[data-use-student]")) return; open(); });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
    });
    root.querySelectorAll("[data-use-student]").forEach((b) => b.addEventListener("click", () => {
      const s = students.find((x) => x.crn === b.dataset.useStudent);
      if (!s) return;
      // lazy import avoids a cycle and keeps this view independent
      import("../store.js").then(({ store, pushRecent, toast: _t }) => {
        store.setProfile({
          name: s.name, branch: s.branch, section: s.section, subsection: s.sub,
          group: s.group, academicGroup: s.academicGroup || s.group, semester: "1", year: "first",
          crn: s.crn, reg: s.reg, urn: urnForStudent(s),
          mentor: s.mentor || "", mentorPhone: s.mentorPhone || "",
          venue: s.mentorVenue || s.venue || "", mentorVenue: s.mentorVenue || s.venue || "",
          source: "official roster"
        });
        import("../router.js").then(({ navigate }) => navigate("home"));
      });
    }));
  };
  draw();
}
