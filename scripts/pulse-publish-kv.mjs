#!/usr/bin/env node
/**
 * Publish the validated Pulse data snapshot to the dedicated PULSE_DATA KV
 * namespace so the deployed Worker overlays the latest verified data without
 * waiting for the next Cron Trigger. Lives outside temp/gndec-pulse so the
 * Pulse app itself keeps no Cloudflare references.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  PULSE_APP_NAME,
  PULSE_CONFIGURED_KV_ID,
  PULSE_OVERLAY_FILES,
  PULSE_SCHEMA,
  PULSE_SNAPSHOT_KEY,
  PULSE_STATUS_KEY,
  snapshotPayload
} from "../src/pulse-refresh.js";
import { writeExternalConfig } from "./deploy-pulse.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "temp", "gndec-pulse", "public");
const WRANGLER_CLI = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");

export function buildPulseSnapshotFromDirectory(publicDir = PUBLIC, { now = new Date().toISOString(), source = "repository-publish" } = {}) {
  const files = {};
  for (const file of PULSE_OVERLAY_FILES) {
    const fp = path.join(publicDir, "data", file);
    if (!existsSync(fp)) continue;
    files[file] = JSON.parse(readFileSync(fp, "utf8"));
  }
  return snapshotPayload({
    files,
    builtAt: files["meta.json"]?.builtAt || now,
    publishedAt: now,
    source
  });
}

export function buildPulseStatus(snapshot, now = new Date().toISOString()) {
  const meta = snapshot.files["meta.json"] || {};
  const freshness = meta.freshness && typeof meta.freshness === "object" ? meta.freshness : {};
  const notices = snapshot.files["notices.json"] || {};
  const lastError = String(freshness.lastError || "").trim();
  const noticesError = /^notices:/i.test(lastError) ? lastError.replace(/^notices:\s*/i, "").slice(0, 240) : "";
  return {
    schema: PULSE_SCHEMA,
    app: PULSE_APP_NAME,
    lastAttemptAt: freshness.lastAttemptAt || now,
    lastSuccessAt: freshness.lastSuccessAt || (lastError ? "" : (freshness.checkedAt || snapshot.builtAt)),
    lastError: lastError.slice(0, 400),
    snapshotBuiltAt: snapshot.builtAt,
    snapshotPublishedAt: snapshot.publishedAt,
    source: snapshot.source,
    notices: {
      checkedAt: freshness.noticesCheckedAt || freshness.checkedAt || notices.fetchedAt || snapshot.builtAt,
      count: Array.isArray(notices.notices) ? notices.notices.length : 0,
      changed: false,
      error: noticesError
    },
    holidaySources: {
      checkedAt: freshness.holidaySourcesCheckedAt || "",
      years: freshness.holidaySourcesYears || [],
      error: ""
    }
  };
}

function runWranglerPut(key, valuePath, configPath, namespaceId) {
  const wranglerArgs = [
    "kv", "key", "put", key,
    "--namespace-id", namespaceId,
    "--path", valuePath,
    "--remote",
    "--config", configPath
  ];
  const common = { cwd: ROOT, stdio: "inherit", env: process.env };
  let result;
  if (existsSync(WRANGLER_CLI)) {
    result = spawnSync(process.execPath, [WRANGLER_CLI, ...wranglerArgs], common);
  } else {
    const npx = process.platform === "win32" ? "npx.cmd" : "npx";
    result = spawnSync(npx, ["--yes", "wrangler", ...wranglerArgs], { ...common, env: { ...process.env, npm_config_yes: "true" } });
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`wrangler kv key put failed for ${key} (exit ${result.status ?? 1}).`);
}

export function publishPulseSnapshot({ publicDir = PUBLIC, env = process.env, now = new Date().toISOString() } = {}) {
  const snapshot = buildPulseSnapshotFromDirectory(publicDir, { now, source: "repository-publish" });
  const status = buildPulseStatus(snapshot, now);
  const namespaceId = String(env.PULSE_KV_NAMESPACE_ID || PULSE_CONFIGURED_KV_ID);
  const configPath = writeExternalConfig(env, publicDir);
  const folder = path.join(tmpdir(), "opencode", "pulse-kv");
  mkdirSync(folder, { recursive: true });
  const snapshotPath = path.join(folder, "snapshot.json");
  const statusPath = path.join(folder, "status.json");
  writeFileSync(snapshotPath, JSON.stringify(snapshot), "utf8");
  writeFileSync(statusPath, JSON.stringify(status), "utf8");
  runWranglerPut(PULSE_SNAPSHOT_KEY, snapshotPath, configPath, namespaceId);
  runWranglerPut(PULSE_STATUS_KEY, statusPath, configPath, namespaceId);
  return { snapshot, status, namespaceId, configPath };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    const result = publishPulseSnapshot();
    console.log(`Published Pulse snapshot ${result.snapshot.builtAt} to PULSE_DATA (${Object.keys(result.snapshot.files).length} files).`);
  } catch (error) {
    console.error(`Pulse KV publish failed: ${error?.message || error}`);
    process.exitCode = 1;
  }
}
