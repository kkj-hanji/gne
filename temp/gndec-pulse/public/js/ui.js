/* DOM helpers, icons, modal, toast. No dependencies. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function safeUrl(url) {
  try {
    const u = new URL(String(url), location.href);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch { return ""; }
}

export function telHref(value) {
  const text = String(value || "").trim();
  if (!text || !/^[0-9+()\-.\s]+$/.test(text)) return "";
  const digits = text.replace(/[^0-9+]/g, "");
  return digits ? `tel:${digits}` : "";
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  building: '<path d="M4 21V6l8-3 8 3v15"/><path d="M9 21v-5h6v5"/><path d="M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16"/><path d="M8 7h8M8 11h6"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  idcard: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.3 1.7-2 3-2s2.4.7 3 2"/><path d="M14 10h4M14 14h3"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevronLeft: '<path d="m15 6-6 6 6 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11s-8-5-8-11a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sparkles: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m14 7 5 5-5 5"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m7 10 5-5 5 5"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 9v5M12 17h.01"/>',
  wifiOff: '<path d="M2 8.5a16 16 0 0 1 20 0"/><path d="M5 12a11 11 0 0 1 14 0"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/><path d="m3 3 18 18"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 21v-5h-5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/>',
  cap: '<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V17c3 2.5 9 2.5 12 0v-5.5"/><path d="M22 9v6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
  drive: '<path d="M8 3h8l5 9-4 7H7l-4-7z"/><path d="M8 3l4 7M16 3l-4 7M3 12h18"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3.5M8.5 21.5h7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'
};

export function icon(name, size = 18, cls = "") {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="icon ${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* Fill any static [data-icon] placeholders in the shell. */
export function hydrateStaticIcons(root = document) {
  $$("[data-icon]", root).forEach((el) => { el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size || 18)); });
}

export function brandMark(size = 40, idSuffix = "a") {
  return `<svg class="brand-mark" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="bm-${idSuffix}" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
        <stop stop-color="#5b54ea"/><stop offset="0.55" stop-color="#4c46d6"/><stop offset="1" stop-color="#0d9488"/>
      </linearGradient>
    </defs>
    <rect width="48" height="48" rx="15" fill="url(#bm-${idSuffix})"/>
    <path d="M9 26h8l3.4-9 5.4 16 3.6-9.5 2.2 2.5H39" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <circle cx="39" cy="26" r="2.6" fill="#9ff5e8"/>
  </svg>`;
}

/* ---------- Toast ---------- */
export function toast(message, kind = "") {
  const root = document.getElementById("toastRoot");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === "error" ? "alert" : kind === "success" ? "check" : "info", 16)}<span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(6px)"; el.style.transition = "all .2s"; }, 2800);
  setTimeout(() => el.remove(), 3100);
}

/* ---------- Modal ---------- */
let modalCleanup = null;
let modalPreviousFocus = null;
export function closeModal(restoreFocus = true) {
  const root = document.getElementById("modalRoot");
  if (root) root.innerHTML = "";
  document.body.style.overflow = "";
  if (modalCleanup) { modalCleanup(); modalCleanup = null; }
  const restore = modalPreviousFocus;
  modalPreviousFocus = null;
  if (restoreFocus && restore && restore.isConnected && typeof restore.focus === "function") {
    setTimeout(() => { try { restore.focus({ preventScroll: true }); } catch {} }, 0);
  }
}

export function openModal({ title = "", body = "", footer = "", wide = false, onMount = null, className = "" }) {
  closeModal(false);
  const active = document.activeElement;
  modalPreviousFocus = active && active !== document.body && typeof active.focus === "function" ? active : null;
  const root = document.getElementById("modalRoot");
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal ${wide ? "wide" : ""} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title || "Details")}" tabindex="-1">
        <div class="modal-head">
          <h2>${esc(title)}</h2>
          <button class="modal-close" type="button" data-modal-close aria-label="Close dialog">${icon("x", 18)}</button>
        </div>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-foot">${footer}</div>` : ""}
      </div>
    </div>`;
  document.body.style.overflow = "hidden";
  const backdrop = root.firstElementChild;
  const dialog = backdrop.querySelector(".modal");
  const focusable = () => [...dialog.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.getClientRects().length > 0 && !el.hasAttribute("hidden"));
  const onKey = (e) => {
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key !== "Tab") return;
    const items = focusable();
    if (!items.length) { e.preventDefault(); dialog.focus({ preventScroll: true }); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", onKey);
  modalCleanup = () => document.removeEventListener("keydown", onKey);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) closeModal(); });
  root.querySelector("[data-modal-close]")?.addEventListener("click", () => closeModal());
  if (onMount) onMount(dialog, closeModal);
  setTimeout(() => { (dialog.querySelector("[data-autofocus]") || dialog).focus({ preventScroll: true }); }, 30);
}

/* ---------- Small view helpers ---------- */
export function emptyState(title, text, iconName = "info", action = "") {
  return `<div class="empty"><span class="empty-ico">${icon(iconName, 22)}</span><strong>${esc(title)}</strong><p>${esc(text)}</p>${action}</div>`;
}

export function sourceLink(label, url, iconName = "external") {
  const href = safeUrl(url);
  if (!href) return `<span>${esc(label)}</span>`;
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon(iconName, 12)}</a>`;
}

export function dateBlock(iso) {
  const d = parseLocalDate(iso);
  if (!d) return `<span class="date-block"><span class="db-mon">—</span><span class="db-day">•</span></span>`;
  return `<span class="date-block"><span class="db-mon">${d.toLocaleString("en-IN", { month: "short" })}</span><span class="db-day">${d.getDate()}</span></span>`;
}

export function parseLocalDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value, opts = { day: "numeric", month: "short", year: "numeric" }) {
  const d = parseLocalDate(value);
  if (!d) return String(value || "");
  return d.toLocaleDateString("en-IN", opts);
}

export function initials(name) {
  const n = String(name || "").replace(/^(dr|mr|ms|mrs|er|prof)\.?\s+/i, "").trim();
  const parts = n.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

/* deterministic subject hue for timetable colours */
const HUES = [232, 174, 28, 340, 264, 200, 142, 16, 302, 96];
export function subjectHue(subject) {
  const s = String(subject || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const code = s.trim().toUpperCase();
  if (code === "MATH I" || code === "MATHS" || code.startsWith("MATH")) return 232;
  if (code.startsWith("PHYS")) return 174;
  if (code.startsWith("CHEM")) return 28;
  if (code.startsWith("ECON") || code.startsWith("HUM") || code.startsWith("ENGL")) return 340;
  if (code.includes("PROGRAMMING") || code.includes("COMPUTER") || code.includes("LAB")) return 264;
  return HUES[h % HUES.length];
}

export function debounce(fn, ms = 140) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function setHTML(el, html) { el.innerHTML = html; return el; }
