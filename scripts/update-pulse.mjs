#!/usr/bin/env node
/**
 * Rebuild GNDEC Pulse's committed data snapshot from verified repository
 * sources and cached official snapshots, then run its self-tests.
 *
 * This wrapper lives outside temp/gndec-pulse so Pulse keeps no Cloudflare
 * deployment references. Use `npm run deploy:pulse -- --update` to update and
 * deploy in one step.
 */
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PULSE = path.join(ROOT, "temp", "gndec-pulse");

function run(script) {
  const result = spawnSync(process.execPath, [path.join(PULSE, "scripts", script)], {
    cwd: PULSE,
    stdio: "inherit",
    env: process.env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

try {
  console.log("Rebuilding GNDEC Pulse data snapshot...");
  run("build-data.mjs");
  console.log("Running GNDEC Pulse self-tests...");
  run("test-app.mjs");
  console.log("Pulse data snapshot updated and verified.");
} catch (error) {
  console.error(`Pulse update failed: ${error?.message || error}`);
  process.exitCode = 1;
}
