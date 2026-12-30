/**
 * GNDEC Pulse automatic data refresh.
 *
 * Lives outside temp/gndec-pulse so the Pulse app itself keeps no server or
 * Cloudflare references. The Worker cron and the repository refresh script
 * share these pure validation/merge helpers.
 *
 * Rules:
 *  - Never invent timetable, notice, holiday or student facts.
 *  - Keep the last verified snapshot when an official source fails.
 *  - The public notice feed contains official titles and links only; notice
 *    bodies, attachments and any student-identifying details are never copied.
 *  - One atomic snapshot is published to the separate PULSE_DATA KV namespace.
 */

import { OFFICIAL_NOTICES_URL, parseOfficialNoticeIndex } from "./official-notices.js";
import { fetchPtuHolidaySources } from "./ptu-holidays.js";

export const PULSE_APP_NAME = "GNDEC Pulse";
export const PULSE_APP_VERSION = "1.0.0";
export const PULSE_SCHEMA = 1;
export const PULSE_SNAPSHOT_KEY = "gndec-pulse:snapshot:v1";
export const PULSE_STATUS_KEY = "gndec-pulse:status:v1";
export const PULSE_HOLIDAY_SOURCES_KEY = "gndec-pulse:holiday-sources:v1";
export const PULSE_OVERLAY_FILES = Object.freeze(["meta.json", "notices.json", "campus.json", "room-timetables.json"]);
export const PULSE_OVERLAY_PATHS = Object.freeze(PULSE_OVERLAY_FILES.map((file) => `data/${file}`));
export const PULSE_CONFIGURED_KV_ID = "e4372e30c90f428e8651e30750035b4e";
export const PULSE_CRON = "17 */4 * * *";

const MAX_INDEX_BYTES = 20_000_000;
const NOTICE_KEYS = ["id", "title", "date", "displayDate", "url", "source", "author"];

const VOLATILE_KEY = /^(checkedAt|fetchedAt|seededAt|generatedAt|updatedAt|builtAt|publishedAt|lastRefreshAt|lastAttemptAt|lastSuccessAt|fetchStatus)$/i;

/** Stable comparison that ignores freshness timestamps. */
export function sameIgnoringFreshness(left, right) {
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      const out = {};
      for (const key of Object.keys(value).sort()) {
        if (VOLATILE_KEY.test(key) || /(?:CheckedAt|FetchedAt)$/i.test(key)) continue;
        out[key] = stable(value[key]);
      }
      return out;
    }
    return value;
  }
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

function isPublicHttpsUrl(raw) {
  try {
    const url = new URL(String(raw || ""));
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost")) return false;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
    return host.includes(".");
  } catch {
    return false;
  }
}

/**
 * Some college website notices link through an Outlook safe-link wrapper that
 * carries a tracking token (and sometimes an encoded third-party address). Keep
 * the published notice but resolve it to the real public https destination so
 * the tracker never reaches the app or its snapshot.
 */
function unwrapSafeNoticeUrl(raw) {
  const value = String(raw || "").trim();
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith(".safelinks.protection.outlook.com") && host !== "safelinks.protection.outlook.com") return value;
    let target = url.searchParams.get("url") || "";
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(target); i += 1) {
      try { target = decodeURIComponent(target); } catch { break; }
    }
    if (!isPublicHttpsUrl(target)) return "";
    const parsed = new URL(target);
    if (parsed.hostname.toLowerCase().endsWith("safelinks.protection.outlook.com")) return "";
    return parsed.toString();
  } catch {
    return value;
  }
}

