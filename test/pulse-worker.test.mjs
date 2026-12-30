import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { handlePulseRequest, healthPayload, versionPayload } from "../src/pulse-core.js";
import {
  PULSE_CRON,
  PULSE_OVERLAY_FILES,
  PULSE_SNAPSHOT_KEY,
  PULSE_STATUS_KEY,
  snapshotPayload
} from "../src/pulse-refresh.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "temp", "gndec-pulse", "public", "data");
const ORIGIN = "https://pulse.test";

function readData(name) {
  return JSON.parse(readFileSync(path.join(DATA, name), "utf8"));
}

class FakeKV {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  async get(key, type) {
    if (!this.map.has(key)) return null;
    const raw = this.map.get(key);
    if (type === "json") return JSON.parse(raw);
    return raw;
  }
  async put(key, value) {
    this.map.set(key, String(value));
  }
}

function assetsEnv(extra = {}) {
  const files = {
    "/data/meta.json": readData("meta.json"),
    "/data/notices.json": readData("notices.json"),
    "/data/campus.json": readData("campus.json"),
    "/data/room-timetables.json": readData("room-timetables.json"),
    "/data/timetable.json": { generatedAt: "2026-12-30T00:00:00.000Z", groups: { A: [] } }
  };
  return {
    ASSETS: {
      fetch: async (request) => {
        const pathname = new URL(request.url).pathname;
        if (!(pathname in files)) return new Response("not found", { status: 404 });
        return new Response(JSON.stringify(files[pathname]), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    },
    ...extra
  };
}

function request(path, options = {}) {
  return new Request(`${ORIGIN}${path}`, options);
}

function ctx() {
  const pending = [];
  return { pending, waitUntil(promise) { pending.push(promise); } };
}

test("health and version advertise local Brain and configured auto-update without secrets", async () => {
  const kv = new FakeKV();
  const env = assetsEnv({ PULSE_DATA: kv });

  const health = healthPayload(env);
  assert.equal(health.ok, true);
  assert.equal(health.app, "GNDEC Pulse");
  assert.equal(health.selfContained, true);
  assert.equal(health.localBrain, true);
  assert.equal(health.runtimeInference, false);
  assert.equal(health.autoRefresh, true);
  assert.equal(health.data.assets, true);
  assert.equal(health.data.autoRefreshStore, true);
  assert.deepEqual(health.data.overlay, [...PULSE_OVERLAY_FILES]);
  assert.doesNotMatch(JSON.stringify(health), /token|secret|key=/i);

  const healthRes = await handlePulseRequest(request("/api/health"), env, ctx());
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await healthRes.json(), health);

  const version = versionPayload(env);
  assert.equal(version.autoUpdate.enabled, true);
  assert.equal(version.autoUpdate.schedule, PULSE_CRON);
  assert.equal(version.autoUpdate.overlay.includes("data/meta.json"), true);
  assert.equal(version.autoUpdate.overlay.includes("data/notices.json"), true);

  const versionRes = await handlePulseRequest(request("/api/version"), env, ctx());
  assert.equal(versionRes.status, 200);
  assert.match(versionRes.headers.get("Cache-Control"), /max-age=300/);
  assert.deepEqual(await versionRes.json(), version);

  const unconfigured = healthPayload(assetsEnv());
  assert.equal(unconfigured.autoRefresh, false);
  assert.equal(unconfigured.localBrain, true);
});

test("bundled overlay data serves when PULSE_DATA is absent or unavailable", async () => {
  for (const env of [assetsEnv(), assetsEnv({ PULSE_DATA: { get: async () => { throw new Error("offline"); }, put: async () => {} } })]) {
    const res = await handlePulseRequest(request("/data/meta.json"), env, ctx());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-Pulse-Data-Source"), "bundled");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    const body = await res.json();
    assert.equal(body.app, "GNDEC Pulse");
    assert.ok(body.counts.rooms > 0);

    const notices = await handlePulseRequest(request("/data/notices.json"), env, ctx());
    assert.equal(notices.headers.get("X-Pulse-Data-Source"), "bundled");
    const noticeBody = await notices.json();
    assert.ok(noticeBody.notices.length > 0);
    assert.doesNotMatch(JSON.stringify(noticeBody), /safelinks|protection\.outlook|%40|Rahul1/i);
  }
});

test("a newer validated KV snapshot overlays only the overlay files and strips extra notice fields", async () => {
  const meta = readData("meta.json");
  const notices = readData("notices.json");
  const snapshot = snapshotPayload({
    files: {
      "meta.json": { ...meta, builtAt: "2027-02-01T00:00:00.000Z", freshness: { checkedAt: "2027-02-01T00:00:00.000Z", lastSuccessAt: "2027-02-01T00:00:00.000Z", lastError: "" } },
      "notices.json": { ...notices, fetchedAt: "2027-02-01T00:00:00.000Z", notices: notices.notices },
      "campus.json": readData("campus.json"),
      "room-timetables.json": readData("room-timetables.json")
    },
    builtAt: "2027-02-01T00:00:00.000Z",
    publishedAt: "2027-02-01T00:00:00.000Z",
    source: "scheduled-refresh"
  });
  const kv = new FakeKV({
    [PULSE_SNAPSHOT_KEY]: JSON.stringify(snapshot),
    [PULSE_STATUS_KEY]: JSON.stringify({
      schema: 1,
      app: "GNDEC Pulse",
      lastAttemptAt: "2027-02-01T00:00:00.000Z",
      lastSuccessAt: "2027-02-01T00:00:00.000Z",
      lastError: "",
      snapshotBuiltAt: "2027-02-01T00:00:00.000Z",
      notices: { checkedAt: "2027-02-01T00:00:00.000Z", count: notices.notices.length, changed: true, error: "" }
    })
  });
  const env = assetsEnv({ PULSE_DATA: kv });

  const metaRes = await handlePulseRequest(request("/data/meta.json"), env, ctx());
  assert.equal(metaRes.status, 200);
  assert.equal(metaRes.headers.get("X-Pulse-Data-Source"), "auto-refresh");
  assert.equal(metaRes.headers.get("X-Pulse-Built-At"), "2027-02-01T00:00:00.000Z");
  assert.equal((await metaRes.json()).builtAt, "2027-02-01T00:00:00.000Z");

  const noticeRes = await handlePulseRequest(request("/data/notices.json"), env, ctx());
  assert.equal(noticeRes.headers.get("X-Pulse-Data-Source"), "auto-refresh");
  assert.equal((await noticeRes.json()).notices.length, notices.notices.length);

  const nonOverlay = await handlePulseRequest(request("/data/timetable.json"), env, ctx());
  assert.equal(nonOverlay.status, 200);
  assert.equal(nonOverlay.headers.get("X-Pulse-Data-Source"), "bundled");
  assert.equal((await nonOverlay.json()).groups.A.length, 0);

  const status = await (await handlePulseRequest(request("/api/pulse-status"), env, ctx())).json();
  assert.equal(status.ok, true);
  assert.equal(status.configured, true);
  assert.equal(status.schedule, PULSE_CRON);
  assert.equal(status.snapshot.builtAt, "2027-02-01T00:00:00.000Z");
  assert.equal(status.status.lastError, "");
  assert.match(status.fallback, /bundled verified snapshot/);
  assert.doesNotMatch(JSON.stringify(status), /secret|token/i);
});

test("older, malformed or unsafe KV snapshots never replace newer bundled assets", async () => {
  const meta = readData("meta.json");
  const base = {
    "meta.json": meta,
    "notices.json": readData("notices.json"),
    "campus.json": readData("campus.json"),
    "room-timetables.json": readData("room-timetables.json")
  };
  const older = snapshotPayload({
    files: base,
    builtAt: "2020-01-01T00:00:00.000Z",
    publishedAt: "2020-01-01T00:00:00.000Z"
  });
  const malformed = { schema: 1, builtAt: "2099-01-01T00:00:00.000Z", files: { "meta.json": { app: "GNDEC Pulse", counts: {} }, "notices.json": { notices: [] } } };
  for (const snapshot of [older, malformed]) {
    const env = assetsEnv({ PULSE_DATA: new FakeKV({ [PULSE_SNAPSHOT_KEY]: JSON.stringify(snapshot) }) });
    const res = await handlePulseRequest(request("/data/meta.json"), env, ctx());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-Pulse-Data-Source"), "bundled");
    assert.equal((await res.json()).builtAt, meta.builtAt);
  }
});

test("pulse-status reports the last refresh error without claiming failed data is fresh", async () => {
  const kv = new FakeKV({
    [PULSE_STATUS_KEY]: JSON.stringify({
      schema: 1,
      app: "GNDEC Pulse",
      lastAttemptAt: "2027-02-02T00:00:00.000Z",
      lastSuccessAt: "2027-02-01T00:00:00.000Z",
      lastError: "notices: official source offline",
      source: "scheduled-refresh",
      notices: { checkedAt: "2027-02-01T00:00:00.000Z", count: 33, changed: false, error: "official source offline" }
    })
  });
  const env = assetsEnv({ PULSE_DATA: kv });
  const res = await handlePulseRequest(request("/api/pulse-status"), env, ctx());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const body = await res.json();
  assert.equal(body.status.lastAttemptAt, "2027-02-02T00:00:00.000Z");
  assert.equal(body.status.lastSuccessAt, "2027-02-01T00:00:00.000Z");
  assert.match(body.status.lastError, /official source offline/);
  assert.equal(body.snapshot, null);
});

test("Pulse Worker routes support HEAD/GET only and return safe JSON errors", async () => {
  const env = assetsEnv();
  const head = await handlePulseRequest(request("/api/health", { method: "HEAD" }), env, ctx());
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  for (const path of ["/api/health", "/api/version", "/api/pulse-status", "/data/meta.json", "/data/changed.json"]) {
    const res = await handlePulseRequest(request(path, { method: "POST", body: "{}" }), env, ctx());
    assert.equal(res.status, 405, path);
    assert.match(res.headers.get("Allow"), /GET/);
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  }
  assert.equal((await handlePulseRequest(request("/api/unknown"), env, ctx())).status, 404);
  assert.equal((await handlePulseRequest(request("/data/unknown.json"), env, ctx())).status, 404);
  assert.equal((await handlePulseRequest(request("/data/../secret.json"), env, ctx())).status, 404);
  const missing = await handlePulseRequest(request("/data/campus.json"), assetsEnv({ ASSETS: { fetch: async () => new Response("nope", { status: 404 }) } }), ctx());
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /unavailable/i);
});
