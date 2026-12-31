import { answer, suggestedQuestions } from "../brain.js";
import { store, profileTitle } from "../store.js";
import { data } from "../data.js";
import { icon, esc, toast, safeUrl, openModal } from "../ui.js";

const chat = { messages: [], busy: false, context: null, profileKey: "" };
let activeMic = null;

const STARTER_GROUPS = [
  { icon: "clock", title: "Today & timetable", items: ["Brief me for today", "When is my next class?", "What classes do I have today?"] },
  { icon: "grid", title: "Rooms & conflicts", items: ["Which rooms are free now?", "Which rooms have timetable conflicts?", "Which rooms have no classes?"] },
  { icon: "cap", title: "Exams & results", items: ["When is my next exam?", "When are B.Tech Semester 2 exams?", "How do I check my result?"] },
  { icon: "calendar", title: "Calendar & holidays", items: ["Next holiday", "When does college open?", "List all holidays in 2027"] },
  { icon: "bell", title: "Notices & academics", items: ["Latest notices", "Syllabus of BSC101", "Papers for BSC101"] },
  { icon: "pin", title: "Campus & contacts", items: ["Who is my mentor?", "Where is the admission cell?", "List all departments"] }
];

function profileKeyOf(profile) {
  if (!profile) return "guest";
  return [profile.branch, profile.section, profile.subsection, profile.group, profile.academicGroup, profile.mentorPhone, profile.semester, profile.crn, profile.reg].join("|");
}

function botMessage(result) {
  return { role: "bot", result };
}

function cleanCopy(value) {
  return String(value == null ? "" : value).replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
}

export function answerPlainText(r) {
  const lines = [];
  const text = String(r?.text || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text) lines.push(text);

  const facts = (r?.facts || []).filter((f) => f && (f.label || f.value));
  if (facts.length) {
    if (lines.length) lines.push("");
    lines.push("Facts:");
    for (const f of facts) {
      const label = cleanCopy(f.label);
      const value = cleanCopy(f.value);
      const url = cleanCopy(f.url);
      const body = label && value ? `${label}: ${value}` : (value || label);
      const withUrl = url && !body.includes(url) ? `${body} (${url})` : body;
      if (withUrl) lines.push(`- ${withUrl}`);
    }
  }

  const sources = (r?.sources || []).filter((s) => s && (s.label || s.url));
  if (sources.length) {
    if (lines.length) lines.push("");
    lines.push("Sources:");
    for (const s of sources) {
      const label = cleanCopy(s.label);
      const url = cleanCopy(s.url);
      const body = label && url ? `${label} — ${url}` : (label || url);
      if (body) lines.push(`- ${body}`);
    }
  }
  return lines.join("\n").trim();
}

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to execCommand */ }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

function openManualCopy(text, title = "Copy answer") {
  openModal({
    title,
    wide: true,
    body: `<p class="small muted" style="margin-top:0">Clipboard access is blocked in this browser. Select the text below and copy it with Ctrl+C / ⌘C, or long-press on a touch device.</p>
      <textarea class="input manual-copy-text" id="manualCopyText" data-autofocus readonly rows="12" aria-label="Answer text to copy">${esc(text)}</textarea>`,
    onMount: (modal) => {
      const ta = modal.querySelector("#manualCopyText");
      if (ta) {
        try { ta.select(); } catch { /* selection is best-effort */ }
        setTimeout(() => {
          if (!ta.isConnected) return;
          ta.focus({ preventScroll: true });
          try { ta.select(); } catch { /* selection is best-effort */ }
        }, 80);
      }
    }
  });
}

function renderFacts(r) {
  const facts = (r.facts || []).filter((f) => f && (f.label || f.value));
  if (!facts.length) return "";
  const rows = facts.map((f) => {
    const label = esc(f.label || "");
    const value = esc(f.value || "");
    const href = f.url ? safeUrl(f.url) : "";
    const valueHtml = href
      ? `<a class="af-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${value} ${icon("external", 11)}</a>`
      : value;
    return `<div class="ans-fact">${label ? `<div class="af-label">${label}</div>` : `<div class="af-label af-label-empty" aria-hidden="true"></div>`}<div class="af-value">${valueHtml}</div></div>`;
  }).join("");
  return `<div class="ans-facts" role="list" aria-label="Facts">${rows}</div>`;
}

