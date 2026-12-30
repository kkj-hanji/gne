import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  computeTeacherRoomsAndVenues,
  matchFacultyRecord,
  normalizeFacultyNameKey,
  splitTeacherNames
} from "../next/engine/people.js";
import { canonicalize } from "../next/engine/language.js";
import { answerCollegeQuestion } from "../next/engine/college.js";
import { BELL_SLOTS, buildAnswerContext, clarifyUnmatchedQuestion } from "../next/engine/answer.js";
import { normalizeNotice } from "../next/engine/notices.js";
import { handleRequest } from "../src/next-core.js";

test("people helpers split co-teachers, resolve directory aliases, and compute verified rooms & venues", () => {
  assert.deepEqual(splitTeacherNames("Dr. Jaspreet Singh, Er. Amanpreet Kaur"), [
    "Dr. Jaspreet Singh",
    "Er. Amanpreet Kaur"
  ]);
  assert.deepEqual(splitTeacherNames("Dr. A.P.K. Sodhi & Er. Rohit"), [
    "Dr. A.P.K. Sodhi",
    "Er. Rohit"
  ]);
  assert.deepEqual(splitTeacherNames("A.P.K. Sodhi (EE)"), ["A.P.K. Sodhi (EE)"]);
  assert.equal(normalizeFacultyNameKey("Dr. A.P.K. Sodhi (EE)"), "A P K SODHI");

  const faculty = [
    { name: "Dr. Amanpreet Kaur Sodhi", profileId: "101", department: "Electrical Engineering" },
    { name: "Dr. Devinder Singh Pathania", profileId: "102", department: "Applied Sciences" },
    { name: "Er. Jaswant Singh", profileId: "103", department: "Mechanical Engineering" }
  ];
  assert.equal(matchFacultyRecord("APK SODHI", faculty)?.profileId, "101");
  assert.equal(matchFacultyRecord("D S PATHANIA (AS)", faculty)?.profileId, "102");
  assert.equal(matchFacultyRecord("JASWANT SINGH TAUR", faculty)?.profileId, "103");

  const schedule = [
    { day: "Monday", start: 570, end: 630, subject: "BEE", group: "CSE1", room: "G-101", teacher: "Dr. Amanpreet Kaur Sodhi, Co-Teacher" },
    { day: "Tuesday", start: 630, end: 690, subject: "BEE Lab", group: "CSE2", room: "EE-Lab-1", teacher: "A.P.K. Sodhi" }
  ];
  const students = [
    { section: "CSE1", academicGroup: "G1", mentor: "Dr. Amanpreet Kaur Sodhi", venue: "G-204" }
  ];
  const loc = computeTeacherRoomsAndVenues("Dr. Amanpreet Kaur Sodhi", schedule, students);
  assert.equal(loc.rooms.length, 2);
  assert.equal(loc.mentoring.length, 1);
  assert.equal(loc.mentoring[0].venue, "G-204");
});

test("language normalization understands Punjabi-in-English, Hinglish, and campus shortforms", () => {
  assert.equal(canonicalize("syll tdy"), "syllabus today");
  assert.equal(canonicalize("deptt pyq dt"), "dept question bank date");
  assert.equal(canonicalize("tchr kithe milange"), "teacher where");
  assert.equal(canonicalize("room vehla kado hai"), "room free when is");
});

test("college facts answer building and campus block queries accurately", () => {
  const blockRes = answerCollegeQuestion("where is g block and s block", {});
  assert.ok(blockRes);
  assert.equal(blockRes.intent, "COLLEGE_BLOCKS");
  assert.match(blockRes.html, /G Block|G-Block|Gill Park/i);

  const contactRes = answerCollegeQuestion("gndec gill road ludhiana address", {});
  assert.ok(contactRes);
  assert.match(contactRes.html, /141006/);
});

test("clarifyUnmatchedQuestion offers clickable options on vague queries and skips gibberish", () => {
  const ctx = buildAnswerContext({ schedule: [], group: "CSE1", now: { day: "Monday", minutes: 600, dateISO: "2026-11-29" } });
  const vague = clarifyUnmatchedQuestion("sir?", ctx);
  assert.ok(vague);
  assert.equal(vague.intent, "CLARIFICATION");
  assert.ok(Array.isArray(vague.suggestions) && vague.suggestions.length >= 2);
  assert.equal(clarifyUnmatchedQuestion("xyzzyplugh", ctx), null);
});

