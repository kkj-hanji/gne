import { data, nowInfo, scheduleForGroup, classesOn, findClassNowOrNext, formatRange, classTypeLabel, classTypeShort, nextHoliday, daysUntil, dateLabel, examsForProfile, formatCountdown, dateISO, academicPeriodForProfile, examStatusForProfile, examNextSteps, postExamBreak, guestBreakState } from "../data.js";
import { store, activeGroup, profileTitle } from "../store.js";
import { icon, esc, subjectHue, dateBlock, formatDate, safeUrl } from "../ui.js";
import { routeHref } from "../router.js";
import { openClassModal, examRow } from "./entry-modal.js";
import { postExamHtml } from "./exams.js";

function greetingFor(hour) {
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Good evening";
}

function heroHtml(profile, group, schedule, now, info, breakState) {
  const firstName = profile?.name ? profile.name.split(/\s+/)[0] : "";
  if (!profile) {
    const gb = breakState?.active ? breakState : null;
    const openSoon = gb?.mode === "between";
    const termStarted = gb?.mode === "new-term";
    const evSem = gb?.evSem || null;
    const openShort = gb?.startShort || "";
    const openMini = openSoon
      ? heroMini("calendar", "B.Tech Semester 2", `College opens ${openShort}`, `Even Semester 2026–27 · Ref ${evSem.reference}`)
      : termStarted
        ? heroMini("calendar", "Timetable snapshot", "Jul–Dec 2026", "Check official notices for the updated section timetable")
        : "";
    const guestKicker = openSoon
      ? `<span class="live-dot"></span>Between semesters · B.Tech Semester 2 opens ${esc(openShort)}`
      : termStarted
        ? `<span class="live-dot"></span>New semester · timetable snapshot is Jul–Dec 2026`
        : `<span class="live-dot"></span>Campus companion · GNDEC Ludhiana`;
    const guestSub = openSoon
      ? "Regular classes are not in session between the Jul–Dec 2026 end-semester exams and the verified B.Tech Semester 2 start. The Jul–Dec 2026 timetable stays available as a preview — set up your profile for personalised exam and next-step details."
      : termStarted
        ? `The verified B.Tech Semester 2 start date (${openShort}) has passed, but this build still bundles the Jul–Dec 2026 timetable. Check official notices for the updated section timetable.`
        : "Timetable, rooms, exams, notices, syllabus and papers — gathered from official GNDEC sources into one calm, fast place.";
    const dayStatus = openSoon
      ? "Classes not in session — semester break"
      : termStarted
        ? "Check notices for the current timetable"
        : info.isTeachingDay ? "Teaching day" : "Weekend";
    return `<section class="hero-card">
      <div class="hero-main">
        <div class="hero-kicker">${guestKicker}</div>
        <h1>${openSoon ? "Between<br/>semesters." : termStarted ? "New<br/>semester." : "Your campus,<br/>in rhythm."}</h1>
        <p class="hero-sub">${esc(guestSub)}</p>
        <div class="hero-actions">
          <a class="btn btn-white" href="#/welcome">${icon("user", 16)} Set up my profile</a>
          <a class="btn" href="#/timetable">${icon("calendar", 16)} ${openSoon || termStarted ? "Preview timetable" : "Explore timetable"}</a>
        </div>
      </div>
      <div class="hero-side">
        ${heroMini("clock", "Today", `${info.dayName}, ${now.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}`, dayStatus)}
        ${heroMini("bell", "Latest notice", data.notices?.notices?.[0]?.title || "—", "GNDEC notice board")}
        ${openMini || heroMini("sparkles", "Ask Pulse", "Deterministic campus answers", "No LLM · works offline")}
      </div>
    </section>`;
  }

  if (!schedule.length && !breakState?.active) {
    return `<section class="hero-card hero-empty">
      <div class="hero-main">
        <div class="hero-kicker"><span class="live-dot"></span>${esc(greetingFor(now.getHours()))}${firstName ? `, ${esc(firstName)}` : ""}</div>
        <h1>No timetable listed for ${esc(group || "your group")}</h1>
        <p class="hero-sub">We couldn't find this group in the official timetable snapshot. Pick your group in the timetable view, or re-check your profile.</p>
        <div class="hero-actions">
          <a class="btn btn-white" href="#/timetable">${icon("calendar", 16)} Choose timetable group</a>
          <a class="btn" href="#/welcome?edit=1">${icon("user", 16)} Edit profile</a>
        </div>
      </div>
      <div class="hero-side">
        ${heroMini("idcard", "Profile", profileTitle(profile), `${profile.branch || ""} · Sem ${profile.semester || "—"} · ${group || "—"}`)}
      </div>
    </section>`;
  }

  const found = findClassNowOrNext(schedule, now);
  const { ongoing, next } = found;
  let kicker = "", h1 = "", sub = "", actions = "";
  const profileChips = `<span class="hero-pill">${icon("cap", 13)} ${esc(profile.branch || "GNDEC")} · Sem ${esc(profile.semester || "—")}</span><span class="hero-pill">${icon("users", 13)} ${esc(group)}</span>`;

  if (breakState?.active) {
    const bs = breakState;
    if (bs.mode === "between") {
      const d = bs.daysToStart;
      const count = d === 0 ? "today" : d === 1 ? "in 1 day" : `in ${d} days`;
      kicker = `<span class="live-dot"></span>Exams complete · College opens ${esc(count)}`;
      h1 = `College opens ${esc(bs.startShort)}`;
      sub = `<span>${esc(bs.next?.nextTerm?.label || "Semester 2 · Jan–Jun 2027")}</span><span class="sep">•</span><span>No classes in session — weekly timetable is reference only</span>`;
      actions = `<a class="btn btn-white" href="#/exams">${icon("check", 16)} Semester wrap-up</a><a class="btn" href="#/notices?tab=calendar">${icon("calendar", 16)} Academic calendar</a>`;
    } else if (bs.mode === "new-term") {
      kicker = `<span class="live-dot"></span>Exams complete · new term date passed`;
      h1 = `Semester 2 began ${esc(bs.startShort)}`;
      sub = `<span>This snapshot's timetable is still Jul–Dec 2026</span><span class="sep">•</span><span>Check official notices for the current section timetable</span>`;
      actions = `<a class="btn btn-white" href="#/notices">${icon("bell", 16)} Official notices</a><a class="btn" href="#/exams">${icon("check", 16)} Semester wrap-up</a>`;
    } else {
      kicker = `<span class="live-dot"></span>Exams complete · between semesters`;
      h1 = "Semester break";
      sub = `<span>No upcoming provisional ESE Dec 2026 exams remain</span><span class="sep">•</span><span>Next-term dates are not published in this snapshot — check official notices</span>`;
      actions = `<a class="btn btn-white" href="#/exams">${icon("check", 16)} Semester wrap-up</a><a class="btn" href="#/notices">${icon("bell", 16)} Official notices</a>`;
    }
  } else if (ongoing) {
    const left = ongoing.end - info.minutes;
    kicker = `<span class="live-dot"></span>In class now · ends in ${formatCountdown(left)}`;
    h1 = esc(ongoing.subject);
    sub = `<span>${esc(formatRange(ongoing.start, ongoing.end))}</span><span class="sep">•</span><span>${esc(ongoing.room)}</span><span class="sep">•</span><span>${esc(ongoing.teacher)}</span>`;
    actions = `<a class="btn btn-white" href="#/timetable">${icon("calendar", 16)} Open timetable</a><a class="btn" href="#/rooms?q=${encodeURIComponent(ongoing.room)}">${icon("building", 16)} Room ${esc(ongoing.room)}</a>`;
  } else if (next) {
    const when = next.offsetDays === 0 ? "Today" : next.offsetDays === 1 ? "Tomorrow" : dateLabel(next.date, { weekday: "long", day: "numeric", month: "short" });
    const diff = next.offsetDays === 0 ? next.entry.start - info.minutes : null;
    kicker = `<span class="live-dot"></span>${next.offsetDays === 0 ? `Next class · in ${formatCountdown(diff)}` : "Up next"}`;
    h1 = esc(next.entry.subject);
    sub = `<span>${when}, ${esc(formatRange(next.entry.start, next.entry.end))}</span><span class="sep">•</span><span>${esc(next.entry.room)}</span><span class="sep">•</span><span>${esc(next.entry.teacher)}</span>`;
    actions = `<a class="btn btn-white" href="#/timetable">${icon("calendar", 16)} Week timetable</a><a class="btn" href="#/rooms?q=${encodeURIComponent(next.entry.room)}">${icon("building", 16)} Room details</a>`;
  } else {
    const holiday = (data.campus?.holidays || []).find((h) => h.date === info.iso);
    kicker = `<span class="live-dot"></span>${esc(greetingFor(now.getHours()))}${firstName ? `, ${esc(firstName)}` : ""}`;
    h1 = holiday ? `${holiday.name}` : !info.isTeachingDay ? "A quiet day on campus" : "No more classes today";
    sub = holiday ? "Institute holiday — classes are not scheduled." : `<span>${esc(info.dayName)}, ${now.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</span>`;
    actions = `<a class="btn btn-white" href="#/timetable">${icon("calendar", 16)} View timetable</a><a class="btn" href="#/ask">${icon("sparkles", 16)} Ask Pulse</a>`;
  }

  return `<section class="hero-card">
    <div class="hero-main">
      <div class="hero-kicker">${kicker}</div>
      <h1>${h1}</h1>
      <div class="hero-sub">${profileChips}${sub ? `<span class="sep">•</span>${sub}` : ""}</div>
      <div class="hero-actions">${actions}</div>
    </div>
    <div class="hero-side">
      ${heroMini("idcard", "Your section", `${profile.subsection || group}`, profile.mentor ? `Mentor: ${profile.mentor}${profile.mentorPhone ? ` · ${profile.mentorPhone}` : ""}${profile.venue ? ` · ${profile.venue}` : ""}` : (profile.venue ? `Venue: ${profile.venue}` : `${schedule.length} classes per week`))}
      ${whatsNextMini(profile, now, breakState)}
    </div>
  </section>`;
}

