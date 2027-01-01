/* ==========================================================================
   GNDEC Pulse — app shell, routing, theme, command palette, PWA wiring
   ========================================================================== */
import { store, profileInitials, profileTitle, START_VIEWS, pushRecent, ACCENTS, MOTIONS } from "./store.js";
import { loadCore, data, indiaClockParts } from "./data.js";
import { icon, hydrateStaticIcons, esc, toast, brandMark, safeUrl } from "./ui.js";
import { registerRoute, handleRoute, navigate, parseHash } from "./router.js";
import { searchAll, looksLikeQuestion } from "./search.js";

import * as home from "./views/home.js";
import * as welcome from "./views/welcome.js";
import * as timetable from "./views/timetable.js";
import * as rooms from "./views/rooms.js";
import * as exams from "./views/exams.js";
import * as notices from "./views/notices.js";
import * as syllabus from "./views/syllabus.js";
import * as papers from "./views/papers.js";
import * as faculty from "./views/faculty.js";
import * as teachers from "./views/teachers.js";
import * as locations from "./views/locations.js";
import * as directory from "./views/directory.js";
import * as downloads from "./views/downloads.js";
import * as ask from "./views/ask.js";
import * as settings from "./views/settings.js";
import * as tools from "./views/tools.js";

const ROUTES = {
  home, welcome, timetable, rooms, locations, exams, notices, syllabus, papers, faculty, teachers,
  students: directory, downloads, ask, settings, tools
};
const TITLES = {
  home: "Home", welcome: "Welcome", timetable: "Timetable", rooms: "Rooms", locations: "Locations", exams: "Date sheets",
  notices: "Notices & holidays", syllabus: "Syllabus", papers: "Papers", faculty: "Faculty", teachers: "Teachers & mentors",
  students: "Student directory", downloads: "Downloads & links", ask: "Ask Pulse", settings: "Settings", tools: "Study tools"
};

const $view = () => document.getElementById("view");
const $sidebar = () => document.getElementById("sidebar");
const $scrim = () => document.getElementById("navScrim");

/* ---------- Theme ---------- */
const media = window.matchMedia?.("(prefers-color-scheme: dark)");
function resolvedTheme() {
  const pref = store.get().settings?.theme || "auto";
  if (pref === "dark") return "dark";
  if (pref === "light") return "light";
  return media?.matches ? "dark" : "light";
}
function applyTheme() {
  const settings = store.get().settings || {};
  const pref = settings.theme || "auto";
  const accent = ACCENTS.includes(settings.accent) ? settings.accent : "indigo";
  const motion = MOTIONS.includes(settings.motion) ? settings.motion : "auto";
  const resolved = resolvedTheme();
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = accent;
  document.documentElement.dataset.motion = motion;
  const btn = document.getElementById("themeBtn");
  if (btn) {
    btn.innerHTML = icon(resolved === "dark" ? "sun" : "moon", 18);
    btn.setAttribute("aria-label", `Switch theme (currently ${pref} → ${resolved}). Click to toggle light/dark.`);
    btn.title = `Theme: ${pref}${pref === "auto" ? ` (${resolved})` : ""} — click to toggle`;
  }
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", resolved === "dark" ? "#0a0f1c" : "#f3f3ed");
  });
}
function toggleTheme() {
  const resolved = resolvedTheme();
  store.update({ settings: { theme: resolved === "dark" ? "light" : "dark" } });
  applyTheme();
}
media?.addEventListener?.("change", () => { if ((store.get().settings?.theme || "auto") === "auto") applyTheme(); });

/* ---------- Shell ---------- */
function navItem(id, label, iconName, { badge = "" } = {}) {
  return `<a class="nav-item" data-nav="${id}" href="#/${id === "students" ? "students" : id}">
    <span class="ico">${icon(iconName, 18)}</span><span>${esc(label)}</span>${badge ? `<span class="nav-badge">${esc(badge)}</span>` : ""}
  </a>`;
}

