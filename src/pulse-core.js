/**
 * GNDEC Pulse Worker request handling (outside temp/gndec-pulse).
 *
 * Routes:
 *   /api/health        liveness + configured bindings (no secrets)
 *   /api/version       app/schema/feature flags
 *   /api/pulse-status  honest last refresh/success/error status from PULSE_DATA
 *   /data/*.json       bundled verified JSON, overlaid by a newer validated KV
 *                      snapshot for meta/notices/campus/room-timetables.
 */

import {
  PULSE_APP_NAME,
  PULSE_APP_VERSION,
  PULSE_CRON,
  PULSE_OVERLAY_FILES,
  PULSE_OVERLAY_PATHS,
  PULSE_SCHEMA,
  readPulseHolidaySources,
  readPulseSnapshot,
  readPulseStatus,
  sanitizeSnapshotFile
} from "./pulse-refresh.js";

const OVERLAY_BY_PATH = new Map(PULSE_OVERLAY_FILES.map((file) => [`/data/${file}`, file]));

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}

function addSecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "geolocation=(), camera=(), microphone=(self)");
  return headers;
}

function methodNotAllowed(allow = "GET, HEAD") {
  return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: allow } });
}

function isReadable(method) {
  return method === "GET" || method === "HEAD";
}

async function fetchAsset(env, request, pathname) {
  if (!env?.ASSETS || typeof env.ASSETS.fetch !== "function") return null;
  try {
    return await env.ASSETS.fetch(new Request(new URL(pathname, request.url).href, { method: "GET" }));
  } catch {
    return null;
  }
}

async function fetchAssetJson(env, request, pathname) {
  const response = await fetchAsset(env, request, pathname);
  if (!response?.ok) return null;
  try {
    return JSON.parse(await response.text());
  } catch {
    return null;
  }
}

function jsonFromAsset(response, method, source) {
  if (!response?.ok) return null;
  return response.text().then((text) => {
    const headers = addSecurityHeaders(new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Pulse-Data-Source": source
    }));
    return new Response(method === "HEAD" ? null : text, { status: 200, headers });
  }).catch(() => null);
}

async function serveOverlayFile(request, env, file) {
  const method = request.method.toUpperCase();
  const assetResponse = await fetchAsset(env, request, `/data/${file}`);
  const assetJson = assetResponse?.ok ? await assetResponse.clone().json().catch(() => null) : null;
  let snapshot = null;
  try {
    snapshot = await readPulseSnapshot(env);
  } catch {
    snapshot = null;
  }

  const snapshotFile = snapshot ? sanitizeSnapshotFile(file, snapshot.files?.[file]) : null;
  const snapshotBuiltAt = Date.parse(snapshot?.builtAt || "") || 0;
  let bundledBuiltAt = 0;
  if (file === "meta.json") {
    bundledBuiltAt = Date.parse(assetJson?.builtAt || "") || 0;
  } else {
    const assetMeta = await fetchAssetJson(env, request, "/data/meta.json");
    bundledBuiltAt = Date.parse(assetMeta?.builtAt || "") || 0;
  }
  const allowSnapshot = Boolean(snapshotFile) && snapshotBuiltAt > 0 && (!assetJson || snapshotBuiltAt >= bundledBuiltAt);

  if (allowSnapshot) {
    const headers = addSecurityHeaders(new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Pulse-Data-Source": "auto-refresh",
      "X-Pulse-Built-At": new Date(snapshotBuiltAt).toISOString()
    }));
    return new Response(method === "HEAD" ? null : JSON.stringify(snapshotFile), { status: 200, headers });
  }

  if (assetResponse?.ok) {
    const fromAsset = await jsonFromAsset(assetResponse, method, "bundled");
    if (fromAsset) return fromAsset;
  }

  if (snapshotFile) {
    const headers = addSecurityHeaders(new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Pulse-Data-Source": "auto-refresh",
      "X-Pulse-Built-At": new Date(snapshotBuiltAt || Date.now()).toISOString()
    }));
    return new Response(method === "HEAD" ? null : JSON.stringify(snapshotFile), { status: 200, headers });
  }

  return jsonResponse({ error: "The Pulse data snapshot is unavailable." }, { status: 503 });
}

async function serveDataPath(request, env, pathname) {
  const method = request.method.toUpperCase();
  if (!isReadable(method)) return methodNotAllowed();
  const overlayFile = OVERLAY_BY_PATH.get(pathname);
  if (overlayFile) return serveOverlayFile(request, env, overlayFile);
  if (!/^\/data\/[a-z0-9-]+\.json$/i.test(pathname)) {
    return jsonResponse({ error: "Not found." }, { status: 404 });
  }
  const response = await fetchAsset(env, request, pathname);
  if (!response?.ok) return jsonResponse({ error: "The bundled Pulse data file is unavailable." }, { status: 404 });
  const text = await response.text();
  const headers = addSecurityHeaders(new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    "X-Pulse-Data-Source": "bundled"
  }));
  return new Response(method === "HEAD" ? null : text, { status: 200, headers });
}

