import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pulseWranglerConfig } from "../scripts/deploy-pulse.mjs";
import {
  PULSE_CONFIGURED_KV_ID,
  PULSE_CRON,
  PULSE_OVERLAY_FILES,
  PULSE_SNAPSHOT_KEY,
  PULSE_STATUS_KEY
} from "../src/pulse-refresh.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = path.join(ROOT, ".github", "workflows");

async function read(relative) {
  return readFile(path.join(ROOT, relative), "utf8");
}

test("external Pulse Wrangler config keeps Cloudflare setup outside the app folder", () => {
  const config = pulseWranglerConfig({}, "D:/repo/temp/gndec-pulse/public");
  assert.equal(config.name, "gndec-compass");
  assert.match(config.main.replace(/\\/g, "/"), /src\/pulse-worker\.js$/);
  assert.deepEqual(config.triggers.crons, [PULSE_CRON]);
  assert.deepEqual(config.kv_namespaces, [{ binding: "PULSE_DATA", id: PULSE_CONFIGURED_KV_ID }]);
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.assets.directory, "D:/repo/temp/gndec-pulse/public");
  assert.equal(config.assets.not_found_handling, "single-page-application");
  assert.deepEqual(config.assets.run_worker_first, ["/api/*", "/data/*.json"]);
  assert.equal(config.observability.enabled, true);
  assert.equal(PULSE_CONFIGURED_KV_ID, "e4372e30c90f428e8651e30750035b4e");
  assert.equal(PULSE_CRON, "17 */4 * * *");
  assert.deepEqual(PULSE_OVERLAY_FILES, ["meta.json", "notices.json", "campus.json", "room-timetables.json"]);
  assert.equal(PULSE_SNAPSHOT_KEY, "gndec-pulse:snapshot:v1");
  assert.equal(PULSE_STATUS_KEY, "gndec-pulse:status:v1");
});

test("Pulse CI workflow lints, tests and dry-runs the external deploy config", async () => {
  const ci = await read(".github/workflows/pulse-ci.yml");
  assert.match(ci, /name: Pulse CI/);
  assert.match(ci, /push:/);
  assert.match(ci, /pull_request:/);
  assert.match(ci, /workflow_dispatch:/);
  assert.match(ci, /temp\/gndec-pulse\/\*\*/);
  assert.match(ci, /src\/pulse-\*\.js/);
  assert.match(ci, /test\/pulse-\*\.mjs/);
  assert.match(ci, /npm ci/);
  assert.match(ci, /npm run lint/);
  assert.match(ci, /test-app\.mjs/);
  assert.match(ci, /node --test test\/pulse-\*\.test\.mjs/);
  assert.match(ci, /deploy-pulse\.mjs --dry-run --skip-tests/);
  assert.doesNotMatch(ci, /CLOUDFLARE_API_TOKEN|secrets\./);
});

test("Pulse refresh workflow rebuilds safely, commits only real changes and deploys conditionally", async () => {
  const refresh = await read(".github/workflows/pulse-refresh.yml");
  assert.match(refresh, /name: Pulse data refresh/);
  assert.match(refresh, /schedule:/);
  assert.match(refresh, /cron: "\*\/10 \* \* \* \*"/);
  assert.match(refresh, /workflow_dispatch:/);
  assert.match(refresh, /contents: write/);
  assert.match(refresh, /temp\/gndec-pulse\/scripts\/build-data\.mjs/);
  assert.match(refresh, /temp\/gndec-pulse\/public\/data/);
  assert.match(refresh, /git status --porcelain/);
  assert.match(refresh, /temp\/gndec-pulse\/scripts\/test-app\.mjs/);
  assert.match(refresh, /node --test test\/pulse-\*\.test\.mjs/);
  assert.match(refresh, /if: steps\.detect\.outputs\.changed == 'true'/);
  assert.match(refresh, /git push/);
  assert.match(refresh, /CF_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(refresh, /deploy:\n\s+description: "Deploy and publish KV even when no data changed"/);
  assert.match(refresh, /if: \(steps\.commit\.outputs\.changed == 'true' \|\| inputs\.deploy == true\) && env\.CF_TOKEN != ''/);
  assert.match(refresh, /deploy-pulse\.mjs --skip-tests/);
  assert.match(refresh, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(refresh, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}/);
});

test("Pulse live verification workflow checks health, fresh data provenance and safe notices", async () => {
  const verify = await read(".github/workflows/pulse-verify.yml");
  assert.match(verify, /name: Pulse live verification/);
  assert.match(verify, /schedule:/);
  assert.match(verify, /cron: "25 2 \* \* \*"/);
  assert.match(verify, /contents: read/);
  assert.match(verify, /issues: write/);
  assert.match(verify, /scripts\/verify-pulse-live\.mjs/);
  assert.match(verify, /PULSE_ORIGIN: https:\/\/gndec-compass\.koush3069\.workers\.dev/);
  assert.match(verify, /if: failure\(\)/);

  const script = await read("scripts/verify-pulse-live.mjs");
  assert.match(script, /\/api\/health/);
  assert.match(script, /\/api\/version/);
  assert.match(script, /\/api\/pulse-status/);
  assert.match(script, /\/data\/meta\.json/);
  assert.match(script, /\/data\/notices\.json/);
  assert.match(script, /X-Pulse-Data-Source/);
  assert.match(script, /safelinks|protection\.outlook/);
});

test("Pulse app folder still contains no Cloudflare references and workflows stay outside it", async () => {
  const files = [];
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(?:html|js|css|json|webmanifest|svg|md|txt)$/i.test(entry.name)) files.push(full);
    }
  }
  await walk(path.join(ROOT, "temp", "gndec-pulse", "public"));
  for (const file of files) {
    const content = await readFile(file, "utf8");
    assert.doesNotMatch(content, /cloudflare|workers\.dev|pages\.dev|wrangler/i, path.relative(ROOT, file));
  }
  const workflowFiles = await readdir(WORKFLOWS);
  assert.equal(workflowFiles.some((name) => name.startsWith("pulse-")), true);
  const pkg = JSON.parse(await read("package.json"));
  assert.match(pkg.scripts.lint, /src\/pulse-refresh\.js/);
  assert.match(pkg.scripts.lint, /src\/pulse-core\.js/);
  assert.match(pkg.scripts.lint, /src\/pulse-worker\.js/);
  assert.match(pkg.scripts.lint, /scripts\/pulse-publish-kv\.mjs/);
  assert.match(pkg.scripts.lint, /scripts\/verify-pulse-live\.mjs/);
});
