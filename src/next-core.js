/**
 * GNDEC Compass Next — Cloudflare Worker.
 *
 * The app is self-contained: its verified data snapshots and deterministic
 * Brain engines are bundled under next/data and next/vendor, and the Worker
 * only reads its own static assets and its own content store. There is no
 * legacy Worker dependency, no outbound proxy and no runtime AI inference.
 */

import { SITE, headTags, injectHead, normalizeOrigin, routeFromPath } from "../next/seo-meta.js";
import {
  ContentError,
  addEditor,
  authorize,
  deleteItem,
  getFile,
  listEditors,
  ownerTokenConfigured,
  publicPayload,
  putFile,
  readAll,
  readAudit,
  removeEditor,
  restorePrevious,
  upsertItem
} from "./content-store.js";
import { officialNoticesResponse } from "./official-notices.js";
import { ptuHolidaySourcesResponse } from "./ptu-holidays.js";
import {
  SeatingStoreError, deleteSeatingPlan, listAdminSeatingPlans,
  listPublicSeatingPlans, lookupPublishedSeat, lookupPublishedSeats, saveSeatingPlan
} from "./seating-store.js";

export const APP_NAME = "GNDEC Compass";
export const APP_VERSION = "2.2.52";
export const BUILD_DATE = "2026-12-01";

/**
 * Canonical public origin. A custom domain or env var wins; a local preview
 * keeps pointing search engines at production instead of localhost.
 */
export function publicOrigin(env = {}, requestUrl = "") {
  const configured = String(env?.PUBLIC_ORIGIN || "").trim();
  if (configured) return normalizeOrigin(configured);
  try {
    const url = new URL(requestUrl);
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) return normalizeOrigin(url.origin);
  } catch { /* fall through */ }
  return normalizeOrigin(SITE.defaultOrigin);
}

/** Add route-specific SEO head tags to a static HTML document. */
export function injectSeoHead(html, { origin, pathname = "/", search = "" } = {}) {
  const resolved = routeFromPath(pathname, "");
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const section = params.get("section") || resolved.section || "";
  const query = params.get("q") || "";
  return injectHead(html, headTags({ origin, route: resolved.route, section, query }));
}


function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function securityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("Permissions-Policy", "geolocation=(), camera=(), microphone=(self)");
  if (!headers.has("Content-Security-Policy")) {
    headers.set("Content-Security-Policy", [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "media-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "manifest-src 'self'"
    ].join("; "));
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** Retired legacy route: Compass Next is self-contained and never proxies requests. */
function retiredLegacyRoute() {
  return jsonResponse({
    error: "The legacy proxy is retired. Compass Next serves verified data from its own bundled assets."
  }, { status: 410 });
}

/** Serve a bundled verified JSON snapshot from the app's own static assets. */
async function bundledJsonRequest(request, env, assetPath) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return jsonResponse({ error: "The static asset binding is not configured." }, { status: 503 });
  }
  let assetResponse;
  try {
    assetResponse = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), { method: "GET" }));
  } catch {
    return jsonResponse({ error: "The bundled verified data could not be read." }, { status: 503 });
  }
  if (!assetResponse?.ok) {
    return jsonResponse({ error: "The bundled verified data is unavailable." }, { status: 503 });
  }
  let payload;
  try {
    payload = JSON.parse(await assetResponse.text());
  } catch {
    return jsonResponse({ error: "The bundled verified data is not valid JSON." }, { status: 500 });
  }
  const headers = {
    "Cache-Control": "public, max-age=300, stale-while-revalidate=3600"
  };
  if (method === "HEAD") return new Response(null, { status: 200, headers });
  return jsonResponse(payload, { headers });
}

export function versionPayload(env = {}) {
  return {
    app: {
      name: APP_NAME,
      version: String(env.APP_VERSION || APP_VERSION),
      channel: String(env.APP_CHANNEL || "stable"),
      build: String(env.BUILD_TIME || BUILD_DATE),
      schema: 3
    },
    selfContained: true,
    previous: {
      label: "GNDEC Compass 2.0 — previous generation",
      url: String(env.V2_ORIGIN || "https://gndec-compass-v2.koush3069.workers.dev"),
      note: "A separate Worker. Opened in a new tab from Settings; no shared storage."
    },
    content: {
      store: Boolean(env?.CONTENT),
      admin: Boolean(env?.ADMIN_API_TOKEN)
    },
    engine: {
      local: true,
      brain: ["2.2", "1.2", "2.0"],
      runtimeInference: false,
      externalAi: "disabled; Ask Compass answers deterministically on this device"
    },
    data: {
      sources: "/api/sources",
      bundled: true
    },
    privacy: {
      profiles: "device only",
      questions: "deterministic local by default",
      analytics: "off by default"
    }
  };
}

