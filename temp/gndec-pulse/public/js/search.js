/* Global omni-search across local data. Returns ranked, grouped navigation targets. */
import { data, allGroups, roomList, roomInfo, roomAliases, searchTeachers, searchLocations } from "./data.js";
import { urnForStudent } from "./data.js";

const PAGES = [
  { title: "Home", sub: "Today at a glance", kind: "Page", href: "#/home", kw: "dashboard today home" },
  { title: "Timetable", sub: "Week & day schedule", kind: "Page", href: "#/timetable", kw: "timetable schedule classes week" },
  { title: "Rooms", sub: "159 rooms · free/busy by day & time, aliases, source conflicts", kind: "Page", href: "#/rooms", kw: "rooms free vacant lab timetable day time conflict alias" },
  { title: "Locations", sub: "Verified campus places, offices & rooms", kind: "Page", href: "#/locations", kw: "locations where campus map admission library hostel lab block floor room address" },
  { title: "Date sheets", sub: "ESE Dec 2026 & tentative", kind: "Page", href: "#/exams", kw: "exam datesheet ese test" },
  { title: "Notices & holidays", sub: "Official notice board and holiday list", kind: "Page", href: "#/notices", kw: "notices holidays circular" },
  { title: "Academic calendar", sub: "Official GNDEC Jul–Dec 2026 semester periods", kind: "Page", href: "#/notices?tab=calendar", kw: "academic calendar semester start preparatory leave exams start session" },
  { title: "Study tools", sub: "Attendance tracker, free sections & calendar export", kind: "Page", href: "#/tools", kw: "tools attendance tracker percentage free sections friends common free time calendar export ics reminder alarm" },
  { title: "Attendance tracker", sub: "Local-only attendance percentage & safe-to-miss count", kind: "Page", href: "#/tools?tab=attendance", kw: "attendance present absent tracker percentage target bunk skip" },
  { title: "Free sections", sub: "See when sections are free or share a free period", kind: "Page", href: "#/tools?tab=free", kw: "free sections friends common free time windows timetable" },
  { title: "Calendar export", sub: "Offline .ics with class reminders for your timetable", kind: "Page", href: "#/tools?tab=calendar", kw: "calendar export ics reminder alarm download timetable phone google apple outlook" },
  { title: "Syllabus", sub: "First-year scheme & 312 courses", kind: "Page", href: "#/syllabus", kw: "syllabus course credits units" },
  { title: "Papers", sub: "Official question banks & archive", kind: "Page", href: "#/papers", kw: "papers previous year pyq question bank" },
  { title: "Faculty", sub: "277 faculty and office contacts", kind: "Page", href: "#/faculty", kw: "faculty teachers professors contacts" },
  { title: "Teachers & mentors", sub: "Classes, free periods, rooms & mentoring", kind: "Page", href: "#/teachers", kw: "teachers mentors timetable free periods rooms mentoring phone office subjects" },
  { title: "Students", sub: "First-year section roster", kind: "Page", href: "#/students", kw: "students roster roll crn registration urn" },
  { title: "Downloads", sub: "Forms, portals and department links", kind: "Page", href: "#/downloads", kw: "downloads forms links portal" },
  { title: "Ask Pulse", sub: "Deterministic campus assistant", kind: "Page", href: "#/ask", kw: "ask pulse compass brain ai chat" },
  { title: "Settings", sub: "Profile, theme, offline and data sources", kind: "Page", href: "#/settings", kw: "settings profile theme offline privacy" },
  { title: "Set up profile", sub: "Find your section by name, CRN or registration", kind: "Action", href: "#/welcome", kw: "profile setup onboarding find section" }
];

