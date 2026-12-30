import { data, dateISO, daysUntil, academicCalendar, evenSemesterCalendar, examStatusForProfile, examNextSteps, dataFreshness } from "../data.js";
import { store } from "../store.js";
import { icon, esc, emptyState, dateBlock, safeUrl, debounce, formatDate as fmtDate } from "../ui.js";
import { postExamHtml } from "./exams.js";

const state = { tab: "notices", q: "", source: "all", holidayScope: "all" };

export async function render(root, ctx) {
  state.q = ctx.query.q || "";
  state.tab = ["notices", "holidays", "calendar"].includes(ctx.query.tab) ? ctx.query.tab : "notices";
  const now = new Date();
  const todayIso = dateISO(now);

  const draw = () => {
    const notices = data.notices?.notices || [];
    const q = state.q.trim().toLowerCase();
    const filtered = notices.filter((n) => {
      if (state.source === "erp" && !n.source.includes("ERP")) return false;
      if (state.source === "web" && !n.source.includes("Website")) return false;
      if (!q) return true;
      return `${n.title} ${n.source} ${n.author} ${n.date}`.toLowerCase().includes(q);
    });
    const holidays = data.campus?.holidays || [];
    const upcoming = holidays.filter((h) => h.date >= todayIso);
    const listHolidays = state.holidayScope === "upcoming" ? upcoming : holidays;
    const cal = academicCalendar() || data.campus?.academicCalendar || null;
    const calendarPeriods = cal?.periods || [];
    const allPublishedPast = calendarPeriods.length > 0 && calendarPeriods.every((p) => p.examsStart && todayIso >= p.examsStart);
    const profile = store.get().profile;
    const examState = profile ? examStatusForProfile(profile, now) : null;
    const postExam = profile && examState?.status === "over" ? examNextSteps(profile, now) : null;
    const sourceMeta = cal?.source || {};
    const evSem = evenSemesterCalendar();
    const freshness = dataFreshness(data.meta);
    const noticeStatus = freshness.hasError
      ? "last automatic refresh reported an issue — showing the last verified snapshot"
      : data.notices?.live === true ? "official feed checked" : "bundled verified snapshot";
    const holidayRefreshNote = freshness.hasError ? " · last automatic refresh reported an issue; this is the last verified list" : "";

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Notice board</div>
          <h1>What GNDEC is announcing</h1>
          <p class="sub">Official notices from the GNDEC ERP notice board and college website, the published holiday list, the official Academic Calendar Jul–Dec 2026 and the B.Tech Semester 2 Even Semester 2026–27 department calendar — cached locally for instant, offline reading.</p>
        </div>
        <div class="head-actions">
          <div class="seg" role="tablist" aria-label="Notice board sections">
            <button type="button" class="${state.tab === "notices" ? "active" : ""}" data-ntab="notices">${icon("bell", 14)} Notices <span class="count">${notices.length}</span></button>
            <button type="button" class="${state.tab === "holidays" ? "active" : ""}" data-ntab="holidays">${icon("star", 14)} Holidays <span class="count">${holidays.length}</span></button>
            <button type="button" class="${state.tab === "calendar" ? "active" : ""}" data-ntab="calendar">${icon("calendar", 14)} Academic calendar <span class="count">${calendarPeriods.length}</span></button>
          </div>
        </div>
      </div>

      ${state.tab === "notices" ? `
        <section class="card">
          <div class="toolbar">
            <div class="search-field grow">
              <span class="search-ico">${icon("search", 16)}</span>
              <input class="input" id="noticeSearch" type="search" placeholder="Search notices — exam form, scholarship, ID card, fee…" value="${esc(state.q)}" aria-label="Search notices" />
            </div>
            <div class="seg" role="tablist" aria-label="Notice source">
              <button type="button" class="${state.source === "all" ? "active" : ""}" data-nsrc="all">All</button>
              <button type="button" class="${state.source === "erp" ? "active" : ""}" data-nsrc="erp">ERP board</button>
              <button type="button" class="${state.source === "web" ? "active" : ""}" data-nsrc="web">Website</button>
            </div>
          </div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${filtered.length} of ${notices.length} notices shown · ${notices.length ? `latest ${esc(fmtDate(notices[0].date))}` : ""} · ${esc(noticeStatus)} · fetched ${esc(fmtDate(data.notices?.fetchedAt || data.meta?.builtAt))}</div>
        </section>
        <section class="card">
          ${filtered.length ? `<div class="list">${filtered.map((n) => {
            const href = safeUrl(n.url);
            return `<div class="list-item">
              ${dateBlock(n.date)}
              <div class="grow">
                ${href ? `<a class="li-title" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : `<div class="li-title">${esc(n.title)}</div>`}
                <div class="li-meta">
                  <span class="chip ${n.source.includes("ERP") ? "brand" : "outline"}">${esc(n.source)}</span>
                  ${n.date ? `<span>${esc(fmtDate(n.date, { day: "numeric", month: "short", year: "numeric" }))}</span>` : ""}
                  ${n.author ? `<span>· ${esc(n.author)}</span>` : ""}
                </div>
              </div>
              <div class="li-side">${href ? `<a class="btn btn-soft btn-sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Open ${icon("external", 13)}</a>` : ""}</div>
            </div>`;
          }).join("")}</div>` : emptyState("No notices match", "Try a different keyword or switch the source filter.", "bell")}
        </section>
      ` : state.tab === "holidays" ? `
        <section class="card">
          <div class="toolbar">
            <span class="chip outline">${upcoming.length} upcoming · ${holidays.length} total in list</span>
            <div class="seg" role="tablist" aria-label="Holiday scope" style="margin-left:auto">
              <button type="button" class="${state.holidayScope === "upcoming" ? "active" : ""}" data-hscope="upcoming">Upcoming</button>
              <button type="button" class="${state.holidayScope === "all" ? "active" : ""}" data-hscope="all">Full list</button>
            </div>
          </div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} Published holiday list from ${data.campus?.holidaysSource ? `<a href="${esc(safeUrl(data.campus.holidaysSource))}" target="_blank" rel="noopener noreferrer">gndec.ac.in</a>` : "gndec.ac.in"} · fetched ${esc(fmtDate(data.campus?.holidaysFetchedAt || data.meta?.builtAt))}${holidayRefreshNote}. Always confirm with the official list.</div>
        </section>
        <section class="card">
          ${listHolidays.length ? `<div class="list">${listHolidays.map((h) => {
            const d = daysUntil(h.date);
            const badge = d == null ? "" : d < 0 ? `<span class="chip">Passed</span>` : d === 0 ? `<span class="chip rose">Today</span>` : d === 1 ? `<span class="chip brand">Tomorrow</span>` : `<span class="chip brand">in ${d} days</span>`;
            return `<div class="list-item">
              ${dateBlock(h.date)}
              <div class="grow">
                <div class="li-title">${esc(h.name)}</div>
                <div class="li-meta"><span>${esc(fmtDate(h.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</span><span class="chip outline">${esc(h.category || "Holiday")}</span></div>
              </div>
              <div class="li-side">${badge}</div>
            </div>`;
          }).join("")}</div>` : emptyState("No upcoming holidays", "The published holiday list has no future dates. Switch to Full list to see all entries.", "star")}
        </section>
      ` : `
        <section class="card">
          <div class="toolbar">
            <span class="chip outline">${calendarPeriods.length} published periods · Jul–Dec 2026${allPublishedPast ? " · dates past" : ""}</span>
            ${sourceMeta.url ? `<a class="btn btn-soft btn-sm" href="${esc(safeUrl(sourceMeta.url))}" target="_blank" rel="noopener noreferrer">Official calendar PDF ${icon("external", 13)}</a>` : ""}
          </div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(sourceMeta.title || "Official GNDEC Academic Calendar Jul–Dec 2026")}${sourceMeta.reference ? ` · Ref ${esc(sourceMeta.reference)}` : ""}${sourceMeta.checked ? ` · checked ${esc(fmtDate(sourceMeta.checked))}` : ""}.</div>
        </section>
        ${evSem ? `<section class="card">
          <div class="card-title"><h2>${icon("calendar", 18)} Even Semester 2026–27 <span class="chip brand">B.Tech Semester 2</span></h2></div>
          <div class="fact-row"><span class="fl">College opens · classes begin</span><span class="fv">${esc(fmtDate(evSem.start, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</span></div>
          <div class="fact-row"><span class="fl">Last day of classes</span><span class="fv">${esc(fmtDate(evSem.lastClassDay, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))} · ${esc(evSem.teachingDays)} teaching days</span></div>
          <div class="fact-row"><span class="fl">Preparatory holidays</span><span class="fv">${esc(fmtDate(evSem.prepStart, { weekday: "short", day: "numeric", month: "short" }))} – ${esc(fmtDate(evSem.prepEnd, { weekday: "short", day: "numeric", month: "short", year: "numeric" }))}</span></div>
          <div class="fact-row"><span class="fl">End Semester Examinations</span><span class="fv">${esc(fmtDate(evSem.examsStart, { day: "numeric", month: "short", year: "numeric" }))} – ${esc(fmtDate(evSem.examsEnd, { day: "numeric", month: "short", year: "numeric" }))}</span></div>
          <div class="fact-row"><span class="fl">First / Second MSE</span><span class="fv">${esc(fmtDate(evSem.mse1Start, { day: "numeric", month: "short" }))}–${esc(fmtDate(evSem.mse1End, { day: "numeric", month: "short", year: "numeric" }))} / ${esc(fmtDate(evSem.mse2Start, { day: "numeric", month: "short" }))}–${esc(fmtDate(evSem.mse2End, { day: "numeric", month: "short", year: "numeric" }))}</span></div>
          <div class="source-note" style="margin-top:10px">${icon("shield", 12)} ${esc(evSem.department)} calendar · Ref ${esc(evSem.reference)} · dated ${esc(fmtDate(evSem.dated, { day: "numeric", month: "short", year: "numeric" }))} · signed ${esc(evSem.signedBy)}. Subject to change in view of the Punjab Legislative Assembly Elections 2027; the central Jan–Jun 2027 calendar for other semesters is not in this snapshot — verify on official notices.</div>
        </section>` : ""}
        ${examState?.status === "over" ? `<section class="card">
          <div class="card-title"><h2>${icon("check", 18)} Semester wrap-up</h2><a class="more" href="#/exams">Exams ${icon("arrowRight", 13)}</a></div>
          ${postExamHtml(profile, now)}
        </section>` : examState ? `<section class="card">
          <div class="card-title"><h2>${icon("calendar", 18)} Calendar & exam status</h2><a class="more" href="#/exams">Date sheet ${icon("arrowRight", 13)}</a></div>
          <div class="source-note">${icon("info", 12)} ${allPublishedPast ? "The bundled Jul–Dec 2026 planning dates are already past and are not reused as current." : "The bundled calendar only covers Jul–Dec 2026."} Your listed provisional exams are not complete in this snapshot${examState.upcoming?.length ? `: ${esc(examState.upcoming[0].subject)} on ${esc(fmtDate(examState.upcoming[0].date))}` : ""}. Check the personalised date sheet and wait for verified result and next-term notices; Pulse will not guess dates.</div>
          <div class="post-exam-actions">
            <a class="btn btn-soft btn-sm" href="#/exams">${icon("clipboard", 13)} Open personalised date sheet</a>
            <a class="btn btn-soft btn-sm" href="#/notices">${icon("bell", 13)} Official notices</a>
          </div>
        </section>` : `<section class="card">
          <div class="card-title"><h2>${icon("calendar", 18)} Calendar snapshot complete</h2><a class="more" href="#/notices">Official notices ${icon("arrowRight", 13)}</a></div>
          <div class="empty"><span class="empty-ico">${icon("calendar", 22)}</span><strong>${allPublishedPast ? "Jul–Dec 2026 planning dates are already past" : "Jul–Dec 2026 academic calendar"}</strong><p>The bundled official calendar only covers Jul–Dec 2026${allPublishedPast ? "; those published dates are past" : ""}. The central Jan–Jun 2027 calendar for other semesters is not included in this snapshot; the B.Tech Semester 2 department calendar is shown above. Set up your profile for personalised exam status, results and next steps, and check official notices for next-session dates.</p><a class="btn btn-soft btn-sm" href="#/welcome">Set up profile</a> <a class="btn btn-soft btn-sm" href="#/notices">Official notices</a></div>
        </section>`}
        ${postExam ? "" : `<section class="card">
          <div class="card-title"><h2>${icon("shield", 18)} Results & next-term status</h2></div>
          <div class="fact-row"><span class="fl">Bundled calendar</span><span class="fv">Jul–Dec 2026${allPublishedPast ? " · published dates past" : ""}</span></div>
          <div class="fact-row"><span class="fl">Jan–Jun 2027 start date</span><span class="fv">${evSem ? `B.Tech Semester 2: ${esc(fmtDate(evSem.start, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))} (dept calendar) · other semesters not published centrally in snapshot` : "Not published in this snapshot"}</span></div>
          <div class="fact-row"><span class="fl">Results</span><span class="fv">${profile ? "Date not published in this snapshot; Pulse cannot see personal marks or guess result dates" : "Personalised after profile setup; never guessed"}</span></div>
          <div class="source-note" style="margin-top:10px">${icon("info", 12)} ${esc(cal?.note || "Published semester-level planning dates; not individual exam sittings.")} <a href="#/exams">Open exams & next steps</a></div>
        </section>`}
      `}
      <div class="source-note">${icon("shield", 12)} External notice and calendar links open the original official page in a new tab. Pulse does not reproduce notice bodies or paraphrase them as fact.</div>
    </div>`;

    root.querySelectorAll("[data-ntab]").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.ntab; draw(); }));
    root.querySelectorAll("[data-nsrc]").forEach((b) => b.addEventListener("click", () => { state.source = b.dataset.nsrc; draw(); }));
    root.querySelectorAll("[data-hscope]").forEach((b) => b.addEventListener("click", () => { state.holidayScope = b.dataset.hscope; draw(); }));
    const search = root.querySelector("#noticeSearch");
    const run = debounce(() => {
      state.q = search.value; draw();
      const el = root.querySelector("#noticeSearch");
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 180);
    search?.addEventListener("input", run);
  };
  draw();
}