test("normalizeNotice honors pinnedUntil expiry deterministically", () => {
  const active = normalizeNotice({ id: "n1", title: "Pin active", date: "2026-11-20", pinned: true, pinnedUntil: "2026-12-01" }, "admin", { referenceDate: "2026-11-29" });
  const expired = normalizeNotice({ id: "n2", title: "Pin expired", date: "2026-11-20", pinned: true, pinnedUntil: "2026-11-28" }, "admin", { referenceDate: "2026-11-29" });
  assert.equal(active.pinned, true);
  assert.equal(expired.pinned, false);
});

test("teacher availability uses exact official bell periods and reports timetable gaps without claiming physical presence", async () => {
  assert.deepEqual(BELL_SLOTS.map(({ start, end }) => [start, end]), [
    [510, 570], [570, 630], [630, 690], [690, 750],
    [750, 810], [810, 870], [870, 930], [930, 980]
  ]);
  const app = await readFile(new URL("../next/app.js", import.meta.url), "utf8");
  const answer = await readFile(new URL("../next/engine/answer.js", import.meta.url), "utf8");
  assert.match(app, /BELL_SLOTS\.flatMap\(\(slot\) => \[slot\.start, slot\.end\]\)/);
  assert.match(app, /Official bell periods with no class listed today/);
  assert.match(app, /No class listed now/);
  assert.doesNotMatch(app, /TEACHER_BELL_SLOTS|freeEveryDay/);
  assert.match(answer, /Official bell periods with no class listed on/);
  assert.doesNotMatch(answer, /Free right now/);
});

test("worker serves a deterministic 200 SVG monogram placeholder without contacting any origin", async () => {
  let networkCalls = 0;
  const res = await handleRequest(
    new Request("https://next.compass.test/api/faculty/photo?id=9999&i=DK"),
    { APP_VERSION: "2.2.52" },
    { waitUntil() {} },
    {
      cache: { match: async () => { throw new Error("placeholder must not read cache"); }, put: async () => {} },
      fetch: async () => { networkCalls += 1; return new Response("should not fetch", { status: 500 }); }
    }
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type") || "", /image\/svg\+xml/i);
  assert.equal(res.headers.get("X-Compass-Photo-Placeholder"), "1");
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  const svg = await res.text();
  assert.match(svg, />DK<\/text>/);
  assert.equal(networkCalls, 0);
});

test("faculty photo retry stays deterministic and ignores legacy query flags", async () => {
  let networkCalls = 0;
  const res = await handleRequest(
    new Request("https://next.compass.test/api/faculty/photo?id=46&i=AG&retry=1"),
    { APP_VERSION: "2.2.52" },
    { waitUntil() {} },
    {
      cache: null,
      fetch: async () => { networkCalls += 1; return new Response("should not fetch", { status: 500 }); }
    }
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type") || "", /image\/svg\+xml/i);
  const svg = await res.text();
  assert.match(svg, />AG<\/text>/);
  assert.equal(networkCalls, 0);

  const head = await handleRequest(new Request("https://next.compass.test/api/faculty/photo?id=46&i=AG", { method: "HEAD" }), {}, {});
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

test("next/app.js exposes year-prefixed sections, theme combos, admin search/pin, and standalone install handling", async () => {
  const app = await readFile(new URL("../next/app.js", import.meta.url), "utf8");
  assert.match(app, /const THEME_COMBOS = Object\.freeze/);
  assert.match(app, /data-action="apply-combo"/);
  assert.match(app, /data-teacher-dept/);
  assert.match(app, /data-action="teacher-view"/);
  assert.match(app, /async function adminPinToggle\(/);
  assert.match(app, /data-admin-search/);
  assert.match(app, /raw\.startsWith\("D2"\) \? "2nd Yr · "/);
  assert.match(app, /Navigator\.prototype\?\.install === "function"/);
  assert.match(app, /image\.dataset\.photoRetried !== "1"/);
  assert.match(app, /retryUrl\.searchParams\.set\("retry", "1"\)/);
});
