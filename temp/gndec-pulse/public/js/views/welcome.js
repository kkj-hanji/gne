import { data, allGroups, urnForStudent } from "../data.js";
import { store } from "../store.js";
import { icon, esc, debounce, toast, emptyState } from "../ui.js";
import { navigate, parseHash } from "../router.js";

const BRANCH_LABEL = {
  CE: "Civil Engineering", EC: "Electronics & Comm.", CS: "Computer Science", EE: "Electrical Engineering",
  IT: "Information Technology", ME: "Mechanical Engineering", RAI: "Robotics & AI",
  BBA: "Business Administration", BCA: "Computer Applications", BCOM: "B.Com", BVOC: "B.Voc",
  MBA: "MBA", MCA: "MCA", ARCH: "Architecture"
};
const FIRST_BRANCHES = ["CE", "EC", "CS", "EE", "IT", "ME", "RAI"];

const state = {
  step: 1, draft: null, query: "", branch: "", manual: false,
  m: { name: "", branch: "CE", semester: "1", group: "" }
};

function rosterForBranch(branch) {
  return (data.roster?.sections || []).filter((s) => s.branch === branch).sort((a, b) => a.subsection.localeCompare(b.subsection));
}

function searchRoster(query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const toks = q.split(/\s+/).filter(Boolean);
  const out = [];
  for (const s of data.roster?.students || []) {
    const urn = urnForStudent(s);
    const hay = `${s.name} ${s.crn} ${s.reg} ${urn} ${s.branch} ${s.section} ${s.sub} ${s.group} ${s.academicGroup || ""} ${s.mentor} ${s.venue}`.toLowerCase();
    if (toks.every((t) => hay.includes(t))) {
      out.push({ ...s, urn });
      if (out.length >= 16) break;
    }
  }
  return out;
}

function fromRosterStudent(s) {
  const venue = s.mentorVenue || s.venue || "";
  return {
    name: s.name, branch: s.branch, section: s.section, subsection: s.sub, group: s.group,
    academicGroup: s.academicGroup || s.group || "", semester: "1", year: "first",
    crn: s.crn, reg: s.reg, urn: s.urn || "", mentor: s.mentor || "",
    mentorPhone: s.mentorPhone || "", mentorVenue: venue, venue,
    source: "official roster"
  };
}

function backHeader() {
  return `<div class="welcome-top">
    <a class="brand" href="#/home" aria-label="GNDEC Pulse home">
      <svg class="brand-mark" width="40" height="40" viewBox="0 0 48 48" fill="none" aria-hidden="true"><defs><linearGradient id="wbm" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse"><stop stop-color="#5b54ea"/><stop offset=".55" stop-color="#4c46d6"/><stop offset="1" stop-color="#0d9488"/></linearGradient></defs><rect width="48" height="48" rx="15" fill="url(#wbm)"/><path d="M9 26h8l3.4-9 5.4 16 3.6-9.5 2.2 2.5H39" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="39" cy="26" r="2.6" fill="#9ff5e8"/></svg>
      <span><span class="brand-name">GNDEC Pulse</span><span class="brand-tag">Campus, in rhythm</span></span>
    </a>
    <button class="btn btn-ghost btn-sm" type="button" data-skip>Continue as guest ${icon("arrowRight", 14)}</button>
  </div>`;
}

function heroCopy() {
  return `<div class="welcome-copy">
    <div class="eyebrow">GNDEC Ludhiana · Campus companion</div>
    <h1>Your campus,<br/><span class="grad">in rhythm.</span></h1>
    <p class="lead">One calm, fast place for your timetable, free rooms, exam date sheets, notices, syllabus and previous-year papers — built for first-year students, sourced from official GNDEC records.</p>
    <div class="welcome-points">
      <div class="welcome-point"><span class="dot">${icon("calendar", 14)}</span><div><strong>Know what's next</strong>Your section's classes, room and countdown at a glance.</div></div>
      <div class="welcome-point"><span class="dot">${icon("sparkles", 14)}</span><div><strong>Ask Pulse, safely</strong>Deterministic answers with sources. No LLM, no made-up facts.</div></div>
      <div class="welcome-point"><span class="dot">${icon("shield", 14)}</span><div><strong>Private by default</strong>Your profile never leaves this browser. Nothing is uploaded.</div></div>
      <div class="welcome-point"><span class="dot">${icon("wifiOff", 14)}</span><div><strong>Works offline</strong>Installable PWA with the data snapshot cached on device.</div></div>
    </div>
  </div>`;
}

