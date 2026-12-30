import { data } from "../data.js";
import { icon, esc, emptyState, safeUrl, debounce, sourceLink } from "../ui.js";

const state = { q: "", tab: "downloads" };

export async function render(root, ctx) {
  state.q = ctx.query.q || state.q || "";
  const draw = () => {
    const dl = data.campus?.downloads || [];
    const depts = data.campus?.departments || [];
    const college = data.campus?.college || {};
    const q = state.q.trim().toLowerCase();
    const filtered = dl.filter((d) => !q || `${d.title} ${d.category || ""}`.toLowerCase().includes(q));
    const shown = filtered.slice(0, 120);

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Downloads &amp; links</div>
          <h1>Forms, portals and department pages</h1>
          <p class="sub">Official GNDEC downloadable forms and links to college portals and department websites. Files open from their original official URLs.</p>
        </div>
        <div class="head-actions">
          <div class="seg" role="tablist" aria-label="Downloads sections">
            <button type="button" class="${state.tab === "downloads" ? "active" : ""}" data-dltab="downloads">${icon("download", 14)} Forms <span class="count">${dl.length}</span></button>
            <button type="button" class="${state.tab === "departments" ? "active" : ""}" data-dltab="departments">${icon("building", 14)} Departments <span class="count">${depts.length}</span></button>
          </div>
        </div>
      </div>

      ${state.tab === "downloads" ? `
        <section class="card">
          <div class="toolbar">
            <div class="search-field grow"><span class="search-ico">${icon("search", 16)}</span>
              <input class="input" id="dlSearch" type="search" placeholder="Search forms — bus pass, gate pass, scholarship, migration…" value="${esc(state.q)}" aria-label="Search downloads" />
            </div>
            ${state.q ? `<button class="btn btn-ghost btn-sm" type="button" id="dlClear">Clear</button>` : ""}
          </div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${filtered.length} of ${dl.length} downloadable forms${q ? ` matching “${esc(state.q.trim())}”` : ""} · fetched ${esc(new Date(data.campus?.downloadsFetchedAt || data.meta?.builtAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))} · ${sourceLink("gndec.ac.in downloads", "https://gndec.ac.in/")}</div>
        </section>
        <section class="card flush">
          ${shown.length ? `<div class="list" style="padding:6px 16px">${shown.map((d, i) => {
            const href = safeUrl(d.url);
            const ext = (href.split(".").pop() || "").toLowerCase();
            const kind = ["pdf"].includes(ext) ? "PDF" : ["doc", "docx"].includes(ext) ? "Word" : ["xls", "xlsx"].includes(ext) ? "Sheet" : "File";
            return `<div class="list-item">
              <span class="doc-icon ${i % 3 === 1 ? "teal" : i % 3 === 2 ? "amber" : ""}">${icon("file", 19)}</span>
              <div class="grow">
                <div class="li-title">${esc(d.title)}</div>
                <div class="li-meta"><span class="chip outline">${kind}</span>${d.category ? `<span>${esc(d.category)}</span>` : ""}${href ? `<span class="mono" style="font-size:11px">${esc(href.replace(/^https?:\/\//, "").slice(0, 52))}${href.replace(/^https?:\/\//, "").length > 52 ? "…" : ""}</span>` : ""}</div>
              </div>
              <div class="li-side">${href ? `<a class="btn btn-soft btn-sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Open ${icon("external", 13)}</a>` : `<span class="chip">Unavailable</span>`}</div>
            </div>`;
          }).join("")}</div>` : emptyState("No forms match that search", "Try a broader word such as “pass”, “fee” or “scholarship”, or clear the search.", "download")}
        </section>
      ` : `
        <div class="grid cols-3">
          ${depts.map((d) => `<article class="card" style="display:flex;flex-direction:column;gap:9px">
            <div class="row between" style="align-items:flex-start"><span class="avatar lg" style="border-radius:14px;font-size:14px">${esc(d.short || d.id.toUpperCase())}</span><span class="chip outline">${d.id === "applied" ? "First year" : "Department"}</span></div>
            <div><div class="strong" style="font-size:15px">${esc(d.name)}</div>${d.hod?.name ? `<div class="small muted" style="margin-top:3px">HoD: ${esc(d.hod.name)}</div>` : ""}</div>
            <div class="row wrap">${d.homepage ? `<a class="btn btn-soft btn-sm" href="${esc(safeUrl(d.homepage))}" target="_blank" rel="noopener noreferrer">Website ${icon("external", 12)}</a>` : ""}${(d.academics || [])[0] ? `<a class="btn btn-outline btn-sm" href="${esc(safeUrl(d.academics[0]))}" target="_blank" rel="noopener noreferrer">Academics ${icon("external", 12)}</a>` : ""}</div>
            ${d.hod?.email || d.hod?.phone ? `<div class="source-note">${d.hod?.phone ? `${icon("phone", 12)} ${esc(d.hod.phone)}` : ""}${d.hod?.phone && d.hod?.email ? " · " : ""}${d.hod?.email ? `<a href="mailto:${esc(d.hod.email)}">${icon("mail", 12)} ${esc(d.hod.email)}</a>` : ""}</div>` : ""}
          </article>`).join("")}
        </div>
        <section class="card">
          <div class="card-title"><h2>${icon("link", 18)} Key college portals</h2></div>
          <div class="row wrap">
            <a class="btn btn-outline" href="${esc(safeUrl(college.erp || "https://erp.gndec.ac.in/"))}" target="_blank" rel="noopener noreferrer">${icon("external", 14)} ERP</a>
            <a class="btn btn-outline" href="${esc(safeUrl(college.academicsPortal || "https://academics.gndec.ac.in/"))}" target="_blank" rel="noopener noreferrer">${icon("external", 14)} Academics portal</a>
            <a class="btn btn-outline" href="${esc(safeUrl(college.examPortal || "https://exam.gndec.ac.in/"))}" target="_blank" rel="noopener noreferrer">${icon("external", 14)} Exam portal</a>
            <a class="btn btn-outline" href="${esc(safeUrl(college.website || "https://gndec.ac.in/"))}" target="_blank" rel="noopener noreferrer">${icon("external", 14)} gndec.ac.in</a>
          </div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(college.name || "GNDEC")} · ${esc(college.address || "")}</div>
        </section>
        <div class="source-note">${icon("info", 12)} Department contacts are office lines/emails published on official department pages; they are not personal numbers.</div>
      `}
    </div>`;

    root.querySelectorAll("[data-dltab]").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.dltab; draw(); }));
    const search = root.querySelector("#dlSearch");
    const run = debounce(() => { state.q = search.value; draw(); const el = root.querySelector("#dlSearch"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 180);
    search?.addEventListener("input", run);
    root.querySelector("#dlClear")?.addEventListener("click", () => { state.q = ""; draw(); });
  };
  draw();
}