function renderActions(r) {
  const actions = (r.actions || []).filter((a) => a && a.label && a.href);
  if (!actions.length) return "";
  const items = actions.map((a) => {
    if (a.external) {
      const href = safeUrl(a.href);
      return href ? `<a class="ans-link ans-link-ext" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(a.label)} ${icon("external", 12)}</a>` : "";
    }
    const href = /^#\//.test(a.href) ? a.href : "#/home";
    return `<a class="ans-link" href="${esc(href)}">${esc(a.label)} ${icon("arrowRight", 12)}</a>`;
  }).join("");
  if (!items) return "";
  return `<div class="ans-links"><div class="ans-kicker">Open</div><div class="ans-link-row">${items}</div></div>`;
}

function renderFollowups(r) {
  const followups = (r.followups || []).filter(Boolean).slice(0, 4);
  if (!followups.length) return "";
  return `<div class="ans-followups"><div class="ans-kicker">Ask next</div><div class="ans-chip-row">${followups.map((f) => `<button type="button" class="suggestion ask-followup" data-suggest="${esc(f)}">${esc(f)}</button>`).join("")}</div></div>`;
}

function renderSources(r) {
  const sources = (r.sources || []).filter((s) => s && (s.label || s.url));
  if (!sources.length) return "";
  const items = sources.map((s) => {
    const href = s.url ? safeUrl(s.url) : "";
    const label = esc(s.label || s.url || "");
    return href
      ? `<a class="as-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label} ${icon("external", 10)}</a>`
      : `<span class="as-link">${label}</span>`;
  }).join("");
  return `<div class="ans-sources"><span class="as-title">${icon("shield", 12)} Sources</span><div class="as-list">${items}</div></div>`;
}

function renderMessage(m, idx = -1) {
  if (m.role === "user") return `<div class="msg user"><div class="ans-text">${esc(m.text)}</div></div>`;
  const r = m.result || {};
  const facts = renderFacts(r);
  const actions = renderActions(r);
  const followups = renderFollowups(r);
  const sources = renderSources(r);
  const copyTool = idx >= 0
    ? `<div class="ans-tools"><button type="button" class="msg-copy" data-share-msg="${idx}" aria-label="Share answer, facts and sources">${icon("share", 13)}<span>Share</span></button><button type="button" class="msg-copy" data-copy-msg="${idx}" aria-label="Copy answer, facts and sources">${icon("file", 13)}<span>Copy answer</span></button></div>` : "";
  return `<article class="msg bot">
    <div class="ans-text">${esc(r.text || "")}</div>
    ${facts}
    ${actions}
    ${followups}
    ${sources}
    ${copyTool}
  </article>`;
}

