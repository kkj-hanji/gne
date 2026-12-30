#!/usr/bin/env node
/**
 * Repeatable deployment for GNDEC Pulse.
 *
 * Pulse lives under temp/gndec-pulse/ with zero Cloudflare code or config of
 * its own. This script (outside Pulse) writes a temporary Wrangler config
 * outside the repository and deploys temp/gndec-pulse/public to the production
 * `gndec-compass` Worker, together with the external Worker entrypoint, the
 * dedicated PULSE_DATA KV namespace and the Cron Trigger. The Worker overlays
 * validated auto-refreshed snapshots from PULSE_DATA on the bundled assets and
 * falls back to the bundled files whenever KV or the official source fails.
 *
 * Usage:
 *   node scripts/deploy-pulse.mjs            # test, deploy, then publish the validated KV snapshot
 *   node scripts/deploy-pulse.mjs --update   # rebuild Pulse data first (network/cache)
 *   node scripts/deploy-pulse.mjs --dry-run  # test + wrangler dry-run, no deploy
 *   node scripts/deploy-pulse.mjs --skip-tests
 *   node scripts/deploy-pulse.mjs --no-publish-kv  # deploy only; leave KV for the cron/next publish
 *
 * Environment:
 *   PULSE_WRANGLER_CONFIG  optional external config path (default under os.tmpdir()/opencode)
 *   PULSE_KV_NAMESPACE_ID  optional override for the dedicated PULSE_DATA namespace id
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PULSE_CONFIGURED_KV_ID, PULSE_CRON } from "../src/pulse-refresh.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PULSE = path.join(ROOT, "temp", "gndec-pulse");
const PUBLIC = path.join(PULSE, "public");
const WORKER_MAIN = path.join(ROOT, "src", "pulse-worker.js");
const WRANGLER_CLI = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");

export function pulseWranglerConfig(env = process.env, publicDir = PUBLIC) {
  return {
    name: "gndec-compass",
    main: WORKER_MAIN.replace(/\\/g, "/"),
    compatibility_date: "2026-08-11",
    triggers: {
      crons: [PULSE_CRON]
    },
    kv_namespaces: [
      {
        binding: "PULSE_DATA",
        id: String(env.PULSE_KV_NAMESPACE_ID || PULSE_CONFIGURED_KV_ID)
      }
    ],
    assets: {
      directory: String(publicDir).replace(/\\/g, "/"),
      binding: "ASSETS",
      run_worker_first: ["/api/*", "/data/*.json"],
      not_found_handling: "single-page-application"
    },
    observability: {
      enabled: true
    }
  };
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd || ROOT,
    stdio: "inherit",
    env: { ...process.env, ...(options.env || {}) }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function assertPulsePresent() {
  if (!existsSync(path.join(PUBLIC, "index.html")) || !existsSync(path.join(PUBLIC, "manifest.webmanifest"))) {
    throw new Error("GNDEC Pulse build is missing under temp/gndec-pulse/public.");
  }
}

export function writeExternalConfig(env = process.env, publicDir = PUBLIC) {
  const configPath = env.PULSE_WRANGLER_CONFIG
    || path.join(tmpdir(), "opencode", "gndec-pulse-wrangler.jsonc");
  mkdirSync(path.dirname(configPath), { recursive: true });
  const config = pulseWranglerConfig(env, publicDir);
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return configPath;
}

function runWrangler(configPath) {
  const wranglerArgs = ["deploy", "-c", configPath];
  if (dryRun) wranglerArgs.push("--dry-run", "--outdir", path.join(tmpdir(), "opencode", "gndec-pulse-dist"));
  const common = { cwd: ROOT, env: { PULSE_WRANGLER_CONFIG: configPath } };
  if (existsSync(WRANGLER_CLI)) {
    run(process.execPath, [WRANGLER_CLI, ...wranglerArgs], common);
    return;
  }
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  run(npx, ["--yes", "wrangler", ...wranglerArgs], { ...common, env: { ...common.env, npm_config_yes: "true" } });
}

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const update = args.has("--update");
const skipTests = args.has("--skip-tests");
const publishKv = !args.has("--no-publish-kv");

function main() {
  assertPulsePresent();
  if (update) {
    console.log("Updating GNDEC Pulse data from verified local/official snapshots...");
    run(process.execPath, [path.join(PULSE, "scripts", "build-data.mjs")], { cwd: PULSE });
  }
  if (!skipTests) {
    console.log("Running GNDEC Pulse self-tests before deployment...");
    run(process.execPath, [path.join(PULSE, "scripts", "test-app.mjs")], { cwd: PULSE });
  }
  const configPath = writeExternalConfig();
  console.log(`Using external Pulse Wrangler config: ${configPath}`);
  runWrangler(configPath);
  if (!dryRun && publishKv) {
    console.log("Publishing the validated Pulse snapshot to the PULSE_DATA KV namespace...");
    run(process.execPath, [path.join(ROOT, "scripts", "pulse-publish-kv.mjs")], {
      cwd: ROOT,
      env: { PULSE_WRANGLER_CONFIG: configPath }
    });
  }
  console.log(dryRun ? "Pulse dry-run completed; nothing deployed." : "GNDEC Pulse deployed to gndec-compass.");
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`Pulse deploy failed: ${error?.message || error}`);
    process.exitCode = 1;
  }
}
