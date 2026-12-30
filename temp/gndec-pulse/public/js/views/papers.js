import { data, loadArchive } from "../data.js";
import { icon, esc, emptyState, safeUrl, debounce, sourceLink } from "../ui.js";

const state = { tab: "official", q: "", dept: "", session: "", limit: 48, archive: null, archiveError: "" };
let flatCache = null;

function driveUrl(id) { return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`; }

function officialTab() {
  const all = data.officialPapers?.papers || [];
  const depts = [...new Set(all.map((p) => p.department))].sort();
  const q = state.q.trim().toLowerCase();
  const list = all.filter((p) => {
    if (state.dept && p.department !== state.dept) return false;
    if (!q) return true;
    return `${p.title} ${p.department} ${p.type || ""}`.toLowerCase().includes(q);
  });
  const shown = list.slice(0, 120);
  const sources = data.officialPapers?.sources || [];

  return `
    <div class="banner teal">${icon("shield", 16)}<div><strong>Official department question banks.</strong> Pulse links directly to the PDFs published on GNDEC department sites and never re-hosts copies. ${sources[0]?.url ? sourceLink(sources[0].department + " question bank page", sources[0].url) : ""}</div></div>
    <section class="card">
      <div class="toolbar">
        <div class="search-field grow">
          <span class="search-ico">${icon("search", 16)}</span>
          <input class="input" id="paperSearch" type="search" placeholder="Search official question banks by subject or code…" value="${esc(state.q)}" aria-label="Search official question banks" />
        </div>
        ${depts.length > 1 ? `<select id="paperDept" class="select" aria-label="Filter by department" style="min-width:200px"><option value="">All departments</option>${depts.map((d) => `<option value="${esc(d)}" ${state.dept === d ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>` : ""}
      </div>
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${list.length} of ${all.length} official question banks${q ? ` matching “${esc(state.q.trim())}”` : ""} · ${depts.join(", ") || "—"}</div>
    </section>
    <section class="card flush">
      ${shown.length ? `<div class="list" style="padding:6px 16px">${shown.map((p) => {
        const href = safeUrl(p.url);
        return `<div class="list-item">
          <span class="doc-icon">${icon("file", 19)}</span>
          <div class="grow">
            <div class="li-title">${esc(p.title)}</div>
            <div class="li-meta"><span class="chip brand">${esc(p.department)}</span><span>Question bank PDF</span></div>
          </div>
          <div class="li-side">${href ? `<a class="btn btn-soft btn-sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Open PDF ${icon("external", 13)}</a>` : `<span class="chip">Link unavailable</span>`}</div>
        </div>`;
      }).join("")}</div>` : emptyState("No official question banks match", "Try a shorter subject keyword, or search the previous-year archive on the next tab.", "file")}
    </section>`;
}

function getFlat(archive) {
  if (flatCache) return flatCache;
  flatCache = [];
  for (const s of archive.sessions || []) {
    for (const [id, label] of s.items || []) flatCache.push({ id, label, session: s.name, sortKey: s.sortKey });
  }
  return flatCache;
}

function archiveTab() {
  if (state.archiveError) {
    return `<section class="card">${emptyState("Previous-year archive couldn't load", state.archiveError + " Check your connection and try again.", "drive")}</section>`;
  }
  const archive = state.archive;
  if (!archive) {
    return `<section class="card"><div class="loading-page"><div class="skeleton"></div><div class="skeleton" style="height:110px"></div><div class="skeleton"></div></div><p class="small muted" style="margin-top:10px">Loading the previous-year paper index (${(data.meta?.counts?.paperArchive || 11001).toLocaleString("en-IN")} papers, one-time download)…</p></section>`;
  }
  const sessions = [...(archive.sessions || [])].sort((a, b) => (b.sortKey || 0) - (a.sortKey || 0));
  const activeSession = state.session || "";
  const scoped = activeSession ? sessions.filter((s) => s.name === activeSession) : sessions;
  const q = state.q.trim().toLowerCase();
  const toks = q.split(/\s+/).filter(Boolean);

  let totalMatches = 0, body = "", matchedSessions = 0;

  if (toks.length) {
    const matchesBySession = [];
    for (const s of scoped) {
      const hits = [];
      for (const [id, label] of s.items || []) {
        const hay = String(label).toLowerCase();
        if (toks.every((t) => hay.includes(t))) hits.push({ id, label });
      }
      if (hits.length) { matchesBySession.push({ session: s, hits }); totalMatches += hits.length; matchedSessions++; }
    }
    const flat = matchesBySession.flatMap((m) => m.hits.map((h) => ({ ...h, session: m.session.name })));
    const shown = flat.slice(0, state.limit);
    body = shown.length
      ? `<div class="list" style="padding:6px 16px">${shown.map((p) => `<div class="list-item">
          <span class="doc-icon teal">${icon("file", 19)}</span>
          <div class="grow"><div class="li-title">${esc(p.label)}</div><div class="li-meta"><span>${esc(p.session)}</span><span class="chip outline">Drive PDF</span></div></div>
          <div class="li-side"><a class="btn btn-soft btn-sm" href="${esc(driveUrl(p.id))}" target="_blank" rel="noopener noreferrer">Open ${icon("external", 13)}</a></div>
        </div>`).join("")}</div>
        ${flat.length > shown.length ? `<div class="row" style="justify-content:center;padding:14px"><button class="btn btn-outline" type="button" id="archiveMore">Show more (${Math.min(60, flat.length - shown.length)} of ${flat.length - shown.length} remaining) ${icon("chevronDown", 15)}</button></div>` : ""}`
      : emptyState("No papers match that search", `No labels in ${activeSession || "the archive"} contain all of “${state.q.trim()}”. Try a shorter code like BSC101 or ECE, or switch the session filter to All sessions.`, "file");
    return `${archiveToolbar(sessions, sessions.reduce((n, s) => n + (s.items?.length || 0), 0), `${totalMatches.toLocaleString("en-IN")} match${totalMatches === 1 ? "" : "es"} in ${matchedSessions} session${matchedSessions === 1 ? "" : "s"}`)}
      <section class="card flush">${body}</section>`;
  }

  // No search: grouped by session, bounded to state.limit total items
  let remaining = state.limit;
  const blocks = [];
  for (const s of scoped) {
    if (remaining <= 0) break;
    const items = (s.items || []).slice(0, remaining);
    remaining -= items.length;
    if (!items.length) continue;
    blocks.push(`<section class="card flush">
      <div class="card-title" style="padding:15px 16px 8px;margin:0"><h2>${esc(s.name)} <span class="chip outline" style="font-family:var(--font-sans);font-weight:650">${(s.items?.length || 0).toLocaleString("en-IN")} papers</span></h2></div>
      <div class="list" style="padding:0 16px 6px">${items.map(([id, label]) => `<div class="list-item">
        <span class="doc-icon">${icon("file", 18)}</span>
        <div class="grow"><div class="li-title" style="font-size:13.5px">${esc(label)}</div><div class="li-meta"><span>${esc(s.name)}</span></div></div>
        <div class="li-side"><a class="btn btn-ghost btn-sm" href="${esc(driveUrl(id))}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(label)} on Drive">Open ${icon("external", 13)}</a></div>
      </div>`).join("")}</div>
    </section>`);
  }
  const scopedCount = scoped.reduce((n, s) => n + (s.items?.length || 0), 0);
  const shownCount = state.limit - remaining;
  return `${archiveToolbar(sessions, scopedCount, `showing ${shownCount.toLocaleString("en-IN")}${scopedCount > shownCount ? ` of ${scopedCount.toLocaleString("en-IN")}` : ""}`)}
    ${blocks.join("")}
    ${scopedCount > shownCount ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="archiveMore">Load 60 more papers ${icon("chevronDown", 15)}</button></div>` : ""}`;
}

function archiveToolbar(sessions, scopedCount, countLabel) {
  const total = state.archive?.total || 0;
  return `<section class="card">
    <div class="toolbar">
      <div class="search-field grow">
        <span class="search-ico">${icon("search", 16)}</span>
        <input class="input" id="paperSearch" type="search" placeholder="Search ${total.toLocaleString("en-IN")} previous-year papers by course code or label (e.g. BSC101, ECE)…" value="${esc(state.q)}" aria-label="Search previous-year papers" />
      </div>
      <select id="paperSession" class="select" aria-label="Filter by session" style="min-width:210px">
        <option value="">All sessions (${sessions.length})</option>
        ${sessions.map((s) => `<option value="${esc(s.name)}" ${state.session === s.name ? "selected" : ""}>${esc(s.name)} (${s.items?.length || 0})</option>`).join("")}
      </select>
    </div>
    <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${scopedCount.toLocaleString("en-IN")} papers indexed in this scope · ${esc(countLabel)} · archive snapshot from public NextLecture Drive${state.archive?.sourceFolderUrl ? ` · ${sourceLink("source folder", state.archive.sourceFolderUrl)}` : ""}</div>
  </section>`;
}

export async function render(root, ctx, isActive = () => true) {
  const q = ctx.query.q || "";
  if (q) { state.q = q; state.limit = 48; state.tab = ctx.query.tab === "official" ? "official" : "archive"; }
  if (ctx.query.tab && !q) state.tab = ctx.query.tab === "official" ? "official" : "archive";
  if (ctx.query.session) state.session = ctx.query.session;

  const draw = () => {
    const officialCount = data.officialPapers?.papers?.length || 0;
    const archiveTotal = data.archive?.total || data.meta?.counts?.paperArchive || 11001;
    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Papers</div>
          <h1>Practice with what's actually asked</h1>
          <p class="sub">Official department question banks plus a searchable index of ${Number(archiveTotal).toLocaleString("en-IN")} previous-year papers, linked from their original public sources.</p>
        </div>
        <div class="head-actions">
          <div class="seg" role="tablist" aria-label="Paper collections">
            <button type="button" class="${state.tab === "official" ? "active" : ""}" data-ptab="official">${icon("shield", 14)} Official QBs <span class="count">${officialCount}</span></button>
            <button type="button" class="${state.tab === "archive" ? "active" : ""}" data-ptab="archive">${icon("drive", 14)} Previous-year archive <span class="count">${Number(archiveTotal).toLocaleString("en-IN")}</span></button>
          </div>
        </div>
      </div>
      <div class="stack" style="gap:16px">${state.tab === "official" ? officialTab() : archiveTab()}</div>
      <div class="source-note">${icon("info", 12)} Question banks and papers belong to their respective departments and authors. Pulse indexes titles and links only; links open in a new tab and may require internet.</div>
    </div>`;

    root.querySelectorAll("[data-ptab]").forEach((b) => b.addEventListener("click", () => {
      state.tab = b.dataset.ptab; state.limit = 48;
      if (state.tab === "archive") ensureArchive(draw);
      else draw();
    }));

    const search = root.querySelector("#paperSearch");
    if (search) {
      const run = debounce(() => {
        state.q = search.value; state.limit = 48; draw();
        const el = root.querySelector("#paperSearch");
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      }, 190);
      search.addEventListener("input", run);
    }
    root.querySelector("#paperDept")?.addEventListener("change", (e) => { state.dept = e.target.value; draw(); });
    root.querySelector("#paperSession")?.addEventListener("change", (e) => { state.session = e.target.value; state.limit = 48; draw(); });
    root.querySelector("#archiveMore")?.addEventListener("click", () => { state.limit += 60; draw(); });
  };

  function ensureArchive(cb) {
    if (state.archive) { cb(); return; }
    loadArchive().then((arc) => {
      if (!isActive()) return;
      state.archive = arc; state.archiveError = "";
      cb();
    }).catch((err) => {
      if (!isActive()) return;
      state.archiveError = String(err?.message || err);
      cb();
    });
  }

  draw();
  if (state.tab === "archive" && !state.archive) {
    ensureArchive(() => {
      if (isActive() && state.tab === "archive") draw();
    });
  }
}