function whatsNextMini(profile, now, breakState) {
  if (breakState?.active) {
    if (breakState.mode === "between") {
      const d = breakState.daysToStart;
      return heroMini("calendar", "College opens", breakState.startShort, `${breakState.next?.nextTerm?.label || "Semester 2"}${d === 0 ? " · today" : d === 1 ? " · tomorrow" : ` · in ${d} days`}`);
    }
    if (breakState.mode === "new-term") {
      return heroMini("calendar", "New semester", `Began ${breakState.startShort}`, "Timetable snapshot is still Jul–Dec 2026");
    }
    return heroMini("calendar", "Next term", "Dates not published", "Verify on official notices");
  }
  const holiday = nextHoliday(now);
  if (holiday) {
    const d = daysUntil(holiday.date, now);
    return heroMini("star", "Next holiday", holiday.name, `${dateLabel(holiday.date, { day: "numeric", month: "short" })}${d === 0 ? " · today" : d === 1 ? " · tomorrow" : d > 0 ? ` · in ${d} days` : ""}`);
  }
  const examState = examStatusForProfile(profile, now);
  const up = examState?.upcoming?.[0] || null;
  if (up) return heroMini("clipboard", "Next exam (provisional)", up.subject, `${dateLabel(up.date, { weekday: "short", day: "numeric", month: "short" })} · ${up.session || "session TBA"}`);
  if (examState?.status === "over") {
    const next = examNextSteps(profile, now);
    return heroMini("check", "Exams complete", next?.nextTerm?.label || "Next steps ready", next?.results?.dateKnown ? "Result notice available" : "Results on the official portal");
  }
  return heroMini("sparkles", "Ask Pulse", "Questions about your day?", "Deterministic · source-cited");
}