function stepDots(step) {
  const items = [["1", "Find you"], ["2", "Confirm profile"]];
  return `<div class="welcome-steps">${items.map(([n, label]) => `<span class="step-dot ${Number(n) < step ? "done" : Number(n) === step ? "active" : ""}">${Number(n) < step ? icon("check", 12) : n} ${esc(label)}</span>`).join("")}<span class="step-dot ${state.manual ? "active" : ""}">${state.manual ? "Manual entry" : "Official roster"}</span></div>`;
}

function panelStep1() {
  const q = state.query.trim();
  const results = searchRoster(q);
  const branch = state.branch;
  const sections = branch ? rosterForBranch(branch) : [];
  const numeric = /^\d{5,9}$/.test(q);
  const urnCount = Object.keys(data.roster?.urnMap || {}).length;

  const resultsHtml = q ? (results.length
    ? `<div class="section-pick-list" style="margin-top:4px">${results.map((s, i) => `
        <button type="button" class="section-pick" data-pick="${i}">
          <span class="avatar">${esc((s.name || "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase())}</span>
          <span class="grow"><span class="sp-code" style="font-family:var(--font-sans);font-size:14px">${esc(s.name)}</span>
            <span class="sp-meta" style="display:block">${esc(s.branch)} · ${esc(s.sub)} · CRN ${esc(s.crn)} · Reg ${esc(s.reg)}${s.urn ? ` · URN ${esc(s.urn)}` : ""}</span></span>
          <span class="chip brand">Select</span>
        </button>`).join("")}</div>`
    : `<div class="banner" style="margin-top:10px">${icon("info", 16)}<div>${numeric
      ? `No roster record matched <strong>${esc(q)}</strong>. Only verified URN mappings are searchable (${urnCount} currently loaded); unmatched URNs remain not published. If you're in BBA/BCA/B.Com/B.Voc/MBA/MCA/Architecture, those rosters aren't in the first-year list yet — <button type="button" class="btn btn-ghost btn-sm" data-manual style="padding:2px 6px;text-decoration:underline">enter details manually</button>. Otherwise try your CRN or registration number.`
      : `No first-year roster record matched “${esc(q)}”. Try a shorter name, your CRN or registration number, or <button type="button" class="btn btn-ghost btn-sm" data-manual style="padding:2px 6px;text-decoration:underline">enter details manually</button>.`}</div></div>`)
    : "";

  const branchHtml = `<div class="choice-grid" style="margin-top:4px">
      ${FIRST_BRANCHES.map((b) => {
        const n = (data.roster?.sections || []).filter((s) => s.branch === b).reduce((a, s) => a + (s.count || 0), 0);
        return `<button type="button" class="choice sm ${branch === b ? "selected" : ""}" data-branch="${b}">
          <span class="c-title">${esc(b)}</span><span class="c-sub">${esc(BRANCH_LABEL[b] || b)} · ${n} students</span></button>`;
      }).join("")}
    </div>`;

  const sectionsHtml = branch ? (sections.length
    ? `<div class="section-pick-list" style="margin-top:10px">${sections.map((s) => `
        <button type="button" class="section-pick" data-section="${esc(s.subsection)}">
          <span class="grow"><span class="sp-code">${esc(s.subsection)}</span>
            <span class="sp-meta" style="display:block">${esc(s.branch)} · ${esc(s.section)} · ${s.count} students · ${s.mentors?.length ? esc(s.mentors.slice(0, 2).join(", ")) + (s.mentors.length > 2 ? " +" + (s.mentors.length - 2) : "") : "Mentor not listed"}</span>
            <span class="sp-meta" style="display:block">Venue${s.venues?.length > 1 ? "s" : ""}: ${esc((s.venues || []).join(", ") || "—")} · Group${s.groups?.length > 1 ? "s" : ""}: ${esc((s.groups || []).join(", ") || "—")}</span></span>
          <span class="chip outline">Pick</span>
        </button>`).join("")}</div>`
    : emptyState("No sections in the roster", "Use manual entry to set up your branch and semester.", "idcard")) : "";

  return `<div class="welcome-panel">
    ${stepDots(1)}
    <div>
      <h2>Find yourself in the official roster</h2>
      <p class="muted small" style="margin-top:5px">Search the first-year section PDFs by name, CRN or registration number. Only the profile fields you confirm are saved, and only in this browser.</p>
    </div>
    <div class="field">
      <label for="findMe">Name, CRN, registration no. or URN</label>
      <div class="search-field">
        <span class="search-ico">${icon("search", 16)}</span>
        <input id="findMe" class="input" type="search" autocomplete="off" placeholder="Search by name, CRN or registration no." value="${esc(state.query)}" data-autofocus />
      </div>
    </div>
    ${resultsHtml}
    <hr class="divider" style="margin:4px 0" />
    <div class="row between wrap"><span class="small strong">Or pick your first-year branch &amp; section</span><span class="tiny faint">${(data.roster?.sections || []).length} sections · ${(data.roster?.students || []).length} students</span></div>
    ${branchHtml}
    ${branch ? `<div class="row between"><span class="small muted">Sections in ${esc(branch)}</span><button type="button" class="btn btn-ghost btn-sm" data-branch="">Clear</button></div>${sectionsHtml}` : ""}
    <div class="welcome-actions">
      <button type="button" class="btn btn-outline btn-sm" data-manual>${icon("idcard", 15)} Enter details manually</button>
      <button type="button" class="welcome-skip" data-skip>Skip for now</button>
    </div>
  </div>`;
}

function panelManual() {
  const all = allGroups();
  const subs = all.subs.sort((a, b) => a.group.localeCompare(b.group));
  const classes = all.classes.sort((a, b) => a.group.localeCompare(b.group));
  const branchOptions = ["CE", "CS", "EC", "EE", "IT", "ME", "RAI", "BBA", "BCA", "BCOM", "BVOC", "MBA", "MCA", "ARCH"];
  const m = state.m;
  return `<div class="welcome-panel">
    ${stepDots(1)}
    <div>
      <h2>Set up your timetable group manually</h2>
      <p class="muted small" style="margin-top:5px">For branches not covered by the first-year roster PDFs, or if you prefer not to search. Everything stays on this device.</p>
    </div>
    <div class="field"><label for="mName">Your name (optional)</label><input id="mName" class="input" type="text" autocomplete="off" placeholder="Shown only on your dashboard" value="${esc(m.name)}" /></div>
    <div class="grid cols-2" style="gap:12px">
      <div class="field"><label for="mBranch">Branch</label><select id="mBranch" class="select">${branchOptions.map((b) => `<option value="${b}" ${m.branch === b ? "selected" : ""}>${esc(b)} — ${esc(BRANCH_LABEL[b] || b)}</option>`).join("")}</select></div>
      <div class="field"><label for="mSem">Semester</label><select id="mSem" class="select">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${String(m.semester) === String(n) ? "selected" : ""}>Semester ${n}</option>`).join("")}</select></div>
    </div>
    <div class="field"><label for="mGroup">Timetable group</label>
      <select id="mGroup" class="select">
        <option value="">Choose your group (or pick later)…</option>
        <optgroup label="Subgroups (sections & mentoring groups)">${subs.map((g) => `<option value="${esc(g.group)}" ${m.group === g.group ? "selected" : ""}>${esc(g.group)} · ${g.count} classes/week</option>`).join("")}</optgroup>
        <optgroup label="Class groups">${classes.map((g) => `<option value="${esc(g.group)}" ${m.group === g.group ? "selected" : ""}>${esc(g.group)} · ${g.count} classes/week</option>`).join("")}</optgroup>
      </select>
      <span class="tiny faint">You can change this any time on the Timetable page.</span>
    </div>
    <div class="welcome-actions">
      <button type="button" class="btn btn-primary" data-manual-next>Continue ${icon("arrowRight", 15)}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-manual-back>${icon("chevronLeft", 14)} Back to roster</button>
      <button type="button" class="welcome-skip" data-skip>Skip for now</button>
    </div>
  </div>`;
}

function panelStep2() {
  const p = state.draft || {};
  const all = allGroups();
  const groupVal = p.group || "";
  const known = Boolean(groupVal && (data.timetable.subGroups[groupVal] || data.timetable.classGroups[groupVal]));
  const subs = all.subs.sort((a, b) => a.group.localeCompare(b.group));
  const classes = all.classes.sort((a, b) => a.group.localeCompare(b.group));
  const fromRoster = p.source === "official roster";
  const sem = String(p.semester || "1");
  return `<div class="welcome-panel">
    ${stepDots(2)}
    <div>
      <h2>${state.editMode ? "Edit your profile" : "Confirm your profile"}</h2>
      <p class="muted small" style="margin-top:5px">${fromRoster ? "Pre-filled from the official first-year section roster. Edit anything that changed." : "Check these details — Pulse uses them for personalised timetable, exam and room answers."}</p>
    </div>
    ${fromRoster ? `<div class="banner teal">${icon("shield", 16)}<div><strong>Official roster record${p.crn ? ` · CRN ${esc(p.crn)}` : ""}</strong>${p.mentor ? `<br/>Mentor: ${esc(p.mentor)}${p.mentorPhone ? ` · Phone: ${esc(p.mentorPhone)}` : ""}${p.venue ? ` · Venue: ${esc(p.venue)}` : ""}${(p.academicGroup || p.group) ? ` · Mentoring group: ${esc(p.academicGroup || p.group)}` : ""}` : ""}${p.urn ? `<br/>URN: ${esc(p.urn)} (verified source)` : "<br/>URN: not published in verified sources — left blank rather than guessed."}</div></div>` : ""}
    <div class="grid cols-2" style="gap:12px">
      <div class="field"><label for="cName">Display name</label><input id="cName" class="input" type="text" autocomplete="off" value="${esc(p.name || "")}" placeholder="Your name" /></div>
      <div class="field"><label for="cSem">Semester</label><select id="cSem" class="select">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${sem === String(n) ? "selected" : ""}>Semester ${n}${n <= 2 ? " · first year" : ""}</option>`).join("")}</select></div>
    </div>
    <div class="grid cols-2" style="gap:12px">
      <div class="field"><label for="cBranch">Branch</label>
        <select id="cBranch" class="select">${["CE", "CS", "EC", "EE", "IT", "ME", "RAI", "BBA", "BCA", "BCOM", "BVOC", "MBA", "MCA", "ARCH"].map((b) => `<option value="${b}" ${(p.branch || "") === b ? "selected" : ""}>${esc(b)} — ${esc(BRANCH_LABEL[b] || b)}</option>`).join("")}</select>
      </div>
      <div class="field"><label for="cSub">Section / subsection</label><input id="cSub" class="input" type="text" autocomplete="off" value="${esc(p.subsection || "")}" placeholder="e.g. ECB1" /></div>
    </div>
    <div class="field">
      <label for="cGroup">Timetable group</label>
      <select id="cGroup" class="select">
        <option value="">Pick a group later…</option>
        ${groupVal && !known ? `<option value="${esc(groupVal)}" selected>${esc(groupVal)} (not in timetable snapshot)</option>` : ""}
        <optgroup label="Subgroups (sections & mentoring groups)">${subs.map((g) => `<option value="${esc(g.group)}" ${groupVal === g.group ? "selected" : ""}>${esc(g.group)} · ${g.count} classes/week</option>`).join("")}</optgroup>
        <optgroup label="Class groups">${classes.map((g) => `<option value="${esc(g.group)}" ${groupVal === g.group ? "selected" : ""}>${esc(g.group)} · ${g.count} classes/week</option>`).join("")}</optgroup>
      </select>
      <span class="tiny faint">Your timetable, next-class countdown and Ask Pulse answers use this group.</span>
    </div>
    ${p.crn || p.reg ? `<div class="row wrap small"><span class="chip outline">CRN ${esc(p.crn || "—")}</span><span class="chip outline">Registration ${esc(p.reg || "—")}</span>${p.urn ? `<span class="chip teal">URN ${esc(p.urn)}</span>` : `<span class="chip">URN not verified</span>`}</div>` : ""}
    <div class="welcome-actions">
      <button type="button" class="btn btn-primary btn-lg" data-start>${state.editMode ? "Save profile" : "Start Pulse"} ${icon("arrowRight", 16)}</button>
      ${!state.editMode ? `<button type="button" class="btn btn-ghost btn-sm" data-back>${icon("chevronLeft", 14)} Find someone else</button>` : ""}
      <button type="button" class="welcome-skip" data-skip>${state.editMode ? "Cancel" : "Skip for now"}</button>
    </div>
  </div>`;
}

export async function render(root, ctx) {
  const existing = store.get().profile;
  const query = ctx.query || {};
  if (!query.edit && (state.editMode || state.step !== 1 || state.draft || state.manual)) {
    // Fresh entry into onboarding: never show a stale draft from an earlier visit.
    state.editMode = false; state.step = 1; state.draft = null; state.manual = false; state.query = ""; state.branch = "";
  }
  if (query.edit) {
    state.editMode = true;
    state.step = 2;
    state.draft = existing ? { ...existing } : fromRosterStudent({ name: "", branch: "CE", section: "CEA", sub: "CEA1", group: "CEAM1", crn: "", reg: "", mentor: "", venue: "" });
    state.manual = !existing;
  } else if (state.draft == null && existing) {
    state.step = 1; state.query = ""; state.branch = existing.branch || ""; state.manual = false;
  }

  const closeSidebar = () => { document.getElementById("sidebar")?.classList.remove("open"); document.getElementById("navScrim")?.setAttribute("hidden", ""); };

  const draw = () => {
    closeSidebar();
    document.body.classList.add("is-welcome");
    const panel = state.step === 2 ? panelStep2() : state.manual ? panelManual() : panelStep1();
    root.innerHTML = `<div class="welcome-wrap">
      ${backHeader()}
      <div class="welcome-hero">
        ${heroCopy()}
        ${panel}
      </div>
      <div class="source-note">${icon("shield", 12)} Data snapshot ${esc(new Date(data.meta?.builtAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))} · official GNDEC sources · profile stored only in this browser's localStorage. <span>${(data.meta?.sources || []).length} sources listed in Settings.</span></div>
    </div>`;

    // skip / cancel
    root.querySelectorAll("[data-skip]").forEach((b) => b.addEventListener("click", () => {
      if (state.editMode) { state.editMode = false; navigate("home"); return; }
      store.update({ onboarded: true });
      navigate("home");
    }));

    // step 1 handlers
    const input = root.querySelector("#findMe");
    if (input) {
      const run = debounce(() => { state.query = input.value; draw(); const el = root.querySelector("#findMe"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 180);
      input.addEventListener("input", run);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const first = root.querySelector("[data-pick]");
          if (first) first.click();
        }
      });
    }
    root.querySelectorAll("[data-branch]").forEach((b) => b.addEventListener("click", () => {
      state.branch = b.dataset.branch === state.branch ? "" : b.dataset.branch; draw();
    }));
    root.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => {
      const hit = searchRoster(state.query)[Number(b.dataset.pick)];
      if (!hit) return;
      state.draft = fromRosterStudent(hit); state.step = 2; state.manual = false; draw();
    }));
    root.querySelectorAll("[data-section]").forEach((b) => b.addEventListener("click", () => {
      const sub = b.dataset.section;
      const sec = rosterForBranch(state.branch).find((s) => s.subsection === sub);
      const student = (data.roster?.students || []).find((s) => s.sub === sub);
      if (!sec) return;
      state.draft = student ? fromRosterStudent({ ...student, sub }) : {
        name: "", branch: sec.branch, section: sec.section, subsection: sec.subsection,
        group: sec.groups?.[0] || "", academicGroup: sec.groups?.[0] || "", semester: "1", year: "first",
        crn: "", reg: "", urn: "", mentor: sec.mentors?.[0] || "", mentorPhone: "",
        venue: sec.venues?.[0] || "", mentorVenue: sec.venues?.[0] || "", source: "official roster"
      };
      state.step = 2; state.manual = false; draw();
    }));
    root.querySelectorAll("[data-manual]").forEach((b) => b.addEventListener("click", () => { state.manual = true; state.step = 1; draw(); }));
    root.querySelector("[data-manual-back]")?.addEventListener("click", () => { state.manual = false; draw(); });
    root.querySelector("[data-manual-next]")?.addEventListener("click", () => {
      state.m = {
        name: root.querySelector("#mName")?.value.trim() || "",
        branch: root.querySelector("#mBranch")?.value || "CE",
        semester: root.querySelector("#mSem")?.value || "1",
        group: root.querySelector("#mGroup")?.value || ""
      };
      state.draft = { ...state.m, section: "", subsection: "", urn: "", crn: "", reg: "", mentor: "", mentorPhone: "", venue: "", mentorVenue: "", academicGroup: "", source: "manual", year: Number(state.m.semester) <= 2 ? "first" : "other" };
      state.step = 2; draw();
    });

    // step 2 handlers
    root.querySelector("[data-back]")?.addEventListener("click", () => { state.step = 1; state.draft = null; state.manual = false; state.branch = ""; state.query = ""; draw(); });
    root.querySelector("[data-start]")?.addEventListener("click", () => {
      const d = state.draft || {};
      const sem = root.querySelector("#cSem")?.value || d.semester || "1";
      const group = root.querySelector("#cGroup")?.value || d.group || "";
      const sub = (root.querySelector("#cSub")?.value || d.subsection || "").trim().toUpperCase();
      const chosenGroup = group || d.group || "";
      let academicGroup = d.academicGroup || "";
      if (!academicGroup && chosenGroup === d.group && d.group) academicGroup = d.group;
      if (chosenGroup && chosenGroup !== d.group && /M\d+$/i.test(chosenGroup) && data.timetable?.subGroups?.[chosenGroup]) academicGroup = chosenGroup;
      const profile = {
        ...d,
        name: root.querySelector("#cName")?.value.trim() || d.name || "",
        branch: root.querySelector("#cBranch")?.value || d.branch || "",
        semester: String(sem),
        year: Number(sem) <= 2 ? "first" : "other",
        subsection: sub,
        section: d.section || (sub ? sub.replace(/[0-9]+$/, "") : ""),
        group: chosenGroup,
        academicGroup,
        mentorPhone: d.mentorPhone || "",
        mentorVenue: d.mentorVenue || d.venue || "",
        venue: d.mentorVenue || d.venue || "",
        urn: d.urn || ""
      };
      if (!profile.group && (state.manual || state.editMode)) {
        // group optional: user can pick later; keep profile
      }
      store.setProfile(profile);
      state.editMode = false; state.draft = null; state.step = 1; state.manual = false; state.query = ""; state.branch = "";
      toast("Profile saved on this device", "success");
      navigate("home");
    });
  };
  draw();
}

export function cleanupWelcome() {
  document.body.classList.remove("is-welcome");
}
