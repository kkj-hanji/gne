// Bundle the verified official FET releases into the Next app.
//
//   node scripts/bundle-next-timetable.mjs
//
// The app is self-contained: it reads bundled timetable HTML from next/data
// and never proxies the former legacy Worker. This script reads the local
// verified registry (next/data/sources.json), fetches the official GNDEC
// export directly over HTTPS, validates it with the Next parser and only then
// updates the bundled files and registry hash/footer. A partial, undecodable,
// older or offline release never replaces the current bundle.
//
// A failed fetch keeps the previous bundle and exits 0: the daily refresh must
// not fail because the college site is temporarily down.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { DOMParser } from "linkedom";

import { parseFetTimetable } from "../next/engine/fet-parser.js";
import { writeJsonWhenChanged } from "./lib/stable-json.mjs";

const REGISTRY_PATH = "next/data/sources.json";
const SOURCES = ["groups", "rooms", "subgroups"];
const TARGETS = Object.freeze({
  groups: "next/data/timetable-groups.html",
  rooms: "next/data/timetable-rooms.html",
  subgroups: "next/data/timetable-subgroups.html"
});

function parseReleaseDate(text = "") {
  const match = String(text).match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
  if (!month || !day || !year) return null;
  const stamp = Date.UTC(year, month - 1, day);
  return Number.isFinite(stamp) ? stamp : null;
}

function releaseVersionFromFooter(footer = "") {
  const stamp = parseReleaseDate(footer);
  if (stamp === null) return "";
  const date = new Date(stamp);
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${date.getUTCFullYear()}`;
}

function sourceFooterFromHtml(html = "") {
  const match = html.match(/FET\s+[0-9.]+\s+on\s+[^<\n\r]{1,60}/);
  return match ? match[0].replace(/\s+/g, " ").trim() : "";
}

async function fetchText(url, accept) {
  const response = await fetch(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return response.text();
}

let registry;
try {
  registry = JSON.parse(await readFile(REGISTRY_PATH, "utf8"));
} catch (error) {
  console.warn(`Source registry unavailable (${error.message}); keeping the current bundles.`);
  process.exit(0);
}
const records = Array.isArray(registry?.sources) ? registry.sources : [];
if (!records.length) {
  console.warn("Source registry is empty; keeping the current bundles.");
  process.exit(0);
}

let updated = 0;
let registryChanged = false;
for (const id of SOURCES) {
  const record = records.find((entry) => entry?.id === id);
  if (!record?.verified || !/^https:\/\//.test(record.url || "")) {
    console.warn(`${id}: not listed as a verified HTTPS source; keeping the current bundle.`);
    continue;
  }
  let text;
  try {
    text = await fetchText(record.url, "text/html");
  } catch (error) {
    console.warn(`${id}: ${error.message}; keeping the current bundle.`);
    continue;
  }
  if (text.includes("\uFFFD")) {
    console.warn(`${id}: unreadable characters; refusing to bundle partial facts.`);
    continue;
  }
  let rows;
  try {
    rows = parseFetTimetable(text, id, { DOMParser });
  } catch (error) {
    console.warn(`${id}: parser failed (${error.message}); keeping the current bundle.`);
    continue;
  }
  if (!rows.length || rows.unparsedCells) {
    console.warn(`${id}: parsed ${rows.length} rows with ${rows.unparsedCells} unreadable cells; keeping the current bundle.`);
    continue;
  }
  const hash = createHash("sha256").update(text).digest("hex");
  const footer = sourceFooterFromHtml(text);
  const incomingDate = parseReleaseDate(footer);
  const existingDate = parseReleaseDate(record.sourceFooter || "");
  if (incomingDate !== null && existingDate !== null && incomingDate < existingDate) {
    console.warn(`${id}: official origin returned an older release (${footer}); keeping the current newer bundle.`);
    continue;
  }
  const target = TARGETS[id];
  const previous = existsSync(target) ? await readFile(target, "utf8") : "";
  const hashChanged = record.contentHash !== hash;
  const footerChanged = footer && record.sourceFooter !== footer;
  if (previous === text && !hashChanged && !footerChanged) {
    console.log(`${id}: unchanged (${record.sourceFooter || record.version || "verified release"}).`);
    continue;
  }
  if (previous !== text) {
    if (hashChanged && record.contentHash && existingDate !== null && incomingDate === null) {
      console.warn(`${id}: hash changed but no official release footer was found; keeping the current bundle.`);
      continue;
    }
    await writeFile(target, text, "utf8");
    updated += 1;
    console.log(`${id}: bundled verified release (${hash.slice(0, 12)}${footer ? `, ${footer}` : ""}).`);
  }
  if (hashChanged || footerChanged) {
    record.contentHash = hash;
    if (footer) {
      const generator = footer.match(/FET\s+([0-9.]+)/)?.[1];
      if (generator) record.sourceGenerator = generator;
      record.sourceFooter = footer;
    }
    record.bundledPath = `/data/timetable-${id}.html`;
    record.verified = true;
    const releaseVersion = releaseVersionFromFooter(footer);
    if (releaseVersion && incomingDate !== null && (!existingDate || incomingDate >= existingDate)) {
      registry.version = releaseVersion;
    }
    registryChanged = true;
  }
}
if (registryChanged) {
  const now = new Date().toISOString();
  registry.mode = "bundled";
  registry.checkedAt = now;
  registry.updatedAt = now;
  const written = writeJsonWhenChanged(REGISTRY_PATH, registry);
  console.log(written ? "Verified registry updated." : "Verified registry unchanged.");
}
console.log(`${updated} bundle(s) updated.`);
