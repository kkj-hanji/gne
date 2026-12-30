import test from "node:test";
import assert from "node:assert/strict";

import {
  APP_NAME, APP_VERSION, handleRequest, versionPayload
} from "../src/next-core.js";

const ORIGIN = "https://next.compass.test";

function request(path, options = {}) {
  return new Request(`${ORIGIN}${path}`, options);
}

function env(overrides = {}) {
  return {
    APP_VERSION,
    APP_CHANNEL: "stable",
    ...overrides
  };
}

function ctx() {
  const pending = [];
  return { pending, waitUntil(promise) { pending.push(promise); } };
}

function response(body = "{}", { status = 200, headers = {} } = {}) {
  return new Response(body, { status, headers });
}

/* ── health and version ─────────────────────────────────────────────── */

test("health reports the self-contained app without legacy origins or secrets", async () => {
  const res = await handleRequest(request("/api/health"), env({ CONTENT: {} }), ctx());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.app, APP_NAME);
  assert.equal(body.version, APP_VERSION);
  assert.equal(body.selfContained, true);
  assert.equal(body.assets, false);
  assert.equal(body.content, true);
  assert.equal("legacy" in body, false);
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(res.headers.get("X-Frame-Options"), "DENY");
  assert.match(res.headers.get("Content-Security-Policy"), /default-src 'self'/);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});

test("official notice feed serves the verified bootstrap and refreshes through the Next Worker", async () => {
  const queued = [];
  const res = await handleRequest(request("/api/official-notices"), env(), { waitUntil: (promise) => queued.push(promise) }, {
    officialNotices: { refresh: async () => ({ notices: [] }) }
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  const value = await res.json();
  assert.equal(value.source, "https://erp.gndec.ac.in/notice");
  assert.equal(value.notices[0].title, "Struck_off_Notice 45_12.11.26");
  assert.equal(queued.length, 1);
});

test("version describes a self-contained deterministic engine and privacy posture", async () => {
  const payload = versionPayload(env());
  assert.equal(payload.app.name, APP_NAME);
  assert.equal(payload.app.version, APP_VERSION);
  assert.equal(payload.app.channel, "stable");
  assert.equal(payload.app.schema, 3);
  assert.equal(payload.selfContained, true);
  assert.equal(payload.previous.url, "https://gndec-compass-v2.koush3069.workers.dev");
  assert.equal("legacy" in payload, false);
  assert.equal(payload.engine.local, true);
  assert.deepEqual(payload.engine.brain, ["2.2", "1.2", "2.0"]);
  assert.equal(payload.engine.runtimeInference, false);
  assert.match(payload.engine.externalAi, /disabled/);
  assert.equal(payload.data.sources, "/api/sources");
  assert.equal(payload.data.bundled, true);
  assert.equal(payload.privacy.analytics, "off by default");

  const res = await handleRequest(request("/api/version"), env(), ctx());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Cache-Control"), /max-age=120/);
  assert.deepEqual(await res.json(), payload);
});

test("previous generation origin is configurable but defaults to the separate 2.0 Worker", () => {
  const payload = versionPayload(env({ V2_ORIGIN: "https://v2.example.test" }));
  assert.equal(payload.previous.url, "https://v2.example.test");
  assert.equal(payload.selfContained, true);
});

/* ── bundled data ───────────────────────────────────────────────────── */

test("sources endpoint serves the bundled verified JSON through the asset binding", async () => {
  const assets = [];
  const bundle = { version: "17-09-2026", mode: "bundled", sources: [] };
  const res = await handleRequest(request("/api/sources"), env({
    ASSETS: {
      fetch: async (assetRequest) => {
        assets.push(new URL(assetRequest.url).pathname);
        return response(JSON.stringify(bundle), { headers: { "Content-Type": "application/json" } });
      }
    }
  }), ctx(), { fetch: async () => { throw new Error("bundled data must not fetch upstream"); } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), bundle);
  assert.deepEqual(assets, ["/data/sources.json"]);
  assert.match(res.headers.get("Cache-Control"), /max-age=300/);
  assert.match(res.headers.get("Content-Type"), /application\/json/);
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
});

test("bundled source endpoint supports HEAD, rejects writes, and fails safely when misconfigured", async () => {
  const makeEnv = () => ({
    ASSETS: {
      fetch: async () => response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } })
    }
  });
  const head = await handleRequest(request("/api/sources", { method: "HEAD" }), makeEnv(), ctx());
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  const post = await handleRequest(request("/api/sources", { method: "POST", body: "x" }), makeEnv(), ctx());
  assert.equal(post.status, 405);
  assert.match(post.headers.get("Allow"), /GET/);

  const missing = await handleRequest(request("/api/sources"), env(), ctx());
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /asset binding/i);

  const unavailable = await handleRequest(request("/api/sources"), env({
    ASSETS: { fetch: async () => response("missing", { status: 404 }) }
  }), ctx());
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /unavailable/i);

  const malformed = await handleRequest(request("/api/sources"), env({
    ASSETS: { fetch: async () => response("not json") }
  }), ctx());
  assert.equal(malformed.status, 500);
  assert.match((await malformed.json()).error, /not valid JSON/i);

  const thrown = await handleRequest(request("/api/sources"), env({
    ASSETS: { fetch: async () => { throw new Error("asset read failed"); } }
  }), ctx());
  assert.equal(thrown.status, 503);
});

