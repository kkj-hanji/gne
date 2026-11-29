import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/next-core.js";

const ORIGIN = "https://next.compass.test";
const DEVICE = "nx-abcdefghijklmnop";
const PROFILE = {
  name: "Kaushik Jain", crn: "2617070", registrationNo: "26011000",
  branch: "EC", section: "ECB", subsection: "ECB1"
};
const SELECTION = { group: "ECB", subgroup: "ECB1" };

function memoryKv() {
  const rows = new Map();
  return {
    rows,
    async get(key, type) {
      const value = rows.get(key);
      return type === "json" && value ? JSON.parse(value) : value || null;
    },
    async put(key, value) { rows.set(key, String(value)); }
  };
}

function request(path, { profile = PROFILE, selection = SELECTION, ip = "203.0.113.8", device = DEVICE } = {}) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/json",
      "CF-Connecting-IP": ip,
      "X-Compass-Device": device
    },
    body: JSON.stringify({ profile, selection })
  });
}

test("KKJ enrollment checks the owner profile and stores only device, IP and profile hashes", async () => {
  const CONTENT = memoryKv();
  let legacyCalls = 0;
  const env = { CONTENT, LEGACY_ORIGIN: "https://legacy.compass.test" };
  const deps = {
    cache: null,
    fetch: async (url, init) => {
      legacyCalls += 1;
      assert.equal(url, "https://legacy.compass.test/api/admin/ai/unlock");
      assert.equal(init.headers.get("X-Compass-Device"), DEVICE);
      assert.equal(init.headers.get("CF-Connecting-IP"), "203.0.113.8");
      return Response.json({ ok: true, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() });
    }
  };
  const wrongProfile = await handleRequest(request("/api/admin/ai/unlock", { profile: { ...PROFILE, crn: "123" } }), env, {}, deps);
  assert.equal(wrongProfile.status, 403);
  assert.equal(legacyCalls, 0);

  const enrolled = await handleRequest(request("/api/admin/ai/unlock"), env, {}, deps);
  assert.equal(enrolled.status, 200);
  const enrollment = await enrolled.json();
  assert.equal(enrollment.ok, true);
  assert.equal(legacyCalls, 1);
  const [key, record] = [...CONTENT.rows.entries()][0];
  assert.match(key, /^gndec-next:admin-ai:[a-f0-9]{64}$/);
  assert.doesNotMatch(record, /Kaushik|2617070|26011000|ECB1/);

  const active = await handleRequest(request("/api/admin/ai/status"), env, {}, deps);
  assert.equal((await active.json()).active, true);
  const changedNetwork = await handleRequest(request("/api/admin/ai/status", { ip: "203.0.113.9" }), env, {}, deps);
  assert.equal((await changedNetwork.json()).active, false);
  const changedSelection = await handleRequest(request("/api/admin/ai/status", { selection: { group: "ECB", subgroup: "ECB2" } }), env, {}, deps);
  assert.equal(changedSelection.status, 403);
});

test("admin AI enrollment remains available while external chat relay stays disabled", async () => {
  const CONTENT = memoryKv();
  let legacyCalls = 0;
  const env = { CONTENT, LEGACY_ORIGIN: "https://legacy.compass.test" };
  const deps = { cache: null, fetch: async () => { legacyCalls += 1; return Response.json({ ok: true, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() }); } };
  const enrolled = await handleRequest(request("/api/admin/ai/unlock"), env, {}, deps);
  assert.equal(enrolled.status, 200);
  assert.equal(legacyCalls, 1);
  const chat = await handleRequest(new Request(`${ORIGIN}/api/legacy/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "hello" }) }), env, {}, deps);
  assert.equal(chat.status, 410);
  assert.equal(legacyCalls, 1);
});
