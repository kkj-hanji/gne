/**
 * Read-only live verification for the Next build.
 *
 * This is the scheduled "is the outside world still the same shape?" check.
 * It never writes to KV, never deploys, never prints roster records and never
 * calls an inference API. It only:
 *
 *   1. reads the local bundled verified public source registry,
 *   2. downloads every required official FET file directly from appsc.gndec.ac.in,
 *   3. parses each file with the Next parser and asserts that real rows exist,
 *   4. confirms the deployed Next Worker, its bundled sources and retired
 *      legacy routes still answer as expected.
 *
 * Run locally:
 *   node scripts/verify-next-live.mjs
 *
 * Environment:
 *   NEXT_ORIGIN  optional; when set, the deployed Worker is checked too
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DOMParser } from "linkedom";

import { parseFetTimetable } from "../next/engine/fet-parser.js";

const NEXT_ORIGIN = (process.env.NEXT_ORIGIN || "").replace(/\/+$/, "");
const REQUIRED_VIEWS = ["groups", "teachers", "rooms", "subjects", "years", "subgroups"];
const TIMEOUT_MS = 25_000;

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

/** A temporary official-origin outage is not an integrity failure. */
function isOfficialOutage(error) {
  const message = String(error?.message || error);
  return /fetch failed|network|timed out|timeout|aborted|ECONN|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ETIMEDOUT|UND_ERR|HTTP (?:408|429|5\d\d|403)/i.test(message);
}

async function get(url, init = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response;
}

async function readLocalRegistry() {
  const raw = await readFile(new URL("../next/data/sources.json", import.meta.url), "utf8");
  const payload = JSON.parse(raw);
  assert.ok(Array.isArray(payload.sources), "the local registry must expose a sources array");
  assert.ok(payload.version, "the local registry must expose a release version");
  const byId = new Map(payload.sources.map((source) => [source.id, source]));
  for (const id of REQUIRED_VIEWS) {
    const source = byId.get(id);
    assert.ok(source, `the local registry is missing ${id}`);
    assert.equal(source.verified, true, `${id} must be verified`);
    assert.match(source.url, /^https:\/\//, `${id} must use HTTPS`);
  }
  console.log(`local registry: ${payload.version} (${payload.sources.length} sources)`);
  return byId;
}

async function checkView(id, source) {
  const response = await get(source.url);
  const html = await response.text();
  const rows = parseFetTimetable(html, id, { DOMParser });
  assert.ok(rows.length > 0, `${id} parsed zero rows`);
  assert.equal(rows.length, rows.filter((entry) => entry.subject).length, `${id} produced rows without subjects`);
  assert.equal(rows.unparsedCells, 0, `${id} has unreadable timetable cells`);
  for (const entry of rows) {
    assert.ok(entry.subject, `${id} produced a row without a subject`);
    assert.ok(Number.isFinite(entry.start) && Number.isFinite(entry.end), `${id} produced a row without times`);
  }
  console.log(`${id}: ${rows.length} verified rows`);
  return { id, rows: rows.length, hash: source.contentHash || "" };
}

async function checkNextOrigin() {
  const health = await get(`${NEXT_ORIGIN}/api/health`, { headers: { "X-Compass-Next": "verify" } });
  const body = await health.json();
  assert.equal(body.ok, true, "the Next Worker must report ok");
  assert.equal(body.selfContained, true, "the Next Worker must report self-contained mode");
  console.log(`next health: ${body.app} ${body.version}`);

  const version = await (await get(`${NEXT_ORIGIN}/api/version`)).json();
  assert.equal(version.selfContained, true, "version payload must be self-contained");
  assert.equal(version.data?.sources, "/api/sources");

  const sourcesResponse = await get(`${NEXT_ORIGIN}/api/sources`);
  const payload = await sourcesResponse.json();
  assert.ok(Array.isArray(payload.sources), "the Next Worker must serve the bundled source registry");
  const ids = new Set(payload.sources.map((source) => source.id));
  for (const id of REQUIRED_VIEWS) assert.ok(ids.has(id), `bundled /api/sources is missing ${id}`);
  console.log(`next bundled sources: ${payload.sources.length} sources reachable`);

  const retired = await fetch(`${NEXT_ORIGIN}/api/legacy/api/sources`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  assert.equal(retired.status, 410, "the legacy proxy route must be retired");
  console.log("next legacy proxy: retired (410)");
}

async function main() {
  const byId = await readLocalRegistry();
  const results = [];
  const outages = [];
  for (const id of REQUIRED_VIEWS) {
    try {
      results.push(await checkView(id, byId.get(id)));
    } catch (error) {
      if (!isOfficialOutage(error)) throw error;
      outages.push(id);
      console.warn(`WARN ${id}: ${error.message}; keeping the last verified bundle.`);
    }
  }

  if (NEXT_ORIGIN) await checkNextOrigin();
  else console.log("next origin: skipped (set NEXT_ORIGIN to check the deployed Worker)");

  if (process.exitCode) return;
  if (outages.length) {
    console.log(`OK ${results.length}/${REQUIRED_VIEWS.length} official views verified; ${outages.length} unreachable (${outages.join(", ")}). Published bundles stay unchanged.`);
    return;
  }
  console.log(`OK ${results.length} official timetable views parsed without guessed data.`);
}

main().catch((error) => {
  fail(error?.message || String(error));
  process.exitCode = 1;
});
