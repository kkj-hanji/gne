import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  mergePulseNotices,
  PULSE_OVERLAY_FILES,
  PULSE_SNAPSHOT_KEY,
  PULSE_STATUS_KEY,
  readPulseSnapshot,
  readPulseStatus,
  refreshPulseScheduled,
  sanitizePulseNotice,
  snapshotPayload,
  validateSnapshotFile
} from "../src/pulse-refresh.js";
import { OFFICIAL_NOTICES_URL } from "../src/official-notices.js";
import { PTU_HOLIDAYS_URL } from "../src/ptu-holidays.js";
import {
  buildPulseSnapshotFromDirectory,
  buildPulseStatus,
  shouldPublishPulseSnapshot
} from "../scripts/pulse-publish-kv.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "temp", "gndec-pulse", "public");
const DATA = path.join(PUBLIC, "data");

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

function assetEnv() {
  const assets = {};
  for (const file of PULSE_OVERLAY_FILES) assets[`/data/${file}`] = readData(file);
  return {
    ASSETS: {
      fetch: async (request) => {
        const pathname = new URL(request.url).pathname;
        if (!(pathname in assets)) return new Response("not found", { status: 404 });
        return new Response(JSON.stringify(assets[pathname]), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    }
  };
}

const OK_OFFICIAL_NOTICES_HTML = `<!doctype html><html><body>
<hr><p>January 5, 2027</p><a href="/noticeboard/new-semester-notice-2027">Even Semester Notice 2027</a>
<hr><p>December 20, 2026</p><a href="/noticeboard/struck-off-45-12-11-26">Struck_off_Notice 45_12.11.26</a>
</body></html>`;

const OK_PTU_HTML = `<!doctype html><html><body><table>
<tr><td>Gazetted holidays of the calendar year 2026</td><td><a href="/wp-content/uploads/holidays-2026.pdf">PDF</a></td></tr>
<tr><td>Gazetted holidays of the calendar year 2027</td><td><a href="/wp-content/uploads/holidays-2027.pdf">PDF</a></td></tr>
</table></body></html>`;

function okFetch(calls = []) {
  return async (url) => {
    calls.push(String(url));
    const target = String(url);
    if (target === OFFICIAL_NOTICES_URL) {
      return new Response(OK_OFFICIAL_NOTICES_HTML, {
        status: 200,
        headers: { "Content-Type": "text/html" }
      });
    }
    if (target === PTU_HOLIDAYS_URL) {
      return new Response(OK_PTU_HTML, {
        status: 200,
        headers: { "Content-Type": "text/html" }
      });
    }
    if (target.endsWith(".pdf")) {
      return new Response(new Uint8Array([37, 80, 68, 70, 45, 50, 48, 50, 54]), { status: 200 });
    }
    throw new Error(`unexpected fetch ${target}`);
  };
}

test("Pulse notice sanitizer removes tracking, encoded emails and non-public fields", () => {
  const safe = sanitizePulseNotice({
    id: "web-https://ind01.safelinks.protection.outlook.com/?url=https%253A%252F%252Ffellowship.aicte-india.org%252F&data=04%7C01%7CRahul1.chauhan%2540lntinfotech.com%7C",
    title: "  AICTE   Fellowship / Scholarship ",
    date: "2026-08-29",
    url: "https://ind01.safelinks.protection.outlook.com/?url=https%253A%252F%252Ffellowship.aicte-india.org%252F&data=04%7C01%7CRahul1.chauhan%2540lntinfotech.com%7C",
    source: "GNDEC Website",
    author: "gndec.ac.in",
    body: "private student details",
    studentName: "Example Student",
    crn: "2210001",
    phone: "+911234567890"
  });
  assert.ok(safe);
  assert.equal(safe.title, "AICTE Fellowship / Scholarship");
  assert.equal(safe.url, "https://fellowship.aicte-india.org/");
  assert.match(safe.id, /^notice-[0-9a-f]{8}$/);
  assert.equal("body" in safe, false);
  assert.equal("studentName" in safe, false);
  assert.equal("crn" in safe, false);
  assert.equal("phone" in safe, false);
  assert.doesNotMatch(JSON.stringify(safe), /safelinks|outlook|Rahul1|%40/i);

  for (const bad of [
    "http://gndec.ac.in/notice",
    "javascript:alert(1)",
    "https://user:pass@gndec.ac.in/",
    "https://localhost/notice",
    "https://127.0.0.1/notice",
    "data:text/html,hi"
  ]) {
    assert.equal(sanitizePulseNotice({ title: "Bad", url: bad }), null, bad);
  }
  const badSafeLink = sanitizePulseNotice({
    title: "Bad safe link",
    url: "https://ind01.safelinks.protection.outlook.com/?url=http%3A%2F%2Fevil.example%2F"
  });
  assert.equal(badSafeLink, null);
});

test("notice merge keeps distinct notices sharing an official URL and dedupes identical titles", () => {
  const merged = mergePulseNotices({
    official: [
      { id: "erp-1", title: "Fee Notice Jan 2027", date: "2027-01-10", url: "https://gndec.ac.in/?q=fee_notice", source: "GNDEC ERP Notice Board" },
      { id: "erp-2", title: "Fee Notice   Jan 2027", date: "2027-01-10", url: "https://gndec.ac.in/?q=fee_notice", source: "GNDEC ERP Notice Board" }
    ],
    existing: [
      { id: "web-1", title: "Fee Notice Jul - Dec 2026", date: "2026-08-29", url: "https://gndec.ac.in/?q=fee_notice", source: "GNDEC Website" },
      { id: "web-2", title: "AICTE Fellowship / Scholarship", date: "2026-08-29", url: "https://ind01.safelinks.protection.outlook.com/?url=https%253A%252F%252Ffellowship.aicte-india.org%252F&data=x", source: "GNDEC Website" }
    ]
  });
  assert.equal(merged.length, 3);
  assert.equal(merged.filter((n) => n.url === "https://gndec.ac.in/?q=fee_notice").length, 2);
  assert.equal(merged.find((n) => /AICTE/.test(n.title)).url, "https://fellowship.aicte-india.org/");
  assert.equal(merged[0].date, "2027-01-10");
});

test("snapshot validation requires the safe public schema", () => {
  assert.equal(validateSnapshotFile("meta.json", { app: "GNDEC Pulse", counts: {} }), true);
  assert.equal(validateSnapshotFile("notices.json", { notices: [{ title: "A" }] }), true);
  assert.equal(validateSnapshotFile("notices.json", { notices: [] }), false);
  assert.equal(validateSnapshotFile("campus.json", { holidays: [], downloads: [] }), true);
  assert.equal(validateSnapshotFile("room-timetables.json", { rooms: {}, stats: {} }), true);
  assert.equal(validateSnapshotFile("timetable.json", {}), false);
  assert.throws(() => snapshotPayload({ files: { "meta.json": { app: "GNDEC Pulse", counts: {} } }, builtAt: "x", publishedAt: "x" }), /needs meta.json and notices.json/);
});

test("scheduled refresh publishes one validated snapshot and sanitized official notices", async () => {
  const kv = new FakeKV();
  const env = { ...assetEnv(), PULSE_DATA: kv };
  const calls = [];
  const now = "2026-12-30T12:00:00.000Z";
  const result = await refreshPulseScheduled(env, { fetchImpl: okFetch(calls), now, origin: "https://pulse.test" });

  assert.equal(result.ok, true);
  assert.equal(result.noticesChanged, true);
  assert.equal(result.errors.length, 0);
  assert.ok(calls.includes(OFFICIAL_NOTICES_URL));
  assert.ok(calls.includes(PTU_HOLIDAYS_URL));

  const snapshot = await readPulseSnapshot(env);
  assert.ok(snapshot);
  assert.equal(snapshot.builtAt, now);
  assert.deepEqual(Object.keys(snapshot.files).sort(), [...PULSE_OVERLAY_FILES].sort());
  const notices = snapshot.files["notices.json"];
  assert.equal(notices.live, true);
  assert.equal(notices.fetchedAt, now);
  assert.equal(notices.notices[0].title, "Even Semester Notice 2027");
  assert.equal(notices.notices.some((n) => n.title === "Struck_off_Notice 45_12.11.26"), true);
  assert.equal(notices.notices.filter((n) => n.url === "https://gndec.ac.in/?q=fee_notice").length, 2);
  assert.equal(notices.notices.find((n) => /AICTE/.test(n.title))?.url, "https://fellowship.aicte-india.org/");
  assert.equal(notices.notices.some((n) => /GNDEC ERP Notice Board/.test(n.source) && /Even Semester Notice 2027/.test(n.title)), true);
  assert.equal(notices.notices.length, result.noticesCount);

  const meta = snapshot.files["meta.json"];
  assert.equal(meta.counts.notices, result.noticesCount);
  assert.equal(meta.freshness.checkedAt, now);
  assert.equal(meta.freshness.lastAttemptAt, now);
  assert.equal(meta.freshness.lastSuccessAt, now);
  assert.equal(meta.freshness.lastError, "");
  assert.equal(meta.freshness.noticesCheckedAt, now);
  assert.equal(meta.freshness.holidaySourcesCheckedAt, now);

  const serialized = kv.map.get(PULSE_SNAPSHOT_KEY);
  assert.doesNotMatch(serialized, /safelinks|protection\.outlook|Rahul1|lntinfotech|%40/i);
  const noticesJson = JSON.stringify(snapshot.files["notices.json"]);
  assert.doesNotMatch(noticesJson, /studentName|"crn"|"phone"|"body"|"attachments"/);
  for (const notice of snapshot.files["notices.json"].notices) {
    for (const key of Object.keys(notice)) {
      assert.equal(["id", "title", "date", "displayDate", "url", "source", "author"].includes(key), true, `unexpected notice field ${key}`);
    }
  }

  const status = await readPulseStatus(env);
  assert.equal(status.lastError, "");
  assert.equal(status.lastAttemptAt, now);
  assert.equal(status.lastSuccessAt, now);
  assert.equal(status.notices.changed, true);
  assert.equal(status.notices.count, result.noticesCount);
  assert.deepEqual(status.holidaySources.years.sort(), ["2026", "2027"]);
  assert.equal(status.holidaySources.checkedAt, now);
  assert.match(kv.map.get("gndec-pulse:holiday-sources:v1"), /holidays-2026\.pdf/);
});

test("a failed refresh keeps the last verified snapshot and records honest errors", async () => {
  const assetMeta = readData("meta.json");
  const previousBuiltAt = new Date((Date.parse(assetMeta.builtAt || "") || 0) + 86400000).toISOString();
  const previousNotices = readData("notices.json");
  const previousMeta = { ...assetMeta, builtAt: previousBuiltAt };
  const previous = snapshotPayload({
    files: {
      "meta.json": previousMeta,
      "notices.json": previousNotices,
      "campus.json": readData("campus.json"),
      "room-timetables.json": readData("room-timetables.json")
    },
    builtAt: previousBuiltAt,
    publishedAt: previousBuiltAt,
    source: "scheduled-refresh"
  });
  const previousStatus = {
    schema: 1,
    app: "GNDEC Pulse",
    lastAttemptAt: previousBuiltAt,
    lastSuccessAt: previousBuiltAt,
    lastError: "",
    snapshotBuiltAt: previousBuiltAt,
    snapshotPublishedAt: previousBuiltAt,
    source: "scheduled-refresh"
  };
  const kv = new FakeKV({
    [PULSE_SNAPSHOT_KEY]: JSON.stringify(previous),
    [PULSE_STATUS_KEY]: JSON.stringify(previousStatus)
  });
  const env = { ...assetEnv(), PULSE_DATA: kv };
  const now = new Date((Date.parse(previousBuiltAt) || 0) + 86400000).toISOString();
  const result = await refreshPulseScheduled(env, {
    fetchImpl: async () => { throw new Error("official source offline"); },
    now,
    origin: "https://pulse.test"
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors.join(" "), /official source offline/);

  const snapshot = await readPulseSnapshot(env);
  assert.equal(snapshot.builtAt, previousBuiltAt);
  assert.deepEqual(snapshot.files["notices.json"].notices, previousNotices.notices);
  assert.equal(snapshot.files["notices.json"].fetchedAt, previousNotices.fetchedAt);
  const meta = snapshot.files["meta.json"];
  assert.equal(meta.builtAt, previousBuiltAt);
  assert.equal(meta.freshness.checkedAt, previousMeta.freshness?.checkedAt || previousMeta.builtAt);
  assert.equal(meta.freshness.lastAttemptAt, now);
  assert.match(meta.freshness.lastError, /notices: official source offline/);
  assert.match(meta.freshness.lastError, /holidays: official source offline/);

  const status = await readPulseStatus(env);
  assert.equal(status.lastAttemptAt, now);
  assert.equal(status.lastSuccessAt, previousBuiltAt);
  assert.match(status.lastError, /official source offline/);
  assert.equal(status.snapshotBuiltAt, previousBuiltAt);
  assert.equal(status.notices.count, previousNotices.notices.length);
  assert.equal(status.notices.changed, false);
});

test("malformed or unavailable KV snapshots fail closed", async () => {
  const env = assetEnv();
  assert.equal(await readPulseSnapshot({ ASSETS: env.ASSETS }), null);
  const bad = new FakeKV({ [PULSE_SNAPSHOT_KEY]: "{not json" });
  assert.equal(await readPulseSnapshot({ ...env, PULSE_DATA: bad }), null);
  const wrongSchema = new FakeKV({ [PULSE_SNAPSHOT_KEY]: JSON.stringify({ schema: 99, files: {} }) });
  assert.equal(await readPulseSnapshot({ ...env, PULSE_DATA: wrongSchema }), null);
  const missingNotices = new FakeKV({ [PULSE_SNAPSHOT_KEY]: JSON.stringify({ schema: 1, builtAt: "2027-01-01T00:00:00.000Z", files: { "meta.json": { app: "GNDEC Pulse", counts: {} } } }) });
  assert.equal(await readPulseSnapshot({ ...env, PULSE_DATA: missingNotices }), null);
  const throwing = {
    ASSETS: env.ASSETS,
    PULSE_DATA: {
      get: async () => { throw new Error("kv offline"); },
      put: async () => { throw new Error("kv offline"); }
    }
  };
  assert.equal(await readPulseSnapshot(throwing), null);
  const skipped = await refreshPulseScheduled({ ASSETS: env.ASSETS }, { fetchImpl: okFetch() });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.skipped, true);
  assert.match(skipped.error, /not configured/);
});

test("repository snapshot publisher builds validated KV snapshot and honest status", () => {
  const now = "2026-12-30T12:00:00.000Z";
  const snapshot = buildPulseSnapshotFromDirectory(PUBLIC, { now, source: "repository-publish" });
  assert.equal(snapshot.schema, 1);
  assert.equal(snapshot.source, "repository-publish");
  assert.equal(snapshot.publishedAt, now);
  assert.equal(snapshot.files["meta.json"].app, "GNDEC Pulse");
  assert.equal(Array.isArray(snapshot.files["notices.json"].notices), true);
  assert.ok(snapshot.files["notices.json"].notices.length > 0);
  assert.equal(snapshot.files["campus.json"].holidays.length > 0, true);
  assert.equal(snapshot.files["room-timetables.json"].stats.sources, 8);
  const serialized = JSON.stringify(snapshot);
  assert.doesNotMatch(serialized, /safelinks|protection\.outlook|%40|Rahul1|lntinfotech/i);

  const freshness = snapshot.files["meta.json"].freshness || {};
  const expectedError = String(freshness.lastError || "").trim().slice(0, 400);
  const good = buildPulseStatus(snapshot, now);
  assert.equal(good.schema, 1);
  assert.equal(good.lastError, expectedError);
  assert.equal(good.lastSuccessAt, freshness.lastSuccessAt || (expectedError ? "" : (freshness.checkedAt || snapshot.builtAt)));
  assert.equal(good.notices.count, snapshot.files["notices.json"].notices.length);

  const failedSnapshot = snapshotPayload({
    files: {
      ...snapshot.files,
      "meta.json": {
        ...snapshot.files["meta.json"],
        freshness: {
          ...(snapshot.files["meta.json"].freshness || {}),
          lastAttemptAt: now,
          lastSuccessAt: "",
          lastError: "notices: official source offline"
        }
      }
    },
    builtAt: snapshot.builtAt,
    publishedAt: now,
    source: "repository-publish"
  });
  const failed = buildPulseStatus(failedSnapshot, now);
  assert.equal(failed.lastAttemptAt, now);
  assert.equal(failed.lastSuccessAt, "");
  assert.match(failed.lastError, /official source offline/);
  assert.equal(failed.notices.error, "official source offline");
});

test("repository publisher never overwrites a newer scheduled KV snapshot", () => {
  assert.equal(shouldPublishPulseSnapshot(null, { builtAt: "2026-12-31T03:11:24.124Z" }), true);
  assert.equal(shouldPublishPulseSnapshot({ builtAt: "2026-12-31T23:59:39.403Z" }, { builtAt: "2026-12-31T03:11:24.124Z" }), false);
  assert.equal(shouldPublishPulseSnapshot({ builtAt: "2026-12-31T23:59:39.403Z" }, { builtAt: "2026-12-31T23:59:39.403Z" }), true);
  assert.equal(shouldPublishPulseSnapshot({ builtAt: "2026-12-30T00:00:00.000Z" }, { builtAt: "2026-12-31T00:00:00.000Z" }), true);
  assert.equal(shouldPublishPulseSnapshot({ builtAt: "invalid" }, { builtAt: "2026-12-31T00:00:00.000Z" }), true);
  const src = readFileSync(path.join(ROOT, "scripts", "pulse-publish-kv.mjs"), "utf8");
  assert.match(src, /function readExistingPulseSnapshot/);
  assert.match(src, /if \(!shouldPublishPulseSnapshot\(existing, snapshot\)\)/);
  assert.match(src, /published: false, skipped: true/);
});