function renderWelcome(profile) {
  const firstName = profile?.name ? String(profile.name).trim().split(/\s+/)[0] : "";
  const groups = STARTER_GROUPS.map((g) => `<section class="ask-group" aria-label="${esc(g.title)}">
    <div class="ag-head">${icon(g.icon, 14)}<span>${esc(g.title)}</span></div>
    <div class="ag-list">
      ${g.items.map((q) => `<button type="button" class="suggestion ask-prompt" data-suggest="${esc(q)}"><span>${esc(q)}</span>${icon("arrowRight", 12)}</button>`).join("")}
    </div>
  </section>`).join("");
  const forYou = suggestedQuestions(profile).slice(0, 4);
  const sourceCount = data.meta?.sources?.length || 0;
  return `<div class="ask-welcome">
    <div class="ask-hello">
      <span class="ask-hello-ico">${icon("sparkles", 20)}</span>
      <div class="ask-hello-text">
        <h2>Hi${firstName ? ` ${esc(firstName)}` : ""} — what would you like to check?</h2>
        <p>I answer from ${sourceCount ? `${sourceCount} ` : ""}bundled GNDEC official sources${profile ? " and the profile saved on this device" : ""}, and I show the facts and sources behind each reply. Try a starter below or type your own question — short follow-ups like “and tomorrow?” keep the context.</p>
      </div>
    </div>
    <div class="ask-for-you" aria-label="Suggested for you">
      <div class="ag-head">${icon("sparkles", 14)}<span>Suggested for you</span></div>
      <div class="ans-chip-row">${forYou.map((q) => `<button type="button" class="suggestion" data-suggest="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    </div>
    <div class="ask-groups">${groups}</div>
    <p class="ask-tip">${icon("search", 12)} Tip: press <kbd>/</kbd> or <kbd>Ctrl K</kbd> anywhere to search Pulse or jump to any page.</p>
    <p class="ask-note">${icon("shield", 12)} Deterministic rules · 0 external inference calls · works offline once loaded</p>
  </div>`;
}

export async function render(root, ctx, isActive = () => true) {
  let autoQ = ctx.query.q || "";
  if (autoQ) {
    try { history.replaceState(null, "", "#/ask"); } catch { /* ignore */ }
  }

  // Keep the short-term conversation context tied to the active device profile.
  const activeKey = profileKeyOf(store.get().profile);
  if (chat.profileKey !== activeKey) {
    chat.messages = [];
    chat.context = null;
    chat.profileKey = activeKey;
  }

  const submit = async (question) => {
    const q = String(question || "").trim();
    if (!q || chat.busy) return;
    const profile = store.get().profile;
    chat.profileKey = profileKeyOf(profile);
    chat.messages.push({ role: "user", text: q });
    chat.busy = true;
    draw();
    let result;
    try {
      result = await answer(q, { profile, now: new Date(), context: chat.context });
    } catch (err) {
      console.error(err);
      result = { ok: false, intent: "fallback", text: "The assistant couldn't read local data safely, so no answer was guessed. Please try again.", facts: [], sources: [], actions: [], followups: [], context: {} };
    }
    chat.busy = false;
    chat.context = result.context || chat.context;
    chat.messages.push(botMessage(result));
    if (isActive()) draw();
  };

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const draw = () => {
    if (activeMic) {
      try { activeMic.abort(); } catch { /* ignore */ }
      activeMic = null;
    }
    const profile = store.get().profile;
    const suggestions = suggestedQuestions(profile);
    const hasMessages = chat.messages.length > 0;
    const log = hasMessages
      ? chat.messages.map((m, i) => renderMessage(m, i)).join("") + (chat.busy ? `<div class="msg bot msg-loading" role="status"><span class="ans-loading-dot"></span><span class="ans-loading-dot"></span><span class="ans-loading-dot"></span><span class="ans-text muted">Reading verified local data${icon("clock", 13)}…</span></div>` : "")
      : renderWelcome(profile);
    const quickBar = hasMessages
      ? `<div class="chat-suggestions" id="askSuggest" aria-label="Suggested questions">${suggestions.slice(0, 4).map((s) => `<button type="button" class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join("")}</div>`
      : "";
    root.innerHTML = `<div class="page ask-page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Ask Pulse</div>
          <h1>Answers from campus data, not guesses</h1>
          <p class="sub">Ask in plain English or Hinglish about classes, rooms, exams, holidays, notices, syllabus and papers. Every reply is grounded in the offline snapshot with its sources.</p>
        </div>
        <div class="head-actions">
          ${hasMessages ? `<button class="btn btn-ghost btn-sm" type="button" id="clearChat">${icon("trash", 14)} Clear chat</button>` : ""}
          <span class="chip outline">${icon("shield", 13)} Local &amp; offline-capable</span>
        </div>
      </div>
      <div class="ask-layout">
        <section class="card chat-card">
          <div class="chat-head">
            <span class="ask-ico">${icon("sparkles", 18)}</span>
            <div class="grow">
              <div class="strong chat-title">Compass Brain</div>
              <div class="tiny faint">Grounded in ${data.meta?.sources?.length || 0} official sources · built ${esc(new Date(data.meta?.builtAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short" }))}</div>
            </div>
            <span class="chip teal">${esc(profile ? profileTitle(profile) : "Guest profile")}</span>
          </div>
          ${quickBar}
          <div class="chat-log" id="chatLog" role="log" aria-live="polite" aria-busy="${chat.busy ? "true" : "false"}">
            ${log}
          </div>
          <form class="chat-input-row" id="askForm" autocomplete="off">
            ${SpeechRecognitionCtor ? `<button class="icon-btn ask-mic" id="askMic" type="button" aria-label="Ask by voice" aria-pressed="false" title="Voice input" ${chat.busy ? "disabled" : ""}>${icon("mic", 15)}</button>` : ""}
            <input class="input" id="askInput" name="q" type="text" enterkeyhint="send" autocapitalize="sentences" placeholder="Ask about classes, rooms, exams, holidays, syllabus, papers…" aria-label="Ask Pulse a question" ${chat.busy ? "disabled" : ""} />
            <button class="btn btn-primary ask-send" type="submit" ${chat.busy ? "disabled" : ""} aria-label="Send question">${icon("arrowRight", 16)}</button>
          </form>
        </section>
      </div>
    </div>`;

    const form = root.querySelector("#askForm");
    const input = root.querySelector("#askInput");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = input?.value.trim();
      if (!v) return;
      input.value = "";
      submit(v);
    });
    root.querySelectorAll("[data-suggest]").forEach((b) => b.addEventListener("click", () => submit(b.dataset.suggest)));
    root.querySelectorAll("[data-copy-msg]").forEach((b) => b.addEventListener("click", async () => {
      const m = chat.messages[Number(b.dataset.copyMsg)];
      if (!m || m.role !== "bot") return;
      const plain = answerPlainText(m.result);
      const ok = await copyToClipboard(plain);
      if (ok) {
        b.innerHTML = `${icon("check", 13)}<span>Copied</span>`;
        b.classList.add("is-copied");
        toast("Answer copied to clipboard", "success");
        setTimeout(() => {
          if (!b.isConnected) return;
          b.innerHTML = `${icon("file", 13)}<span>Copy answer</span>`;
          b.classList.remove("is-copied");
        }, 1800);
      } else {
        toast("Clipboard is blocked — opening the selectable answer text", "error");
        openManualCopy(plain);
      }
    }));
    const micBtn = root.querySelector("#askMic");
    if (micBtn && SpeechRecognitionCtor) {
      micBtn.addEventListener("click", () => {
        if (activeMic) {
          try { activeMic.stop(); } catch { /* ignore */ }
          return;
        }
        let rec;
        try { rec = new SpeechRecognitionCtor(); } catch {
          toast("Voice input isn't available right now", "error");
          return;
        }
        rec.lang = "en-IN";
        rec.interimResults = false;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        activeMic = rec;
        micBtn.classList.add("is-listening");
        micBtn.setAttribute("aria-pressed", "true");
        toast("Listening… tap the mic again to stop");
        rec.onresult = (ev) => {
          const transcript = String(ev.results?.[0]?.[0]?.transcript || "").trim();
          if (transcript && input) {
            input.value = transcript;
            input.focus({ preventScroll: true });
            toast("Voice captured — edit or send");
          }
        };
        rec.onerror = (ev) => {
          const code = ev?.error || "";
          if (code === "not-allowed" || code === "service-not-allowed") toast("Microphone permission was blocked", "error");
          else if (code === "no-speech") toast("No speech detected — try again");
          else if (code !== "aborted") toast("Voice input isn't available right now", "error");
        };
        rec.onend = () => {
          if (activeMic === rec) activeMic = null;
          if (micBtn.isConnected) {
            micBtn.classList.remove("is-listening");
            micBtn.setAttribute("aria-pressed", "false");
          }
        };
        try { rec.start(); } catch {
          activeMic = null;
          micBtn.classList.remove("is-listening");
          micBtn.setAttribute("aria-pressed", "false");
          toast("Voice input isn't available right now", "error");
        }
      });
    }
    root.querySelectorAll("[data-share-msg]").forEach((b) => b.addEventListener("click", async () => {
      const m = chat.messages[Number(b.dataset.shareMsg)];
      if (!m || m.role !== "bot") return;
      const text = answerPlainText(m.result);
      if (navigator.share) {
        try { await navigator.share({ title: "GNDEC Pulse answer", text }); return; } catch (err) { if (err?.name === "AbortError") return; }
      }
      const ok = await copyToClipboard(text);
      if (ok) toast("Answer copied — paste it to share", "success");
      else {
        toast("Sharing isn't available — opening the selectable answer text", "error");
        openManualCopy(text, "Share answer");
      }
    }));
    root.querySelector("#clearChat")?.addEventListener("click", () => { chat.messages = []; chat.context = null; draw(); });
    // The chat no longer has its own scrollbar (single page scroll), so after
    // every render pin the page to the composer/latest reply. This keeps the
    // ask bar visible on mobile and matches chat expectations: newest content
    // + input on screen, older history one normal scroll up.
    const composer = root.querySelector("#askForm");
    if (hasMessages && composer) {
      const pinToComposer = () => { if (composer.isConnected) composer.scrollIntoView({ block: "nearest" }); };
      if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(pinToComposer);
      else pinToComposer();
    }
    if (!chat.busy && input && hasMessages) input.focus({ preventScroll: true });
  };

  draw();
  if (autoQ) await submit(autoQ);
}