export function searchAll(rawQuery, { limitPerGroup = 6 } = {}) {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return [];
  const toks = q.split(/\s+/).filter(Boolean);
  const match = (hay) => toks.every((t) => hay.includes(t));
  const groups = [];

  const pages = PAGES.filter((p) => match(`${p.title} ${p.sub} ${p.kw}`.toLowerCase())).slice(0, limitPerGroup);
  if (pages.length) groups.push({ label: "Pages & actions", items: pages.map((p) => ({ title: p.title, sub: p.sub, kind: p.kind, href: p.href, icon: "arrowRight" })) });

  // Exact-ish code numbers get students first
  const numeric = /^\d{6,9}$/.test(q);
  const all = allGroups();
  const groupHits = [...all.subs.map((g) => ({ ...g, cls: "Subgroup" })), ...all.classes.map((g) => ({ ...g, cls: "Class group" }))]
    .filter((g) => match(g.group.toLowerCase()))
    .sort((a, b) => Number(b.group.toLowerCase() === q) - Number(a.group.toLowerCase() === q) || a.group.localeCompare(b.group))
    .slice(0, limitPerGroup);
  if (groupHits.length) groups.push({ label: "Timetable groups", items: groupHits.map((g) => ({ title: g.group, sub: `${g.cls} · ${g.count} classes/week`, kind: "Timetable", href: `#/timetable?g=${encodeURIComponent(g.group)}`, icon: "calendar" })) });

  if (!numeric) {
    const roomHay = (r) => {
      const info = roomInfo(r);
      const raw = Object.values(info?.rawBySource || {}).flat();
      return [r, ...(info?.aliases || []), ...(info?.rawNames || []), ...raw].join(" ").toLowerCase();
    };
    const roomHits = roomList().filter((r) => match(roomHay(r))).slice(0, limitPerGroup);
    if (roomHits.length) groups.push({ label: "Rooms", items: roomHits.map((r) => {
      const aliases = roomAliases(r).filter((a) => a.toLowerCase() !== r.toLowerCase()).slice(0, 2);
      return {
        title: r,
        sub: `${aliases.length ? `aka ${aliases.join(", ")} · ` : ""}Weekly timetable, status & official sources`,
        kind: "Room", href: `#/rooms?q=${encodeURIComponent(r)}`, icon: "building"
      };
    }) });
  }

  const locHits = searchLocations(q, { limit: limitPerGroup });
  if (locHits.length) groups.push({
    label: "Campus locations",
    items: locHits.map((h) => ({
      title: h.title,
      sub: `${h.status === "published" ? "Location published" : h.status === "not-published" ? "Exact location not published" : "Partly published"} · ${h.subtitle || ""}`,
      kind: h.kind === "room" ? "Room location" : h.kind === "department" ? "Department" : "Place",
      href: h.href,
      icon: h.kind === "room" ? "pin" : "building"
    }))
  });

  const teacherHits = searchTeachers(q, { limit: limitPerGroup });
  if (teacherHits.length) groups.push({
    label: "Teachers & mentors",
    items: teacherHits.map((t) => ({
      title: t.name,
      sub: `${t.designation || (t.hasDirectory ? "Faculty" : "Timetable / roster")}${t.department ? ` · ${t.department}` : ""}${t.hasTimetable ? ` · ${t.entries.length} classes` : ""}${t.hasMentoring ? " · mentor" : ""}`,
      kind: t.hasTimetable ? "Teacher" : t.hasMentoring ? "Mentor" : "Faculty",
      href: `#/teachers?q=${encodeURIComponent(t.name)}&open=${encodeURIComponent(t.key)}`,
      icon: "user"
    }))
  });

  const courseHits = (data.syllabus?.courses || []).filter((c) => match(`${c.code} ${c.title} ${c.department} ${c.program || ""}`.toLowerCase())).slice(0, limitPerGroup);
  if (courseHits.length) groups.push({ label: "Syllabus courses", items: courseHits.map((c) => ({ title: `${c.code ? c.code + " · " : ""}${c.title}`, sub: `${c.department} · Sem ${(c.semesters || [c.semester]).join(", ")}`, kind: "Course", href: `#/syllabus?code=${encodeURIComponent(c.code || c.title)}`, icon: "book" })) });

  const fyHits = (data.firstYear?.courses || []).filter((c) => match(`${c.code} ${c.title} first year`.toLowerCase())).slice(0, limitPerGroup);
  if (fyHits.length) groups.push({ label: "First-year scheme (Sem 1–2)", items: fyHits.map((c) => ({ title: `${c.code} · ${c.title}`, sub: `${c.credits} credits · Sem ${(c.semesters || []).join(" & ")}`, kind: "Course", href: `#/syllabus?code=${encodeURIComponent(c.code)}`, icon: "cap" })) });

  const facHits = (data.faculty?.records || []).filter((f) => match(`${f.name} ${f.department} ${f.designation}`.toLowerCase())).slice(0, limitPerGroup);
  if (facHits.length) groups.push({ label: "Faculty", items: facHits.map((f) => ({ title: f.name, sub: `${f.designation || "Faculty"} · ${f.department}`, kind: "Faculty", href: `#/faculty?q=${encodeURIComponent(f.name)}`, icon: "users" })) });

  const studentHits = (data.roster?.students || []).filter((s) => {
    const urn = urnForStudent(s);
    return match(`${s.name} ${s.crn} ${s.reg} ${urn} ${s.sub}`.toLowerCase());
  }).slice(0, limitPerGroup);
  if (studentHits.length) groups.push({ label: "Students (first-year roster)", items: studentHits.map((s) => ({ title: s.name, sub: `${s.branch} · ${s.sub} · CRN ${s.crn}${urnForStudent(s) ? ` · URN ${urnForStudent(s)}` : ""}`, kind: "Student", href: `#/students?q=${encodeURIComponent(s.crn)}`, icon: "idcard" })) });

  const noticeHits = (data.notices?.notices || []).filter((n) => match(`${n.title} ${n.source}`.toLowerCase())).slice(0, 5);
  if (noticeHits.length) groups.push({ label: "Notices", items: noticeHits.map((n) => ({ title: n.title, sub: `${n.date || ""} · ${n.source}`, kind: "Notice", href: n.url || "#/notices", external: Boolean(n.url), icon: "bell" })) });

  const paperHits = (data.officialPapers?.papers || []).filter((p) => match(`${p.title} ${p.department}`.toLowerCase())).slice(0, 4);
  if (paperHits.length) groups.push({ label: "Official question banks", items: paperHits.map((p) => ({ title: p.title, sub: p.department, kind: "PDF", href: p.url, external: true, icon: "file" })) });

  const flat = [];
  groups.forEach((g, gi) => g.items.forEach((it, ii) => flat.push({ ...it, group: g.label, _gi: gi, _ii: ii })));
  return flat;
}

/* Quick direct-answer suggestion for the palette when typing a question. */
export function looksLikeQuestion(q) {
  return /\?$/.test(q.trim()) || /^(when|where|what|which|who|how|is|are|can|do)\b/i.test(q.trim());
}