function heroMini(iconName, label, value, sub = "") {
  return `<div class="hero-mini">
    <span class="ico-box">${icon(iconName, 19)}</span>
    <div class="grow">
      <div class="hm-label">${esc(label)}</div>
      <div class="hm-value">${esc(value)}</div>
      ${sub ? `<div class="hm-sub">${esc(sub)}</div>` : ""}
    </div>
  </div>`;
}

function timelineHtml(profile, group, schedule, now, info) {
  const todayHoliday = (data.campus?.holidays || []).find((h) => h.date === info.iso);
  if (!profile) {
    return `<div class="empty"><span class="empty-ico">${icon("user", 22)}</span><strong>Personalise this space</strong><p>Choose your branch, section and semester to see today's classes and the next one at a glance.</p><a class="btn btn-primary btn-sm" href="#/welcome">Set up profile</a></div>`;
  }
  if (todayHoliday) {
    return `<div class="empty"><span class="empty-ico">${icon("star", 22)}</span><strong>${esc(todayHoliday.name)}</strong><p>Institute holiday today — no classes are scheduled. Enjoy the break.</p></div>`;
  }
  if (!info.isTeachingDay) {
    return `<div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>It's ${info.dayName}</strong><p>Sunday is a rest day. Your next classes show up here on Monday.</p></div>`;
  }
  if (!schedule.length) {
    return `<div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>No schedule for ${esc(group || "this group")}</strong><p>Try selecting your timetable group in the timetable view.</p><a class="btn btn-soft btn-sm" href="#/timetable">Open timetable</a></div>`;
  }
  const today = classesOn(schedule, info.dayName);
  if (!today.length) {
    return `<div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>No classes today</strong><p>Nothing is scheduled for ${esc(group)} on ${esc(info.dayName)}. Check the week view for the next session.</p><a class="btn btn-soft btn-sm" href="#/timetable">Week timetable</a></div>`;
  }
  const found = findClassNowOrNext(schedule, now);
  let nextMarked = false;
  const items = today.map((entry, idx) => {
    const state = classStateLocal(entry, info);
    const isNext = !found.ongoing && found.nextToday === entry && !nextMarked;
    if (isNext) nextMarked = true;
    let statusChip = "";
    if (state === "now") statusChip = `<span class="chip rose">Now · ends ${new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, entry.end).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>`;
    else if (isNext) statusChip = `<span class="chip brand">in ${formatCountdown(entry.start - info.minutes)}</span>`;
    else if (state === "done") statusChip = `<span class="chip">Done</span>`;
    return `<div class="tl-item ${state === "now" ? "now" : ""} ${isNext ? "next" : ""} ${state === "done" ? "done" : ""}" role="button" tabindex="0" data-class-idx="${idx}" aria-label="${esc(entry.subject)} at ${esc(formatRange(entry.start, entry.end))}">
      <div class="tl-time">${esc(minutesToTimeShort(entry.start))}<small>${esc(minutesToTimeShort(entry.end))}</small></div>
      <div class="tl-rail"><span class="tl-dot"></span></div>
      <div class="tl-body">
        <div class="tl-subject">${esc(entry.subject)} <span class="chip outline">${esc(classTypeShort(entry.type) || "Class")}</span></div>
        <div class="tl-meta"><span>${icon("pin", 12)} ${esc(entry.room)}</span><span>${icon("user", 12)} ${esc(entry.teacher)}</span></div>
      </div>
      <div class="tl-status">${statusChip}</div>
    </div>`;
  }).join("");
  return `<div class="timeline" data-timeline>${items}</div>`;
}