function renderShell() {
  const sidebar = $sidebar();
  const noticesCount = data.notices?.notices?.length || 0;
  sidebar.innerHTML = `
    <a class="brand" href="#/home" aria-label="GNDEC Pulse home">
      ${brandMark(40, "shell")}
      <span><span class="brand-name" style="display:block">GNDEC Pulse</span><span class="brand-tag" style="display:block">Campus, in rhythm</span></span>
    </a>
    <nav class="nav-group" aria-label="Campus">
      <div class="nav-label">Campus</div>
      ${navItem("home", "Home", "home")}
      ${navItem("timetable", "Timetable", "calendar")}
      ${navItem("rooms", "Rooms", "building")}
      ${navItem("locations", "Locations", "pin")}
      ${navItem("exams", "Date sheets", "clipboard")}
      ${navItem("notices", "Notices & holidays", "bell", { badge: noticesCount ? String(noticesCount) : "" })}
    </nav>
    <nav class="nav-group" aria-label="Study">
      <div class="nav-label">Study</div>
      ${navItem("tools", "Study tools", "check")}
      ${navItem("syllabus", "Syllabus", "book")}
      ${navItem("papers", "Papers", "file")}
      ${navItem("faculty", "Faculty", "users")}
      ${navItem("teachers", "Teachers & mentors", "idcard")}
      ${navItem("students", "Students", "idcard")}
      ${navItem("downloads", "Downloads", "download")}
    </nav>
    <nav class="nav-group" aria-label="Assistant">
      <div class="nav-label">Assistant</div>
      ${navItem("ask", "Ask Pulse", "sparkles")}
    </nav>
    <div class="sidebar-foot">
      <button class="btn btn-outline btn-sm" type="button" id="installBtn" hidden>${icon("download", 14)} Install app</button>
      <button class="side-profile" type="button" id="sideProfile" aria-label="Open profile"></button>
      <div class="row between" style="padding:0 6px">
        <a class="small" href="#/settings" style="color:var(--text-2);font-weight:600">${icon("settings", 13)} Settings</a>
        <span class="tiny faint">v${esc(data.meta?.version || "1.0.0")}</span>
      </div>
      <div class="side-note">Built from official GNDEC data. Profile stays in this browser.</div>
    </div>`;

  const bottom = document.getElementById("bottomNav");
  bottom.innerHTML = `
    <a href="#/home" data-nav="home">${icon("home", 19)}<span>Home</span></a>
    <a href="#/timetable" data-nav="timetable">${icon("calendar", 19)}<span>Timetable</span></a>
    <a href="#/rooms" data-nav="rooms">${icon("building", 19)}<span>Rooms</span></a>
    <a href="#/ask" data-nav="ask">${icon("sparkles", 19)}<span>Ask</span></a>
    <button type="button" id="moreBtn" aria-label="Open navigation menu">${icon("menu", 19)}<span>More</span></button>`;

  const menuBtn = document.getElementById("menuBtn");
  menuBtn.innerHTML = icon("menu", 18);
  menuBtn.setAttribute("aria-label", "Open navigation menu");
  menuBtn.setAttribute("aria-controls", "sidebar");
  menuBtn.setAttribute("aria-expanded", "false");
  menuBtn.addEventListener("click", openSidebar);
  document.getElementById("moreBtn").addEventListener("click", openSidebar);
  document.getElementById("sideProfile").addEventListener("click", () => {
    const p = store.get().profile;
    navigate(p ? "welcome?edit=1" : "welcome");
    closeSidebar();
  });
  document.getElementById("installBtn").addEventListener("click", () => { window.gndecPulseInstall?.(); });
  hydrateStaticIcons();
  updateProfileUI();
}

function syncSidebarA11y() {
  const sb = $sidebar();
  if (!sb) return;
  const narrow = Boolean(window.matchMedia?.("(max-width: 1024px)").matches);
  const open = sb.classList.contains("open");
  if (!narrow) {
    sb.removeAttribute("inert");
    sb.removeAttribute("aria-hidden");
    const sc = $scrim(); if (sc) sc.hidden = true;
    return;
  }
  if (open) {
    sb.removeAttribute("inert");
    sb.removeAttribute("aria-hidden");
  } else {
    sb.setAttribute("inert", "");
    sb.setAttribute("aria-hidden", "true");
  }
  const sc = $scrim(); if (sc) sc.hidden = !open;
}

function openSidebar() {
  const sb = $sidebar();
  if (!sb) return;
  sb.classList.add("open");
  const sc = $scrim(); if (sc) sc.hidden = false;
  document.body.classList.add("nav-open");
  syncSidebarA11y();
  document.getElementById("menuBtn")?.setAttribute("aria-expanded", "true");
  setTimeout(() => { if (sb.classList.contains("open")) sb.querySelector("a, button")?.focus?.({ preventScroll: true }); }, 30);
}
function closeSidebar() {
  const sb = $sidebar();
  const wasOpen = Boolean(sb?.classList.contains("open"));
  sb?.classList.remove("open");
  const sc = $scrim(); if (sc) sc.hidden = true;
  document.body.classList.remove("nav-open");
  document.getElementById("menuBtn")?.setAttribute("aria-expanded", "false");
  syncSidebarA11y();
  if (wasOpen && !document.querySelector(".modal-backdrop") && window.matchMedia?.("(max-width: 1024px)").matches) {
    setTimeout(() => { document.getElementById("menuBtn")?.focus?.({ preventScroll: true }); }, 0);
  }
}

function updateProfileUI() {
  const s = store.get();
  const p = s.profile;
  const chip = document.getElementById("profileChip");
  if (chip) {
    chip.innerHTML = `<span class="avatar">${esc(profileInitials(p))}</span><span class="profile-chip-text">${esc(p ? (p.name || "My profile") : "Guest · Set up")}</span>`;
    chip.title = p ? `Edit profile — ${profileTitle(p)}` : "Set up your profile";
  }
  const side = document.getElementById("sideProfile");
  if (side) {
    side.innerHTML = `<span class="avatar">${esc(profileInitials(p))}</span><span class="grow" style="min-width:0"><span class="side-profile-name" style="display:block">${esc(p ? profileTitle(p) : "Guest explorer")}</span><span class="side-profile-sub" style="display:block">${esc(p ? `${p.branch || ""} · Sem ${p.semester || "—"} · ${p.group || p.subsection || "group not set"}` : "Set up your section & semester")}</span></span>${icon("chevronRight", 15)}`;
  }
}

