#!/usr/bin/env node
/**
 * Repeatable deployment for GNDEC Pulse.
 *
 * Pulse lives under temp/gndec-pulse/ with zero Cloudflare code or config of
 * its own. This script (outside Pulse) writes a temporary Wrangler config
 * outside the repository and deploys only temp/gndec-pulse/public to the
 * production `gndec-compass` Worker.
 *
 * Usage:
 *   node scripts/deploy-pulse.mjs            # test, then deploy the current snapshot
 *   node scripts/deploy-pulse.mjs --update   # rebuild Pulse data first (network/cache)
 *   node scripts/deploy-pulse.mjs --dry-run  # test + wrangler dry-run, no deploy
 *   node scripts/deploy-pulse.mjs --skip-tests
 *
 * Environment:
 *   PULSE_WRANGLER_CONFIG  optional external config path (default under os.tmpdir()/opencode)
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PULSE = path.join(ROOT, "temp", "gndec-pulse");
const PUBLIC = path.join(PULSE, "public");
const WRANGLER_CLI = path.join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const update = args.has("--update");
const skipTests = args.has("--skip-tests");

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

function writeExternalConfig() {
  const configPath = process.env.PULSE_WRANGLER_CONFIG
    || path.join(tmpdir(), "opencode", "gndec-pulse-wrangler.jsonc");
  mkdirSync(path.dirname(configPath), { recursive: true });
  const config = {
    name: "gndec-compass",
    compatibility_date: "2026-08-11",
    assets: {
      directory: PUBLIC.replace(/\\/g, "/")
    }
  };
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
  console.log(dryRun ? "Pulse dry-run completed; nothing deployed." : "GNDEC Pulse deployed to gndec-compass.");
}

try {
  main();
} catch (error) {
  console.error(`Pulse deploy failed: ${error?.message || error}`);
  process.exitCode = 1;
}