function classStateLocal(entry, info) {
  if (info.minutes >= entry.end) return "done";
  if (info.minutes >= entry.start) return "now";
  return "upcoming";
}

function minutesToTimeShort(m) {
  const h24 = Math.floor(m / 60), mm = m % 60;
  const ap = h24 >= 12 ? "pm" : "am";
  return `${h24 % 12 || 12}:${String(mm).padStart(2, "0")} ${ap}`;
}

function breakCardHtml(profile, b, now) {
  const guest = !profile;
  const last = b.next?.lastExam;
  const lastText = last ? `${last.subject}${last.code ? ` (${last.code})` : ""} · ${dateLabel(last.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}` : "Published Jul–Dec 2026 weekly timetable";
  const between = b.mode === "between";
  const newTerm = b.mode === "new-term";
  const heading = between ? (guest ? "Between semesters" : "Semester break") : newTerm ? "New semester" : "Between semesters";
  const lead = between
    ? `College opens ${esc(b.startLong)}`
    : newTerm
      ? `The verified next-term date (${esc(b.startLong)}) has passed`
      : "Next-term dates are not published in this snapshot";
  const copy = between
    ? guest
      ? `Regular classes are not in session between the Jul–Dec 2026 end-semester exams and the verified B.Tech Semester 2 start. Pulse is keeping the weekly timetable as a reference rather than presenting it as a live class day; B.Tech Semester 2 classes begin ${esc(b.startLong)} under the Applied Sciences department calendar (Ref ${esc(b.evSem.reference)}). Dates are subject to change — verify on official notices.`
      : `Your listed provisional ESE Dec 2026 exams are over. Pulse is not presenting the published weekly timetable as a live class day; B.Tech Semester 2 classes begin ${esc(b.startLong)} under the Applied Sciences department calendar (Ref ${esc(b.evSem.reference)}). Dates are subject to change — verify on official notices.`
    : newTerm
      ? guest
        ? `The verified B.Tech Semester 2 start date (${esc(b.startLong)}) has passed. This snapshot still contains the Jul–Dec 2026 timetable, so Pulse does not present it as the current new-semester schedule — check official notices for the updated section timetable.`
        : "Your listed ESE Dec 2026 exams are complete. This snapshot still contains the Jul–Dec 2026 timetable, so Pulse does not present it as your current new-semester schedule — check official notices for the updated section timetable."
      : "Your listed provisional ESE Dec 2026 exams are over. Next-term dates are not published in this snapshot, so the weekly timetable is kept as a reference only rather than shown as live classes — check official notices for the Jan–Jun 2027 schedule.";
  const big = between ? (b.daysToStart === 0 ? "Today" : String(b.daysToStart)) : newTerm ? "Now" : "TBD";
  const bigLabel = between
    ? (b.daysToStart === 1 ? "day until College opens" : "days until College opens")
    : newTerm ? "Next-term date passed — see notices" : "Next-term date not published in snapshot";
  const openChip = between
    ? `${icon("calendar", 12)} College opens ${esc(b.startShort)}`
    : newTerm
      ? `${icon("calendar", 12)} ${esc(b.startShort)} passed`
      : `${icon("info", 12)} Next-term date unpublished`;
  const actions = guest
    ? `<a class="btn btn-primary btn-sm" href="#/welcome">${icon("user", 13)} Set up my profile</a>
       <a class="btn btn-soft btn-sm" href="#/notices?tab=calendar">${icon("calendar", 13)} Academic calendar</a>
       <a class="btn btn-soft btn-sm" href="#/timetable">${icon("calendar", 13)} Timetable preview</a>
       <a class="btn btn-soft btn-sm" href="#/notices">${icon("bell", 13)} Official notices</a>`
    : `<a class="btn btn-primary btn-sm" href="#/exams">${icon("check", 13)} Semester wrap-up</a>
       <a class="btn btn-soft btn-sm" href="#/notices?tab=calendar">${icon("calendar", 13)} Academic calendar</a>
       <a class="btn btn-soft btn-sm" href="#/timetable">${icon("calendar", 13)} Timetable preview</a>
       <a class="btn btn-soft btn-sm" href="#/tools">${icon("check", 13)} Study tools</a>`;
  return `<section class="card break-card">
    <div class="card-title">
      <h2>${icon("clock", 18)} ${heading} <span class="chip brand">${guest ? (between ? "Classes not in session" : "Jul–Dec 2026") : "Exams complete"}</span></h2>
      <a class="more" href="${guest ? "#/notices?tab=calendar" : "#/exams"}">${guest ? "Academic calendar" : "Semester wrap-up"} ${icon("arrowRight", 13)}</a>
    </div>
    <div class="break-grid">
      <div class="break-main">
        <div class="break-eyebrow"><span class="live-dot"></span>${between ? (guest ? "Between semesters · no classes in session" : "Post-exam break · no classes in session") : newTerm ? "Next term started · timetable snapshot is Jul–Dec 2026" : "Post-exam break · no classes in session"}</div>
        <div class="break-title">${lead}</div>
        <p class="break-copy">${copy}</p>
        <div class="break-actions">${actions}</div>
      </div>
      <div class="break-stat">
        <div class="break-count">${esc(big)}</div>
        <div class="break-count-label">${esc(bigLabel)}</div>
        <span class="chip outline">${openChip}</span>
        <div class="tiny faint">${guest ? "Snapshot: Jul–Dec 2026 weekly timetable · reference only" : `Last listed sitting: ${esc(lastText)}`}</div>
      </div>
    </div>
    <div class="source-note" style="margin-top:12px">${icon("info", 12)} ${between ? `Next-term date for B.Tech Semester 2 from Even Semester 2026–27 department calendar · Ref ${esc(b.evSem.reference)} · dated 10 Dec 2026 · signed HoD (App. Scs.); subject to change in view of the Punjab Legislative Assembly Elections 2027.` : "No next-term date is guessed; verify on official GNDEC notices."}</div>
  </section>`;
}

