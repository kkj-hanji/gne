import { data, allSyllabusCourses, firstYearCoursesFor, scheduleForGroup, profileSelectionGroup } from "../data.js";
import { store } from "../store.js";
import { icon, esc, emptyState, safeUrl, debounce } from "../ui.js";

const state = {
  tab: "first", sem: "1", group: null, fyQuery: "",
  q: "", dept: "", program: "", semFilter: "",
  expanded: new Set(), limit: 40, sourcesOpen: true
};

function typeLabel(t) {
  const x = String(t || "").toUpperCase();
  if (x === "L") return "Lecture";
  if (x === "T") return "Tutorial";
  if (x === "P") return "Practical";
  return x || "-";
}

/* All-courses index (312 department records, Sem 1–8) plus the shared
   B.Tech first-year scheme courses (Sem 1–2), which otherwise only appear
   in the First Year tab. FY records carry credits/L-T-P/marks and units. */
function mergedCourses() {
  const fy = (data.firstYear?.courses || []).map((c) => ({
    id: `first-year:${c.code}`,
    code: c.code,
    title: c.title,
    department: "Applied Sciences (First Year)",
    program: "B.Tech. First Year (Sem 1–2)",
    semesters: (c.semesters || []).map(String),
    semester: String((c.semesters || [1])[0] || 1),
    units: Array.isArray(c.units) ? c.units : [],
    experiments: Array.isArray(c.experiments) ? c.experiments : [],
    theoryPractical: c.theoryPractical,
    credits: c.credits,
    lectureHours: c.lectureHours,
    tutorialHours: c.tutorialHours,
    practicalHours: c.practicalHours,
    caMarks: c.caMarks ?? c.internalMarks,
    eseMarks: c.eseMarks ?? c.externalMarks,
    totalMarks: c.totalMarks,
    firstYearCourse: true,
    groups: c.groups || [],
    sourcePdfPage: c.syllabusPdfPage,
    sourceTitle: data.firstYear?.sourceTitle || "First-year study scheme & syllabus",
    sourceUrl: data.firstYear?.syllabusSource || data.firstYear?.source || "",
    sourcePage: ""
  }));
  return [...allSyllabusCourses(), ...fy];
}

/* Physics vs Chemistry first-year group from the profile's own timetable
   subjects (e.g. ECB1 has Physics), never guessed from the branch name. */
function fyGroupForProfile(profile) {
  if (!profile) return null;
  try {
    const group = profileSelectionGroup(profile) || profile.subsection || profile.group;
    const entries = group ? scheduleForGroup(group, profile).entries : [];
    const text = entries.map((e) => `${e.subject || ""} ${e.title || ""}`).join(" ").toLowerCase();
    if (/\bphysics\b/.test(text)) return "Physics";
    if (/\bchemistry\b/.test(text)) return "Chemistry";
  } catch { /* fall back to no group preset */ }
  return null;
}

function pdfLink(url, page, label) {
  const href = safeUrl(url);
  if (!href) return "";
  const withPage = page && !/#page=/.test(href) ? `${href}#page=${encodeURIComponent(page)}` : href;
  return `<a href="${esc(withPage)}" target="_blank" rel="noopener noreferrer">${esc(label || "Open official PDF")} ${icon("external", 12)}</a>`;
}

function firstYearUnitBlock(course) {
  const units = Array.isArray(course.units) ? course.units : [];
  const experiments = Array.isArray(course.experiments) ? course.experiments : [];
  if (units.length) {
    return `<div class="section-title small strong" style="margin-top:12px">Indexed outline · ${units.length} unit${units.length === 1 ? "" : "s"}</div>
      ${units.map((u) => `<div class="unit">
        <div class="u-title">Unit ${esc(u.number)}${u.title ? ` · ${esc(u.title)}` : ""}</div>
        ${u.details ? `<div class="u-detail">${esc(u.details)}</div>` : `<div class="small muted">No further unit text extracted for this unit.</div>`}
      </div>`).join("")}`;
  }
  if (experiments.length) {
    return `<div class="section-title small strong" style="margin-top:12px">Indexed practical outline · ${experiments.length} experiment${experiments.length === 1 ? "" : "s"}</div>
      ${experiments.map((u) => `<div class="unit">
        <div class="u-title">Experiment ${esc(u.number)}${u.title ? ` · ${esc(u.title)}` : ""}</div>
        ${u.details ? `<div class="u-detail">${esc(u.details)}</div>` : `<div class="small muted">No further experiment text extracted.</div>`}
      </div>`).join("")}`;
  }
  return `<div class="loc-note" style="margin-top:12px">${icon("info", 12)} The official first-year PDF lists this subject, but its unit/experiment text is not indexed. Compass will not invent an outline; open the official PDF below to read it.</div>`;
}

