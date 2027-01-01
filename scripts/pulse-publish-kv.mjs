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

/** Never overwrite a newer scheduled snapshot in KV with an older repository build. */
export function shouldPublishPulseSnapshot(existing, candidate) {
  const existingBuilt = Date.parse(existing?.builtAt || "") || 0;
  const candidateBuilt = Date.parse(candidate?.builtAt || "") || 0;
  if (!existingBuilt) return true;
  return candidateBuilt >= existingBuilt;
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

function wranglerInvocation(args) {
  if (existsSync(WRANGLER_CLI)) return { command: process.execPath, args: [WRANGLER_CLI, ...args] };
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  return { command: npx, args: ["--yes", "wrangler", ...args], env: { ...process.env, npm_config_yes: "true" } };
}

function runWranglerPut(key, valuePath, configPath, namespaceId) {
  const wranglerArgs = [
    "kv", "key", "put", key,
    "--namespace-id", namespaceId,
    "--path", valuePath,
    "--remote",
    "--config", configPath
  ];
  const inv = wranglerInvocation(wranglerArgs);
  const result = spawnSync(inv.command, inv.args, { cwd: ROOT, stdio: "inherit", env: inv.env || process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`wrangler kv key put failed for ${key} (exit ${result.status ?? 1}).`);
}

function readExistingPulseSnapshot(key, configPath, namespaceId) {
  const wranglerArgs = ["kv", "key", "get", key, "--namespace-id", namespaceId, "--remote", "--config", configPath];
  const inv = wranglerInvocation(wranglerArgs);
  const result = spawnSync(inv.command, inv.args, { cwd: ROOT, encoding: "utf8", env: inv.env || process.env, stdio: ["ignore", "pipe", "ignore"] });
  if (result.error || result.status !== 0 || !result.stdout) return null;
  const text = String(result.stdout).trim();
  try { return JSON.parse(text); } catch { /* wrangler may prefix log lines */ }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export function publishPulseSnapshot({ publicDir = PUBLIC, env = process.env, now = new Date().toISOString() } = {}) {
  const snapshot = buildPulseSnapshotFromDirectory(publicDir, { now, source: "repository-publish" });
  const status = buildPulseStatus(snapshot, now);
  const namespaceId = String(env.PULSE_KV_NAMESPACE_ID || PULSE_CONFIGURED_KV_ID);
  const configPath = writeExternalConfig(env, publicDir);
  const existing = readExistingPulseSnapshot(PULSE_SNAPSHOT_KEY, configPath, namespaceId);
  if (!shouldPublishPulseSnapshot(existing, snapshot)) {
    return { snapshot, status, namespaceId, configPath, published: false, skipped: true, existingBuiltAt: existing?.builtAt || "" };
  }
  const folder = path.join(tmpdir(), "opencode", "pulse-kv");
  mkdirSync(folder, { recursive: true });
  const snapshotPath = path.join(folder, "snapshot.json");
  const statusPath = path.join(folder, "status.json");
  writeFileSync(snapshotPath, JSON.stringify(snapshot), "utf8");
  writeFileSync(statusPath, JSON.stringify(status), "utf8");
  runWranglerPut(PULSE_SNAPSHOT_KEY, snapshotPath, configPath, namespaceId);
  runWranglerPut(PULSE_STATUS_KEY, statusPath, configPath, namespaceId);
  return { snapshot, status, namespaceId, configPath, published: true, skipped: false };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    const result = publishPulseSnapshot();
    if (result.skipped) {
      console.log(`Kept newer scheduled Pulse snapshot ${result.existingBuiltAt} in PULSE_DATA (repository snapshot ${result.snapshot.builtAt} is not newer).`);
    } else {
      console.log(`Published Pulse snapshot ${result.snapshot.builtAt} to PULSE_DATA (${Object.keys(result.snapshot.files).length} files).`);
    }
  } catch (error) {
    console.error(`Pulse KV publish failed: ${error?.message || error}`);
    process.exitCode = 1;
  }
}