function setActiveNav(path) {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    const active = el.dataset.nav === path;
    el.classList.toggle("active", active);
    if (active) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
  });
}

function updateOfflinePill() {
  const pill = document.getElementById("offlinePill");
  if (pill) pill.hidden = navigator.onLine;
}
let scrollTicking = false;
function updateScrollUI() {
  scrollTicking = false;
  const y = window.scrollY || window.pageYOffset || 0;
  const bar = document.getElementById("topbar");
  if (bar) bar.classList.toggle("is-scrolled", y > 4);
  const progress = document.getElementById("scrollProgress");
  if (progress) {
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    const p = Math.max(0, Math.min(1, y / max));
    progress.style.transform = `scaleX(${p.toFixed(4)})`;
  }
  const toTop = document.getElementById("toTop");
  if (toTop) {
    let show = y > 520;
    // Never float over the Ask composer's send button.
    const composer = document.getElementById("askForm");
    if (show && composer) {
      const r = composer.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) show = false;
    }
    if (toTop.hidden === show) toTop.hidden = !show;
    toTop.classList.toggle("is-visible", show);
  }
}
function updateTopbarShadow() { updateScrollUI(); }
function onScrollUI() {
  if (scrollTicking) return;
  scrollTicking = true;
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(updateScrollUI);
  else updateScrollUI();
}
window.addEventListener("online", () => { updateOfflinePill(); toast("Back online", "success"); maybeCheckUpdates(true); });
window.addEventListener("offline", () => { updateOfflinePill(); toast("You're offline — cached data still works"); });
window.addEventListener("scroll", onScrollUI, { passive: true });
window.addEventListener("resize", onScrollUI, { passive: true });

/* ---------- Top-bar date & time (India Standard Time) ---------- */
let topClockTimer = null;
function updateTopClock() {
  const root = document.getElementById("topClock");
  if (!root) return;
  const c = indiaClockParts();
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el && el.textContent !== value) el.textContent = value;
  };
  setText("topWeekday", `${c.weekday}, `);
  setText("topDay", c.day);
  setText("topMonth", c.month);
  setText("topYear", ` ${c.year}`);
  setText("topHM", c.hm);
  setText("topSec", c.seconds);
  setText("topAp", c.period);
  const dateEl = document.getElementById("topDate");
  if (dateEl) dateEl.dateTime = c.isoDate;
  const timeEl = document.getElementById("topHM");
  if (timeEl) timeEl.dateTime = c.iso;
  const title = `${c.date} · ${c.fullTime} — campus time`;
  if (root.title !== title) root.title = title;
}
function startTopClock() {
  updateTopClock();
  if (topClockTimer) return;
  topClockTimer = window.setInterval(() => { if (!document.hidden) updateTopClock(); }, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updateTopClock(); });
}

/* ---------- Command palette ---------- */
let paletteOpen = false;
let paletteIndex = 0;
let paletteItems = [];
let palettePreviousFocus = null;

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

function closePalette(restoreFocus = true) {
  document.getElementById("paletteRoot")?.remove();
  paletteOpen = false;
  paletteItems = [];
  const prev = palettePreviousFocus;
  palettePreviousFocus = null;
  if (restoreFocus && prev && prev.isConnected && typeof prev.focus === "function") {
    setTimeout(() => { try { prev.focus({ preventScroll: true }); } catch { /* ignore */ } }, 0);
  }
}

function paletteActions() {
  const actions = [
    { title: "Toggle light / dark theme", sub: "Switch appearance now", kind: "Action", icon: resolvedTheme() === "dark" ? "sun" : "moon", action: () => { toggleTheme(); toast(`Theme: ${resolvedTheme()}`, "success"); } },
    { title: "Cycle accent palette", sub: "Try the next gradient colour combination", kind: "Action", icon: "sparkles", action: () => {
      const current = store.get().settings?.accent || "indigo";
      const next = ACCENTS[(ACCENTS.indexOf(current) + 1) % ACCENTS.length] || "indigo";
      store.update({ settings: { accent: next } });
      applyTheme();
      toast(`Accent palette: ${next}`, "success");
    } },
    { title: "Share this view", sub: "Use your device share sheet or copy the link", kind: "Action", icon: "share", action: async () => {
      const url = location.href;
      if (navigator.share) {
        try { await navigator.share({ title: document.title, url }); return; } catch (err) { if (err?.name === "AbortError") return; }
      }
      const ok = await copyToClipboard(url);
      toast(ok ? "View link copied" : "Couldn't copy link", ok ? "success" : "error");
    } },
    { title: "Copy link to this view", sub: "Copy the current Pulse location", kind: "Action", icon: "link", action: async () => { const ok = await copyToClipboard(location.href); toast(ok ? "View link copied" : "Couldn't copy link", ok ? "success" : "error"); } },
    { title: "Check for updates", sub: "Check the app shell and data snapshot for a newer release", kind: "Action", icon: "refresh", action: async () => { await window.gndecPulseCheckUpdates?.({ manual: true }); } },
    { title: "Refresh offline cache", sub: "Re-download the official snapshot when online", kind: "Action", icon: "refresh", action: async () => {
      if (typeof window.gndecPulseRefreshCache !== "function") { toast("Offline refresh is unavailable right now", "error"); return; }
      toast("Refreshing offline cache…");
      const res = await window.gndecPulseRefreshCache();
      if (res?.ok) toast(`Offline cache refreshed (${res.updated || 0} files)`, "success");
      else toast("Some files couldn't refresh — you may be offline", "error");
    } }
  ];
  if (deferredPrompt) {
    actions.splice(2, 0, { title: "Install GNDEC Pulse", sub: "Add Pulse to your device as an app", kind: "Action", icon: "download", action: async () => { await window.gndecPulseInstall?.(); } });
  }
  return actions;
}

