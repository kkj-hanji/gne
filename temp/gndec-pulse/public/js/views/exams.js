import { data, dateISO, daysUntil, isFirstYear, latestSchemeEntries, examStatusForProfile, examNextSteps } from "../data.js";
import { store } from "../store.js";
import { icon, esc, emptyState, safeUrl, sourceLink, formatDate } from "../ui.js";

const PROG_FOR_BRANCH = { CE: "CE", CS: "CSE", CSE: "CSE", EC: "ECE", ECE: "ECE", EE: "EE", IT: "IT", ME: "ME", RAI: "RAI", MBA: "MBA", MCA: "MCA", BBA: "BBA", BCA: "BCA", BCOM: "BCOM", BVOC: "BVOC" };
const TAB_FOR_BRANCH = { CE: "ce", CS: "cse", CSE: "cse", EC: "ece", ECE: "ece", EE: "ee", IT: "it", ME: "me", RAI: "rai", BBA: "bba", MBA: "mba", BCA: "bca", MCA: "mca", BVOC: "b-voc", BCOM: "b-com" };

const state = { tab: "provisional", programme: null, studyMode: "Full Time", semester: "all", tabId: null, header: "all", profileKey: "" };

function profileKeyOf(profile) {
  if (!profile) return "guest";
  return [profile.branch, profile.semester, profile.year].join("|");
}

function profileProgrammeFor(profile) {
  const wanted = PROG_FOR_BRANCH[String(profile?.branch || "").toUpperCase()];
  if (!wanted) return null;
  const progs = data.datesheet.provisional.programmes;
  return progs.find((p) => p.code === wanted && p.studyMode === "Full Time") || progs.find((p) => p.code === wanted) || null;
}

function profileTabIdFor(profile) {
  if (!profile) return null;
  const branch = String(profile.branch || "").toUpperCase();
  return isFirstYear(profile) ? "applied-sciences" : (TAB_FOR_BRANCH[branch] || null);
}

function initFromProfile() {
  const profile = store.get().profile;
  const key = profileKeyOf(profile);
  if (state.profileKey === key) return;
  state.profileKey = key;
  state.tab = "provisional";
  state.header = "all";
  if (profile) {
    const found = profileProgrammeFor(profile);
    state.programme = found?.id || null;
    state.studyMode = found?.studyMode || "Full Time";
    state.semester = String(profile.semester || "1");
    const wantedTab = profileTabIdFor(profile);
    state.tabId = wantedTab ? (data.datesheet.tentative.tabs.find((t) => t.id === wantedTab)?.id || null) : null;
  } else {
    const progs = data.datesheet.provisional.programmes;
    const full = progs.filter((p) => p.studyMode === "Full Time");
    const found = full[0] || progs[0] || null;
    state.programme = found?.id || null;
    state.studyMode = found?.studyMode || "Full Time";
    state.semester = "all";
    state.tabId = data.datesheet.tentative.tabs[0]?.id || null;
  }
}

function sourceUrlOf(src) {
  if (!src) return "";
  if (typeof src === "string") return src;
  return src.url || "";
}
function sourceTitleOf(src, fallback) {
  if (!src) return fallback;
  if (typeof src === "string") return fallback;
  return src.title || fallback;
}

function dayChip(iso, todayIso) {
  const d = daysUntil(iso, new Date(todayIso + "T00:00:00"));
  if (d == null || d < 0) return "";
  if (d === 0) return `<span class="chip rose">Today</span>`;
  if (d === 1) return `<span class="chip brand">Tomorrow</span>`;
  return `<span class="chip brand">in ${d} days</span>`;
}