function rhythmCard(profile, now) {
  const examState = profile ? examStatusForProfile(profile, now) : null;
  if (profile && examState) {
    if (examState.status === "over") {
      const next = examNextSteps(profile, now);
      return `<section class="card rhythm-card">
        <div class="card-title">
          <h2>${icon("check", 18)} Semester wrap-up ${next?.nextTerm?.semester ? `<span class="chip brand">Next: Semester ${esc(next.nextTerm.semester)}</span>` : next?.nextTerm?.finalSemester ? `<span class="chip outline">Final semester</span>` : ""}</h2>
          <a class="more" href="#/exams">Results & next steps ${icon("arrowRight", 13)}</a>
        </div>
        ${postExamHtml(profile, now)}
      </section>`;
    }
    if ((examState.status === "ongoing" || examState.status === "upcoming") && examState.upcoming.length) {
      const next = examState.upcoming[0];
      const label = examState.programme?.label || profile.branch || "Your programme";
      return `<section class="card rhythm-card">
        <div class="card-title">
          <h2>${icon("clipboard", 18)} Exam status <span class="chip amber">${examState.status === "ongoing" ? "Exams ongoing" : "Exams upcoming"}</span></h2>
          <a class="more" href="#/exams">Date sheets ${icon("arrowRight", 13)}</a>
        </div>
        <div class="rhythm-grid">
          <div class="rhythm-item is-stage">
            <span class="rhythm-ico">${icon("clipboard", 16)}</span>
            <div><div class="rhythm-k">${examState.status === "ongoing" ? "Next provisional exam" : "First provisional exam"}</div><div class="rhythm-v">${esc(next.subject)} · ${esc(formatDate(next.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }))}</div><div class="tiny faint">${esc(next.sessionRaw || next.session || "Session not listed")}${next.code ? ` · ${esc(next.code)}` : ""}${next.scheme ? ` · ${esc(next.scheme)}` : ""}</div></div>
          </div>
          <div class="rhythm-item">
            <span class="rhythm-ico">${icon("check", 16)}</span>
            <div><div class="rhythm-k">Remaining listed sittings</div><div class="rhythm-v">${examState.upcoming.length} upcoming for ${esc(profile.branch || "your branch")} · Semester ${esc(profile.semester || "—")}</div><div class="tiny faint">${esc(label)}</div></div>
          </div>
        </div>
        <div class="source-note" style="margin-top:10px">${icon("info", 12)} From the latest published provisional ESE Dec 2026 scheme for ${esc(label)} · Semester ${esc(profile.semester || "—")}; past sittings stay hidden. Always verify with the official date sheet and notices.</div>
      </section>`;
    }
    return `<section class="card rhythm-card">
      <div class="card-title">
        <h2>${icon("clipboard", 18)} Exam status <span class="chip outline">Not matched</span></h2>
        <a class="more" href="#/exams">Date sheets ${icon("arrowRight", 13)}</a>
      </div>
      <div class="empty"><span class="empty-ico">${icon("clipboard", 22)}</span><strong>No provisional ESE Dec 2026 entries matched</strong><p>Pulse will not substitute another programme, semester or older published scheme. Verify on the official date sheet or check notices for updates.</p><a class="btn btn-soft btn-sm" href="#/exams">Open date sheets</a></div>
    </section>`;
  }
  const state = academicPeriodForProfile(null, now);
  if (!state) return "";
  const cal = state.calendar || {};
  const src = state.source || {};
  const nowIso = dateISO(now);
  const allPublishedPast = state.periods.length && state.periods.every((p) => p.examsStart && nowIso >= p.examsStart);
  return `<section class="card rhythm-card">
    <div class="card-title">
      <h2>${icon("calendar", 18)} Academic calendar <span class="chip outline">Jul–Dec 2026 published</span></h2>
      <a class="more" href="#/notices?tab=calendar">Academic calendar ${icon("arrowRight", 13)}</a>
    </div>
    <div class="empty"><span class="empty-ico">${icon("user", 22)}</span><strong>${allPublishedPast ? "Jul–Dec 2026 planning dates are already past" : "Exam and calendar status is personalised"}</strong><p>${allPublishedPast ? "Set up your profile to check whether your listed exams are over, where to find results and what comes next. The bundled calendar covers Jul–Dec 2026 plus the B.Tech Semester 2 Even Semester 2026–27 department calendar (classes from Thu, 07 Jan 2027) — see Notices → Academic calendar." : "Set up your profile to check your listed exams, results and next steps from your branch and semester. The bundled calendar covers Jul–Dec 2026 plus the B.Tech Semester 2 Even Semester 2026–27 department calendar (classes from Thu, 07 Jan 2027) — see Notices → Academic calendar."}</p><a class="btn btn-soft btn-sm" href="#/welcome">Set up profile</a></div>
    <div class="source-note" style="margin-top:10px">${icon("info", 12)} Official GNDEC Academic Calendar Jul–Dec 2026${src.reference ? ` · Ref ${esc(src.reference)}` : ""}${src.checked ? ` · checked ${esc(formatDate(src.checked))}` : ""}. ${esc(cal.note || "Published semester-level planning dates; not individual exam sittings.")} <a href="#/notices?tab=calendar">View official calendar</a></div>
  </section>`;
}