/* ── Content API ────────────────────────────────────────────────────────── */

const MAX_JSON_BODY = 120_000;
const MAX_UPLOAD_BODY = 1_700_000;
const ADMIN_AI_SESSION_PREFIX = "gndec-next:admin-ai:";
const ADMIN_AI_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

function normalizeAdminName(value = "") {
  return String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
}

function configuredOwnerProfile(profile = {}, selection = {}) {
  const branch = normalizeAdminName(profile.branch);
  const correctBranch = branch === "ec" || branch === "electronics and communication engineering" || branch === "electronics and communication engineering ec";
  const crn = String(profile.crn || "").replace(/[^a-z0-9]+/gi, "").toUpperCase();
  return normalizeAdminName(profile.name) === "kaushik jain" && crn === "2617070" && correctBranch
    && String(profile.section || "").toUpperCase() === "ECB"
    && String(profile.subsection || profile.subgroup || "").toUpperCase() === "ECB1"
    && String(selection.group || "").toUpperCase() === "ECB"
    && String(selection.subgroup || "").toUpperCase() === "ECB1";
}

async function adminAiIdentity(request) {
  const deviceId = request.headers.get("X-Compass-Device") || "";
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!/^[a-z0-9][a-z0-9_-]{15,127}$/i.test(deviceId) || !ip || ip.length > 80) return null;
  const digest = async (value) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return { deviceId, ip, deviceHash: await digest(deviceId), ipHash: await digest(ip) };
}

async function adminProfileHash(profile, selection) {
  const fields = [profile.name, profile.crn, profile.registrationNo, profile.branch, profile.section, profile.subsection, selection.group, selection.subgroup]
    .map((value) => String(value || "").trim().toLowerCase()).join("|");
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fields)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hasActiveAdminAiSession(request, env, profile, selection) {
  if (!env.CONTENT || !configuredOwnerProfile(profile, selection)) return false;
  const identity = await adminAiIdentity(request);
  if (!identity) return false;
  const saved = await env.CONTENT.get(`${ADMIN_AI_SESSION_PREFIX}${identity.deviceHash}`, "json");
  return Boolean(saved && saved.ipHash === identity.ipHash
    && saved.profileHash === await adminProfileHash(profile, selection)
    && Date.parse(saved.expiresAt || "") > Date.now());
}

async function adminAiRequest(request, env, ctx, deps = {}) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST for Admin AI enrollment." }, { status: 405, headers: { Allow: "POST" } });
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ error: "Cross-origin Admin AI requests are refused." }, { status: 403 });
  if (!env.CONTENT) return jsonResponse({ error: "Admin AI session storage is unavailable." }, { status: 503 });
  const identity = await adminAiIdentity(request);
  if (!identity) return jsonResponse({ error: "A valid Compass device and Cloudflare client network are required." }, { status: 400 });
  let body;
  try { body = await readJsonBody(request); }
  catch (error) { return contentErrorResponse(error); }
  const profile = body?.profile || {};
  const selection = body?.selection || {};
  if (!configuredOwnerProfile(profile, selection)) return jsonResponse({ error: "Admin AI mode requires the verified owner profile with ECB1 selected." }, { status: 403 });

  const key = `${ADMIN_AI_SESSION_PREFIX}${identity.deviceHash}`;
  const profileHash = await adminProfileHash(profile, selection);
  if (new URL(request.url).pathname === "/api/admin/ai/status") {
    const saved = await env.CONTENT.get(key, "json");
    const active = Boolean(saved && saved.ipHash === identity.ipHash && saved.profileHash === profileHash && Date.parse(saved.expiresAt || "") > Date.now());
    if (!active) return jsonResponse({ ok: false, active: false }, { status: 200 });
    return jsonResponse({ ok: true, active: true, expiresAt: saved.expiresAt });
  }

  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + ADMIN_AI_SESSION_TTL_SECONDS * 1000).toISOString();
  await env.CONTENT.put(key, JSON.stringify({
    version: 1,
    ipHash: identity.ipHash,
    profileHash,
    issuedAt: issuedAt.toISOString(),
    expiresAt
  }), { expirationTtl: ADMIN_AI_SESSION_TTL_SECONDS });
  return jsonResponse({ ok: true, active: true, expiresAt });
}

