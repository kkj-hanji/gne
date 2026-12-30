/* Tiny reactive store persisted to localStorage (local-only, never sent anywhere). */
const KEY = "gndec-pulse:v1";

const DEFAULT_STUDY = {
  attendance: { target: 75, subjects: [] },
  reminders: { leadMinutes: 10, weeks: 8 }
};

const DEFAULTS = {
  profile: null,
  settings: { theme: "auto", accent: "indigo", motion: "auto", startView: "home", compactTimetable: false, lastCacheRefresh: null },
  study: DEFAULT_STUDY,
  recent: [],
  onboarded: false
};

const THEMES = ["auto", "light", "dark"];
export const ACCENTS = ["indigo", "ocean", "emerald", "sunset", "rose", "violet"];
export const MOTIONS = ["auto", "reduce"];
export const START_VIEWS = ["home", "timetable", "rooms", "exams", "notices", "tools", "ask"];
const PROFILE_FIELDS = ["name", "branch", "section", "subsection", "group", "academicGroup", "semester", "year", "crn", "reg", "urn", "mentor", "mentorPhone", "venue", "mentorVenue", "source"];
const FIELD_MAX = { name: 120, branch: 20, section: 30, subsection: 30, group: 40, academicGroup: 40, semester: 10, year: 20, crn: 30, reg: 40, urn: 40, mentor: 120, mentorPhone: 40, venue: 120, mentorVenue: 120, source: 60 };

function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

function normalizeProfile(profile) {
  if (!profile) return null;
  const p = { ...profile };
  if (!p.academicGroup && p.group) p.academicGroup = p.group;
  if (!p.mentorVenue && p.venue) p.mentorVenue = p.venue;
  if (!p.venue && p.mentorVenue) p.venue = p.mentorVenue;
  if (!p.mentorPhone) p.mentorPhone = "";
  return p;
}

function normalizeStudy(study) {
  const raw = study && typeof study === "object" ? study : {};
  const att = raw.attendance && typeof raw.attendance === "object" ? raw.attendance : {};
  const rem = raw.reminders && typeof raw.reminders === "object" ? raw.reminders : {};
  const targetNum = Number(att.target);
  const target = Number.isFinite(targetNum) && targetNum > 0 && targetNum <= 100 ? targetNum : 75;
  const subjects = Array.isArray(att.subjects) ? att.subjects.filter((s) => s && typeof s.name === "string" && s.name.trim()).map((s, i) => {
    const attended = Math.max(0, Math.floor(Number(s.attended) || 0));
    const total = Math.max(attended, Math.floor(Number(s.total) || 0));
    return { id: String(s.id || `s${i + 1}`), name: s.name.trim().slice(0, 60), attended, total };
  }).slice(0, 30) : [];
  const lead = [0, 5, 10, 15, 30].includes(Number(rem.leadMinutes)) ? Number(rem.leadMinutes) : 10;
  const weeks = [4, 8, 12].includes(Number(rem.weeks)) ? Number(rem.weeks) : 8;
  return { attendance: { target, subjects }, reminders: { leadMinutes: lead, weeks } };
}

function normalizeSettings(settings) {
  const s = settings && typeof settings === "object" ? settings : {};
  const out = { ...clone(DEFAULTS.settings), ...s };
  if (!THEMES.includes(out.theme)) out.theme = "auto";
  if (!ACCENTS.includes(out.accent)) out.accent = "indigo";
  if (!MOTIONS.includes(out.motion)) out.motion = "auto";
  if (!START_VIEWS.includes(out.startView)) out.startView = "home";
  if (typeof out.compactTimetable !== "boolean") out.compactTimetable = false;
  if (out.lastCacheRefresh != null && typeof out.lastCacheRefresh !== "string") out.lastCacheRefresh = null;
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(DEFAULTS);
    const parsed = JSON.parse(raw);
    return {
      ...clone(DEFAULTS),
      ...parsed,
      profile: normalizeProfile(parsed.profile),
      settings: normalizeSettings(parsed.settings),
      study: normalizeStudy(parsed.study),
      recent: Array.isArray(parsed.recent) ? parsed.recent : []
    };
  } catch {
    return clone(DEFAULTS);
  }
}

let state = load();
const listeners = new Set();

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable: keep in memory */ }
}

