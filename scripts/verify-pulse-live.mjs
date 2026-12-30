#!/usr/bin/env node
/**
 * Read-only live verification for the deployed GNDEC Pulse Worker.
 * Checks health/version/status, KV freshness metadata and public notice safety.
 * Never deploys, never writes data and never prints response bodies containing
 * unexpected details.
 */
const ORIGIN = String(process.env.PULSE_ORIGIN || "https://gndec-compass.koush3069.workers.dev").replace(/\/+$/, "");
const EXPECT_AUTO_REFRESH = process.env.PULSE_EXPECT_AUTO_REFRESH !== "0";
const OVERLAY_FILES = ["meta.json", "notices.json", "campus.json", "room-timetables.json"];

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

async function fetchWithRetry(pathname, { attempts = 3, timeoutMs = 25000 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(`${ORIGIN}${pathname}`, {
        headers: { "User-Agent": "GNDEC-Pulse-Verify/1.0", Accept: "application/json, text/html;q=0.9" },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "follow"
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw lastError || new Error("fetch failed");
}

async function fetchJson(pathname) {
  const res = await fetchWithRetry(pathname);
  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error(`${pathname} did not return JSON`);
  }
  return { res, body };
}

async function main() {
  let checks = 0;
  const ok = (condition, message) => {
    if (!condition) fail(message);
    else {
      checks += 1;
      console.log(`OK ${message}`);
    }
  };

  const home = await fetchWithRetry("/");
  const html = await home.text();
  ok(/GNDEC Pulse/i.test(html), "home page serves the Pulse app shell");

  const { body: health } = await fetchJson("/api/health");
  ok(health?.ok === true && health?.app === "GNDEC Pulse", "health reports GNDEC Pulse");
  ok(health?.localBrain === true && health?.runtimeInference === false, "health keeps the local deterministic Brain");
  ok(health?.data?.assets === true, "health sees the static asset binding");
  if (EXPECT_AUTO_REFRESH) {
    ok(health?.autoRefresh === true && health?.data?.autoRefreshStore === true, "health sees the PULSE_DATA auto-refresh store");
    ok(OVERLAY_FILES.every((file) => health?.data?.overlay?.includes(file)), "health lists the validated overlay files");
  }

  const { body: version } = await fetchJson("/api/version");
  ok(version?.app === "GNDEC Pulse" && version?.selfContained === true, "version identifies the self-contained app");
  ok(version?.autoUpdate?.overlay?.includes("data/meta.json") && version?.autoUpdate?.overlay?.includes("data/notices.json"), "version documents the auto-update overlay");
  if (EXPECT_AUTO_REFRESH) {
    ok(version?.autoUpdate?.enabled === true, "version reports auto-update enabled");
    ok(Boolean(version?.autoUpdate?.schedule), "version reports the refresh schedule");
  }

  const { body: status } = await fetchJson("/api/pulse-status");
  ok(status?.ok === true && /bundled verified snapshot/i.test(String(status?.fallback || "")), "status exposes the safe bundled fallback");
  if (EXPECT_AUTO_REFRESH) {
    ok(status?.configured === true, "status reports the auto-refresh store configured");
    ok(Object.prototype.hasOwnProperty.call(status?.status || {}, "lastError"), "status exposes honest lastError/lastSuccess fields");
  }

  const { res: metaRes, body: meta } = await fetchJson("/data/meta.json");
  const dataSource = metaRes.headers.get("X-Pulse-Data-Source");
  ok(dataSource === "auto-refresh" || dataSource === "bundled", `meta.json reports its data source (${dataSource || "missing"})`);
  ok(meta?.app === "GNDEC Pulse" && meta?.counts && typeof meta.counts === "object", "meta.json carries app metadata and counts");
  ok(meta?.freshness && typeof meta.freshness === "object" && "lastError" in meta.freshness, "meta.json carries honest freshness metadata");
  ok(String(meta?.builtAt || "").length > 0 && !Number.isNaN(Date.parse(meta.builtAt)), "meta.json has a valid build timestamp");

  const { res: noticeRes, body: notices } = await fetchJson("/data/notices.json");
  const noticeSource = noticeRes.headers.get("X-Pulse-Data-Source");
  ok(noticeSource === "auto-refresh" || noticeSource === "bundled", `notices.json reports its data source (${noticeSource || "missing"})`);
  const list = Array.isArray(notices?.notices) ? notices.notices : [];
  ok(list.length > 0, `notices.json contains ${list.length} public notices`);
  const serialized = JSON.stringify(notices);
  ok(!/safelinks|protection\.outlook|%40/i.test(serialized), "notices contain no Outlook safelink or encoded email");
  ok(list.every((notice) => notice && typeof notice.title === "string" && /^https:\/\//.test(String(notice.url || ""))), "every notice has a public title and https link");
  ok(list.every((notice) => !["body", "attachments", "studentName", "crn", "registrationNo", "phone"].some((key) => key in notice)), "notice rows expose only safe public fields");

  const sw = await fetchWithRetry("/sw.js");
  const swText = await sw.text();
  ok(/gndec-pulse-v\d+/.test(swText), "service worker is versioned");

  if (process.exitCode) throw new Error("One or more Pulse live checks failed.");
  console.log(`Pulse live verification passed: ${checks} checks against ${ORIGIN}`);
}

main().catch((error) => {
  console.error(`Pulse live verification failed: ${error?.message || error}`);
  process.exitCode = 1;
});