async function readJsonBody(request, maxBytes = MAX_JSON_BODY) {
  const contentType = String(request.headers.get("Content-Type") || "");
  if (!/application\/json/i.test(contentType)) {
    throw new ContentError("Send JSON with Content-Type: application/json.");
  }
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) throw new ContentError("The request body is too large.", 413);
  const text = await request.text();
  if (text.length > maxBytes) throw new ContentError("The request body is too large.", 413);
  try {
    return JSON.parse(text);
  } catch {
    throw new ContentError("The request body is not valid JSON.");
  }
}

function seatingErrorResponse(error) {
  const status = error instanceof SeatingStoreError || error instanceof ContentError ? error.status : 500;
  return jsonResponse({ error: status === 500 ? "The seating service could not complete this request." : error.message }, {
    status,
    headers: { "Cache-Control": "no-store", "Pragma": "no-cache" }
  });
}

function sameOriginMutation(request) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return false;
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
}

async function seatingAdminRequest(request, env) {
  const auth = await requireAuth(env, request);
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return jsonResponse({ plans: await listAdminSeatingPlans(env) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (method !== "POST") return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
  if (!sameOriginMutation(request)) return jsonResponse({ error: "Cross-origin changes are not allowed." }, { status: 403 });
  const body = await readJsonBody(request, 1_600_000);
  const action = String(body?.action || "upsert").toLowerCase();
  if (action === "delete") {
    return jsonResponse({ ok: true, ...(await deleteSeatingPlan(env, body?.id, { actor: auth.actor })) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (action === "upsert") {
    return jsonResponse({ ok: true, plan: await saveSeatingPlan(env, body?.plan, { actor: auth.actor }) }, { headers: { "Cache-Control": "no-store" } });
  }
  throw new SeatingStoreError("Unknown sitting-plan action.");
}

async function seatingLookupRequest(request, env) {
  if (request.method.toUpperCase() !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
  }
  if (!sameOriginMutation(request)) return jsonResponse({ error: "Cross-origin lookups are not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const body = await readJsonBody(request, 4000);
  const result = Array.isArray(body?.planIds)
    ? await lookupPublishedSeats(env, body, request)
    : await lookupPublishedSeat(env, body || {}, request);
  return jsonResponse(result, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
}

async function requireAuth(env, request) {
  const auth = await authorize(env, request);
  if (!auth.ok) throw new ContentError("A valid admin token is required.", 401);
  return auth;
}

function contentErrorResponse(error) {
  const status = error instanceof ContentError ? error.status : 500;
  return jsonResponse({
    error: status === 500 ? "The content store could not complete this request." : error.message
  }, { status });
}

async function publicContent(env) {
  const all = await readAll(env);
  return publicPayload(all);
}

function facultyPlaceholderResponse(initialsRaw = "GC", method = "GET") {
  const safe = /^[a-z0-9?]{1,3}$/i.test(String(initialsRaw || "").trim())
    ? String(initialsRaw).trim().toUpperCase()
    : "GC";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="Faculty avatar ${safe}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f2f2b"/><stop offset="100%" stop-color="#14534d"/></linearGradient></defs><rect width="96" height="96" rx="22" fill="url(#g)"/><rect x="2" y="2" width="92" height="92" rx="20" fill="none" stroke="#2dd4bf" stroke-opacity="0.35" stroke-width="2"/><text x="48" y="57" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,sans-serif" font-size="32" font-weight="700" fill="#99f6e4">${safe}</text></svg>`;
  return new Response(method === "HEAD" ? null : svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
      "X-Compass-Photo-Placeholder": "1"
    }
  });
}

async function facultyPhotoRequest(request, env, ctx, deps = {}) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const id = String(url.searchParams.get("id") || "").trim();
  const initials = String(url.searchParams.get("initials") || url.searchParams.get("i") || "").trim();
  if (!id) return securityHeaders(facultyPlaceholderResponse(initials, method));
  // Photos are bundled deterministic illustrations: the Worker never fetches
  // an external origin and the browser never contacts the college site for a
  // faculty avatar. A stable 200 SVG keeps profiles usable offline.
  return securityHeaders(facultyPlaceholderResponse(initials, method));
}

async function adminRequest(request, env, ctx, deps = {}) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const cache = deps.cache === undefined ? globalThis.caches?.default : deps.cache;
  const contentCacheKey = cache ? new Request(`${url.origin}/api/content`, { method: "GET" }) : null;

  if (url.pathname === "/api/content") {
    if (method !== "GET" && method !== "HEAD") {
      return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    if (cache && contentCacheKey) {
      try {
        const hit = await cache.match(contentCacheKey);
        if (hit) {
          return new Response(method === "HEAD" ? null : hit.body, {
            status: hit.status,
            headers: hit.headers
          });
        }
      } catch { /* best-effort */ }
    }
    const payload = await publicContent(env);
    const res = jsonResponse(payload, {
      headers: { "Cache-Control": "public, max-age=30, s-maxage=120, stale-while-revalidate=600" }
    });
    if (cache && contentCacheKey) {
      try { ctx?.waitUntil?.(cache.put(contentCacheKey, res.clone())); } catch { /* best-effort */ }
    }
    return method === "HEAD" ? new Response(null, { status: 200, headers: res.headers }) : res;
  }

  if (url.pathname.startsWith("/api/content/file/")) {
    if (method !== "GET" && method !== "HEAD") {
      return jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const id = url.pathname.slice("/api/content/file/".length);
    const file = await getFile(env, id);
    if (!file) return jsonResponse({ error: "File not found." }, { status: 404 });
    return new Response(method === "HEAD" ? null : file.bytes, {
      status: 200,
      headers: {
        "Content-Type": file.type,
        "Content-Length": String(file.bytes.byteLength || file.bytes.length || 0),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Disposition": `inline; filename="${String(file.name).replace(/[^\w.\- ]+/g, "_").slice(0, 80)}"`
      }
    });
  }

  const auth = await requireAuth(env, request);

  if (url.pathname === "/api/admin/session") {
    return jsonResponse({
      ok: true,
      role: auth.role,
      actor: auth.actor,
      store: Boolean(env?.CONTENT),
      ownerToken: await ownerTokenConfigured(env)
    });
  }

  if (url.pathname === "/api/admin/content" && (method === "GET" || method === "HEAD")) {
    const all = await readAll(env);
    return jsonResponse({
      ...all,
      editors: auth.role === "owner" ? await listEditors(env) : [],
      audit: await readAudit(env, 40),
      role: auth.role
    });
  }

  if (url.pathname === "/api/admin/audit" && (method === "GET" || method === "HEAD")) {
    return jsonResponse({ audit: await readAudit(env, 60) });
  }

  if (url.pathname === "/api/admin/content" && method === "POST") {
    const body = await readJsonBody(request);
    const action = String(body?.action || "upsert").toLowerCase();
    const invalidateContentCache = () => {
      if (cache && contentCacheKey) {
        try { ctx?.waitUntil?.(cache.delete(contentCacheKey)); } catch { /* best-effort */ }
      }
    };
    if (action === "upsert") {
      const item = await upsertItem(env, body?.collection, body?.item, { actor: auth.actor });
      invalidateContentCache();
      return jsonResponse({ ok: true, item });
    }
    if (action === "delete") {
      const deleted = await deleteItem(env, body?.collection, body?.id, { actor: auth.actor });
      invalidateContentCache();
      return jsonResponse({ ok: true, ...deleted });
    }
    if (action === "restore") {
      const restored = await restorePrevious(env, body?.collection, { actor: auth.actor });
      invalidateContentCache();
      return jsonResponse({ ok: true, ...restored });
    }
    throw new ContentError("Unknown content action.");
  }

  if (url.pathname === "/api/admin/upload" && method === "POST") {
    const declared = Number(request.headers.get("Content-Length") || 0);
    if (declared > MAX_UPLOAD_BODY) throw new ContentError("The upload is larger than 1.5 MB.", 413);
    const type = String(request.headers.get("Content-Type") || "").split(";")[0].trim();
    const bytes = new Uint8Array(await request.arrayBuffer());
    const name = url.searchParams.get("name") || "upload";
    const file = await putFile(env, { bytes, type, name });
    return jsonResponse({ ok: true, ...file });
  }

  if (url.pathname === "/api/admin/editors") {
    if (auth.role !== "owner") throw new ContentError("Only the owner can manage editors.", 403);
    if (method === "GET") return jsonResponse({ editors: await listEditors(env) });
    if (method === "POST") {
      const body = await readJsonBody(request);
      return jsonResponse({ ok: true, editors: await addEditor(env, { name: body?.name, token: body?.token }) });
    }
    if (method === "DELETE") {
      const body = await readJsonBody(request);
      return jsonResponse({ ok: true, editors: await removeEditor(env, { name: body?.name }) });
    }
    return jsonResponse({ error: "Method not allowed." }, { status: 405 });
  }

  return jsonResponse({ error: "Unknown admin route." }, { status: 404 });
}

export async function handleRequest(request, env = {}, ctx = {}, deps = {}) {
  const url = new URL(request.url);

  if (url.pathname === "/api/chat") {
    return securityHeaders(jsonResponse({ error: "The external AI relay is disabled. Ask Compass uses its local verified answer engine." }, { status: 410 }));
  }

  if (url.pathname === "/api/legacy" || url.pathname.startsWith("/api/legacy/")) {
    return securityHeaders(retiredLegacyRoute());
  }

  if (url.pathname === "/api/sources") {
    return securityHeaders(await bundledJsonRequest(request, env, "/data/sources.json"));
  }

  if (url.pathname === "/api/official-notices") {
    return securityHeaders(await officialNoticesResponse(request, env, ctx, deps.officialNotices || {}));
  }

  if (url.pathname === "/api/ptu-holidays") {
    return securityHeaders(await ptuHolidaySourcesResponse(request, env, ctx, deps.ptuHolidays || {}));
  }

  if (url.pathname === "/api/health") {
    return securityHeaders(jsonResponse({
      ok: true,
      app: APP_NAME,
      version: String(env.APP_VERSION || APP_VERSION),
      selfContained: true,
      assets: Boolean(env?.ASSETS && typeof env.ASSETS.fetch === "function"),
      content: Boolean(env?.CONTENT),
      time: new Date().toISOString()
    }));
  }

  if (url.pathname === "/api/version") {
    return securityHeaders(jsonResponse(versionPayload(env), {
      headers: { "Cache-Control": "public, max-age=120" }
    }));
  }

  if (url.pathname === "/api/seatings") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return securityHeaders(jsonResponse({ error: "Method not allowed." }, { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } }));
    }
    try {
      return securityHeaders(jsonResponse({ plans: await listPublicSeatingPlans(env) }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } }));
    } catch (error) {
      return securityHeaders(seatingErrorResponse(error));
    }
  }

  if (url.pathname === "/api/seatings/lookup") {
    try { return securityHeaders(await seatingLookupRequest(request, env)); }
    catch (error) { return securityHeaders(seatingErrorResponse(error)); }
  }

  if (url.pathname === "/api/admin/seatings") {
    try { return securityHeaders(await seatingAdminRequest(request, env)); }
    catch (error) { return securityHeaders(seatingErrorResponse(error)); }
  }

  if (url.pathname === "/api/admin/ai/unlock" || url.pathname === "/api/admin/ai/status") {
    try { return securityHeaders(await adminAiRequest(request, env, ctx, deps)); }
    catch { return securityHeaders(jsonResponse({ error: "Admin AI enrollment could not be completed." }, { status: 502 })); }
  }

  if (url.pathname === "/api/content" || url.pathname.startsWith("/api/content/") || url.pathname.startsWith("/api/admin/")) {
    try {
      return securityHeaders(await adminRequest(request, env, ctx, deps));
    } catch (error) {
      return securityHeaders(contentErrorResponse(error));
    }
  }

  if (url.pathname === "/api/faculty/photo") {
    return facultyPhotoRequest(request, env, ctx, deps);
  }

  if (url.pathname.startsWith("/api/")) {
    return securityHeaders(jsonResponse({
      error: "Unknown Compass Next API route.",
      hint: "Bundled verified data is available under /data/ and /api/sources."
    }, { status: 404 }));
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return securityHeaders(jsonResponse({ error: "Method not allowed." }, { status: 405 }));
  }

  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return securityHeaders(jsonResponse({ error: "The static asset binding is not configured." }, { status: 503 }));
  }

  const response = await env.ASSETS.fetch(request);
  const contentType = response.headers.get("Content-Type") || "";
  const isDocument = /text\/html/i.test(contentType) && request.method === "GET";

  if (!isDocument) return securityHeaders(response);

  // A conditional request must never be rewritten: the asset binding may
  // answer 304 with an empty body, and injecting a head into that would serve
  // a head-only document. Only transform a complete 200 response.
  if (response.status !== 200) return securityHeaders(response);

  // Inject per-route metadata before the SPA shell reaches a crawler.
  const html = await response.text();
  const head = injectSeoHead(html, {
    origin: publicOrigin(env, request.url),
    pathname: url.pathname,
    search: url.search
  });
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-cache");
  headers.delete("Content-Length");
  headers.delete("Content-Encoding");
  // The upstream ETag belongs to the unmodified shell, so it can no longer be
  // used to revalidate this rewritten document.
  headers.delete("ETag");
  headers.delete("Last-Modified");
  return securityHeaders(new Response(head, { status: 200, headers }));
}

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  }
};