function firstYearTab() {
  const fy = data.firstYear;
  if (!fy) return `<section class="card">${emptyState("First-year scheme not loaded", "Reload the app to fetch the bundled first-year scheme.", "book")}</section>`;
  const sem = state.sem || String(store.get().profile?.semester || "1");
  let res = firstYearCoursesFor(sem, state.group);
  if (state.group && !res.groups[state.group]) state.group = null;
  res = firstYearCoursesFor(sem, state.group);
  const { groups, groupName, courses, summary } = res;
  const groupNames = Object.keys(groups);
  const semLabel = sem === "1" ? "Semester 1" : "Semester 2";
  const q = state.fyQuery.trim().toLowerCase();
  const visible = courses.filter((c) => {
    if (!q) return true;
    const hay = `${c.code} ${c.title} ${c.courseType || ""} ${(c.units || []).map((u) => `${u.title} ${u.details}`).join(" ")} ${(c.experiments || []).map((u) => `${u.title} ${u.details}`).join(" ")}`.toLowerCase();
    return q.split(/\s+/).every((t) => hay.includes(t));
  });
  const sourceHref = safeUrl(fy.source);
  const sourcePage = safeUrl(fy.syllabusSource) || sourceHref;

  const cards = visible.map((c) => {
    const open = state.expanded.has("fy:" + c.code);
    const rows = (c.rows || []).filter((r) => Number(r.semester) === Number(sem) && (!groupName || r.group === groupName));
    const uniqueRows = [];
    const seen = new Set();
    for (const r of rows) {
      const k = `${r.courseCode}|${r.semester}|${r.type}|${r.group}`;
      if (seen.has(k)) continue;
      seen.add(k);
      uniqueRows.push(r);
    }
    const units = Array.isArray(c.units) ? c.units : [];
    const experiments = Array.isArray(c.experiments) ? c.experiments : [];
    const outlineBadge = units.length ? `${units.length} unit${units.length === 1 ? "" : "s"}` : experiments.length ? `${experiments.length} experiment${experiments.length === 1 ? "" : "s"}` : "outline not indexed";
    const totalHours = [c.lectureHours, c.tutorialHours, c.practicalHours].map((x) => x ?? 0).reduce((a, b) => a + b, 0);
    return `<article class="course-card" id="fy-${esc(c.code)}">
      <div class="cc-top">
        <span class="course-code">${esc(c.code)}</span>
        <div class="grow">
          <div class="course-title">${esc(c.title)}</div>
          <div class="course-sub">${esc(c.courseType || "Course")} · ${esc(c.theoryPractical || "")} · Semester${(c.semesters || []).length > 1 ? "s" : ""} ${esc((c.semesters || []).join(" & "))}</div>
          <div class="row wrap" style="gap:5px;margin-top:6px">
            <span class="chip outline">${esc(outlineBadge)}</span>
            ${(c.groups || []).map((g) => `<span class="chip outline">${esc(g)} group</span>`).join("")}
            ${c.syllabusPdfPage ? `<span class="chip outline">PDF page ${esc(c.syllabusPdfPage)}</span>` : ""}
          </div>
        </div>
        <button class="btn btn-outline btn-sm" type="button" data-toggle="fy:${esc(c.code)}" aria-expanded="${open}">${open ? "Hide details" : "Details"} ${icon(open ? "chevronUp" : "chevronDown", 14)}</button>
      </div>
      <div class="course-stats">
        <div class="stat-box"><div class="sb-label">Credits</div><div class="sb-value">${esc(c.credits)}</div></div>
        <div class="stat-box"><div class="sb-label">L - T - P</div><div class="sb-value">${esc(c.lectureHours)} - ${esc(c.tutorialHours)} - ${esc(c.practicalHours)}</div></div>
        <div class="stat-box"><div class="sb-label">CA + ESE</div><div class="sb-value">${esc(c.caMarks ?? c.internalMarks)} + ${esc(c.eseMarks ?? c.externalMarks)}</div></div>
        <div class="stat-box"><div class="sb-label">Total marks</div><div class="sb-value">${esc(c.totalMarks)}</div></div>
      </div>
      ${open ? `<div class="course-detail">
        <dl class="kv">
          <dt>Curriculum credits</dt><dd>${esc(c.credits)}${c.courseType ? ` · ${esc(c.courseType)}` : ""}</dd>
          <dt>Contact hours</dt><dd>L ${esc(c.lectureHours)} · T ${esc(c.tutorialHours)} · P ${esc(c.practicalHours)}${totalHours ? ` (${esc(totalHours)} per week)` : ""}</dd>
          <dt>Prerequisites</dt><dd>${esc(c.prerequisites || "NIL")}</dd>
          ${c.additionalMaterial ? `<dt>Permitted material</dt><dd>${esc(c.additionalMaterial)}</dd>` : ""}
          ${c.eseDurationHours ? `<dt>ESE duration</dt><dd>${esc(c.eseDurationHours)} hours${c.eseDurationNote ? ` · ${esc(c.eseDurationNote)}` : ""}</dd>` : (c.eseDurationNote ? `<dt>ESE duration</dt><dd>${esc(c.eseDurationNote)}</dd>` : "")}
          ${c.minNumericalPercent != null ? `<dt>Minimum numerical marks</dt><dd>${esc(c.minNumericalPercent)}%${c.minNumericalNote ? ` · ${esc(c.minNumericalNote)}` : ""}</dd>` : (c.minNumericalNote ? `<dt>Minimum numerical marks</dt><dd>${esc(c.minNumericalNote)}</dd>` : "")}
          ${c.assessmentNote ? `<dt>Assessment note</dt><dd>${esc(c.assessmentNote)}</dd>` : ""}
          ${c.pdfPrintedSemester ? `<dt>Printed for semester</dt><dd>${esc(c.pdfPrintedSemester)}</dd>` : ""}
          <dt>Groups</dt><dd>${esc((c.groups || []).join(", ") || "-")}</dd>
        </dl>
        ${uniqueRows.length ? `<div class="table-wrap" style="margin-top:10px"><table class="table" style="min-width:520px"><thead><tr><th>Paper</th><th>Type</th><th>Elective</th><th>Internal</th><th>External</th><th>Total</th><th>Credits</th></tr></thead><tbody>
          ${uniqueRows.map((r) => `<tr style="cursor:default"><td class="mono">${esc(r.paperId || "-")}</td><td>${esc(typeLabel(r.type))}</td><td>${esc(r.elective || "-")}</td><td>${esc(r.internalMarks ?? "-")}</td><td>${esc(r.externalMarks ?? "-")}</td><td>${esc(r.totalMarks ?? "-")}</td><td>${esc(r.credits ?? "-")}</td></tr>`).join("")}
        </tbody></table></div>` : ""}
        ${firstYearUnitBlock(c)}
        <div class="source-note" style="margin-top:10px">${icon("file", 12)} Official first-year study scheme PDF (${esc(fy.schemeYear || "-")} scheme)${c.syllabusPdfPage ? ` · PDF page ${esc(c.syllabusPdfPage)}` : ""}. ${pdfLink(sourcePage || fy.source, c.syllabusPdfPage, "Open official PDF")}</div>
      </div>` : ""}
    </article>`;
  }).join("");

  return `
    <div class="banner teal">${icon("book", 16)}<div><strong>${esc(fy.sourceTitle || "First-year scheme")}</strong> · ${esc(fy.sourceNote || "")}</div></div>
    <section class="card">
      <div class="toolbar">
        <div class="seg" role="tablist" aria-label="First-year semester">
          <button type="button" role="tab" aria-selected="${sem === "1"}" class="${sem === "1" ? "active" : ""}" data-sem="1">Semester 1</button>
          <button type="button" role="tab" aria-selected="${sem === "2"}" class="${sem === "2" ? "active" : ""}" data-sem="2">Semester 2</button>
        </div>
        ${groupNames.length > 1 ? `<div class="seg" role="tablist" aria-label="First-year group">
          ${groupNames.map((g) => `<button type="button" role="tab" aria-selected="${g === groupName}" class="${g === groupName ? "active" : ""}" data-fygroup="${esc(g)}">${esc(g)} group</button>`).join("")}
        </div>` : ""}
        <div class="search-field grow" style="min-width:190px">
          <span class="search-ico">${icon("search", 15)}</span>
          <input class="input" id="fySearch" type="search" placeholder="Filter ${esc(semLabel)} ${esc(groupName || "")} courses or topics" value="${esc(state.fyQuery)}" aria-label="Filter first-year courses" />
        </div>
      </div>
      <div class="row wrap" style="gap:6px;margin-top:10px">
        <span class="chip brand lg">${esc(semLabel)} · ${esc(groupName || "group")}</span>
        ${summary ? `<span class="chip outline">${esc(summary.credits)} credits</span><span class="chip outline">Internal ${esc(summary.internalMarks)} + External ${esc(summary.externalMarks)} · Total ${esc(summary.totalMarks)}</span>` : ""}
        <span class="chip outline">${visible.length} of ${courses.length} courses</span>
      </div>
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(fy.assessmentNote || "")} ${safeUrl(fy.source) ? pdfLink(fy.source, "", "Official study scheme & syllabus") : ""}</div>
    </section>
    <div class="grid cols-2">${cards || `<div class="card span-2">${emptyState("No first-year courses listed", state.fyQuery ? "Try a shorter code, title or topic." : "The official first-year scheme has no course entries for this semester/group.", "book")}</div>`}</div>
    <div class="source-note">${icon("shield", 12)} Semesters 1–2 follow the shared Applied Sciences first-year scheme for B.Tech. branches. ${(fy.syllabusPages || []).length} official PDF pages are indexed for offline answers; courses without extracted unit text link the source PDF instead of inventing an outline.</div>
  `;
}

