import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { answerEseCentreQuestion, resolveEseCentreAllocation, ESE_CENTRE_ALLOCATIONS, ESE_CENTRE_NOTICE } from "../next/engine/exam-centres.js";

test("ESE centre answers follow the selected branch and preserve the notice scope", () => {
  const cse = answerEseCentreQuestion("Where is the ESE centre for CSE?", "ECE");
  assert.equal(cse.intent, "ESE_CENTRE_ALLOCATION");
  assert.match(cse.html, /Centre No\. 1/);
  assert.match(cse.html, /MBA Block/);
  assert.match(cse.html, /does not give an individual student's exact room or seat/);
  assert.doesNotMatch(cse.html, /Centre No\. 2|Centre No\. 3/);

  const activeIt = answerEseCentreQuestion("Where is my ESE centre?", "Information Technology");
  assert.match(activeIt.html, /Centre No\. 2/);
  assert.match(activeIt.html, /Block-I \(Admin Block\)/);
  const activeSection = answerEseCentreQuestion("Where is my ESE centre?", "B.Tech. ECB1");
  assert.match(activeSection.html, /Centre No\. 1/);
  assert.equal(answerEseCentreQuestion("Where is my room for Mathematics?", "ECE"), null);
});

test("profile resolver maps active branches and section codes to the matching programme centre", () => {
  assert.equal(resolveEseCentreAllocation("CSE").allocation.number, 1);
  assert.equal(resolveEseCentreAllocation("D2CSD1 CSE").allocation.number, 1);
  assert.equal(resolveEseCentreAllocation("D2ECB1 ECE").allocation.number, 1);
  assert.equal(resolveEseCentreAllocation("B.Tech. IT").allocation.number, 2);
  assert.equal(resolveEseCentreAllocation("Civil Engineering").allocation.number, 3);
  assert.equal(resolveEseCentreAllocation("Unknown programme").allocation, null);
});

test("unknown programme yields all centre allocations instead of guessing", () => {
  const answer = answerEseCentreQuestion("Show ESE centre allocation", "Unknown branch");
  assert.match(answer.html, /Centre No\. 1/);
  assert.match(answer.html, /Centre No\. 2/);
  assert.match(answer.html, /Centre No\. 3/);
  assert.equal(ESE_CENTRE_ALLOCATIONS.length, 3);
});

test("transcribed notice and Next calendar expose the source and room data", async () => {
  const [html, app, notices] = await Promise.all([
    readFile(new URL("../next/notices/ese-centres-nov-2026.html", import.meta.url), "utf8"),
    readFile(new URL("../next/app.js", import.meta.url), "utf8"),
    readFile(new URL("../next/engine/notices.js", import.meta.url), "utf8")
  ]);
  assert.equal(ESE_CENTRE_NOTICE.sourceNumber, "COE/111/977");
  assert.match(html, /F-108, F-109, F-110, F-111, F-112, F-113, F-114/);
  assert.match(html, /blue mark partly overlaps/);
  assert.match(app, /answerEseCentreQuestion\(question, \[state\.profile\.branch, state\.profile\.program, state\.profile\.section, state\.group\]/);
  assert.match(app, /if \(!entry \|\| entry\.status === "no-plan"\) return "";/);
  assert.match(app, /href="\/notices\/ese-centres-nov-2026"/);
  assert.match(notices, /id: "ese-centres-nov-2026"/);
});