function quickTiles(profile, now, breakState) {
  const examState = profile ? examStatusForProfile(profile, now) : null;
  const b = breakState?.active ? breakState : null;
  const examSub = examState?.status === "over" ? "Complete · results & next steps"
    : examState?.upcoming?.length ? `${examState.upcoming.length} upcoming sitting${examState.upcoming.length === 1 ? "" : "s"}`
      : b ? "Dec 2026 date sheets · reference"
        : "End-sem exams Dec 2026";
  const openShort = b?.startDayMonth || "";
  const timetableSub = b
    ? (b.mode === "between" && openShort ? `Preview only · classes resume ${openShort}` : "Preview only · not in session")
    : "Your week, block by block";
  const roomsSub = b ? "Room timetables · reference only" : "See what's open right now";
  const noticesSub = b && b.mode === "between" && openShort
    ? `${data.notices?.notices?.length || 0} notices · holidays · opens ${openShort}`
    : `${data.notices?.notices?.length || 0} notices · holidays · calendar`;
  const askSub = b ? (profile ? "College opens, results & next steps" : "College opens & calendar dates") : "Deterministic campus answers";
  const tiles = [
    { href: "timetable", icon: "calendar", title: "Timetable", sub: timetableSub, cls: "" },
    { href: "rooms", icon: "building", title: "Free rooms", sub: roomsSub, cls: "teal" },
    { href: "exams", icon: "clipboard", title: "Exams", sub: examSub, cls: "amber" },
    { href: "tools", icon: "check", title: "Study tools", sub: "Attendance, free sections & calendar", cls: "teal" },
    { href: "syllabus", icon: "book", title: "Syllabus", sub: "First-year scheme & 312 courses", cls: "" },
    { href: "papers", icon: "file", title: "Papers", sub: `${data.officialPapers?.papers?.length || 0} question banks · 11,001 archive`, cls: "rose" },
    { href: "notices", icon: "bell", title: "Notices", sub: noticesSub, cls: "amber" },
    { href: "faculty", icon: "users", title: "Faculty", sub: `${data.faculty?.records?.length || 0} teachers & offices`, cls: "teal" },
    { href: "students", icon: "idcard", title: "Students", sub: `${data.roster?.students?.length || 0} first-year records`, cls: "" },
    { href: "locations", icon: "pin", title: "Locations", sub: "Where things are on campus", cls: "rose" },
    { href: "downloads", icon: "download", title: "Downloads", sub: "Forms, portals & departments", cls: "" },
    { href: "ask", icon: "sparkles", title: "Ask Pulse", sub: askSub, cls: "teal" }
  ];
  let ordered = tiles;
  if (b) {
    const priority = ["exams", "notices", "tools", "rooms", "timetable", "syllabus", "papers"];
    ordered = [...priority.map((id) => tiles.find((t) => t.href === id)).filter(Boolean), ...tiles.filter((t) => !priority.includes(t.href))];
  }
  return `<div class="quick-grid">${ordered.map((t) => `
    <a class="quick-tile" href="#/${t.href}">
      <span class="q-ico ${t.cls}">${icon(t.icon, 18)}</span>
      <div><div class="q-title">${esc(t.title)}</div><div class="q-sub">${esc(t.sub)}</div></div>
    </a>`).join("")}</div>`;
}