function safeNoticeId(notice, title, date, url) {
  const candidate = String(notice.id || "").trim();
  if (candidate && candidate.length <= 140 && !/safelinks|protection\.outlook|%40|@/i.test(candidate)) return candidate;
  let hash = 2166136261;
  const basis = `${notice.source || ""}|${date}|${title}|${url}`;
  for (let i = 0; i < basis.length; i += 1) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `notice-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/** Keep only the public, non-sensitive notice fields exposed by Pulse. */
export function sanitizePulseNotice(notice) {
  if (!notice || typeof notice !== "object") return null;
  const title = String(notice.title || "").replace(/\s+/g, " ").trim().slice(0, 240);
  const url = unwrapSafeNoticeUrl(notice.url);
  if (!title || !isPublicHttpsUrl(url)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(notice.date || "")) ? String(notice.date) : "";
  const out = { id: safeNoticeId(notice, title, date, url), title, date };
  for (const key of NOTICE_KEYS) {
    if (key === "id" || key === "title" || key === "date") continue;
    if (typeof notice[key] === "string" && notice[key]) out[key] = notice[key].slice(0, 240);
  }
  out.url = url;
  if (!out.source) out.source = "GNDEC Notice";
  if (!out.author) out.author = "";
  return out;
}

export function normalizeOfficialPulseNotice(notice) {
  return sanitizePulseNotice({
    id: `gndec-erp-${notice.id}`,
    title: notice.title,
    date: notice.date || notice.publishedAt || "",
    displayDate: notice.displayDate || "",
    url: notice.url,
    source: "GNDEC ERP Notice Board",
    author: notice.author || "erp.gndec.ac.in"
  });
}

export function isErpPulseNotice(notice) {
  return /GNDEC ERP Notice Board/i.test(String(notice?.source || "")) || String(notice?.id || "").startsWith("gndec-erp-");
}

/** Merge fresh official ERP notices with the preserved official website notices. */
export function mergePulseNotices({ official = [], existing = [] } = {}) {
  const website = (Array.isArray(existing) ? existing : [])
    .map(sanitizePulseNotice)
    .filter((notice) => notice && !isErpPulseNotice(notice));
  const erp = (Array.isArray(official) ? official : [])
    .map(sanitizePulseNotice)
    .filter(Boolean);
  const seenTitle = new Set();
  const out = [];
  for (const notice of [...erp, ...website]) {
    const titleKey = notice.title.toLowerCase().replace(/\s+/g, " ");
    if (seenTitle.has(titleKey)) continue;
    seenTitle.add(titleKey);
    out.push(notice);
  }
  return out.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || a.title.localeCompare(b.title));
}

export function validateSnapshotFile(file, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (file === "meta.json") {
    return typeof value.app === "string" && value.counts && typeof value.counts === "object" && !Array.isArray(value.counts);
  }
  if (file === "notices.json") {
    return Array.isArray(value.notices) && value.notices.length > 0 && value.notices.every((n) => n && typeof n === "object" && typeof n.title === "string");
  }
  if (file === "campus.json") {
    return Array.isArray(value.holidays) && Array.isArray(value.downloads);
  }
  if (file === "room-timetables.json") {
    return value.rooms && typeof value.rooms === "object" && value.stats && typeof value.stats === "object";
  }
  return false;
}

/** Strip anything outside the safe notice schema before serving a KV snapshot. */
export function sanitizeSnapshotFile(file, value) {
  if (!validateSnapshotFile(file, value)) return null;
  if (file !== "notices.json") return value;
  const notices = value.notices.map(sanitizePulseNotice).filter(Boolean);
  if (!notices.length) return null;
  return { ...value, notices };
}

export function snapshotPayload({ files, builtAt, publishedAt, source = "scheduled-refresh" }) {
  const cleanFiles = {};
  for (const file of PULSE_OVERLAY_FILES) {
    const safe = sanitizeSnapshotFile(file, files?.[file]);
    if (safe) cleanFiles[file] = safe;
  }
  if (!cleanFiles["meta.json"] || !cleanFiles["notices.json"]) throw new Error("A Pulse snapshot needs meta.json and notices.json.");
  return {
    schema: PULSE_SCHEMA,
    app: PULSE_APP_NAME,
    builtAt: builtAt || new Date().toISOString(),
    publishedAt: publishedAt || new Date().toISOString(),
    source,
    files: cleanFiles
  };
}

async function readKvJson(env, key) {
  if (!env?.PULSE_DATA?.get) return null;
  try {
    const value = await env.PULSE_DATA.get(key, "json");
    if (typeof value === "string") return JSON.parse(value);
    return value && typeof value === "object" ? value : null;
  } catch {
    try {
      const text = await env.PULSE_DATA.get(key);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }
}

export async function readPulseSnapshot(env) {
  const value = await readKvJson(env, PULSE_SNAPSHOT_KEY);
  if (!value || typeof value !== "object" || !value.files || typeof value.files !== "object") return null;
  if (Number(value.schema || 1) !== PULSE_SCHEMA) return null;
  const files = {};
  for (const file of PULSE_OVERLAY_FILES) {
    const safe = sanitizeSnapshotFile(file, value.files[file]);
    if (safe) files[file] = safe;
  }
  if (!files["meta.json"] || !files["notices.json"]) return null;
  return {
    schema: PULSE_SCHEMA,
    app: PULSE_APP_NAME,
    builtAt: String(value.builtAt || files["meta.json"].builtAt || ""),
    publishedAt: String(value.publishedAt || ""),
    source: String(value.source || "scheduled-refresh"),
    files
  };
}

export function readPulseStatus(env) {
  return readKvJson(env, PULSE_STATUS_KEY);
}

export function readPulseHolidaySources(env) {
  return readKvJson(env, PULSE_HOLIDAY_SOURCES_KEY);
}

async function fetchAssetJson(env, path, origin = "https://pulse.local") {
  if (!env?.ASSETS?.fetch) return null;
  try {
    const response = await env.ASSETS.fetch(new Request(new URL(path, origin).href, { method: "GET" }));
    if (!response?.ok) return null;
    return JSON.parse(await response.text());
  } catch {
    return null;
  }
}

async function fetchPulseOfficialNoticeIndex(fetchImpl) {
  const response = await fetchImpl(OFFICIAL_NOTICES_URL, {
    headers: { Accept: "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error(`GNDEC notice source returned HTTP ${response.status}.`);
  const declared = Number(response.headers?.get?.("content-length") || 0);
  if (declared > MAX_INDEX_BYTES) throw new Error("GNDEC notice source is larger than the safe import limit.");
  const html = await response.text();
  if (html.length > MAX_INDEX_BYTES) throw new Error("GNDEC notice source is larger than the safe import limit.");
  const parsed = parseOfficialNoticeIndex(html, OFFICIAL_NOTICES_URL);
  if (!parsed.length) throw new Error("No dated official GNDEC notices could be verified.");
  return parsed.map(normalizeOfficialPulseNotice).filter(Boolean);
}

/**
 * Refresh official notices and official holiday-source fingerprints, then
 * publish one validated snapshot atomically. Never overwrites newer deployed
 * static assets with an older KV snapshot and never publishes on failure.
 */
export async function refreshPulseScheduled(env, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const nowIso = deps.now || new Date().toISOString();
  if (!env?.PULSE_DATA?.get || !env?.PULSE_DATA?.put) {
    return { ok: false, skipped: true, error: "The Pulse data store is not configured." };
  }

  const previousStatus = await readPulseStatus(env);
  const existing = await readPulseSnapshot(env);
  const assetFiles = {};
  for (const file of PULSE_OVERLAY_FILES) {
    assetFiles[file] = await fetchAssetJson(env, `data/${file}`, deps.origin);
  }

  const existingMeta = existing?.files?.["meta.json"] || null;
  const assetMeta = assetFiles["meta.json"];
  const assetBuilt = Date.parse(assetMeta?.builtAt || "") || 0;
  const existingBuilt = Date.parse(existing?.builtAt || existingMeta?.builtAt || "") || 0;
  const preferExisting = Boolean(existing && existingBuilt >= assetBuilt && (existingMeta || !assetMeta));

  const baseFiles = {};
  for (const file of PULSE_OVERLAY_FILES) {
    baseFiles[file] = preferExisting
      ? (existing.files[file] || assetFiles[file] || null)
      : (assetFiles[file] || existing?.files?.[file] || null);
  }
  if (!baseFiles["meta.json"] || !baseFiles["notices.json"]) {
    const error = "No verified Pulse snapshot is available to refresh.";
    await env.PULSE_DATA.put(PULSE_STATUS_KEY, JSON.stringify({
      ...(previousStatus || {}),
      schema: PULSE_SCHEMA,
      app: PULSE_APP_NAME,
      lastAttemptAt: nowIso,
      lastError: error,
      source: "scheduled-refresh"
    })).catch(() => {});
    return { ok: false, error };
  }

  const meta = { ...baseFiles["meta.json"], counts: { ...(baseFiles["meta.json"].counts || {}) } };
  const notices = {
    ...baseFiles["notices.json"],
    notices: Array.isArray(baseFiles["notices.json"].notices) ? baseFiles["notices.json"].notices : []
  };
  const errors = [];
  let noticesError = "";
  let noticesChanged = false;

  try {
    const official = await fetchPulseOfficialNoticeIndex(fetchImpl);
    const merged = mergePulseNotices({ official, existing: notices.notices });
    if (!merged.length) throw new Error("Official notice refresh produced no usable notices.");
    noticesChanged = !sameIgnoringFreshness(notices.notices, merged);
    notices.fetchedAt = nowIso;
    notices.generatedAt = notices.generatedAt || nowIso;
    notices.live = true;
    notices.notices = merged;
    meta.counts.notices = merged.length;
  } catch (error) {
    noticesError = String(error?.message || error).slice(0, 240);
    errors.push(`notices: ${noticesError}`);
  }

  let holidaySources = null;
  let holidayError = "";
  try {
    const previous = await readPulseHolidaySources(env);
    holidaySources = await fetchPtuHolidaySources({ fetchImpl, previous: previous || undefined, now: deps.now });
    await env.PULSE_DATA.put(PULSE_HOLIDAY_SOURCES_KEY, JSON.stringify(holidaySources));
  } catch (error) {
    holidayError = String(error?.message || error).slice(0, 240);
    errors.push(`holidays: ${holidayError}`);
  }

  const noticesOk = !noticesError;
  const complete = errors.length === 0;
  if (noticesChanged && noticesOk) meta.builtAt = nowIso;
  const previousFreshness = meta.freshness && typeof meta.freshness === "object" ? meta.freshness : {};
  meta.freshness = {
    ...previousFreshness,
    checkedAt: noticesOk ? nowIso : (previousFreshness.checkedAt || previousFreshness.lastSuccessAt || meta.builtAt || ""),
    lastSuccessAt: complete ? nowIso : (previousFreshness.lastSuccessAt || previousFreshness.checkedAt || ""),
    lastAttemptAt: nowIso,
    source: "scheduled-refresh",
    lastError: errors.join(" | ").slice(0, 400),
    noticesCheckedAt: noticesOk ? nowIso : (notices.fetchedAt || ""),
    holidaySourcesCheckedAt: holidaySources?.checkedAt || previousFreshness.holidaySourcesCheckedAt || ""
  };
  baseFiles["meta.json"] = meta;
  baseFiles["notices.json"] = notices;

  let snapshot;
  let status;
  try {
    snapshot = snapshotPayload({
      files: baseFiles,
      builtAt: meta.builtAt || nowIso,
      publishedAt: nowIso,
      source: "scheduled-refresh"
    });
    await env.PULSE_DATA.put(PULSE_SNAPSHOT_KEY, JSON.stringify(snapshot));
    status = {
      schema: PULSE_SCHEMA,
      app: PULSE_APP_NAME,
      lastAttemptAt: nowIso,
      lastSuccessAt: complete ? nowIso : (previousStatus?.lastSuccessAt || ""),
      lastError: errors.join(" | ").slice(0, 400),
      snapshotBuiltAt: snapshot.builtAt,
      snapshotPublishedAt: snapshot.publishedAt,
      source: "scheduled-refresh",
      notices: {
        checkedAt: noticesOk ? nowIso : (previousStatus?.notices?.checkedAt || notices.fetchedAt || ""),
        count: notices.notices.length,
        changed: noticesChanged,
        error: noticesError
      },
      holidaySources: {
        checkedAt: holidaySources?.checkedAt || previousStatus?.holidaySources?.checkedAt || "",
        years: holidaySources?.years ? Object.keys(holidaySources.years) : (previousStatus?.holidaySources?.years || []),
        error: holidayError
      }
    };
  } catch (error) {
    const message = String(error?.message || error).slice(0, 240);
    status = {
      ...(previousStatus || {}),
      schema: PULSE_SCHEMA,
      app: PULSE_APP_NAME,
      lastAttemptAt: nowIso,
      lastError: [`publish: ${message}`, ...errors].join(" | ").slice(0, 400),
      source: "scheduled-refresh"
    };
    await env.PULSE_DATA.put(PULSE_STATUS_KEY, JSON.stringify(status)).catch(() => {});
    return { ok: false, noticesChanged: false, noticesCount: notices.notices.length, snapshotBuiltAt: existing?.builtAt || meta.builtAt || "", errors: [`publish: ${message}`, ...errors], status };
  }
  await env.PULSE_DATA.put(PULSE_STATUS_KEY, JSON.stringify(status));
  return { ok: complete, noticesChanged, noticesCount: notices.notices.length, snapshotBuiltAt: snapshot.builtAt, errors, status };
}
