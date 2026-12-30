import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { access, readFile } from "node:fs/promises";
import { parseHTML } from "linkedom";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const swVersion = (await read("../next/sw.js")).match(/const VERSION = "([^"]+)"/)?.[1];
const shellCacheName = `${swVersion}-shell`;
const dataCacheName = `${swVersion}-data`;
const exists = async (path) => {
  try { await access(new URL(path, import.meta.url)); return true; } catch { return false; }
};

test("the topbar clock gives the date and current time the same readable size", async () => {
  const css = await read("../next/styles.css");
  assert.match(css, /\.topbar-clock-date, \.topbar-clock-time \{ font-size: \.82rem; \}/);
  assert.match(css, /\.topbar-clock-date, \.topbar-clock-time \{ font-size: \.86rem; \}/);
});

test("desktop Ask lets the document scroll while mobile retains its internal chat scroller", async () => {
  const app = await read("../next/app.js");
  const css = await read("../next/styles.css");
  assert.match(app, /function scrollChatToBottom\(windowEl\)/);
  assert.match(app, /window\.scrollTo\(0, Math\.max\(0, document\.documentElement\.scrollHeight - window\.innerHeight\)\)/);
  assert.match(app, /windowEl\.scrollTop = Math\.max\(0, windowEl\.scrollHeight - windowEl\.clientHeight\)/);
  assert.match(app, /requestAnimationFrame\(settle\)/);
  assert.match(app, /if \(forceScroll \|\| v\("ask\.autoScroll"\)\) scrollChatToBottom\(windowEl\)/);
  const desktopAsk = css.slice(css.lastIndexOf("@media (min-width: 981px)"));
  assert.match(desktopAsk, /body:has\(\.page-ask\) \{ min-height: 100dvh; height: auto; overflow-x: hidden; overflow-y: auto; \}/);
  assert.match(desktopAsk, /\.app-shell:has\(\.page-ask\) main \{[\s\S]*?height: auto;[\s\S]*?overflow: visible;/);
  assert.match(desktopAsk, /\.app-shell:has\(\.page-ask\) #view \{ min-height: 0; overflow: visible; \}/);
  assert.match(desktopAsk, /\.app-shell:has\(\.page-ask\) \.chat-window \{[\s\S]*?overflow: visible;/);
  assert.match(css, /\.page-ask \.chat-window \{\s*min-height: 0;\s*overflow-y: auto;/);
});

test("Ask rejects overlong prompts explicitly instead of silently answering a truncated prefix", async () => {
  const app = await read("../next/app.js");
  const sendQuestion = app.slice(app.indexOf("async function sendQuestion("), app.indexOf("function updateChatHead("));
  assert.match(sendQuestion, /const question = String\(rawQuestion \|\| ""\)\.trim\(\);/);
  assert.match(sendQuestion, /const questionTooLong = question\.length > 800/);
  assert.match(sendQuestion, /if \(questionTooLong\) \{[\s\S]*?intent: "TOO_LONG"[\s\S]*?return;/);
  assert.match(sendQuestion, /I did not truncate it or answer only part of it/);
  assert.doesNotMatch(sendQuestion, /String\(rawQuestion[^\n]*\.slice\(0, 800\)/);
});

test("explicit student and faculty questions resolve locally before the optional Brain", async () => {
  const app = await read("../next/app.js");
  assert.match(app, /const personQuestion = seatingQuestion \? null : parsePersonQuestion\(question\)/);
  assert.match(app, /personQuestion\?\.role === "student".*?await loadStudents\(\{ quiet: true \}\)/s);
  assert.match(app, /personQuestion\?\.role === "faculty".*?await loadFaculty\(\)/s);
  const explicitPerson = app.indexOf('personQuestion && personQuestion.role !== "ambiguous"');
  const localAnswer = app.indexOf("answer = answerLocally(question, ctx, previousMemory)");
  const ambiguousPerson = app.indexOf('personQuestion?.role === "ambiguous"');
  const brain = app.indexOf("runBrain(question, ctx)");
  assert.ok(explicitPerson >= 0 && explicitPerson < localAnswer, "role-specific person lookup runs before generic local teacher matching");
  assert.ok(localAnswer < ambiguousPerson && ambiguousPerson < brain, "name-only choices appear before the optional Brain can guess a role");
});

test("HOD questions wait for the official campus directory and never fall through to room matching", async () => {
  const app = await read("../next/app.js");
  const answer = await read("../next/engine/answer.js");
  const hodPrefetch = app.indexOf("if (wantsHodDirectory && state.campusStatus !== \"ready\") await loadCampus()");
  const contextBuild = app.indexOf("const ctx = currentAnswerContext()", hodPrefetch);
  assert.ok(hodPrefetch >= 0 && contextBuild > hodPrefetch, "the live official directory is loaded before AI routing");
  assert.match(answer, /intent: "DEPARTMENT_UNAVAILABLE"/);
  assert.match(answer, /refuse to substitute a room or teacher/);
});

test("official course shorthand and bare semester choices resolve before timetable fuzzy matching", async () => {
  const app = await read("../next/app.js");
  const courseOptions = app.indexOf("function answerFirstYearQuestion");
  const genericSchedule = app.indexOf("answer = answerLocally(question, ctx, previousMemory)");
  assert.ok(courseOptions >= 0 && courseOptions < genericSchedule, "Math/PPS course identity wins before the weekly timetable alias matcher");
  assert.match(app, /answerFirstYearCourseOptions\(question, state\.firstYearSyllabusCourses, \{ semester \}\)/);
  assert.match(app, /answerBareSemesterOptions\(question\)/);
  assert.ok(app.indexOf("else if (isCompound)") < app.indexOf("if (!answer && !isCompound)"), "compound course and schedule questions are handled before single-course routing");
});

test("first-year Ask semester routing calls the imported semester parser", async () => {
  const app = await read("../next/app.js");
  const start = app.indexOf("function answerFirstYearQuestion(");
  const end = app.indexOf("async function sendQuestion(", start);
  const router = app.slice(start, end);
  assert.ok(start >= 0 && end > start, "the first-year router is available for the semester regression check");
  assert.match(app, /searchSyllabus, semesterFromQuestion, syllabusDepartmentFromText/);
  assert.match(router, /const explicitSemester = semesterFromQuestion\(question\)/);
  assert.match(router, /if \(explicitSemester && !firstYearSchemeSupportsSemester\(explicitSemester\)\) return null/);
  assert.match(app, /const indexedDepartmentForQuestion = \(query\) => \{[\s\S]*?profileSyllabusDepartment === "Applied Sciences"\) return ""/);
  assert.doesNotMatch(router, /semesterNumberInQuestion/);
});

test("the PWA install warning comes from the intentional custom install prompt flow", async () => {
  const app = await read("../next/app.js");
  const start = app.indexOf("function setupInstallPrompt(");
  const end = app.indexOf("function syncVisualViewportHeight(", start);
  const installFlow = app.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(installFlow, /window\.addEventListener\("beforeinstallprompt"/);
  assert.match(installFlow, /event\.preventDefault\(\);[\s\S]*?state\.installPrompt = event/);
  assert.match(installFlow, /const install = async \(\) => \{[\s\S]*?state\.installPrompt\.prompt\(\)/);
  assert.match(installFlow, /\$\("#install-button"\)\?\.addEventListener\("click", install\)/);
});

test("compound Ask prompts keep course facts, timetable answers and selectable choices together", async () => {
  const app = await read("../next/app.js");
  const engine = await read("../next/engine/answer.js");
  const compoundStart = app.indexOf("else if (isCompound)");
  const compoundEnd = app.indexOf("else if (seatingQuestion)", compoundStart);
  const compoundRouter = app.slice(compoundStart, compoundEnd);
  assert.ok(compoundStart >= 0 && compoundEnd > compoundStart);
  assert.match(app, /splitCompoundQuestions\(question, ctx\)/);
  assert.match(app, /if \(compound\.overflow\) \{[\s\S]*?tooManyQuestionsAnswer\(\)/);
  assert.match(compoundRouter, /answerFirstYearQuestion\(part\.question/);
  assert.match(compoundRouter, /answerLocally\(part\.question, ctx, turnMemory\)/);
  assert.match(compoundRouter, /combineQuestionAnswers\(answers, unresolved\)/);
  assert.match(engine, /suggestions: \[\.\.\.new Set\(valid\.flatMap/);
});

async function createServiceWorker(fetcher) {
  const source = await read("../next/sw.js");
  const origin = "https://app.test";
  const listeners = new Map();
  const records = new Map();
  const keyOf = (request) => new URL(typeof request === "string" ? request : request.url, origin).href;
  class MemoryCache {
    constructor(name) { this.name = name; this.entries = new Map(); }
    async match(request) { return this.entries.get(keyOf(request))?.clone(); }
    async put(request, response) { this.entries.set(keyOf(request), response.clone()); }
    async delete(request) { return this.entries.delete(keyOf(request)); }
    async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
    async add(request) { await this.put(request, await fetcher(new Request(keyOf(request)))); }
  }
  const caches = {
    async open(name) {
      if (!records.has(name)) records.set(name, new MemoryCache(name));
      return records.get(name);
    },
    async keys() { return [...records.keys()]; },
    async delete(name) { return records.delete(name); }
  };
  const self = {
    location: { origin },
    clients: { claim: async () => {} },
    addEventListener(name, handler) { listeners.set(name, handler); },
    skipWaiting() {}
  };
  runInNewContext(source, { self, caches, fetch: fetcher, Request, Response, Headers, URL, Date, Promise, console });
  return {
    caches,
    async fetch(requestUrl, { mode = "cors", cache = "default" } = {}) {
      const request = new Request(new URL(requestUrl, origin), { cache });
      if (mode !== "cors") Object.defineProperty(request, "mode", { value: mode });
      let responsePromise = null;
      const waits = [];
      listeners.get("fetch")({
        request,
        respondWith(promise) { responsePromise = Promise.resolve(promise); },
        waitUntil(promise) { waits.push(Promise.resolve(promise)); }
      });
      return {
        handled: Boolean(responsePromise),
        response: responsePromise ? await responsePromise : null,
        async waitForLifetime() { await Promise.all(waits); }
      };
    }
  };
}

test("the app shell declares the PWA contract", async () => {
  const html = await read("../next/index.html");
  const { document } = parseHTML(html);

  assert.equal(document.documentElement.getAttribute("lang"), "en");
  assert.ok(document.querySelector('meta[name="viewport"]')?.getAttribute("content").includes("width=device-width"));
  assert.equal(document.querySelector('link[rel="manifest"]')?.getAttribute("href"), "./manifest.webmanifest");
  assert.ok(document.querySelector('link[rel="icon"]'));
  assert.ok(document.querySelector('link[rel="apple-touch-icon"]'));
  assert.equal(document.querySelectorAll("script[src]").length, 2);
  assert.equal(document.querySelector('script[type="module"]')?.getAttribute("src"), "./app.js");
  assert.equal(document.querySelector("noscript") !== null, true);
  assert.match(document.querySelector("noscript").textContent, /Compass Next needs JavaScript/i);
  assert.match(document.querySelector("noscript").textContent, /GNDEC timetable directory/i);

  for (const id of [
    "view", "sidebar", "side-nav", "topbar", "bottom-nav", "boot-skeleton",
    "menu-button", "scrim", "command-palette", "command-input", "command-results",
    "toast-root", "update-banner", "update-reload", "update-dismiss",
    "install-button", "install-side", "avatar-button",
    "avatar-initials", "build-line"
  ]) {
    assert.ok(document.getElementById(id), `missing #${id}`);
  }
});

test("the shell has no external fonts, styles or scripts", async () => {
  const html = await read("../next/index.html");
  const css = await read("../next/styles.css");
  assert.doesNotMatch(html, /<link[^>]+rel="(?:stylesheet|preconnect|dns-prefetch)"[^>]*href="https?:\/\//i);
  assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//i);
  assert.doesNotMatch(css, /@import\s+url\(\s*["']?https?:/i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i);
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic/i);
});

test("the manifest is installable and every icon exists", async () => {
  const manifest = JSON.parse(await read("../next/manifest.webmanifest"));
  assert.equal(manifest.name, "GNDEC Compass");
  assert.equal(manifest.short_name, "Compass");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.start_url, "./today");
  assert.ok(manifest.background_color && manifest.theme_color);
  assert.equal(manifest.icons.some((icon) => icon.sizes === "192x192"), true);
  assert.equal(manifest.icons.some((icon) => icon.sizes === "512x512"), true);
  assert.equal(manifest.icons.some((icon) => icon.purpose === "maskable"), true);
  assert.ok(manifest.shortcuts.length >= 2);

  for (const icon of manifest.icons) {
    assert.equal(await exists(`../next/${icon.src.replace("./", "")}`), true, `missing ${icon.src}`);
  }
});

test("the manifest and directory keep every URL on the app origin", async () => {
  const manifest = JSON.parse(await read("../next/manifest.webmanifest"));
  const urls = [manifest.start_url, ...manifest.shortcuts.map((shortcut) => shortcut.url)];
  for (const url of urls) assert.doesNotMatch(url, /#\//, `hash route leaked into ${url}`);
  const app = await read("../next/app.js");
  assert.match(app, /\/api\/faculty\/photo\?id=/);
  assert.doesNotMatch(app, /src="\$\{escapeHtml\(record\.photoUrl\)\}"/);
  assert.doesNotMatch(app, /\/api\/legacy\//);
  assert.match(app, /function facultyRecordForTeacher\(/);
  assert.match(app, /function facultyAvatar\(/);
  assert.match(app, /data-faculty-initials/);
  assert.match(app, /state\.route === "teachers" && state\.facultyStatus === "idle"/);
  assert.match(app, /fetchTimetableSource\("groups", "\/data\/timetable-groups\.html"/);
  assert.match(app, /fetchTimetableSource\("rooms", "\/data\/timetable-rooms\.html"/);
  assert.match(app, /fetchJson\("\/api\/sources"/);
});

test("the service worker precaches the real shell and stays self-contained", async () => {
  const sw = await read("../next/sw.js");
  assert.match(sw, /compass-next-v/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(sw, /request\.method !== "GET"/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /\/api\/sources/);
  assert.doesNotMatch(sw, /legacy\.compass|caches\.open\([^)]*legacy/i);
  assert.doesNotMatch(sw, /\/api\/legacy/);

  const assets = [...sw.matchAll(/"\.\/([^"]+)"/g)].map((match) => match[1]).filter(Boolean);
  assert.ok(assets.includes("index.html"));
  assert.ok(assets.includes("app.js"));
  assert.ok(assets.includes("engine/chat-copy.js"), "chat formatting remains available after an offline install");
  assert.ok(assets.includes("engine/college.js"), "bundled college facts remain available offline");
  assert.ok(assets.includes("styles.css"));
  assert.ok(assets.includes("engine/profile-history.js"), "the new profile picker works after an offline install");
  assert.ok(assets.includes("engine/people.js"), "student/faculty intent routing works after an offline install");
  assert.ok(assets.includes("engine/seating.js"), "local sitting-plan intent stays available offline");
  assert.equal(assets.includes("data/timetable-groups.html"), false, "large timetable HTML loads on demand");
  assert.equal(assets.includes("data/timetable-rooms.html"), false, "large room HTML loads on demand");
  for (const asset of new Set(assets)) {
    assert.equal(await exists(`../next/${asset}`), true, `service worker references missing ${asset}`);
  }
});

test("the worker caches only its allowlisted public endpoints and respects private cache headers", async () => {
  const calls = [];
  const worker = await createServiceWorker(async (request) => {
    calls.push(request.url);
    return new Response("public", { headers: { "Cache-Control": "public, max-age=300" } });
  });
  for (const path of ["/api/admin/ai/status", "/api/admin/ai/unlock", "/api/legacy/api/sources", "/api/chat", "/api/unknown"]) {
    const result = await worker.fetch(path);
    assert.equal(result.handled, false, `${path} bypasses Cache API`);
  }
  assert.equal(calls.length, 0);

  const syllabusIndex = await worker.fetch("/data/syllabus-course-index.json");
  await syllabusIndex.waitForLifetime();
  assert.equal(syllabusIndex.handled, true);
  assert.equal(await syllabusIndex.response.text(), "public");

  for (const cacheControl of ["no-store", "private, max-age=60"]) {
    const privateWorker = await createServiceWorker(async () => new Response("sensitive", { headers: { "Cache-Control": cacheControl } }));
    const result = await privateWorker.fetch("/api/content");
    await result.waitForLifetime();
    assert.equal(await result.response.text(), "sensitive");
    const dataCache = await privateWorker.caches.open(dataCacheName);
    assert.equal((await dataCache.keys()).length, 0, `${cacheControl} responses are not stored`);
  }
});

test("a fresh public-data hit returns immediately and its revalidation completes within worker lifetime", async () => {
  let calls = 0;
  const worker = await createServiceWorker(async () => new Response(`v${++calls}`, { headers: { "Cache-Control": "public, max-age=300" } }));
  const first = await worker.fetch("/api/content");
  await first.waitForLifetime();
  assert.equal(await first.response.text(), "v1");

  const second = await worker.fetch("/api/content");
  assert.equal(await second.response.text(), "v1");
  assert.equal(second.response.headers.get("x-compass-cache"), "hit");
  await second.waitForLifetime();
  assert.equal(calls, 2, "one background refresh ran after serving the cache hit");

  const third = await worker.fetch("/api/content");
  assert.equal(await third.response.text(), "v2");
  await third.waitForLifetime();
});

test("warm static assets stay cache-first and offline navigation falls back to the shell", async () => {
  let calls = 0;
  const worker = await createServiceWorker(async () => {
    calls += 1;
    return new Response("module", { headers: { "Content-Type": "text/javascript" } });
  });
  const first = await worker.fetch("/app.js");
  await first.waitForLifetime();
  assert.equal(await first.response.text(), "module");
  const second = await worker.fetch("/app.js");
  await second.waitForLifetime();
  assert.equal(await second.response.text(), "module");
  assert.equal(calls, 1, "a warm launch does not revalidate every shell module");

  const shell = await worker.caches.open(shellCacheName);
  await shell.put("/index.html", new Response("<main>offline shell</main>", { headers: { "Content-Type": "text/html" } }));
  const offlineWorker = await createServiceWorker(async () => { throw new Error("offline"); });
  const offlineShell = await offlineWorker.caches.open(shellCacheName);
  await offlineShell.put("/index.html", new Response("<main>offline shell</main>", { headers: { "Content-Type": "text/html" } }));
  const navigation = await offlineWorker.fetch("/today", { mode: "navigate" });
  assert.equal(await navigation.response.text(), "<main>offline shell</main>");
  await navigation.waitForLifetime();
});

test("online navigations refresh corrected notice pages before using offline cache", async () => {
  let online = true;
  const worker = await createServiceWorker(async () => {
    if (!online) throw new Error("offline");
    return new Response("<main>current datesheet</main>", { headers: { "Content-Type": "text/html" } });
  });
  const shell = await worker.caches.open(shellCacheName);
  await shell.put("/notices/mse2-theory-2026.html", new Response("<main>stale app shell</main>", { headers: { "Content-Type": "text/html" } }));

  const onlineNavigation = await worker.fetch("/notices/mse2-theory-2026.html", { mode: "navigate" });
  assert.equal(await onlineNavigation.response.text(), "<main>current datesheet</main>");
  await onlineNavigation.waitForLifetime();

  online = false;
  const offlineNavigation = await worker.fetch("/notices/mse2-theory-2026.html", { mode: "navigate" });
  assert.equal(await offlineNavigation.response.text(), "<main>current datesheet</main>", "the corrected document remains available offline after a successful refresh");
  await offlineNavigation.waitForLifetime();
});

test("shell trimming retains pinned startup assets while caching lazy PDF modules", async () => {
  const worker = await createServiceWorker(async () => new Response("module", { headers: { "Content-Type": "text/javascript" } }));
  const shell = await worker.caches.open(shellCacheName);
  await shell.put("/index.html", new Response("pinned shell", { headers: { "Content-Type": "text/html" } }));
  for (let index = 0; index < 120; index += 1) {
    const result = await worker.fetch(`/lazy-${index}.js`);
    await result.waitForLifetime();
  }
  const lazy = await worker.fetch("/vendor/pdf.min.mjs");
  assert.equal(await lazy.response.text(), "module");
  await lazy.waitForLifetime();
  const keys = (await shell.keys()).map((request) => new URL(request.url).pathname);
  assert.ok(keys.includes("/index.html"), "the pinned app shell cannot be evicted by lazy assets");
  assert.ok(keys.includes("/vendor/pdf.min.mjs"), "PDF.js modules are runtime cached as static assets");
  assert.equal(keys.length, 100, "the shell cache remains bounded");

  const app = await read("../next/app.js");
  assert.match(app, /let hasSeenController = Boolean\(navigator\.serviceWorker\.controller\)/);
  assert.match(app, /if \(!hasSeenController\) \{ hasSeenController = true; return; \}/);
});

test("the public-data cache has a bounded entry count and retains recent offline data", async () => {
  const worker = await createServiceWorker(async () => new Response("data", { headers: { "Cache-Control": "public, max-age=300" } }));
  for (let index = 0; index < 84; index += 1) {
    const result = await worker.fetch(`/api/content?v=${index}`);
    await result.waitForLifetime();
  }
  const cache = await worker.caches.open(dataCacheName);
  assert.equal((await cache.keys()).length, 80);

  const recent = new Response("saved datesheet", { headers: { "Cache-Control": "public", "X-Compass-Cached-At": String(Date.now() - 2 * 24 * 60 * 60 * 1000) } });
  await cache.put("/api/content", recent);
  const offlineWorker = await createServiceWorker(async () => { throw new Error("offline"); });
  const offlineCache = await offlineWorker.caches.open(dataCacheName);
  await offlineCache.put("/api/content", recent);
  const offline = await offlineWorker.fetch("/api/content");
  assert.equal(await offline.response.text(), "saved datesheet");
  assert.equal(offline.response.headers.get("x-compass-offline"), "1");
  await offline.waitForLifetime();
});

test("PWA icon files are valid PNGs and the SVG is self-contained", async () => {
  for (const file of ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
    const buffer = await readFile(new URL(`../next/icons/${file}`, import.meta.url));
    assert.equal(buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${file} is not a PNG`);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    const expected = file.includes("192") ? 192 : 512;
    assert.equal(width, expected, `${file} width`);
    assert.equal(height, expected, `${file} height`);
  }
  const svg = await read("../next/icons/icon.svg");
  assert.match(svg, /<svg[^>]+viewBox="0 0 512 512"/);
  // The SVG namespace is a name, not a network fetch.
  assert.doesNotMatch(svg, /(?:href|src)="https?:|<image\b|<use\b/);
});

test("the boot script applies saved appearance before paint", async () => {
  const boot = await read("../next/boot.js");
  assert.match(boot, /gndec-compass-next-settings-v2/);
  assert.match(boot, /data\.theme|dataset\.theme/);
  assert.match(boot, /prefers-color-scheme/);
  assert.match(boot, /try\s*\{/);
  assert.match(boot, /catch/);
  assert.doesNotMatch(boot, /fetch\(|import\s/);
});

test("every ES module import resolves to a real local file", async () => {
  for (const file of [
    "next/app.js", "next/settings-registry.js", "next/settings-store.js",
    "next/engine/datetime.js", "next/engine/fet-parser.js", "next/engine/free-rooms.js",
    "next/engine/answer.js", "next/engine/brain-bridge.js", "next/engine/storage.js",
    "next/engine/reminders.js", "next/engine/ics.js"
  ]) {
    const source = await read(`../${file}`);
    for (const match of source.matchAll(/from\s+"(\.[^"]+)"/g)) {
      const resolved = new URL(match[1], new URL(`../${file}`, import.meta.url));
      assert.equal(await exists(resolved.href), true, `${file} imports missing ${match[1]}`);
    }
  }
});

test("the new app talks only to its own origin and bundled data", async () => {
  const app = await read("../next/app.js");
  const urls = [...app.matchAll(/fetch\(\s*[`"']([^`"']+)/g)].map((match) => match[1]);
  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.match(url, /^\/(?:api|data)\//, `unexpected fetch target ${url}`);
  }
  assert.doesNotMatch(app, /\/api\/legacy\//);
  assert.match(app, /fetchJson\("\/api\/sources"/);
  assert.match(app, /\/data\/timetable-groups\.html/);
  assert.match(app, /\/data\/timetable-rooms\.html/);
  assert.match(app, /\/data\/timetable-subgroups\.html/);
  assert.match(app, /function isTimetableDocument/);
  assert.match(app, /let subgroupSchedule = \[\]/);
  assert.match(app, /subgroupSchedule = readVerifiedFetTimetable\(subgroup\.text, "subgroups"\)/);
  for (const line of app.split("\n").filter((text) => text.includes("localStorage."))) {
    assert.match(line, /try\s*\{/, `unguarded storage access: ${line.trim()}`);
  }
});

test("the deployment configs keep Next self-contained and legacy local-only", async () => {
  const next = JSON.parse(await read("../wrangler.next.jsonc"));
  const registry = await read("../next/settings-registry.js");
  const registryVersion = registry.match(/export const APP_VERSION = "([^"]+)"/)?.[1];
  assert.equal(next.name, "gndec-compass-next");
  assert.equal(next.main, "src/next-worker.js");
  assert.equal(next.assets.directory, "next");
  assert.equal(next.assets.binding, "ASSETS");
  assert.deepEqual(next.assets.run_worker_first, ["/", "/api/*", "/today", "/timetable", "/rooms", "/teachers", "/ask", "/notices", "/papers", "/syllabus", "/calendar", "/directory", "/compare", "/settings", "/admin"]);
  assert.equal("LEGACY_ORIGIN" in (next.vars || {}), false);
  assert.equal("services" in next, false);
  assert.match(next.vars.PUBLIC_ORIGIN, /^https:\/\//);
  assert.match(next.vars.V2_ORIGIN, /^https:\/\//);
  assert.equal(next.vars.APP_VERSION, registryVersion);

  for (const file of ["../wrangler.jsonc", "../wrangler.legacy.jsonc"]) {
    const text = await read(file);
    const config = JSON.parse(text);
    assert.equal(config.name, "gndec-compass-legacy-local", `${file} must not target production`);
    assert.equal(config.main, "src/worker.js");
    assert.equal(config.assets.directory, "public");
    assert.equal("triggers" in config, false, "legacy stays local-only without crons");
  }

  const pkg = JSON.parse(await read("../package.json"));
  assert.equal(pkg.scripts["deploy"], "node scripts/deploy-pulse.mjs");
  assert.equal(pkg.scripts["deploy:pulse"], "node scripts/deploy-pulse.mjs");
  assert.equal("deploy:legacy" in pkg.scripts, false);
  assert.match(pkg.scripts.dev, /wrangler dev/);
});

test("the first-year scheme semester choice stays shared with Ask Compass", async () => {
  const app = await read("../next/app.js");
  const css = await read("../next/styles.css");
  assert.match(app, /SCHEME_SEMESTER_KEY\s*=\s*"gndec-compass-next-scheme-semester-v1"/);
  assert.match(app, /storageSet\(SCHEME_SEMESTER_KEY, semester\)/);
  assert.match(app, /storageSet\(SCHEME_SEMESTER_KEY, state\.schemeSemesterChoice\)/);
  assert.match(app, /state\.schemeSemesterChoice = \["1", "2"\]\.includes\(syllabusSemester\.value\) \? syllabusSemester\.value : "all"/);
  assert.match(app, /const profileIsFirstYear = \["1", "2"\]\.includes\(profileSemester\)[\s\S]*?firstYearProfile && !profileSemester/);
  assert.match(app, /firstYearProfile && profileIsFirstYear && \["1", "2"\]\.includes\(state\.schemeSemesterChoice\)[\s\S]*?profileSemester \|\| firstYear\.semester/);
  assert.match(app, /answerFirstYearSyllabus\(question, state\.firstYearSyllabusCourses, firstYearPreviousCourse, \{ semester \}\)/);
  assert.match(app, /answerFirstYearScheme\(question, state\.firstYearScheme, options\)/);
  assert.match(css, /\.scheme-card \.table-wrap \{ overflow-x: auto; \}/);
});

test("the syllabus page uses only branch and semester selectors with immediate recent choices", async () => {
  const app = await read("../next/app.js");
  const pageStart = app.indexOf("function renderSyllabus() {");
  const pageEnd = app.indexOf("function calendarMonthLabel(month)", pageStart);
  assert.ok(pageStart >= 0 && pageEnd > pageStart, "the active syllabus renderer is present");
  const page = app.slice(pageStart, pageEnd);
  assert.equal((page.match(/<select\b/g) || []).length, 2, "exactly two selectors are rendered");
  assert.match(page, /data-syllabus-branch/);
  assert.match(page, /data-syllabus-semester/);
  assert.doesNotMatch(page, /data-syllabus-program|data-action="scheme-semester"|type="submit"|All published semesters/);
  assert.match(page, /syllabusProfileBranch/, "the active profile branch is the default");
  assert.match(page, /syllabusProfileSemester/, "the active profile semester is the default");
  assert.match(app, /id="profile-semester" data-profile="semester"/, "students can set their current semester on the device profile");
  assert.match(page, /Frequently used/);
  assert.match(page, /Semester \$\{value\}/, "every semester up to the programme maximum is offered");
  assert.match(page, /syllabusSemesterStatus/, "unpublished semesters are labelled honestly");
  assert.match(app, /function syllabusBranchOptions[\s\S]*?maximumSemesterForSyllabusProgram/);
  assert.match(app, /SYLLABUS_BROWSE_KEY\s*=\s*"gndec-compass-next-syllabus-browse-v1"/);
  assert.match(app, /preferences\.semesters\[selectedBranch\.key\]/);
  assert.match(app, /rememberSyllabusBranch\(key, selectedSemester \|\| "all"\)/);
  assert.match(app, /if \(syllabusBranch\) \{[\s\S]*?state\.syllabusSemester = selectedSemester;[\s\S]*?render\(\)/);
  assert.match(app, /const recentSemester = String\(readSyllabusBrowsePreferences\(\)\.semesters\[key\] \|\| ""\)/, "other branches restore their recent semester");
  assert.match(app, /validRecentSemester \|\| selected\?\.latestPublishedSemester \|\| selected\?\.latestDetailedSemester/, "branches without a saved semester open on their most recent official source");
  assert.match(app, /const frequent = Number\(selected\?\.usage\?\.count\) > 0/);
  assert.match(app, /frequent \? latestDefault : recentDefault/, "a frequently used branch opens on its newest current semester");
  assert.match(app, /function matchingIndexedSyllabusAcrossSemesters/, "a subject search can look beyond the selected semester");
  assert.match(app, /data-action="syllabus-goto-semester"/);
  assert.match(app, /case "syllabus-goto-semester"/);
  assert.match(app, /href="https:\/\/academics\.gndec\.ac\.in\/datesheet\/"/);
  assert.match(page, /Provisional/);
  assert.match(page, /Official Applied Sciences Scheme 2024 for semesters 1–2/, "first-year semesters still show the shared Applied Sciences scheme");
  assert.doesNotMatch(page, /All branches.*All programs.*All semesters/s);
});

test("Ask uses current syllabus sources and opens PDFs directly without cross-origin previews", async () => {
  const app = await read("../next/app.js");
  const engine = await read("../next/engine/syllabus.js");
  assert.match(app, /function allSyllabus\(\)[\s\S]*?buildSyllabusIndex\(\(state\.indexedSyllabusSources \|\| \[\]\)\.map\(\(source\) => \(\{/);
  assert.match(app, /function indexedSyllabusSourceContext\(\)[\s\S]*?state\.indexedSyllabusSources \|\| \[\]/);
  assert.doesNotMatch(app, /buildSyllabusIndex\(\[\.\.\.state\.campus\.syllabus, \.\.\.state\.content\.syllabus\]\)/);
  assert.equal((app.match(/sources: syllabusSourceContext/g) || []).length, 2);
  assert.match(engine, /branchNames\.slice\(0, 12\)/);
  assert.match(app, /syllabusPdfPageUrl\(course\.sourceUrl, course\.sourcePdfPage\)/);
  assert.doesNotMatch(app, /Read the official PDF here|<iframe/);
  assert.doesNotMatch(engine, /Preview official PDF here|<iframe/);
  assert.match(engine, /syllabusPdfPageUrl\(course\.sourceUrl, course\.sourcePdfPage\)/);
});

test("the new app ships no map, no analytics SDK and no remote inference", async () => {
  const files = ["next/app.js", "next/index.html", "next/sw.js", "next/engine/answer.js", "next/engine/brain-bridge.js"];
  for (const file of files) {
    const text = await read(`../${file}`);
    assert.doesNotMatch(text, /google-analytics|googletagmanager|segment\.io|mixpanel|sentry\.io/i, `${file} loads analytics`);
    assert.doesNotMatch(text, /openai\.com|api\.anthropic|generativelanguage\.googleapis/i, `${file} calls an inference API directly`);
  }
  const brain = await read("../next/engine/brain-bridge.js");
  assert.doesNotMatch(brain, /\bembedding|tensorflow|onnxruntime|transformers/i);
});

test("mobile navigation keeps the drawer crisp above its dimming scrim", async () => {
  const styles = await read("../next/styles.css");
  const scrim = styles.match(/\.scrim\s*\{[^}]*z-index:\s*(\d+)/);
  const mobileSidebar = styles.match(/@media\s*\(max-width:\s*980px\)[\s\S]*?\.sidebar\s*\{[^}]*z-index:\s*(\d+)/);
  assert.ok(scrim && mobileSidebar, "scrim and mobile drawer stacking rules exist");
  assert.ok(Number(mobileSidebar[1]) > Number(scrim[1]), "drawer paints above the scrim");
});

test("timetable labels only data-derived gaps and keeps the five PM look-ahead", async () => {
  const app = await read("../next/app.js");
  assert.match(app, /freeGapsBetweenClasses\(classes\)/);
  assert.match(app, /Break \/ free time/);
  assert.match(app, /Break \/ no class listed/);
  assert.match(app, /shouldLookAheadAtFive\(clock\.minutes, true\)/);
  assert.match(app, /automatic look-ahead after 5:00 PM/);
});