function allDepartments() {
  const courses = mergedCourses();
  const sources = data.syllabus?.sources || [];
  return [...new Set([...courses, ...sources].map((x) => x.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function scopePrograms(dept = "") {
  const courses = mergedCourses();
  const sources = data.syllabus?.sources || [];
  return [...new Set([...courses, ...sources]
    .filter((x) => !dept || x.department === dept)
    .map((x) => x.program || x.department)
    .filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function scopeSemesters(dept = "", program = "") {
  const courses = mergedCourses();
  const sources = data.syllabus?.sources || [];
  const values = new Set();
  for (const item of [...courses, ...sources]) {
    if (dept && item.department !== dept) continue;
    if (program && (item.program || item.department) !== program) continue;
    for (const s of item.semesters || []) if (/^(?:10|[1-9])$/.test(String(s))) values.add(String(s));
  }
  return [...values].sort((a, b) => Number(a) - Number(b));
}

function sourceCountLabel(source, courses) {
  const count = Number(source.courseCount) || courses.filter((c) => c.program === source.program && c.department === source.department).length;
  return count > 0 ? `${count} indexed course${count === 1 ? "" : "s"}` : "Subject/unit text not indexed";
}

function filteredSources(q, dept, program, semFilter, matchedCourses) {
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const courses = mergedCourses();
  return (data.syllabus?.sources || []).filter((source) => {
    if (dept && source.department !== dept) return false;
    if (program && (source.program || source.department) !== program) return false;
    if (semFilter && !(source.semesters || []).map(String).includes(String(semFilter))) return false;
    if (tokens.length) {
      const courseMatches = matchedCourses.some((c) => c.program === source.program && c.department === source.department);
      const hay = `${source.sourceTitle || ""} ${source.program || ""} ${source.department || ""} ${source.sourceUrl || ""}`.toLowerCase();
      if (!courseMatches && !tokens.every((t) => hay.includes(t))) return false;
    }
    const count = Number(source.courseCount) || 0;
    const semesters = (source.semesters || []).map(String);
    const anyIndexed = semesters.length
      ? semesters.some((sem) => courses.some((c) => c.program === source.program && c.department === source.department && (c.semesters || []).map(String).includes(sem)))
      : count > 0;
    source._unparsed = !anyIndexed || count === 0;
    return true;
  });
}

function allCoursesTab() {
  const all = mergedCourses();
  const sourcesAll = data.syllabus?.sources || [];
  const depts = allDepartments();
  if (state.dept && !depts.includes(state.dept)) state.dept = "";
  const programs = scopePrograms(state.dept);
  if (state.program && !programs.includes(state.program)) state.program = "";
  const semesters = scopeSemesters(state.dept, state.program);
  if (state.semFilter && !semesters.includes(String(state.semFilter))) state.semFilter = "";

  const q = state.q.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const matched = all.filter((c) => {
    if (state.dept && c.department !== state.dept) return false;
    if (state.program && (c.program || c.department) !== state.program) return false;
    if (state.semFilter && !(c.semesters || []).map(String).includes(String(state.semFilter))) return false;
    if (!tokens.length) return true;
    const hay = `${c.code || ""} ${c.title || ""} ${c.program || ""} ${c.department || ""} ${(c.units || []).map((u) => `${u.title || ""} ${u.details || ""}`).join(" ")}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  const shown = matched.slice(0, state.limit);
  const matchedSources = filteredSources(q, state.dept, state.program, state.semFilter, matched);
  const unparsedCount = matchedSources.filter((s) => s._unparsed).length;
  const unitTotal = all.reduce((sum, c) => sum + (c.units || []).length, 0);
  const scopedUnits = matched.reduce((sum, c) => sum + (c.units || []).length, 0);

  const cards = shown.map((c) => {
    const open = state.expanded.has("all:" + c.id);
    const units = Array.isArray(c.units) ? c.units : [];
    const sourceHref = safeUrl(c.sourceUrl);
    return `<article class="course-card" id="course-${esc(c.id)}">
      <div class="cc-top">
        <span class="course-code">${esc(c.code || "-")}</span>
        <div class="grow">
          <div class="course-title">${esc(c.title)}</div>
          <div class="course-sub">${esc(c.department || "")}${c.program && c.program !== c.department ? ` · ${esc(c.program)}` : ""} · Semester ${esc((c.semesters || [c.semester]).join(", "))}${c.theoryPractical ? ` · ${esc(c.theoryPractical)}` : ""}</div>
          <div class="row wrap" style="gap:5px;margin-top:6px">
            <span class="chip ${units.length ? "outline" : "amber"}">${units.length ? `${units.length} indexed unit${units.length === 1 ? "" : "s"}` : "unit text not indexed"}</span>
            ${c.firstYearCourse ? `<span class="chip brand">First-year scheme</span>` : ""}
            ${c.credits != null && c.credits !== "" ? `<span class="chip outline">${esc(c.credits)} credits</span>` : ""}
            ${c.sourcePdfPage ? `<span class="chip outline">PDF page ${esc(c.sourcePdfPage)}</span>` : ""}
          </div>
        </div>
        <button class="btn btn-outline btn-sm" type="button" data-toggle="all:${esc(c.id)}" aria-expanded="${open}">${open ? "Hide" : units.length ? `${units.length} units` : "Source"} ${icon(open ? "chevronUp" : "chevronDown", 14)}</button>
      </div>
      ${c.credits != null && c.credits !== "" ? `<div class="course-stats">
        <div class="stat-box"><div class="sb-label">Credits</div><div class="sb-value">${esc(c.credits)}</div></div>
        <div class="stat-box"><div class="sb-label">L - T - P</div><div class="sb-value">${esc(c.lectureHours ?? "-")} - ${esc(c.tutorialHours ?? "-")} - ${esc(c.practicalHours ?? "-")}</div></div>
        <div class="stat-box"><div class="sb-label">CA + ESE</div><div class="sb-value">${esc(c.caMarks ?? "-")} + ${esc(c.eseMarks ?? "-")}</div></div>
        <div class="stat-box"><div class="sb-label">Total marks</div><div class="sb-value">${esc(c.totalMarks ?? "-")}</div></div>
      </div>` : ""}
      ${open ? `<div class="course-detail">
        ${units.length ? units.map((u) => `<div class="unit">
          <div class="u-title">Unit ${esc(u.number)}${u.title ? ` · ${esc(u.title)}` : ""}</div>
          ${u.details ? `<div class="u-detail">${esc(u.details)}</div>` : `<div class="small muted">No further unit text extracted.</div>`}
          ${u.sourcePdfPage ? `<div class="small muted">PDF page ${esc(u.sourcePdfPage)}</div>` : ""}
        </div>`).join("") : `<div class="loc-note">${icon("info", 12)} No unit-wise breakdown is indexed for this course. The official source PDF is linked below; Compass will not invent a syllabus outline.</div>`}
        <div class="source-note" style="margin-top:10px">${icon("file", 12)} ${esc(c.sourceTitle || "Official syllabus")}${c.sourcePdfPage ? ` · PDF page ${esc(c.sourcePdfPage)}` : ""} ${pdfLink(c.sourceUrl, c.sourcePdfPage, "Open source PDF")} ${safeUrl(c.sourcePage) ? `<a href="${esc(safeUrl(c.sourcePage))}" target="_blank" rel="noopener noreferrer">Department page ${icon("external", 12)}</a>` : ""}</div>
        ${sourceHref ? "" : `<div class="loc-note">${icon("alert", 12)} No official PDF URL is attached to this index record.</div>`}
      </div>` : ""}
    </article>`;
  }).join("");

  const sourceCards = matchedSources.map((s) => `<article class="course-card">
    <div class="cc-top">
      <span class="course-ico">${icon("file", 18)}</span>
      <div class="grow">
        <div class="course-title">${esc(s.program || s.department || "Official syllabus")}</div>
        <div class="course-sub">${esc(s.sourceTitle || "Official syllabus PDF")}</div>
        <div class="row wrap" style="gap:5px;margin-top:6px">
          <span class="chip ${s._unparsed ? "amber" : "outline"}">${esc(sourceCountLabel(s, all))}</span>
          ${(s.semesters || []).length ? `<span class="chip outline">Semesters ${esc(s.semesters.map(String).join(", "))}</span>` : ""}
          ${s.maxSemester && Number(s.maxSemester) > Math.max(0, ...(s.semesters || []).map(Number)) ? `<span class="chip outline">Programme up to Sem ${esc(s.maxSemester)}</span>` : ""}
          ${s._unparsed ? `<span class="chip amber">PDF only · text not indexed</span>` : ""}
        </div>
      </div>
      <div class="row wrap" style="gap:6px;align-items:center">
        ${safeUrl(s.sourceUrl) ? `<a class="btn btn-outline btn-sm" href="${esc(safeUrl(s.sourceUrl))}" target="_blank" rel="noopener noreferrer">${icon("external", 13)} Open PDF</a>` : ""}
        ${safeUrl(s.sourcePage) ? `<a class="btn btn-ghost btn-sm" href="${esc(safeUrl(s.sourcePage))}" target="_blank" rel="noopener noreferrer">Dept page ${icon("external", 12)}</a>` : ""}
      </div>
    </div>
  </article>`).join("");

  return `
    <section class="card">
      <div class="row wrap" style="gap:6px;margin-bottom:10px">
        <span class="chip brand lg">${esc(all.length)} indexed courses</span>
        <span class="chip outline">${esc(depts.length)} departments</span>
        <span class="chip outline">${esc(unitTotal)} indexed units</span>
        <span class="chip outline">${esc(sourcesAll.length)} official source PDFs</span>
        ${sourcesAll.some((s) => !Number(s.courseCount)) ? `<span class="chip amber">${esc(sourcesAll.filter((s) => !Number(s.courseCount)).length)} PDF${sourcesAll.filter((s) => !Number(s.courseCount)).length === 1 ? "" : "s"} without indexed course text</span>` : ""}
      </div>
      <div class="toolbar">
        <div class="search-field grow" style="min-width:220px">
          <span class="search-ico">${icon("search", 16)}</span>
          <input class="input" id="sylSearch" type="search" placeholder="Search ${all.length} courses by code, title or unit topic (e.g. BSC101, DBMS, Thermodynamics)." value="${esc(state.q)}" aria-label="Search syllabus courses" />
        </div>
        <select id="sylDept" class="select" aria-label="Filter by department" style="min-width:170px">
          <option value="">All departments (${depts.length})</option>
          ${depts.map((d) => `<option value="${esc(d)}" ${d === state.dept ? "selected" : ""}>${esc(d)}</option>`).join("")}
        </select>
        <select id="sylProgram" class="select" aria-label="Filter by programme" style="min-width:180px" ${programs.length > 1 ? "" : "disabled"}>
          <option value="">All programmes (${programs.length})</option>
          ${programs.map((p) => `<option value="${esc(p)}" ${p === state.program ? "selected" : ""}>${esc(p)}</option>`).join("")}
        </select>
        <select id="sylSemester" class="select" aria-label="Filter by semester" style="min-width:145px">
          <option value="">All semesters</option>
          ${semesters.map((s) => `<option value="${esc(s)}" ${String(s) === String(state.semFilter) ? "selected" : ""}>Semester ${esc(s)}</option>`).join("")}
        </select>
        ${state.q || state.dept || state.program || state.semFilter ? `<button type="button" class="btn btn-ghost btn-sm" id="sylClear">${icon("x", 13)} Clear filters</button>` : ""}
      </div>
      <div class="row wrap" style="gap:6px;margin-top:10px" role="group" aria-label="Quick semester filter">
        <button type="button" class="${!state.semFilter ? "btn btn-primary btn-sm" : "btn btn-soft btn-sm"}" data-semquick="">All semesters</button>
        ${semesters.map((s) => `<button type="button" class="${String(state.semFilter) === String(s) ? "btn btn-primary btn-sm" : "btn btn-soft btn-sm"}" data-semquick="${esc(s)}">Semester ${esc(s)}</button>`).join("")}
      </div>
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} Showing ${esc(shown.length)} of ${esc(matched.length)} matching courses${matched.length !== all.length ? ` (${all.length} total)` : ""} · ${esc(scopedUnits)} indexed units in matches. Course lists and units are extracted from official GNDEC department PDFs; blank extraction is shown as “not indexed”, never filled by guesswork.</div>
    </section>

    ${shown.length ? `<div class="grid cols-2">${cards}</div>
      ${matched.length > shown.length ? `<div class="row" style="justify-content:center"><button class="btn btn-outline" type="button" id="sylMore">Show ${Math.min(40, matched.length - shown.length)} more of ${matched.length - shown.length} remaining ${icon("chevronDown", 15)}</button></div>` : ""}`
      : `<section class="card">${emptyState("No indexed courses match those filters", "Try a shorter code or topic, choose another department/semester, or check the official source PDFs listed below.", "book")}</section>`}

    ${matchedSources.length ? `<section class="card" id="sylSources">
      <div class="row between wrap" style="gap:8px">
        <div>
          <div class="eyebrow">Official sources</div>
          <h2 style="margin:2px 0 0;font-size:18px">${esc(matchedSources.length)} syllabus PDF${matchedSources.length === 1 ? "" : "s"} in scope${unparsedCount ? ` · ${esc(unparsedCount)} with text not indexed` : ""}</h2>
        </div>
        <button type="button" class="btn btn-outline btn-sm" id="sylSourcesToggle">${state.sourcesOpen ? "Hide" : "Show"} source PDFs ${icon(state.sourcesOpen ? "chevronUp" : "chevronDown", 14)}</button>
      </div>
      <div class="source-note" style="margin-top:6px">${icon("shield", 12)} Every indexed course traces to one of these official documents. When a course or unit table is not extracted, open the source PDF directly.</div>
      ${state.sourcesOpen ? `<div class="grid cols-2" style="margin-top:12px">${sourceCards}</div>` : ""}
    </section>` : ""}
  `;
}

function readQuery(ctx) {
  const query = ctx?.query || {};
  if (query.tab === "all" || query.tab === "courses") state.tab = "all";
  if (query.tab === "first" || query.tab === "first-year") state.tab = "first";
  if (query.sem || query.semester) {
    const sem = String(query.sem || query.semester);
    if (/^(?:10|[1-9])$/.test(sem)) {
      if (state.tab === "first" && (sem === "1" || sem === "2")) state.sem = sem;
      else if (state.tab === "all") state.semFilter = sem;
    }
  }
  if (query.group) state.group = String(query.group);
  if (query.dept) {
    const wanted = String(query.dept).toLowerCase();
    const dept = allDepartments().find((d) => d.toLowerCase() === wanted || d.toLowerCase().replace(/[^a-z0-9]+/g, "-").includes(wanted)) || String(query.dept);
    state.tab = "all";
    state.dept = dept;
    state.program = "";
    state.semFilter = "";
    state.q = "";
    state.limit = 40;
  }
  if (query.program) {
    state.tab = "all";
    state.program = String(query.program);
    state.dept = "";
    state.semFilter = "";
    state.q = "";
    state.limit = 40;
  }
  if (query.code) {
    const code = String(query.code).trim().toUpperCase();
    const fyCourse = data.firstYear?.courses?.some((c) => String(c.code).toUpperCase() === code);
    if (fyCourse) {
      const course = data.firstYear.courses.find((c) => String(c.code).toUpperCase() === code);
      const fySem = String((course.semesters || [1])[0] || 1);
      const semGroups = data.firstYear.semesters?.[fySem] || {};
      const containingGroup = Object.keys(semGroups).find((g) => (semGroups[g].courses || []).some((c) => String(c).toUpperCase() === code));
      state.tab = "first";
      state.sem = fySem;
      state.group = containingGroup || state.group;
      state.fyQuery = "";
      state.expanded.add("fy:" + course.code);
    } else {
      const indexed = allSyllabusCourses().find((c) => String(c.code || "").toUpperCase() === code);
      state.tab = "all";
      state.q = code;
      state.dept = "";
      state.program = "";
      state.semFilter = "";
      state.limit = 40;
      if (indexed) state.expanded.add("all:" + indexed.id);
    }
  }
  if (query.q != null) {
    if (state.tab === "first") state.fyQuery = String(query.q);
    else { state.q = String(query.q); state.limit = 40; }
  }
}

export async function render(root, ctx) {
  readQuery(ctx);
  const profile = store.get().profile;
  /* Profile-aware landing (deep links with an explicit query always win):
     Sem 3+ opens All courses pre-filtered to the profile programme/semester;
     Sem 1–2 opens the First Year tab of the profile semester and group. */
  const presetKey = profile ? `${String(profile.branch || "").toUpperCase()}|${profile.semester || ""}|${profile.year || ""}` : "";
  const hasQuery = Boolean(ctx?.query && Object.keys(ctx.query).length);
  if (presetKey && state._presetKey !== presetKey) {
    state._presetKey = presetKey;
    if (!hasQuery) {
      const semNum = Number(profile.semester);
      if (semNum >= 3) {
        const progNeedle = { CE: "Civil", CS: "Computer Science", CSE: "Computer Science", EC: "Electronics & Communication", ECE: "Electronics & Communication", EE: "Electrical", IT: "Information Technology", ME: "Mechanical", RAI: "Robotics and Artificial Intelligence" }[String(profile.branch || "").toUpperCase()];
        const programs = [...new Set(mergedCourses().map((c) => c.program).filter(Boolean))];
        state.tab = "all";
        state.semFilter = String(semNum);
        state.program = progNeedle ? (programs.find((p) => p.toLowerCase().includes(progNeedle.toLowerCase())) || "") : "";
        state.dept = "";
        state.q = "";
        state.limit = 40;
      } else if (semNum === 1 || semNum === 2) {
        state.tab = "first";
        state.sem = String(semNum);
        const g = fyGroupForProfile(profile);
        if (g) state.group = g;
      }
    }
  }
  if (state.sem == null) state.sem = profile && Number(profile.semester) <= 2 ? String(profile.semester) : "1";

  const draw = () => {
    const all = mergedCourses();
    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Syllabus</div>
          <h1>Know exactly what's in the course</h1>
          <p class="sub">The shared B.Tech first-year scheme for Semesters 1 &amp; 2, plus a searchable index of ${all.length} department courses across all published years, branches and semesters — with official source PDFs for every branch.</p>
        </div>
        <div class="head-actions">
          <div class="seg" role="tablist" aria-label="Syllabus sections">
            <button type="button" role="tab" aria-selected="${state.tab === "first"}" class="${state.tab === "first" ? "active" : ""}" data-stab="first">${icon("cap", 14)} First Year <span class="count">Sem 1-2</span></button>
            <button type="button" role="tab" aria-selected="${state.tab === "all"}" class="${state.tab === "all" ? "active" : ""}" data-stab="all">${icon("book", 14)} All courses <span class="count">${all.length}</span></button>
          </div>
        </div>
      </div>
      ${state.tab === "first" ? firstYearTab() : allCoursesTab()}
    </div>`;

    root.querySelectorAll("[data-stab]").forEach((b) => b.addEventListener("click", () => {
      state.tab = b.dataset.stab;
      state.expanded = new Set();
      draw();
    }));
    root.querySelectorAll("[data-sem]").forEach((b) => b.addEventListener("click", () => {
      state.sem = b.dataset.sem;
      state.group = null;
      draw();
    }));
    root.querySelectorAll("[data-fygroup]").forEach((b) => b.addEventListener("click", () => {
      state.group = b.dataset.fygroup;
      draw();
    }));
    root.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.toggle;
      if (state.expanded.has(k)) state.expanded.delete(k); else state.expanded.add(k);
      draw();
    }));

    const fySearch = root.querySelector("#fySearch");
    const runFySearch = debounce(() => {
      state.fyQuery = fySearch.value;
      draw();
      const el = root.querySelector("#fySearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 200);
    fySearch?.addEventListener("input", runFySearch);

    const search = root.querySelector("#sylSearch");
    const runSearch = debounce(() => {
      state.q = search.value;
      state.limit = 40;
      draw();
      const el = root.querySelector("#sylSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 200);
    search?.addEventListener("input", runSearch);
    root.querySelector("#sylDept")?.addEventListener("change", (e) => {
      state.dept = e.target.value;
      state.program = "";
      state.semFilter = "";
      state.limit = 40;
      draw();
    });
    root.querySelector("#sylProgram")?.addEventListener("change", (e) => {
      state.program = e.target.value;
      state.semFilter = "";
      state.limit = 40;
      draw();
    });
    root.querySelector("#sylSemester")?.addEventListener("change", (e) => {
      state.semFilter = e.target.value;
      state.limit = 40;
      draw();
    });
    root.querySelector("#sylClear")?.addEventListener("click", () => {
      state.q = ""; state.dept = ""; state.program = ""; state.semFilter = ""; state.limit = 40;
      draw();
    });
    root.querySelectorAll("[data-semquick]").forEach((b) => b.addEventListener("click", () => {
      state.semFilter = b.dataset.semquick || "";
      state.limit = 40;
      draw();
    }));
    root.querySelector("#sylMore")?.addEventListener("click", () => { state.limit += 40; draw(); });
    root.querySelector("#sylSourcesToggle")?.addEventListener("click", () => { state.sourcesOpen = !state.sourcesOpen; draw(); });
  };
  draw();
}