function noticesCard() {
  const notices = (data.notices?.notices || []).slice(0, 4);
  return `<section class="card">
    <div class="card-title"><h2>${icon("bell", 18)} Notices</h2><a class="more" href="#/notices">All ${data.notices?.notices?.length || 0} ${icon("arrowRight", 13)}</a></div>
    ${notices.length ? notices.map((n) => `
      <a class="notice-mini" href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">
        ${dateBlock(n.date)}
        <div class="grow">
          <div class="nm-title">${esc(n.title)}</div>
          <div class="nm-meta"><span>${esc(n.source)}</span>${n.date ? `<span>· ${esc(formatDate(n.date, { day: "numeric", month: "short" }))}</span>` : ""}</div>
        </div>
      </a>`).join("") : `<div class="empty"><strong>No notices cached</strong><p>Open the notices page to see the latest official links.</p></div>`}
  </section>`;
}

function examsCard(profile, now) {
  const isProfile = Boolean(profile);
  const ex = isProfile ? examsForProfile(profile) : { provisional: [], tentative: [] };
  const todayIso = dateISO(now);
  const examState = isProfile ? examStatusForProfile(profile, now) : null;
  if (isProfile && examState?.status === "over") return "";
  const upcoming = ex.provisional.filter((e) => e.date >= todayIso).slice(0, 3);
  let body;
  if (isProfile && upcoming.length) {
    body = `<div class="stack" style="gap:8px">
        ${upcoming.map((e) => examRow(e, { upcoming: true })).join("")}
      </div>
      <div class="source-note" style="margin-top:10px">${icon("info", 12)} Upcoming from the provisional ESE Dec 2026 date sheet for ${esc(ex.programme?.label || profile.branch)} · Semester ${esc(profile.semester || "—")}. Always verify with the official notice.</div>`;
  } else if (!isProfile) {
    body = `<div class="empty"><span class="empty-ico">${icon("clipboard", 22)}</span><strong>Exam dates, personalised</strong><p>Set up your branch and semester to see your upcoming end-semester exams and next steps here.</p><a class="btn btn-soft btn-sm" href="#/welcome">Set up profile</a></div>`;
  } else {
    body = `<div class="empty"><span class="empty-ico">${icon("clipboard", 22)}</span><strong>No provisional date-sheet entries matched</strong><p>Pulse won’t substitute another programme or semester. Verify on the official date sheet or check the notices for updates.</p><a class="btn btn-soft btn-sm" href="#/exams">Open date sheets</a></div>`;
  }
  return `<section class="card">
    <div class="card-title"><h2>${icon("clipboard", 18)} Exams</h2><a class="more" href="#/exams">Date sheets ${icon("arrowRight", 13)}</a></div>
    ${body}
  </section>`;
}