/* ── retired proxy routes ───────────────────────────────────────────── */

test("retired legacy proxy and chat routes return 410 without fetching or touching assets", async () => {
  const calls = [];
  const deps = {
    cache: null,
    fetch: async (...args) => { calls.push(args); return response("should not run"); }
  };
  const assetsEnv = {
    ASSETS: { fetch: async () => { calls.push("assets"); return response("should not run"); } }
  };
  for (const path of [
    "/api/legacy",
    "/api/legacy/api/sources",
    "/api/legacy/api/timetable?source=groups",
    "/api/legacy/data/student-roster-index.json",
    "/api/legacy/api/admin/ai/unlock",
    "/api/legacy/api/chat",
    "/api/chat"
  ]) {
    const res = await handleRequest(request(path), env(assetsEnv), ctx(), deps);
    assert.equal(res.status, 410, `${path} must be retired`);
    assert.match((await res.json()).error, /retired|disabled/i);
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  }
  assert.equal(calls.length, 0);
});

/* ── faculty photos ─────────────────────────────────────────────────── */

test("faculty photo endpoint returns a deterministic SVG placeholder without network access", async () => {
  let calls = 0;
  const deps = {
    cache: { match: async () => { throw new Error("must not use cache"); }, put: async () => { calls += 1; } },
    fetch: async () => { calls += 1; return response("should not fetch"); }
  };
  const res = await handleRequest(request("/api/faculty/photo?id=46&i=AG&retry=1"), env(), ctx(), deps);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type"), /image\/svg\+xml/);
  assert.equal(res.headers.get("X-Compass-Photo-Placeholder"), "1");
  assert.match(await res.text(), />AG<\/text>/);
  assert.equal(calls, 0);

  const fallback = await handleRequest(request("/api/faculty/photo?id=46&i=<script>"), env(), ctx(), deps);
  assert.equal(fallback.status, 200);
  assert.match(await fallback.text(), />GC<\/text>/);

  const head = await handleRequest(request("/api/faculty/photo?id=46&i=AG", { method: "HEAD" }), env(), ctx(), deps);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  const post = await handleRequest(request("/api/faculty/photo?id=46", { method: "POST", body: "x" }), env(), ctx(), deps);
  assert.equal(post.status, 405);
  assert.equal(calls, 0);
});

/* ── static assets and SEO ──────────────────────────────────────────── */

test("static assets are served through the binding", async () => {
  const res = await handleRequest(request("/"), env({
    ASSETS: {
      fetch: async (req) => response(`asset:${new URL(req.url).pathname}`, { headers: { "Content-Type": "application/octet-stream" } })
    }
  }), ctx());
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "asset:/");
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
});

test("HTML documents receive route-specific SEO metadata", async () => {
  const shell = "<!doctype html><html><head><!--COMPASS_SEO--><title>Old</title><!--/COMPASS_SEO--></head><body>app</body></html>";
  const res = await handleRequest(request("/timetable?section=CEA"), env({
    PUBLIC_ORIGIN: "https://next.compass.test",
    ASSETS: {
      fetch: async () => response(shell, { headers: { "Content-Type": "text/html; charset=utf-8" } })
    }
  }), ctx());
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>CEA Timetable/);
  assert.match(html, /rel="canonical" href="https:\/\/next\.compass\.test\/timetable\?section=CEA"/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /<title>Old<\/title>/);
  assert.match(html, /<body>app<\/body>/);
  assert.equal(res.headers.get("ETag"), null, "a rewritten document must not reuse the asset ETag");
  assert.match(res.headers.get("Cache-Control"), /no-cache/);
});

test("a conditional 304 from the asset binding is passed through untouched", async () => {
  // Regression: injecting a head into a 304's empty body produced a head-only
  // document that the browser then rendered as a blank page.
  const res = await handleRequest(request("/ask"), env({
    ASSETS: {
      fetch: async () => new Response(null, {
        status: 304,
        headers: { "Content-Type": "text/html; charset=utf-8", "ETag": '"abc"' }
      })
    }
  }), ctx());
  assert.equal(res.status, 304);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("ETag"), '"abc"');
});

test("missing asset binding and unknown API routes are explicit", async () => {
  const missing = await handleRequest(request("/"), env(), ctx(), {});
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /asset binding/i);

  const unknown = await handleRequest(request("/api/nope"), env(), ctx(), {});
  assert.equal(unknown.status, 404);
  const body = await unknown.json();
  assert.match(body.hint, /\/data\//);
  assert.match(body.hint, /\/api\/sources/);
  assert.doesNotMatch(body.hint, /legacy/i);
});

test("mutating static requests are refused", async () => {
  const res = await handleRequest(request("/", { method: "POST", body: "x" }), env({
    ASSETS: { fetch: async () => response("should not happen") }
  }), ctx());
  assert.equal(res.status, 405);
});