export function healthPayload(env = {}) {
  return {
    ok: true,
    app: PULSE_APP_NAME,
    version: PULSE_APP_VERSION,
    schema: PULSE_SCHEMA,
    selfContained: true,
    localBrain: true,
    runtimeInference: false,
    autoRefresh: Boolean(env?.PULSE_DATA?.get && env?.PULSE_DATA?.put),
    data: {
      assets: Boolean(env?.ASSETS?.fetch),
      autoRefreshStore: Boolean(env?.PULSE_DATA?.get && env?.PULSE_DATA?.put),
      overlay: [...PULSE_OVERLAY_FILES]
    }
  };
}

export function versionPayload(env = {}) {
  return {
    app: PULSE_APP_NAME,
    version: PULSE_APP_VERSION,
    schema: PULSE_SCHEMA,
    selfContained: true,
    localBrain: true,
    runtimeInference: false,
    autoUpdate: {
      enabled: Boolean(env?.PULSE_DATA?.get && env?.PULSE_DATA?.put),
      schedule: PULSE_CRON,
      mode: "official sources, validated snapshot, fallback to bundled data",
      overlay: [...PULSE_OVERLAY_PATHS]
    }
  };
}

async function pulseStatusPayload(env) {
  const [snapshot, status, holidaySources] = await Promise.all([
    readPulseSnapshot(env).catch(() => null),
    readPulseStatus(env).catch(() => null),
    readPulseHolidaySources(env).catch(() => null)
  ]);
  return {
    ok: true,
    app: PULSE_APP_NAME,
    schema: PULSE_SCHEMA,
    configured: Boolean(env?.PULSE_DATA?.get && env?.PULSE_DATA?.put),
    schedule: PULSE_CRON,
    snapshot: snapshot ? {
      builtAt: snapshot.builtAt,
      publishedAt: snapshot.publishedAt,
      source: snapshot.source,
      files: Object.keys(snapshot.files)
    } : null,
    status: status ? {
      lastAttemptAt: status.lastAttemptAt || snapshot?.publishedAt || snapshot?.builtAt || "",
      lastSuccessAt: status.lastSuccessAt || snapshot?.publishedAt || snapshot?.builtAt || "",
      lastError: status.lastError || "",
      source: status.source || snapshot?.source || "",
      notices: status.notices || null,
      holidaySources: status.holidaySources || null
    } : snapshot ? {
      lastAttemptAt: snapshot.publishedAt || snapshot.builtAt || "",
      lastSuccessAt: snapshot.publishedAt || snapshot.builtAt || "",
      lastError: "",
      source: snapshot.source || "",
      notices: { checkedAt: snapshot.files?.["notices.json"]?.fetchedAt || snapshot.builtAt || "", count: Array.isArray(snapshot.files?.["notices.json"]?.notices) ? snapshot.files["notices.json"].notices.length : 0 },
      holidaySources: null
    } : {
      lastAttemptAt: "",
      lastSuccessAt: "",
      lastError: "",
      source: "",
      notices: null,
      holidaySources: null
    },
    holidaySources: holidaySources ? {
      checkedAt: holidaySources.checkedAt || "",
      years: Object.keys(holidaySources.years || {}),
      source: holidaySources.source || ""
    } : null,
    overlay: [...PULSE_OVERLAY_FILES],
    fallback: "bundled verified snapshot"
  };
}

export async function handlePulseRequest(request, env = {}, ctx = {}) {
  const method = request.method.toUpperCase();
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return jsonResponse({ error: "Invalid request URL." }, { status: 400 });
  }
  const pathname = url.pathname;

  if (pathname === "/api/health") {
    if (!isReadable(method)) return methodNotAllowed();
    const body = healthPayload(env);
    const headers = addSecurityHeaders(new Headers({ "Cache-Control": "no-store" }));
    return new Response(method === "HEAD" ? null : JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", ...Object.fromEntries(headers) }
    });
  }

  if (pathname === "/api/version") {
    if (!isReadable(method)) return methodNotAllowed();
    const body = versionPayload(env);
    return new Response(method === "HEAD" ? null : JSON.stringify(body), {
      status: 200,
      headers: addSecurityHeaders(new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300"
      }))
    });
  }

  if (pathname === "/api/pulse-status") {
    if (!isReadable(method)) return methodNotAllowed();
    const body = await pulseStatusPayload(env);
    return new Response(method === "HEAD" ? null : JSON.stringify(body), {
      status: 200,
      headers: addSecurityHeaders(new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }))
    });
  }

  if (pathname.startsWith("/api/")) {
    return jsonResponse({ error: "Not found." }, { status: 404 });
  }

  if (pathname.startsWith("/data/") && pathname.endsWith(".json")) {
    return serveDataPath(request, env, pathname);
  }

  return jsonResponse({ error: "Not found." }, { status: 404 });
}