export const store = {
  get() { return state; },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit() { for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } } },
  update(patch) {
    const previousSettings = state.settings;
    state = { ...state, ...patch };
    if (patch.settings) state.settings = normalizeSettings({ ...previousSettings, ...patch.settings });
    persist();
    this.emit();
  },
  setProfile(profile) {
    state = { ...state, profile: normalizeProfile(profile), onboarded: true };
    persist();
    this.emit();
  },
  resetAll() {
    state = clone(DEFAULTS);
    persist();
    this.emit();
  },
  clearProfile() {
    state = { ...state, profile: null };
    persist();
    this.emit();
  },
  applyBackup(backup) {
    if (!backup || backup.ok !== true) return false;
    const next = { ...state };
    if (backup.settings && typeof backup.settings === "object") next.settings = { ...state.settings, ...pickSettings(backup.settings) };
    if (backup.profile) {
      next.profile = normalizeProfile(backup.profile);
      next.onboarded = true;
    }
    state = next;
    persist();
    this.emit();
    return true;
  }
};

function pickSettings(settings) {
  const s = settings || {};
  const out = {};
  if (THEMES.includes(s.theme)) out.theme = s.theme;
  if (ACCENTS.includes(s.accent)) out.accent = s.accent;
  if (MOTIONS.includes(s.motion)) out.motion = s.motion;
  if (START_VIEWS.includes(s.startView)) out.startView = s.startView;
  if (typeof s.compactTimetable === "boolean") out.compactTimetable = s.compactTimetable;
  return out;
}

function pickProfile(profile) {
  const p = normalizeProfile(profile) || {};
  const out = {};
  for (const key of PROFILE_FIELDS) {
    const value = p[key];
    if (value == null || value === "") continue;
    const str = String(value).trim();
    if (str) out[key] = str.slice(0, FIELD_MAX[key] || 120);
  }
  return out;
}

/* Backup envelope: only whitelisted profile fields and preferences, never recents or cache metadata. */
export function exportBackup(stateArg = state) {
  const profile = stateArg?.profile ? pickProfile(stateArg.profile) : null;
  return {
    app: "GNDEC Pulse",
    kind: "pulse-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    settings: pickSettings(stateArg?.settings)
  };
}

export function parseBackup(text) {
  const fail = (error) => ({ ok: false, error });
  if (typeof text !== "string" || !text.trim()) return fail("The backup file is empty.");
  if (text.length > 100000) return fail("That file is too large to be a Pulse backup.");
  let raw;
  try { raw = JSON.parse(text); } catch { return fail("That file isn't valid JSON."); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("That file isn't a Pulse backup.");
  if (raw.kind !== "pulse-backup" || raw.app !== "GNDEC Pulse") return fail("That file isn't a GNDEC Pulse backup.");
  if (raw.version !== 1) return fail(`Unsupported backup version (${String(raw.version)}).`);

  let profile = null;
  if (raw.profile != null) {
    if (typeof raw.profile !== "object" || Array.isArray(raw.profile)) return fail("The backup's profile section is invalid.");
    const clean = {};
    for (const key of PROFILE_FIELDS) {
      const value = raw.profile[key];
      if (value == null || value === "") continue;
      if (typeof value !== "string") return fail(`Profile field “${key}” is invalid.`);
      const str = String(value).trim();
      if (str.length > (FIELD_MAX[key] || 120)) return fail(`Profile field “${key}” is too long.`);
      if (key === "semester" && !/^[1-8]$/.test(str)) return fail("Semester must be a number from 1 to 8.");
      if (key === "branch" && !/^[A-Za-z.]{2,8}$/.test(str)) return fail("Branch code in the backup is invalid.");
      if (str) clean[key] = str;
    }
    profile = Object.keys(clean).length ? normalizeProfile(clean) : null;
  }

  const rawSettings = raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings) ? raw.settings : {};
  const settings = pickSettings(rawSettings);
  if (!profile && Object.keys(settings).length === 0) return fail("The backup didn't contain a profile or preferences.");
  return { ok: true, profile, settings, exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "" };
}

export function activeGroup(profile) {
  if (!profile) return null;
  return profile.group || profile.subsection || profile.section || null;
}

export function profileTitle(profile) {
  if (!profile) return "Guest explorer";
  return profile.name || `${profile.branch || "GNDEC"} · ${profile.subsection || profile.section || ""}`;
}

export function profileInitials(profile) {
  if (!profile) return "G";
  const n = (profile.name || "").trim();
  if (n) {
    const parts = n.split(/\s+/);
    return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
  }
  return (profile.branch || "G").slice(0, 2).toUpperCase();
}

export function pushRecent(item) {
  if (!item || !item.title || !item.href) return;
  const list = [item, ...state.recent.filter((r) => r.type !== item.type || r.id !== item.id)].slice(0, 6);
  state = { ...state, recent: list };
  persist();
}
