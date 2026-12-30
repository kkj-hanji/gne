import { store, profileTitle, profileInitials, START_VIEWS, exportBackup, parseBackup, ACCENTS, MOTIONS } from "../store.js";
import { data, dataFreshness, urnForStudent, roomSources } from "../data.js";
import { icon, esc, toast, openModal, safeUrl, telHref } from "../ui.js";
import { navigate, currentRoute } from "../router.js";

const THEMES = [
  { id: "auto", label: "Auto", desc: "Follow system", ico: "settings" },
  { id: "light", label: "Light", desc: "Warm paper", ico: "sun" },
  { id: "dark", label: "Dark", desc: "Ink & indigo", ico: "moon" }
];

const ACCENT_OPTIONS = [
  { id: "indigo", label: "Indigo" },
  { id: "ocean", label: "Ocean" },
  { id: "emerald", label: "Emerald" },
  { id: "sunset", label: "Sunset" },
  { id: "rose", label: "Rose" },
  { id: "violet", label: "Violet" }
];

const START_LABELS = {
  home: "Home",
  timetable: "Timetable",
  rooms: "Rooms",
  exams: "Date sheets",
  notices: "Notices & holidays",
  tools: "Study tools",
  ask: "Ask Pulse"
};

function fmt(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

const SOURCE_LINKS = [
  ["Official GNDEC website", "https://gndec.ac.in/"],
  ["GNDEC ERP notice board", "https://erp.gndec.ac.in/noticeboard"],
  ["Official timetable & department room exports", "https://appsc.gndec.ac.in/time_tables"],
  ["Applied Sciences (first year)", "https://appsc.gndec.ac.in/"],
  ["Academics — provisional date sheet", "https://academics.gndec.ac.in/datesheet/"],
  ["Faculty directory", "https://gndec.ac.in/faculty/"],
  ["IT department question banks", "https://it.gndec.ac.in/?q=sqb"]
];

/* One set of network listeners (never one-shot, never duplicated on redraw). */
let netListenersBound = false;
function syncNetworkChip() {
  const chip = document.getElementById("netChip");
  if (!chip) return;
  chip.textContent = navigator.onLine ? "Online" : "Offline";
  chip.className = `chip ${navigator.onLine ? "green" : "amber"}`;
}
function bindNetworkSync() {
  if (netListenersBound) return;
  netListenersBound = true;
  window.addEventListener("online", syncNetworkChip);
  window.addEventListener("offline", syncNetworkChip);
}

function downloadBackup() {
  const backup = exportBackup(store.get());
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gndec-pulse-backup-${stamp}.json`;
  a.rel = "noopener";
  document.body.appendChild(a);
  try { a.click(); } finally { a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function render(root) {
  bindNetworkSync();

  const draw = () => {
    const s = store.get();
    const profile = s.profile;
    const meta = data.meta || {};
    const counts = meta.counts || {};
    const theme = s.settings?.theme || "auto";
    const accent = ACCENTS.includes(s.settings?.accent) ? s.settings.accent : "indigo";
    const motion = MOTIONS.includes(s.settings?.motion) ? s.settings.motion : "auto";
    const systemReduce = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const startView = START_VIEWS.includes(s.settings?.startView) ? s.settings.startView : "home";
    const lastRefresh = s.settings?.lastCacheRefresh || null;
    const verifiedUrn = profile ? (urnForStudent(profile) || profile.urn || "") : "";
    const freshness = dataFreshness(meta);
    const freshnessLine = freshness.hasError
      ? `Auto-refresh last ran ${fmt(freshness.lastAttemptAt || freshness.checkedAt)} and reported an issue — serving the last verified snapshot${freshness.lastSuccessAt ? ` from ${fmt(freshness.lastSuccessAt)}` : ""}.`
      : freshness.checkedAt
        ? `Auto-refresh verified at ${fmt(freshness.checkedAt)}${freshness.holidaySourcesCheckedAt ? ` · official holiday sources checked ${fmt(freshness.holidaySourcesCheckedAt)}` : ""}.`
        : "Bundled verified snapshot — automatic checks compare the served snapshot.";

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Settings</div>
          <h1>Yours, on this device only</h1>
          <p class="sub">Manage your profile, appearance, offline cache and see exactly where every record comes from. Pulse has no accounts, no analytics and no server-side storage.</p>
        </div>
        <div class="head-actions"><span class="chip outline">${icon("shield", 13)} Local-first PWA</span><span class="chip outline">v${esc(meta.version || "1.0.0")}</span></div>
      </div>

      <div class="settings-grid">
        <section class="card">
          <div class="card-title"><h2>${icon("user", 18)} Your profile</h2><a class="more" href="#/welcome?edit=1">${profile ? "Edit" : "Set up"} ${icon("arrowRight", 13)}</a></div>
          ${profile ? `
            <div class="row" style="margin-bottom:10px"><span class="avatar lg">${esc(profileInitials(profile))}</span><div class="grow"><div class="strong" style="font-size:16px">${esc(profileTitle(profile))}</div><div class="small muted">${esc(profile.branch || "")} · Semester ${esc(profile.semester || "—")}</div></div></div>
            <div class="fact-row"><span class="fl">Section / subsection</span><span class="fv">${esc(profile.section || "—")}${profile.subsection ? ` / ${esc(profile.subsection)}` : ""}</span></div>
            <div class="fact-row"><span class="fl">Timetable group</span><span class="fv">${esc(profile.group || "Not set")}</span></div>
            ${(profile.academicGroup || profile.group) ? `<div class="fact-row"><span class="fl">Mentoring group</span><span class="fv">${esc(profile.academicGroup || profile.group)}</span></div>` : ""}
            ${profile.crn ? `<div class="fact-row"><span class="fl">CRN</span><span class="fv mono">${esc(profile.crn)}</span></div>` : ""}
            ${profile.reg ? `<div class="fact-row"><span class="fl">Registration no.</span><span class="fv mono">${esc(profile.reg)}</span></div>` : ""}
            <div class="fact-row"><span class="fl">URN</span><span class="fv">${verifiedUrn ? `<span class="mono">${esc(verifiedUrn)}</span>` : `<span class="muted">Not published in verified sources - not guessed</span>`}</span></div>
            ${profile.mentor ? `<div class="fact-row"><span class="fl">Mentor</span><span class="fv">${esc(profile.mentor)}</span></div>` : ""}
            ${profile.mentorPhone ? `<div class="fact-row"><span class="fl">Mentor phone</span><span class="fv">${telHref(profile.mentorPhone) ? `<a href="${esc(telHref(profile.mentorPhone))}">${esc(profile.mentorPhone)}</a>` : esc(profile.mentorPhone)}</span></div>` : ""}
            ${profile.venue ? `<div class="fact-row"><span class="fl">Mentor venue</span><span class="fv">${esc(profile.venue)}</span></div>` : ""}
            <div class="row wrap" style="margin-top:14px"><button class="btn btn-outline btn-sm" type="button" data-clear-profile>${icon("trash", 14)} Clear profile</button></div>
          ` : `<div class="empty" style="padding:22px 10px"><span class="empty-ico">${icon("user", 22)}</span><strong>No profile on this device</strong><p>Set up your branch, section and semester to personalise timetable and exam views.</p><a class="btn btn-primary btn-sm" href="#/welcome">Set up profile</a></div>`}
          <div class="banner info" style="margin-top:12px">${icon("shield", 16)}<div>Your profile lives only in this browser's <span class="mono">localStorage</span>. Nothing is uploaded, and clearing it removes it completely.</div></div>
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("sun", 18)} Appearance</h2><span class="chip outline">${esc(theme)} · ${esc(ACCENT_OPTIONS.find((a) => a.id === accent)?.label || accent)}</span></div>
          <div class="choice-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            ${THEMES.map((t) => `<button type="button" class="choice ${theme === t.id ? "selected" : ""}" data-theme-set="${t.id}" style="align-items:center;text-align:center" aria-pressed="${theme === t.id}">
              ${icon(t.ico, 19)}<span class="c-title">${esc(t.label)}</span><span class="c-sub">${esc(t.desc)}</span></button>`).join("")}
          </div>
          <div class="setting-block">
            <div class="sr-title">Accent palette</div>
            <div class="sr-desc">Tints gradients, buttons, highlights and focus rings across every page.</div>
            <div class="accent-grid" role="group" aria-label="Accent palette">
              ${ACCENT_OPTIONS.map((a) => `<button type="button" class="accent-opt ${accent === a.id ? "selected" : ""}" data-accent-set="${a.id}" aria-pressed="${accent === a.id}"><span class="accent-swatch" data-swatch="${a.id}" aria-hidden="true"></span><span class="accent-label">${esc(a.label)}</span></button>`).join("")}
            </div>
          </div>
          <hr class="divider" />
          <div class="setting-row"><div><div class="sr-title">Default start page</div><div class="sr-desc">Where Pulse opens when you visit without a specific page link.</div></div>
            <select class="select" id="startViewSelect" aria-label="Default start page">
              ${START_VIEWS.map((id) => `<option value="${esc(id)}" ${startView === id ? "selected" : ""}>${esc(START_LABELS[id] || id)}</option>`).join("")}
            </select></div>
          <div class="setting-row"><div><div class="sr-title">Compact timetable blocks</div><div class="sr-desc">Show shorter event blocks in the weekly grid without teacher/room lines. Hover or open for details.</div></div>
            <div class="seg"><button type="button" class="${s.settings?.compactTimetable ? "active" : ""}" data-compact="1">On</button><button type="button" class="${!s.settings?.compactTimetable ? "active" : ""}" data-compact="0">Off</button></div></div>
          <div class="setting-row"><div><div class="sr-title">Motion &amp; animation</div><div class="sr-desc">Auto follows your device's reduced-motion setting${systemReduce ? " (currently on)" : ""}. Reduce always turns off transitions and animations.</div></div>
            <div class="seg" role="group" aria-label="Motion preference"><button type="button" class="${motion === "auto" ? "active" : ""}" data-motion-set="auto" aria-pressed="${motion === "auto"}">Auto</button><button type="button" class="${motion === "reduce" ? "active" : ""}" data-motion-set="reduce" aria-pressed="${motion === "reduce"}">Reduce</button></div></div>
          <div class="setting-row"><div><div class="sr-title">Local-only assistant</div><div class="sr-desc">Compass Brain uses deterministic rules; it never calls an LLM or external inference service.</div></div><span class="chip green">${icon("check", 12)} No LLM</span></div>
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("wifiOff", 18)} Offline &amp; app cache</h2><span class="chip outline" id="swStatus">${navigator.serviceWorker?.controller ? "Offline ready" : "Checking…"}</span></div>
          <div class="setting-row"><div><div class="sr-title">Installed experience</div><div class="sr-desc">Launch Pulse like a native app with its own icon and window — no store or account needed. If your browser doesn't show an install prompt, we'll show the exact menu steps for your device.</div></div><button class="btn btn-outline btn-sm" type="button" id="installHelp">${icon("download", 14)} Install app</button></div>
          <div class="setting-row"><div><div class="sr-title">Cached data snapshot</div><div class="sr-desc">Every bundled page, script and data file — including the full 11,001-paper archive — is pre-cached for offline use. Refreshing re-downloads the current snapshot when online.<div class="refresh-meta" id="refreshStatus" aria-live="polite">${lastRefresh ? `Last refreshed ${esc(fmt(lastRefresh))}` : "Not refreshed from this device yet"}</div></div></div><button class="btn btn-outline btn-sm" type="button" id="refreshCache">${icon("refresh", 14)} Refresh cache</button></div>
          <div class="setting-row"><div><div class="sr-title">Automatic update checks</div><div class="sr-desc">Pulse checks the app shell and data snapshot when online, on reconnect and every 10 minutes, then reloads automatically when something newer is ready. A Reload button appears only if automatic reload is blocked (for example while a form or dialog is open) or fails. Scheduled refreshes update official notices from GNDEC sources; a failed refresh keeps the last verified snapshot.<div class="refresh-meta" id="updateStatus" aria-live="polite">Snapshot built ${esc(fmt(meta.builtAt))}${freshness.hasError ? " · last automatic refresh reported an issue" : ""}</div><div class="refresh-meta" id="serverRefreshStatus" aria-live="polite"></div></div></div><button class="btn btn-outline btn-sm" type="button" id="checkUpdates">${icon("refresh", 14)} Check now</button></div>
          <div class="setting-row"><div><div class="sr-title">Network status</div><div class="sr-desc">The top bar shows an “Offline” pill whenever the device loses connectivity; cached pages keep working.</div></div><span class="chip ${navigator.onLine ? "green" : "amber"}" id="netChip">${navigator.onLine ? "Online" : "Offline"}</span></div>
          <div class="banner info" style="margin-top:8px">${icon("info", 16)}<div>The previous-year paper archive (11,001 titles) is pre-cached on install along with the rest of the app, so search, papers, Ask Pulse and every view work on a fully offline device after the first load.</div></div>
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("download", 18)} Backup &amp; restore</h2><span class="chip outline">Local JSON file</span></div>
          <p class="small muted" style="line-height:1.55">Save your profile and preferences (theme, accent palette, motion, start page, compact timetable) to a JSON file, or restore them on another device. Recents, cache metadata and data snapshots are never included. The file contains your saved profile details in plain text — keep it private.</p>
          <div class="row wrap" style="margin-top:14px">
            <button class="btn btn-primary btn-sm" type="button" id="exportBackup">${icon("download", 14)} Export backup</button>
            <button class="btn btn-outline btn-sm" type="button" id="importBackupBtn">${icon("file", 14)} Import backup</button>
            <input id="importBackupInput" type="file" accept="application/json,.json" hidden aria-hidden="true" tabindex="-1" />
          </div>
          <div class="tiny faint" id="backupStatus" aria-live="polite" style="margin-top:8px">Profile backups stay on your device unless you choose to import one.</div>
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("shield", 18)} Data snapshot &amp; freshness</h2><span class="chip outline">${esc(meta.app || "GNDEC Pulse")} v${esc(meta.version || "1.0.0")}</span></div>
          <div class="fact-row"><span class="fl">Snapshot built</span><span class="fv">${esc(fmt(meta.builtAt))}</span></div>
          <div class="fact-row"><span class="fl">Auto-refresh status</span><span class="fv">${esc(freshnessLine)}</span></div>
          <div class="fact-row"><span class="fl">Last cache refresh</span><span class="fv">${lastRefresh ? esc(fmt(lastRefresh)) : "Not refreshed yet on this device"}</span></div>
          <div class="fact-row"><span class="fl">Timetable groups</span><span class="fv">${counts.timetableGroups || 0} subgroups + ${counts.timetableClasses || 0} class groups</span></div>
          <div class="fact-row"><span class="fl">Rooms tracked</span><span class="fv">${counts.rooms || 0} canonical rooms · ${counts.roomSources || 0} official dept exports</span></div>
          <div class="fact-row"><span class="fl">Room timetable entries</span><span class="fv">${counts.roomEntries || 0} kept · ${counts.roomConflicts || 0} conflicts flagged</span></div>
          <div class="fact-row"><span class="fl">Notices / holidays</span><span class="fv">${counts.notices || 0} / ${counts.holidays || 0}</span></div>
          <div class="fact-row"><span class="fl">Date-sheet tabs / programmes</span><span class="fv">${counts.datesheetTabs || 0} tentative + ${counts.provisionalProgrammes || 0} provisional</span></div>
          <div class="fact-row"><span class="fl">Syllabus courses</span><span class="fv">${counts.syllabusCourses || 0} department courses · ${counts.firstYearCourses || 0} first-year scheme courses</span></div>
          <div class="fact-row"><span class="fl">Faculty directory</span><span class="fv">${counts.faculty || 0} records</span></div>
          <div class="fact-row"><span class="fl">Official question banks</span><span class="fv">${counts.officialPapers || 0}</span></div>
          <div class="fact-row"><span class="fl">Previous-year archive</span><span class="fv">${(data.archive?.total || 11001).toLocaleString("en-IN")} papers · 33 sessions</span></div>
          <div class="fact-row"><span class="fl">First-year roster</span><span class="fv">${counts.rosterStudents || 0} students · ${counts.rosterSections || 0} sections</span></div>
          <div class="fact-row"><span class="fl">Verified URNs</span><span class="fv">${Object.keys(data.roster?.urnMap || {}).length}</span></div>
          <div class="fact-row"><span class="fl">Academic calendar</span><span class="fv">${counts.academicPeriods || 0} official periods · Jul–Dec 2026</span></div>
          <div class="banner" style="margin-top:10px">${icon("alert", 16)}<div>Dates, rooms and schedules can change at short notice. Pulse shows the source's own status labels and never overrides them — always verify on the official notice/date sheet before acting.</div></div>
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("link", 18)} Official sources used</h2><span class="chip outline">${(meta.sources || []).length} datasets</span></div>
          <ul class="source-list">${(meta.sources || []).map((x) => `<li>${icon("check", 14)}<span>${esc(x)}</span></li>`).join("")}</ul>
          <hr class="divider" />
          <div class="row wrap">${SOURCE_LINKS.map(([label, url]) => `<a class="chip outline" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon("external", 11)}</a>`).join("")}</div>
          ${roomSources().length ? `<hr class="divider" /><div class="small muted">Department room timetable exports (${roomSources().length}):</div><div class="row wrap" style="margin-top:6px">${roomSources().map((s) => `<a class="chip outline" href="${esc(safeUrl(s.page || s.url))}" target="_blank" rel="noopener noreferrer" title="${esc(s.department || s.label || "")}">${esc(s.short || s.label)} room timetable ${icon("external", 11)}</a>`).join("")}</div>` : ""}
        </section>

        <section class="card">
          <div class="card-title"><h2>${icon("idcard", 18)} Roll numbers &amp; privacy</h2></div>
          <div class="small muted" style="line-height:1.6;display:flex;flex-direction:column;gap:8px">
            <p><strong style="color:var(--text)">CRN, registration number and URN are different identifiers.</strong> The first-year section PDFs publish CRN (printed as “College Roll No.”) and registration number. They do not publish URN.</p>
            <p>Pulse shows URNs only from a verified mapping in the snapshot (<span class="mono">urnMap</span>, currently ${Object.keys(data.roster?.urnMap || {}).length} records, seeded from a user-supplied official workbook and one student-provided URN). It never derives a URN from CRN/registration patterns and never fabricates one; unmatched students remain “not published”.</p>
            <p>The roster includes only the details printed in the official section lists: name, CRN, registration number, branch, section, subsection, mentoring group, mentor, the mentor contact phone published for each student, and the mentor venue. URNs appear only from the verified mapping above; personal student phone numbers, dates of birth, marks and other sensitive student data are never included or guessed.</p>
            <p>Faculty/mentor phone numbers appear only where an official source publishes them (the official directory or the official first-year roster); office/role lines are shown separately and labeled.</p>
          </div>
        </section>

        <section class="card danger-zone" style="grid-column:1/-1">
          <div class="card-title"><h2>${icon("trash", 18)} Reset local data</h2></div>
          <div class="row between wrap" style="gap:12px">
            <p class="small muted" style="max-width:62ch">Removes your saved profile, theme preference and recents from this browser, and clears the app's offline data cache. The app itself will reload with defaults. This cannot be undone.</p>
            <button class="btn btn-danger" type="button" id="resetAll">${icon("trash", 15)} Reset everything</button>
          </div>
        </section>
      </div>
      <div class="source-note">${icon("shield", 12)} GNDEC Pulse · not an official GNDEC publication · data belongs to Guru Nanak Dev Engineering College and respective departments · built as a local-first companion.</div>
    </div>`;

    // theme
    root.querySelectorAll("[data-theme-set]").forEach((b) => b.addEventListener("click", () => {
      store.update({ settings: { theme: b.dataset.themeSet } });
      toast(`Theme set to ${b.dataset.themeSet}`, "success");
      draw();
    }));
    root.querySelectorAll("[data-compact]").forEach((b) => b.addEventListener("click", () => {
      store.update({ settings: { compactTimetable: b.dataset.compact === "1" } });
      draw();
    }));
    root.querySelectorAll("[data-accent-set]").forEach((b) => b.addEventListener("click", () => {
      const next = ACCENTS.includes(b.dataset.accentSet) ? b.dataset.accentSet : "indigo";
      store.update({ settings: { accent: next } });
      const label = ACCENT_OPTIONS.find((a) => a.id === next)?.label || next;
      toast(`Accent set to ${label}`, "success");
      draw();
    }));
    root.querySelectorAll("[data-motion-set]").forEach((b) => b.addEventListener("click", () => {
      const next = MOTIONS.includes(b.dataset.motionSet) ? b.dataset.motionSet : "auto";
      store.update({ settings: { motion: next } });
      toast(next === "reduce" ? "Animations reduced" : "Motion follows your device", "success");
      draw();
    }));
    root.querySelector("#startViewSelect")?.addEventListener("change", (e) => {
      const next = START_VIEWS.includes(e.target.value) ? e.target.value : "home";
      store.update({ settings: { startView: next } });
      toast(`Start page set to ${START_LABELS[next] || next}`, "success");
      draw();
    });

    // profile
    root.querySelector("[data-clear-profile]")?.addEventListener("click", () => {
      openModal({
        title: "Clear your profile?",
        body: `<p>This removes your saved name, branch, section, group and mentor details from this browser. Timetable and exam views will return to guest mode.</p>`,
        footer: `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button><button class="btn btn-danger" type="button" id="confirmClearProfile">Clear profile</button>`,
        onMount(dialog, close) {
          dialog.querySelector("#confirmClearProfile")?.addEventListener("click", () => {
            const wasOnboarded = store.get().onboarded;
            store.clearProfile();
            store.update({ onboarded: wasOnboarded });
            close(); toast("Profile cleared from this device"); draw();
          });
        }
      });
    });

    // backup & restore
    root.querySelector("#exportBackup")?.addEventListener("click", () => {
      try {
        downloadBackup();
        toast("Profile backup downloaded", "success");
      } catch {
        toast("Couldn't create the backup file", "error");
      }
    });
    const importInput = root.querySelector("#importBackupInput");
    root.querySelector("#importBackupBtn")?.addEventListener("click", () => importInput?.click());
    importInput?.addEventListener("change", async () => {
      const file = importInput.files?.[0];
      importInput.value = "";
      if (!file) return;
      const status = root.querySelector("#backupStatus");
      if (file.size > 100000) {
        toast("That file is too large to be a Pulse backup", "error");
        if (status) status.textContent = "Import failed: file is larger than 100 KB.";
        return;
      }
      let text = "";
      try { text = await file.text(); } catch {
        toast("Couldn't read that file", "error");
        return;
      }
      const parsed = parseBackup(text);
      if (!parsed.ok) {
        toast(parsed.error || "That file isn't a valid Pulse backup", "error");
        if (status) status.textContent = `Import failed: ${parsed.error || "invalid backup file"}`;
        return;
      }
      const previewSettings = Object.entries(parsed.settings || {}).map(([k, v]) => `<li><span class="mono">${esc(k)}</span>: ${esc(String(v))}</li>`).join("");
      const previewProfile = parsed.profile
        ? `<p><strong>Profile to restore</strong></p><div class="fact-row"><span class="fl">Name</span><span class="fv">${esc(parsed.profile.name || "Not set")}</span></div><div class="fact-row"><span class="fl">Branch / semester</span><span class="fv">${esc(parsed.profile.branch || "—")} · ${esc(parsed.profile.semester || "—")}</span></div><div class="fact-row"><span class="fl">Section / group</span><span class="fv">${esc(parsed.profile.section || "—")}${parsed.profile.subsection ? ` / ${esc(parsed.profile.subsection)}` : ""} · ${esc(parsed.profile.group || "no group")}</span></div>`
        : `<p class="small muted">This backup contains preferences only — your current profile will be kept.</p>`;
      openModal({
        title: "Restore this backup?",
        body: `<div class="stack" style="gap:8px"><p>${parsed.exportedAt ? `Backup exported ${esc(fmt(parsed.exportedAt))}.` : "Backup file loaded."} Restoring replaces your saved profile and applies the backup's preferences.</p>${previewProfile}${previewSettings ? `<p><strong>Preferences to apply</strong></p><ul class="modal-list">${previewSettings}</ul>` : ""}<div class="banner">${icon("alert", 16)}<div>This overwrites your current profile on this device. It cannot be undone unless you export your current profile first.</div></div></div>`,
        footer: `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button><button class="btn btn-primary" type="button" id="confirmImport">Restore backup</button>`,
        onMount(dialog, close) {
          dialog.querySelector("#confirmImport")?.addEventListener("click", () => {
            const applied = store.applyBackup(parsed);
            close();
            toast(applied ? "Backup restored" : "Couldn't restore that backup", applied ? "success" : "error");
            if (applied) draw();
          });
        }
      });
    });

    // offline
    const swStatus = root.querySelector("#swStatus");
    if (swStatus && !("serviceWorker" in navigator)) swStatus.textContent = "Not supported";
    else if (swStatus && navigator.serviceWorker?.controller) swStatus.textContent = "Offline ready";
    else if (swStatus) navigator.serviceWorker?.ready.then(() => { if (swStatus.isConnected) swStatus.textContent = "Preparing cache…"; }).catch(() => {});

    root.querySelector("#installHelp")?.addEventListener("click", async () => {
      if (typeof window.gndecPulseInstall === "function") {
        const prompted = await window.gndecPulseInstall();
        if (prompted) return;
      }
      const ua = navigator.userAgent || "";
      const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const android = /Android/i.test(ua);
      const steps = ios
        ? ["Open this page in Safari.", "Tap the Share button in the toolbar.", "Choose <strong>Add to Home Screen</strong>, then Add."]
        : android
          ? ["Open the browser menu (⋮).", "Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.", "Confirm Install."]
          : ["Look for the install icon in the address bar or browser menu.", "Choose <strong>Install GNDEC Pulse</strong> / <strong>Install app</strong>.", "Confirm — Pulse opens in its own window and works offline."];
      openModal({
        title: "Install GNDEC Pulse",
        body: `<p>Installation adds Pulse to your home screen or app list for full-screen, offline-ready access. Your profile and preferences stay on this device.</p><ol class="modal-list">${steps.map((s) => `<li style="margin-bottom:6px">${s}</li>`).join("")}</ol><p class="small muted">Already launched from a browser tab? Installing keeps the same local data for this address.</p>`
      });
    });

    root.querySelector("#checkUpdates")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.busy === "1") return;
      btn.dataset.busy = "1";
      btn.disabled = true;
      const status = root.querySelector("#updateStatus");
      const original = btn.innerHTML;
      btn.innerHTML = `${icon("refresh", 14)} Checking…`;
      if (status) status.textContent = "Checking the app shell and data snapshot…";
      let res = null;
      try {
        res = typeof window.gndecPulseCheckUpdates === "function" ? await window.gndecPulseCheckUpdates({ manual: true }) : null;
      } catch { res = null; }
      if (status) {
        if (res?.offline) status.textContent = "Offline — reconnect to check for updates.";
        else if (res?.updateBlocked) status.textContent = "Update ready — tap the Reload button at the top of the app.";
        else if (res?.dataNewer || res?.swWaiting) status.textContent = "Update found — reloading automatically…";
        else if (res?.ok && res?.remoteFreshness?.lastError) status.textContent = `Serving the last verified snapshot — checked ${fmt(res.checkedAt)}; last automatic refresh reported an issue.`;
        else if (res?.ok) status.textContent = `Up to date — checked ${fmt(res.checkedAt)}`;
        else status.textContent = "Couldn't check for updates right now. Try again when online.";
      }
      btn.disabled = false;
      delete btn.dataset.busy;
      if (btn.isConnected) btn.innerHTML = original;
    });

    root.querySelector("#refreshCache")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.busy === "1") return;
      btn.dataset.busy = "1";
      btn.disabled = true;
      const original = btn.innerHTML;
      const status = root.querySelector("#refreshStatus");
      btn.innerHTML = `${icon("refresh", 14)} Refreshing…`;
      if (status) status.textContent = "Checking the network for the latest snapshot…";
      try {
        if (typeof window.gndecPulseRefreshCache === "function") {
          const result = await window.gndecPulseRefreshCache();
          if (result?.ok) toast(`Offline cache refreshed${result.updated ? ` (${result.updated} files)` : ""}`, "success");
          else toast(result?.dataFailed || result?.failed ? "Some files couldn't refresh — cached copy kept. Try again when online." : "Couldn't refresh the cache right now", "error");
        } else if (navigator.serviceWorker?.controller) {
          navigator.serviceWorker.controller.postMessage({ type: "REFRESH_CACHE" });
          toast("Offline cache refresh requested", "success");
        } else {
          toast("Offline cache isn't ready yet — reload the page first", "error");
        }
      } catch {
        toast("Couldn't refresh the cache right now", "error");
      } finally {
        btn.disabled = false;
        delete btn.dataset.busy;
        if (btn.isConnected) btn.innerHTML = original;
      }
      if (currentRoute().path === "settings") draw();
    });

    root.querySelector("#resetAll")?.addEventListener("click", () => {
      openModal({
        title: "Reset everything on this device?",
        body: `<p>This clears your saved profile, theme and recents, and asks the service worker to delete cached app data. You'll be taken back to the welcome screen.</p><div class="banner">${icon("alert", 16)}<div>Your data isn't stored anywhere else, so this can't be undone. Consider exporting a backup first.</div></div>`,
        footer: `<button class="btn btn-outline" type="button" data-modal-close>Cancel</button><button class="btn btn-danger" type="button" id="confirmReset">Reset everything</button>`,
        onMount(dialog, close) {
          dialog.querySelector("#confirmReset")?.addEventListener("click", async () => {
            close();
            store.resetAll();
            try {
              if ("caches" in window) { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); }
              navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_CACHE" });
            } catch { /* ignore */ }
            toast("Local data reset");
            navigate("welcome");
            setTimeout(() => location.reload(), 250);
          });
        }
      });
    });
  };
  draw();
  loadServerStatus(root);
}

async function loadServerStatus(root) {
  const el = root.querySelector("#serverRefreshStatus");
  if (!el || navigator.onLine === false || currentRoute().path !== "settings") return;
  try {
    const res = await fetch(`/api/pulse-status?pulse-check=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const info = await res.json();
    if (!info?.configured || !el.isConnected) return;
    const st = info.status || {};
    const lastAttempt = st.lastAttemptAt ? fmt(st.lastAttemptAt) : "not yet";
    const lastSuccess = st.lastSuccessAt ? fmt(st.lastSuccessAt) : "none yet";
    el.textContent = st.lastError
      ? `Server auto-refresh: last attempt ${lastAttempt} reported an issue (${String(st.lastError).slice(0, 140)}); last success ${lastSuccess}. Serving the last verified snapshot.`
      : `Server auto-refresh: last success ${lastSuccess}; schedule ${info.schedule || "configured"}.`;
  } catch { /* local preview or offline: keep bundled freshness text */ }
}