function openPalette(prefill = "") {
  closePalette(false);
  paletteOpen = true;
  paletteIndex = 0;
  const active = document.activeElement;
  palettePreviousFocus = active && active !== document.body && typeof active.focus === "function" ? active : null;
  const root = document.createElement("div");
  root.id = "paletteRoot";
  root.className = "modal-backdrop palette-backdrop";
  root.innerHTML = `<div class="palette" role="dialog" aria-modal="true" aria-label="Search GNDEC Pulse">
    <div class="palette-input-row">${icon("search", 18)}<input id="paletteInput" type="text" role="combobox" aria-expanded="true" aria-controls="paletteResults" aria-autocomplete="list" placeholder="Search classes, rooms, papers, faculty… or ask a question" autocomplete="off" spellcheck="false" value="${esc(prefill)}" aria-label="Search or ask Pulse" /><button class="palette-close" id="paletteClose" type="button" aria-label="Close search">${icon("x", 16)}</button></div>
    <div class="palette-results" id="paletteResults" role="listbox" aria-label="Search results"></div>
    <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
  </div>`;
  document.body.appendChild(root);
  const input = root.querySelector("#paletteInput");
  root.addEventListener("mousedown", (e) => { if (e.target === root) closePalette(); });
  root.querySelector("#paletteClose")?.addEventListener("click", () => closePalette());
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const focusables = [...root.querySelectorAll('button:not([disabled]), input:not([disabled])')].filter((el) => el.getClientRects().length > 0);
    if (!focusables.length) { e.preventDefault(); input.focus(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === input)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  const renderResults = () => {
    const q = input.value.trim();
    const box = root.querySelector("#paletteResults");
    if (!box) return;
    paletteItems = [];
    if (!q) {
      const groups = [];
      const recent = (store.get().recent || []).filter((r) => r && r.title && r.href).slice(0, 4);
      if (recent.length) {
        groups.push({ label: "Recent", items: recent.map((r) => ({ title: r.title, sub: "Recently visited", kind: r.type === "page" ? "Page" : "Recent", href: r.href, icon: "clock" })) });
      }
      groups.push({
        label: "Jump to",
        items: ["home", "timetable", "rooms", "locations", "exams", "notices", "tools", "syllabus", "papers", "faculty", "teachers", "students", "downloads", "ask", "settings"].map((id) => ({
          title: TITLES[id], sub: id === "ask" ? "Deterministic campus assistant" : id === "students" ? "First-year roster & roll numbers" : id === "tools" ? "Attendance, free sections & calendar export" : `Open ${TITLES[id].toLowerCase()}`, kind: "Page", href: `#/${id}`, icon: id === "ask" ? "sparkles" : "arrowRight"
        }))
      });
      groups.push({ label: "Quick actions", items: paletteActions() });
      box.innerHTML = renderPaletteGroups(groups);
      paletteItems = groups.flatMap((g) => g.items);
      paletteIndex = 0;
      paintPaletteSelection(root);
      return;
    }
    const flat = searchAll(q, { limitPerGroup: 6 });
    const askItem = { title: looksLikeQuestion(q) || flat.length === 0 ? `Ask Pulse: “${q}”` : `Ask Pulse about “${q}”`, sub: "Deterministic, source-cited answer — no LLM", kind: "Ask", href: `#/ask?q=${encodeURIComponent(q)}`, icon: "sparkles" };
    // group flat
    const byGroup = new Map();
    for (const it of flat) {
      if (!byGroup.has(it.group)) byGroup.set(it.group, []);
      byGroup.get(it.group).push(it);
    }
    const askFirst = looksLikeQuestion(q) || flat.length === 0;
    const assistantGroup = { label: "Assistant", items: [askItem] };
    const groups = askFirst ? [assistantGroup, ...[...byGroup.entries()].map(([label, items]) => ({ label, items }))]
      : [...[...byGroup.entries()].map(([label, items]) => ({ label, items })), assistantGroup];
    box.innerHTML = renderPaletteGroups(groups);
    paletteItems = groups.flatMap((g) => g.items);
    paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));
    paintPaletteSelection(root);
  };

  input.addEventListener("input", () => { paletteIndex = 0; renderResults(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); paletteIndex = Math.min(paletteItems.length - 1, paletteIndex + 1); paintPaletteSelection(root); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); paintPaletteSelection(root); }
    else if (e.key === "Enter") { e.preventDefault(); activatePaletteItem(root, paletteIndex); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePalette(); }
  });
  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-pi]");
    if (el) activatePaletteItem(root, Number(el.dataset.pi));
  });
  renderResults();
  setTimeout(() => { input.focus(); }, 20);
}