export async function render(root) {
  const now = new Date();
  const info = nowInfo(now);
  const profile = store.get().profile;
  const profileExamOver = Boolean(profile && examStatusForProfile(profile, now)?.status === "over");
  const breakState = postExamBreak(profile, now) || guestBreakState(now);
  const group = activeGroup(profile);
  const schedule = group ? scheduleForGroup(group, profile).entries : [];

  root.innerHTML = `<div class="page">
    ${heroHtml(profile, group, schedule, now, info, breakState)}
    ${breakState?.active ? breakCardHtml(profile, breakState, now) : `<section class="card">
      <div class="card-title">
        <h2>${icon("clock", 18)} Today's rhythm <span class="chip outline">${esc(info.dayName)}</span></h2>
        <a class="more" href="#/timetable">Full timetable ${icon("arrowRight", 13)}</a>
      </div>
      <div id="homeTimeline">${timelineHtml(profile, group, schedule, now, info)}</div>
    </section>`}
    ${rhythmCard(profile, now)}
    ${askStrip(breakState)}
    ${quickTiles(profile, now, breakState)}
    ${profileExamOver ? noticesCard() : `<div class="split">
      <div class="stack" style="gap:18px">
        ${noticesCard()}
      </div>
      <div class="stack" style="gap:18px">
        ${examsCard(profile, now)}
      </div>
    </div>`}
    <div class="source-note">${icon("shield", 12)} Built ${esc(formatDate(data.meta?.builtAt))} from official GNDEC sources · ${data.meta?.counts?.timetableGroups || 0} timetable groups · ${data.meta?.counts?.notices || 0} notices · data stays on this device.</div>
  </div>`;

  // Timeline click handlers
  const scheduleToday = !breakState?.active && profile && info.isTeachingDay && !(data.campus?.holidays || []).some((h) => h.date === info.iso && h.category !== "Sunday")
    ? classesOn(schedule, info.dayName)
    : [];
  root.querySelectorAll("[data-class-idx]").forEach((el) => {
    const open = () => openClassModal(scheduleToday[Number(el.dataset.classIdx)], { group });
    el.addEventListener("click", open);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });

  // Ask strip form
  const askForm = root.querySelector("[data-ask-form]");
  if (askForm) {
    askForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = askForm.querySelector("input");
      const q = input.value.trim();
      location.hash = q ? `#/ask?q=${encodeURIComponent(q)}` : "#/ask";
    });
  }
}

function askStrip(breakState) {
  const placeholder = breakState?.active ? "e.g. When does college open? What should I do next?" : "e.g. When is my next class?";
  return `<section class="ask-strip">
    <span class="ask-ico">${icon("sparkles", 19)}</span>
    <div class="ask-text"><strong>Ask Pulse</strong><span>A deterministic campus assistant — answers only from verified local data, with sources.</span></div>
    <form class="row grow" style="min-width:220px;flex:1;justify-content:flex-end" data-ask-form>
      <input class="input" name="q" placeholder="${esc(placeholder)}" aria-label="Ask Pulse a question" style="max-width:360px" />
      <button class="btn btn-primary" type="submit">Ask ${icon("arrowRight", 15)}</button>
    </form>
  </section>`;
}