function groupByDate(entries) {
  const map = new Map();
  for (const e of entries) {
    if (!map.has(e.date)) map.set(e.date, []);
    map.get(e.date).push(e);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function dateHeading(iso) {
  const d = new Date(iso + "T00:00:00");
  const wd = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { weekday: "long" });
  return `<div class="exam-date-head">
    <span class="date-block"><span class="db-mon">${esc(Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN", { month: "short" }))}</span><span class="db-day">${esc(Number.isNaN(d.getTime()) ? "•" : d.getDate())}</span></span>
    <div><div class="ed-date">${esc(formatDate(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</div><div class="small faint">${esc(wd)} · ${esc(iso)}</div></div>
  </div>`;
}

export function postExamHtml(profile, now = new Date()) {
  const next = examNextSteps(profile, now);
  if (!next) return "";
  const last = next.lastExam;
  const lastSubject = last ? `${last.subject}${last.code ? ` (${last.code})` : ""}` : "—";
  const lastDate = last ? formatDate(last.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—";
  const programmeLabel = next.status.programme?.label || profile?.branch || "your programme";
  const semester = profile?.semester || last?.semester || "—";
  const evSem = next.nextTerm.evenSemester2027 || null;
  const evOpenDate = evSem ? formatDate(evSem.start, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "";
  const resultNotices = next.results.notices.length
    ? `<div class="post-exam-notices"><span class="tiny faint">Result notices in snapshot:</span>${next.results.notices.map((n) => `<a class="chip outline" href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${icon("file", 12)} ${esc(n.title)} ${icon("external", 11)}</a>`).join("")}</div>`
    : "";
  const termNotices = next.nextTerm.notices.length
    ? `<div class="post-exam-notices"><span class="tiny faint">Next-term notices in snapshot:</span>${next.nextTerm.notices.map((n) => `<a class="chip outline" href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${icon("file", 12)} ${esc(n.title)} ${icon("external", 11)}</a>`).join("")}</div>`
    : "";
  return `<div class="post-exam">
    <div class="rhythm-stage">
      <span class="chip teal">${icon("check", 12)} Exams completed</span>
      <span class="tiny faint">${esc(programmeLabel)} · Semester ${esc(semester)} · last listed sitting ${esc(lastDate)}</span>
    </div>
    <div class="rhythm-grid">
      <div class="rhythm-item">
        <span class="rhythm-ico">${icon("clipboard", 16)}</span>
        <div><div class="rhythm-k">Last provisional exam</div><div class="rhythm-v">${esc(lastSubject)}</div><div class="tiny faint">${esc(lastDate)} · past sittings stay hidden</div></div>
      </div>
      <div class="rhythm-item">
        <span class="rhythm-ico">${icon("star", 16)}</span>
        <div><div class="rhythm-k">Results</div><div class="rhythm-v">${next.results.dateKnown ? "Official notice available" : "Date not published yet"}</div><div class="tiny faint">${esc(next.results.summary)} ${esc(next.results.action)}</div></div>
      </div>
      <div class="rhythm-item">
        <span class="rhythm-ico">${icon("calendar", 16)}</span>
        <div><div class="rhythm-k">${evSem ? "Next semester · College opens" : "Next semester"}</div><div class="rhythm-v">${esc(next.nextTerm.label)}${evSem ? ` · opens ${esc(evOpenDate)}` : ""}</div><div class="tiny faint">${esc(next.nextTerm.startNote)}</div></div>
      </div>
    </div>
    <div class="post-exam-actions">
      <a class="btn btn-soft btn-sm" href="#/notices?tab=calendar">${icon("calendar", 13)} Academic calendar</a>
      <a class="btn btn-soft btn-sm" href="#/notices">${icon("bell", 13)} Official notices</a>
    </div>
    ${resultNotices}
    ${termNotices}
    <div class="source-note" style="margin-top:10px">${icon("info", 12)} Pulse cannot see personal results or guess unpublished dates; verify results and next-term dates on official notices before planning.</div>
  </div>`;
}

function renderExamComplete(profile) {
  const ds = data.datesheet.provisional;
  const st = examStatusForProfile(profile);
  const programmeLabel = st?.programme?.label || profile?.branch || "Your programme";
  return `<section class="card">
      <div class="card-title"><h2>${icon("check", 18)} Exams complete</h2><span class="chip teal">${esc(programmeLabel)} · Semester ${esc(profile?.semester || "—")}</span></div>
      ${postExamHtml(profile)}
    </section>
    <div class="source-note">${icon("shield", 12)} Completion checked against ${esc(ds?.title || "the provisional ESE date sheet")}${ds?.checkedAt ? ` · checked ${esc(formatDate(ds.checkedAt))}` : ""}. ${sourceLink("Official source", sourceUrlOf(ds?.source))} · Always verify rescheduled papers on official notices.</div>`;
}

function renderProvisional(todayIso) {
  const profile = store.get().profile;
  const ds = data.datesheet.provisional;
  const progs = ds.programmes;
  const cur = state.programme ? progs.find((p) => p.id === state.programme) : null;
  const examState = profile ? examStatusForProfile(profile) : null;
  if (profile && examState?.status === "over") return renderExamComplete(profile);
  if (!cur) {
    return `<section class="card">${profile
      ? emptyState("No provisional date sheet for your programme", `No provisional ESE Dec 2026 date sheet matched ${profile.branch || "your branch"}. Pulse will not substitute another programme.`, "clipboard")
      : emptyState("No provisional date sheet entries", "The provisional date sheet could not be loaded.", "clipboard")}</section>`;
  }
  const upcomingAll = latestSchemeEntries(cur.entries).filter((e) => e.date >= todayIso);
  const upcomingSemesters = [...new Set(upcomingAll.map((e) => e.semester))].sort((a, b) => a - b);
  if (!profile) {
    if (state.semester !== "all" && !upcomingSemesters.includes(Number(state.semester))) state.semester = "all";
  }
  const scopedProvisional = profile ? examState?.provisional || [] : upcomingAll;
  const entries = scopedProvisional
    .filter((e) => e.date >= todayIso)
    .filter((e) => profile ? String(e.semester) === String(profile.semester || state.semester) : (state.semester === "all" || String(e.semester) === String(state.semester)))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.session).localeCompare(String(b.session)));
  const upcomingFirst = entries[0]?.date || null;

  const option = (p) => `<option value="${esc(p.id)}" ${p.id === state.programme ? "selected" : ""}>${esc(p.code)} — ${esc(p.label)} (${esc(p.studyMode)})</option>`;
  const full = progs.filter((p) => p.studyMode === "Full Time");
  const part = progs.filter((p) => p.studyMode !== "Full Time");

  const grouped = groupByDate(entries).map(([date, list]) => {
    return `<div class="exam-group">
      ${dateHeading(date)}
      ${list.map((e) => `<div class="exam-row ${date === upcomingFirst ? "next-exam" : ""}">
        <div class="er-time">${esc(e.session || "Session")}<small>${esc(e.sessionRaw || "")}</small></div>
        <div class="grow">
          <div class="er-subject">${esc(e.subject)}</div>
          <div class="er-meta">${e.code ? `<span class="mono">${esc(e.code)}</span>` : ""}<span>Semester ${esc(e.semester)}</span>${e.scheme ? `<span>${esc(e.scheme)}</span>` : ""}<span>${esc(cur.code)} · ${esc(cur.studyMode)}</span></div>
        </div>
        <div class="er-side">${dayChip(date, todayIso)}</div>
      </div>`).join("")}
    </div>`;
  }).join("");

  const toolbar = profile
    ? `<div class="toolbar">
        <div class="field grow" style="min-width:240px">
          <label>Your programme</label>
          <span class="chip outline" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">${esc(cur.code)} — ${esc(cur.label)}</span>
        </div>
        <div class="field" style="min-width:140px">
          <label>Your semester</label>
          <span class="chip brand" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">Semester ${esc(profile.semester || "—")}</span>
        </div>
        <div class="field" style="align-self:flex-end">
          <span class="chip outline" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">${entries.length} upcoming sittings</span>
        </div>
      </div>
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} Showing only ${esc(cur.label)} · Semester ${esc(profile.semester || "—")}; past sittings are hidden.</div>`
    : `<div class="toolbar">
        <div class="field grow" style="min-width:260px">
          <label for="exProg">Programme</label>
          <select id="exProg" class="select">
            <optgroup label="Full Time">${full.map(option).join("")}</optgroup>
            ${part.length ? `<optgroup label="Part Time">${part.map(option).join("")}</optgroup>` : ""}
          </select>
        </div>
        <div class="field" style="min-width:140px">
          <label for="exSem">Semester</label>
          <select id="exSem" class="select">
            <option value="all" ${state.semester === "all" ? "selected" : ""}>All semesters</option>
            ${upcomingSemesters.map((s) => `<option value="${s}" ${state.semester === String(s) ? "selected" : ""}>Semester ${s}</option>`).join("")}
          </select>
        </div>
        <div class="field" style="align-self:flex-end">
          <span class="chip outline" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">${entries.length} upcoming sittings</span>
        </div>
      </div>`;

  const empty = profile
    ? emptyState("No upcoming sittings for your programme and semester", "Past sittings are hidden and Pulse will not substitute another programme or semester. Verify any rescheduled paper on official notices.", "clipboard")
    : !upcomingAll.length
      ? emptyState("Listed sittings for this programme are over", "Past sittings are hidden. Check results on the official exam portal, and set up your profile for personalised next steps.", "clipboard")
      : emptyState("No upcoming sittings for this selection", "Past sittings are hidden. Try another programme or semester.", "clipboard");

  return `
    <div class="banner info">${icon("info", 16)}<div><strong>${esc(ds.title)}</strong> — status: ${esc(ds.status)}. ${esc(ds.timingNote || "")} ${sourceLink("Official source", sourceUrlOf(ds.source))}</div></div>
    <div class="card">
      ${toolbar}
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(sourceTitleOf(ds.source, ds.title))} · checked ${esc(formatDate(ds.checkedAt))} · Always confirm dates & timing on the official notice/date sheet.</div>
    </div>
    ${entries.length ? `<div class="stack" style="gap:18px">${grouped}</div>` : `<section class="card">${empty}</section>`}
  `;
}

function renderTentative(todayIso) {
  const profile = store.get().profile;
  const ds = data.datesheet.tentative;
  const tabs = ds.tabs;
  const tab = state.tabId ? tabs.find((t) => t.id === state.tabId) : null;
  const examState = profile ? examStatusForProfile(profile) : null;
  if (profile && examState?.status === "over") return renderExamComplete(profile);
  if (!tab) {
    return `<section class="card">${profile
      ? emptyState("No tentative date sheet for your programme", `No tentative end-semester date sheet matched ${profile.branch || "your branch"}. Pulse will not substitute another programme.`, "clipboard")
      : emptyState("No tentative date sheet entries", "The tentative end-semester date sheet could not be loaded.", "clipboard")}</section>`;
  }
  const profileSem = profile ? String(profile.semester || "") : "";
  const scopedEntries = profile
    ? tab.entries.filter((e) => String(e.semester) === profileSem)
    : tab.entries;
  const upcomingEntries = scopedEntries.filter((e) => e.date >= todayIso);
  const headersRaw = profile
    ? (tab.headers || []).filter((h) => h.semester != null ? String(h.semester) === profileSem : upcomingEntries.some((e) => e.header === h.label))
    : (tab.headers || []);
  const seenHeaders = new Set();
  const headers = headersRaw.filter((h) => {
    if (seenHeaders.has(h.label)) return false;
    seenHeaders.add(h.label);
    return true;
  });
  if (profile && state.header !== "all" && !headers.some((h) => h.label === state.header)) state.header = "all";
  const entries = upcomingEntries
    .filter((e) => state.header === "all" || e.header === state.header)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingFirst = entries[0]?.date || null;
  const note = [...new Set(entries.map((e) => e.note).filter(Boolean))][0] || "";

  const grouped = groupByDate(entries).map(([date, list]) => {
    return `<div class="exam-group">
      ${dateHeading(date)}
      ${list.map((e) => `<div class="exam-row ${date === upcomingFirst ? "next-exam" : ""}">
        <div class="er-time">Session${e.session ? ` <small>${esc(e.session)}</small>` : `<small>${esc(e.sessionRaw || "see note")}</small>`}</div>
        <div class="grow">
          <div class="er-subject">${esc(e.subject)}</div>
          <div class="er-meta">${e.header ? `<span>${esc(e.header)}</span>` : ""}${e.semester ? `<span>Semester ${esc(e.semester)}</span>` : ""}${e.code ? `<span class="mono">${esc(e.code)}</span>` : ""}</div>
        </div>
        <div class="er-side">${dayChip(date, todayIso)}</div>
      </div>`).join("")}
    </div>`;
  }).join("");

  const toolbar = `<div class="toolbar">
      ${profile
        ? `<div class="field grow" style="min-width:220px"><label>Your programme tab</label><span class="chip outline" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">${esc(tab.label)}</span></div>`
        : `<div class="field grow" style="min-width:220px">
            <label for="exTab">Department / programme tab</label>
            <select id="exTab" class="select">${tabs.map((t) => `<option value="${esc(t.id)}" ${t.id === tab.id ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select>
          </div>`}
      <div class="field" style="min-width:200px">
        <label for="exHeader">Semester / group column</label>
        <select id="exHeader" class="select">
          <option value="all" ${state.header === "all" ? "selected" : ""}>All columns (${headers.length})</option>
          ${headers.map((h) => `<option value="${esc(h.label)}" ${state.header === h.label ? "selected" : ""}>${esc(h.label)}</option>`).join("")}
        </select>
      </div>
      <div class="field" style="align-self:flex-end"><span class="chip outline" style="height:42px;padding:0 13px;display:inline-flex;border-radius:12px">${entries.length} upcoming entries</span></div>
    </div>
    <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(ds.title)} · checked ${esc(formatDate(ds.checkedAt))}${profile ? ` · Showing only Semester ${esc(profileSem || "—")}; past sittings are hidden` : " · Past sittings are hidden"} · ${tabs.length} tabs · ${tabs.reduce((n, t) => n + t.entries.length, 0)} total entries in source</div>`;

  return `
    <div class="banner">${icon("alert", 16)}<div><strong>${esc(ds.title)}</strong> — tentative. Dates may change; verify on the official date sheet before planning travel. ${sourceLink("Official source", sourceUrlOf(ds.source))}</div></div>
    <div class="card">
      ${toolbar}
    </div>
    ${note ? `<div class="banner info">${icon("info", 16)}<div>${esc(note)}</div></div>` : ""}
    ${entries.length ? `<div class="stack" style="gap:18px">${grouped}</div>` : `<section class="card">${emptyState(profile ? "No upcoming tentative entries for your programme and semester" : "No upcoming entries for this column", profile ? "Past sittings are hidden and Pulse will not substitute another programme or semester." : "Past sittings are hidden. Pick another column or All columns.", "clipboard")}</section>`}
  `;
}

export async function render(root) {
  initFromProfile();
  const todayIso = dateISO(new Date());

  const draw = () => {
    const tab = state.tab;
    const profile = store.get().profile;
    const examState = profile ? examStatusForProfile(profile) : null;
    const over = examState?.status === "over";
    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Examinations</div>
          <h1>${over ? "Exams complete — here’s what’s next" : "Date sheets, without the panic"}</h1>
          <p class="sub">${over ? `Your listed end-semester exams for ${esc(examState?.programme?.code || profile.branch || "your programme")} Semester ${esc(profile.semester || "—")} are over. Check results on the official portal and plan for the next term from verified notices.` : "Official end-semester date sheets for November–December 2026, grouped by date with personal relevance for your programme and semester."}</p>
        </div>
        ${over ? "" : `<div class="head-actions">
          <div class="seg" role="tablist" aria-label="Date sheet type">
            <button type="button" class="${tab === "provisional" ? "active" : ""}" data-ex-tab="provisional">${icon("clipboard", 14)} ESE Dec 2026 <span class="count">Provisional</span></button>
            <button type="button" class="${tab === "tentative" ? "active" : ""}" data-ex-tab="tentative">${icon("calendar", 14)} End-Sem <span class="count">Tentative</span></button>
          </div>
        </div>`}
      </div>
      ${over ? renderExamComplete(profile) : tab === "provisional" ? renderProvisional(todayIso) : renderTentative(todayIso)}
      <div class="source-note">${icon("shield", 12)} Pulse never guesses a session or venue. Where the official sheet is ambiguous, the note from the source is shown verbatim.</div>
    </div>`;

    root.querySelectorAll("[data-ex-tab]").forEach((btn) => btn.addEventListener("click", () => { state.tab = btn.dataset.exTab; draw(); }));
    root.querySelector("#exProg")?.addEventListener("change", (e) => { state.programme = e.target.value; state.semester = "all"; draw(); });
    root.querySelector("#exSem")?.addEventListener("change", (e) => { state.semester = e.target.value; draw(); });
    root.querySelector("#exTab")?.addEventListener("change", (e) => { state.tabId = e.target.value; state.header = "all"; draw(); });
    root.querySelector("#exHeader")?.addEventListener("change", (e) => { state.header = e.target.value; draw(); });
  };
  draw();
}