function renderPaletteGroups(groups) {
  let idx = 0;
  return groups.map((g) => `<div class="palette-group-label" role="presentation">${esc(g.label)}</div>${g.items.map((it) => {
    const i = idx++;
    return `<button type="button" class="palette-item" role="option" aria-selected="false" id="palette-opt-${i}" data-pi="${i}">
      <span class="pi-ico">${icon(it.icon || "arrowRight", 16)}</span>
      <span class="grow"><span class="pi-title" style="display:block">${esc(it.title)}</span>${it.sub ? `<span class="pi-sub" style="display:block">${esc(it.sub)}</span>` : ""}</span>
      <span class="pi-kind">${esc(it.kind || "")}${it.external ? " ↗" : ""}</span>
    </button>`;
  }).join("")}`).join("");
}

function paintPaletteSelection(root) {
  let activeId = "";
  root.querySelectorAll("[data-pi]").forEach((el) => {
    const active = Number(el.dataset.pi) === paletteIndex;
    el.classList.toggle("active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) { activeId = el.id; el.scrollIntoView({ block: "nearest" }); }
  });
  const input = root.querySelector("#paletteInput");
  if (input) {
    if (activeId) input.setAttribute("aria-activedescendant", activeId);
    else input.removeAttribute("aria-activedescendant");
  }
}

function activatePaletteItem(root, idx) {
  const it = paletteItems[idx];
  if (!it) return;
  closePalette();
  if (typeof it.action === "function") {
    Promise.resolve().then(() => it.action()).catch(() => toast("That action couldn't be completed", "error"));
    return;
  }
  if (it.href?.startsWith("#/")) {
    navigate(it.href.slice(2));
  } else if (it.href) {
    const href = safeUrl(it.href);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  }
}

/* ---------- Global key handling ---------- */
document.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === "k") {
    e.preventDefault();
    if (paletteOpen) closePalette(); else openPalette();
    return;
  }
  if (key === "escape") {
    if (paletteOpen) { closePalette(); return; }
    if ($sidebar()?.classList.contains("open")) { closeSidebar(); return; }
  }
  if (e.key === "/" && !paletteOpen) {
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag !== "input" && tag !== "textarea" && tag !== "select" && !document.activeElement?.isContentEditable) {
      e.preventDefault();
      openPalette("/");
      setTimeout(() => { const i = document.getElementById("paletteInput"); if (i) { i.value = ""; i.dispatchEvent(new Event("input")); } }, 0);
    }
  }
});

/* ---------- PWA ---------- */
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const b = document.getElementById("installBtn");
  if (b) b.hidden = false;
});
window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  const b = document.getElementById("installBtn");
  if (b) b.hidden = true;
  toast("GNDEC Pulse installed", "success");
});
window.gndecPulseInstall = async () => {
  if (!deferredPrompt) {
    toast("Open your browser menu → Install app / Add to Home Screen");
    return false;
  }
  deferredPrompt.prompt();
  try { await deferredPrompt.userChoice; } catch { /* ignore */ }
  deferredPrompt = null;
  const b = document.getElementById("installBtn");
  if (b) b.hidden = true;
  return true;
};

window.gndecPulseRefreshCache = async () => {
  const names = ["meta", "timetable", "notices", "campus", "datesheet", "syllabus", "first-year", "faculty", "papers-official", "paper-archive", "roster", "locations", "college", "exam-notices", "room-timetables"];
  let swResult = null;
  if (navigator.serviceWorker?.controller) {
    swResult = await new Promise((resolve) => {
      let done = false;
      const finish = (value) => { if (!done) { done = true; clearTimeout(timer); resolve(value); } };
      const ch = new MessageChannel();
      ch.port1.onmessage = (ev) => finish(ev.data || null);
      const timer = setTimeout(() => finish(null), 20000);
      try { navigator.serviceWorker.controller.postMessage({ type: "REFRESH_CACHE" }, [ch.port2]); } catch { finish(null); }
    });
  }
  // Also force a network revalidation of the JSON snapshot into the HTTP cache.
  const results = await Promise.allSettled(names.map((n) => fetch(`data/${n}.json`, { cache: "reload" }).then((r) => r.ok)));
  const dataUpdated = results.filter((r) => r.status === "fulfilled" && r.value === true).length;
  const dataFailed = results.length - dataUpdated;
  const updated = (swResult?.updated || 0) + dataUpdated;
  const total = (swResult?.total || 0) + names.length;
  const failed = dataFailed + (swResult ? (swResult.failed || 0) : 0);
  // A controlled page that never received the worker's acknowledgement did
  // not confirm the refresh: treat it as not ok instead of silently passing.
  const swOk = swResult ? swResult.ok === true : !navigator.serviceWorker?.controller;
  const ok = dataFailed === 0 && swOk;
  const at = new Date().toISOString();
  if (ok) store.update({ settings: { lastCacheRefresh: at } });
  return { ok, updated, failed, total, dataUpdated, dataFailed, sw: swResult, at };
};

let swUpdateNotified = false;
let dataUpdateAvailable = false;
let lastUpdateCheck = 0;
let updateApplyStarted = false;
let updateFallbackShown = false;
let updateReloadTimer = null;
let updateTarget = "";

/* A broken cache refresh or a still-stale SW cache must never trap the page
   in a reload loop. Each automatic reload records its target in a session guard
   (with a storage fallback) so the same update is never auto-applied twice in a
   row; if it still looks pending after the reload, the manual Reload pill is
   shown instead. */
const UPDATE_GUARD_KEY = "gndec-pulse:update-guard";
const AUTO_RELOAD_COOLDOWN_MS = 90 * 1000;
const AUTO_RELOAD_TARGET_MS = 24 * 60 * 60 * 1000;

function readUpdateGuard() {
  for (const storage of [globalThis.sessionStorage, globalThis.localStorage]) {
    try {
      const raw = storage?.getItem?.(UPDATE_GUARD_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") return parsed;
    } catch { /* storage blocked or malformed */ }
  }
  return null;
}

function markUpdateAttempt(target) {
  const value = JSON.stringify({ target: String(target || "update"), at: Date.now() });
  for (const storage of [globalThis.sessionStorage, globalThis.localStorage]) {
    try { storage?.setItem?.(UPDATE_GUARD_KEY, value); return; } catch { /* try next storage */ }
  }
}

function autoReloadAllowed(target) {
  const last = readUpdateGuard();
  if (!last) return true;
  const at = Number(last.at) || 0;
  const age = Date.now() - at;
  if (!Number.isFinite(age) || age < 0) return true;
  if (age < AUTO_RELOAD_COOLDOWN_MS) return false;
  if (last.target === String(target || "update") && age < AUTO_RELOAD_TARGET_MS) return false;
  return true;
}

/* The newest meta builtAt actually present in any Cache Storage bucket. Used to
   confirm a warmed snapshot really landed before reloading into it. */
async function cachedSnapshotBuiltAt() {
  if (typeof caches === "undefined" || typeof caches.keys !== "function" || typeof caches.open !== "function") return null;
  try {
    const keys = await caches.keys();
    let newest = null;
    for (const key of keys) {
      const cache = await caches.open(key);
      const res = await cache.match("data/meta.json");
      if (!res || !res.ok) continue;
      try {
        const meta = await res.json();
        const ms = Date.parse(meta?.builtAt || "");
        if (Number.isFinite(ms) && (newest === null || ms > newest)) newest = ms;
      } catch { /* malformed cached meta */ }
    }
    return newest;
  } catch { return null; }
}

function updateAutoReloadBlocked() {
  if (document.querySelector("#modalRoot .modal-backdrop, #paletteRoot.modal-backdrop")) return true;
  const el = document.activeElement;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = String(el.getAttribute("type") || "text").toLowerCase();
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return false;
}

function revealUpdateFallback() {
  const pill = document.getElementById("updatePill");
  if (!pill) return;
  pill.hidden = false;
  pill.disabled = false;
  pill.textContent = dataUpdateAvailable ? "New data — reload" : "Reload to update";
  pill.title = dataUpdateAvailable
    ? "A newer data snapshot is available — reload to apply it"
    : "A newer app version is ready — reload to apply it";
}

function showUpdateReady(mode = "sw", target = "") {
  if (mode === "data") dataUpdateAvailable = true;
  const resolvedTarget = String(target || (mode === "data" ? "data" : "sw"));
  updateTarget = resolvedTarget;
  if (updateApplyStarted) return;
  if (updateFallbackShown) { revealUpdateFallback(); return; }
  if (!autoReloadAllowed(resolvedTarget)) {
    // We already auto-reloaded for this update once; never loop. Let the user
    // apply it deliberately with the Reload pill instead.
    updateFallbackShown = true;
    revealUpdateFallback();
    if (!swUpdateNotified) {
      swUpdateNotified = true;
      toast("An update is ready — tap Reload to update", "success");
    }
    return;
  }
  if (updateAutoReloadBlocked()) {
    updateFallbackShown = true;
    revealUpdateFallback();
    if (!swUpdateNotified) {
      swUpdateNotified = true;
      toast("An update is ready — finish what you're doing, then tap Reload", "success");
    }
    return;
  }
  updateApplyStarted = true;
  swUpdateNotified = true;
  toast(dataUpdateAvailable ? "New GNDEC data found — updating automatically…" : "A new GNDEC Pulse version found — updating automatically…", "success");
  applyUpdate({ auto: true });
}

async function warmUpdateCache() {
  if (!dataUpdateAvailable || typeof window.gndecPulseRefreshCache !== "function") return true;
  let result = null;
  try {
    result = await window.gndecPulseRefreshCache();
  } catch { return false; }
  // For a data update, only proceed when the cached snapshot actually holds the
  // newer builtAt we detected — a timed-out or ignored refresh must not reload
  // into the same stale cache again.
  const wanted = Date.parse(updateTarget || "");
  if (Number.isFinite(wanted)) {
    const cachedMs = await cachedSnapshotBuiltAt();
    if (cachedMs !== null) return cachedMs >= wanted;
  }
  return !result || result.ok !== false;
}

async function applyUpdate({ auto = false } = {}) {
  const pill = document.getElementById("updatePill");
  if (updateReloadTimer) { clearTimeout(updateReloadTimer); updateReloadTimer = null; }
  updateApplyStarted = true;
  if (pill) {
    if (auto) pill.hidden = true;
    else { pill.disabled = true; pill.textContent = "Updating…"; }
  }
  const ready = await warmUpdateCache();
  if (!ready) {
    updateApplyStarted = false;
    updateFallbackShown = true;
    revealUpdateFallback();
    toast(auto ? "Couldn't prepare the update — tap Reload to try again" : "Couldn't refresh the update data — check your connection and tap Reload again", "error");
    return;
  }
  if (auto && updateAutoReloadBlocked()) {
    updateApplyStarted = false;
    updateFallbackShown = true;
    revealUpdateFallback();
    toast("Update ready — tap Reload when you're done", "success");
    return;
  }
  try {
    if (typeof location === "undefined" || typeof location.reload !== "function") throw new Error("reload unavailable");
    markUpdateAttempt(updateTarget || (dataUpdateAvailable ? "data" : "sw"));
    location.reload();
    // If the browser blocks or delays reload, reveal the manual fallback instead.
    updateReloadTimer = window.setTimeout(() => {
      updateReloadTimer = null;
      updateApplyStarted = false;
      updateFallbackShown = true;
      revealUpdateFallback();
      if (auto) toast("Automatic reload didn't run — tap Reload to update", "success");
    }, 4000);
  } catch {
    updateApplyStarted = false;
    updateFallbackShown = true;
    revealUpdateFallback();
    toast("Automatic reload couldn't run — tap Reload to update", "error");
  }
}

async function checkForUpdates({ manual = false } = {}) {
  const currentBuiltAt = data.meta?.builtAt || null;
  const currentMs = currentBuiltAt ? Date.parse(currentBuiltAt) : 0;
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  let remoteBuiltAt = null;
  let remoteSource = null;
  let remoteFreshness = null;
  let dataNewer = false;
  let swWaiting = false;
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration?.();
      if (reg) {
        if (reg.waiting) swWaiting = true;
        try { await reg.update(); } catch { /* offline or blocked */ }
        if (reg.waiting) swWaiting = true;
      }
    } catch { /* ignore */ }
  }
  if (!offline) {
    try {
      const res = await fetch(`data/meta.json?pulse-check=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        remoteSource = res.headers?.get?.("X-Pulse-Data-Source") || null;
        const remote = await res.json();
        remoteBuiltAt = remote?.builtAt || null;
        remoteFreshness = remote?.freshness && typeof remote.freshness === "object" ? remote.freshness : null;
        const remoteMs = remoteBuiltAt ? Date.parse(remoteBuiltAt) : 0;
        if (Number.isFinite(remoteMs) && remoteMs > currentMs) dataNewer = true;
      }
    } catch { /* offline or network failure */ }
  }
  if (swWaiting || dataNewer) showUpdateReady(dataNewer ? "data" : "sw", dataNewer ? (remoteBuiltAt || "data") : "sw");
  const result = {
    ok: !offline && remoteBuiltAt != null,
    dataNewer, swWaiting, offline,
    updateAuto: updateApplyStarted && !updateFallbackShown,
    updateBlocked: updateFallbackShown,
    currentBuiltAt, remoteBuiltAt,
    remoteSource, remoteFreshness,
    checkedAt: new Date().toISOString()
  };
  if (manual) {
    if (offline) toast("You're offline — update checks need a connection", "error");
    else if (updateFallbackShown) toast("An update is ready — tap the Reload button at the top", "success");
    else if (dataNewer || swWaiting) toast("Update found — reloading automatically…", "success");
    else if (result.ok) toast("Pulse is up to date with the latest snapshot", "success");
    else toast("Couldn't check for updates right now", "error");
  }
  return result;
}
window.gndecPulseCheckUpdates = checkForUpdates;
window.gndecPulseApplyUpdate = () => applyUpdate({ auto: false });

function maybeCheckUpdates(force = false) {
  const now = Date.now();
  if (!force && now - lastUpdateCheck < 5 * 60 * 1000) return;
  lastUpdateCheck = now;
  checkForUpdates().catch(() => {});
}

function startUpdateWatcher() {
  window.setTimeout(() => maybeCheckUpdates(true), 3500);
  window.setInterval(() => { if (!document.hidden) maybeCheckUpdates(); }, 10 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) maybeCheckUpdates(); });
}

function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) { hadController = true; return; }
    showUpdateReady();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      if (reg.waiting) showUpdateReady();
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) showUpdateReady();
        });
      });
    }).catch((err) => console.warn("Service worker registration failed:", err));
  });
}

/* ---------- Boot ---------- */
function showFatal(title, message) {
  const v = $view();
  v.innerHTML = `<div class="page"><div class="card"><div class="empty"><span class="empty-ico">${icon("alert", 24)}</span><strong>${esc(title)}</strong><p>${esc(message)}</p><button class="btn btn-primary" type="button" id="retryBoot">${icon("refresh", 15)} Try again</button></div></div></div>`;
  v.querySelector("#retryBoot")?.addEventListener("click", () => boot());
}

async function boot() {
  try {
    const view = $view();
    if (!view.querySelector(".boot-splash")) {
      view.innerHTML = `<div class="loading-page" aria-label="Loading GNDEC Pulse"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>`;
    }
    await loadCore();

    // Register routes
    for (const [path, mod] of Object.entries(ROUTES)) registerRoute(path, mod);

    // Sidebar scrim
    $scrim()?.addEventListener("click", closeSidebar);

    renderShell();
    syncSidebarA11y();
    applyTheme();
    updateOfflinePill();
    updateTopbarShadow();
    startTopClock();
    document.getElementById("updatePill")?.addEventListener("click", () => { window.gndecPulseApplyUpdate?.(); });
    window.addEventListener("resize", syncSidebarA11y);
    window.addEventListener("pulse:open-palette", () => { if (!paletteOpen) openPalette(); });

    // Topbar actions
    document.getElementById("omniBtn")?.addEventListener("click", () => openPalette());
    document.getElementById("themeBtn")?.addEventListener("click", toggleTheme);
    document.getElementById("profileChip")?.addEventListener("click", () => {
      const p = store.get().profile;
      navigate(p ? "welcome?edit=1" : "welcome");
    });
    document.getElementById("toTop")?.addEventListener("click", () => {
      const reduce = store.get().settings?.motion === "reduce" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      $view()?.focus({ preventScroll: true });
    });
    window.addEventListener("pageshow", updateScrollUI);

    store.subscribe(() => { applyTheme(); updateProfileUI(); });

    // Skip link should move focus, not change the route hash.
    document.querySelector(".skip-link")?.addEventListener("click", (e) => {
      e.preventDefault();
      $view()?.focus({ preventScroll: false });
    });

    // Always start on the saved start view (or home) if no hash
    if (!location.hash || location.hash === "#" || location.hash === "#/") {
      const s = store.get();
      const preferred = s.settings?.startView;
      const initial = !s.onboarded && !s.profile ? "welcome" : (START_VIEWS.includes(preferred) ? preferred : "home");
      try { history.replaceState(null, "", `#/${initial}`); } catch { location.hash = `#/${initial}`; }
    }

    const hooks = {
      onBeforeRoute(parsed) {
        closeSidebar();
        const s = store.get();
        if (!s.onboarded && !s.profile && parsed.path !== "welcome") {
          // First visit: onboard first, unless guest was chosen (onboarded=true).
          navigate("welcome", { replace: true });
          return false;
        }
        if (parsed.path !== "welcome" && document.body.classList.contains("is-welcome")) {
          document.body.classList.remove("is-welcome");
        }
        setActiveNav(parsed.path);
        document.title = parsed.path === "home" ? "GNDEC Pulse — Campus, in rhythm" : `${TITLES[parsed.path] || "GNDEC Pulse"} · GNDEC Pulse`;
      },
      onAfterRoute(parsed) {
        if (parsed.path !== "welcome" && document.body.classList.contains("is-welcome")) document.body.classList.remove("is-welcome");
        if (TITLES[parsed.path] && parsed.path !== "welcome") {
          pushRecent({ type: "page", id: parsed.path, title: TITLES[parsed.path], href: `#/${parsed.path}` });
        }
        const announcer = document.getElementById("routeAnnouncer");
        if (announcer && TITLES[parsed.path]) announcer.textContent = `${TITLES[parsed.path]} page loaded`;
        updateScrollUI();
        updateProfileUI();
        // Move focus to main for accessibility on route change (not on initial load noise)
        if (window.__pulseBooted) $view()?.focus({ preventScroll: true });
        window.__pulseBooted = true;
      }
    };

    const runRoute = () => {
      const reduce = store.get().settings?.motion === "reduce" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (typeof document.startViewTransition === "function" && !reduce) {
        try {
          document.startViewTransition(() => handleRoute($view(), hooks));
          return;
        } catch { /* fall through to instant navigation */ }
      }
      handleRoute($view(), hooks);
    };

    // Wrap view modules so welcome cleanup happens via hooks above
    await handleRoute($view(), hooks);
    window.addEventListener("hashchange", runRoute);
    startUpdateWatcher();
  } catch (err) {
    console.error("GNDEC Pulse failed to boot:", err);
    showFatal("Couldn't load the campus data", `The local JSON snapshot could not be read (${err?.message || err}). If you're offline for the first time, reconnect once so Pulse can cache the data.`);
  }
}

registerSW();
boot();
