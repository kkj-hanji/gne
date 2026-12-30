/* ==========================================================================
   Deterministic academic calculators for Compass Brain.
   Pure arithmetic over numbers the user supplies. No official marks,
   attendance records or grade conversions are invented or fetched.
   ========================================================================== */

export function formatNumber(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return String(Number(n.toFixed(digits)));
}

export function validNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Bounded recursive-descent expression parser: + - * / ^ and parentheses.
 * Never uses eval/Function. Rejects long input, huge exponents and non-finite
 * results.
 */
export function evaluateExpression(input = "") {
  const source = String(input || "").trim();
  if (!source) return { ok: false, error: "empty expression" };
  if (source.length > 120) return { ok: false, error: "expression is too long" };
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const rest = source.slice(index);
    const space = rest.match(/^\s+/);
    if (space) { index += space[0].length; continue; }
    const num = rest.match(/^(?:\d+(?:\.\d+)?|\.\d+)/);
    if (num) { tokens.push({ type: "num", value: Number(num[0]) }); index += num[0].length; continue; }
    const char = source[index];
    if ("+-*/^()".includes(char)) {
      tokens.push({ type: "op", value: char === "×" ? "*" : char === "÷" ? "/" : char });
      index += 1;
      continue;
    }
    return { ok: false, error: `unsupported character “${char}”` };
  }
  if (!tokens.length || tokens.length > 64) return { ok: false, error: "expression has too many tokens or none" };
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  let failed = "";
  const fail = (msg) => { if (!failed) failed = msg; return NaN; };

  function parseExpression() {
    let left = parseTerm();
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = take().value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parsePower();
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = take().value;
      const right = parsePower();
      if (op === "/" && right === 0) return fail("division by zero");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }
  function parsePower() {
    let base = parseUnary();
    if (peek() && peek().type === "op" && peek().value === "^") {
      take();
      const exponent = parsePower();
      if (!Number.isFinite(exponent) || Math.abs(exponent) > 12) return fail("exponent is bounded to ±12");
      base = Math.pow(base, exponent);
    }
    return base;
  }
  function parseUnary() {
    if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = take().value;
      const value = parseUnary();
      return op === "-" ? -value : value;
    }
    return parsePrimary();
  }
  function parsePrimary() {
    const token = take();
    if (!token) return fail("unexpected end of expression");
    if (token.type === "num") return token.value;
    if (token.type === "op" && token.value === "(") {
      const value = parseExpression();
      const close = take();
      if (!close || close.value !== ")") return fail("missing closing parenthesis");
      return value;
    }
    return fail("unexpected token");
  }

  const value = parseExpression();
  if (failed) return { ok: false, error: failed };
  if (pos !== tokens.length) return { ok: false, error: "unexpected trailing tokens" };
  if (!Number.isFinite(value)) return { ok: false, error: "result is not a finite number" };
  return { ok: true, value, normalized: Number(value.toFixed(6)) };
}

export function percentageOf(percent, base) {
  const p = validNumber(percent), b = validNumber(base);
  if (p == null || b == null) return { ok: false, error: "percent and base must be numbers" };
  const value = (p / 100) * b;
  return { ok: true, value, formatted: formatNumber(value, 4) };
}

export const CGPA_MODES = Object.freeze({
  "9.5": { label: "CGPA × 9.5", cgpaToPercent: (c) => c * 9.5, percentToCgpa: (p) => p / 9.5 },
  aicte: { label: "(CGPA − 0.5) × 10", cgpaToPercent: (c) => (c - 0.5) * 10, percentToCgpa: (p) => p / 10 + 0.5 },
  ten: { label: "CGPA × 10", cgpaToPercent: (c) => c * 10, percentToCgpa: (p) => p / 10 }
});

export function resolveCgpaMode(modeText = "") {
  const text = String(modeText || "").toLowerCase();
  if (/\b(?:aicte|minus\s*0?\.5|\(?\s*cgpa\s*[-−]\s*0?\.5\s*\)?)\b/.test(text)) return "aicte";
  if (/\b(?:times|\*|x)\s*10\b|\b10\s*(?:times|\*|x)\b|\bscale\s*10\b/.test(text)) return "ten";
  return "9.5";
}

export function cgpaToPercentage(cgpa, mode = "9.5") {
  const c = validNumber(cgpa);
  if (c == null || c < 0 || c > 10) return { ok: false, error: "CGPA must be a number from 0 to 10" };
  const key = CGPA_MODES[mode] ? mode : "9.5";
  const rule = CGPA_MODES[key];
  const value = rule.cgpaToPercent(c);
  return {
    ok: true,
    mode: key,
    formula: rule.label,
    value,
    formatted: formatNumber(value, 2),
    note: "No official GNDEC/PTU conversion rule is bundled; this is arithmetic using the conversion rule selected. Check your official marksheet for the applicable rule."
  };
}

export function percentageToCgpa(percent, mode = "9.5") {
  const p = validNumber(percent);
  if (p == null || p < 0 || p > 100) return { ok: false, error: "Percentage must be a number from 0 to 100" };
  const key = CGPA_MODES[mode] ? mode : "9.5";
  const rule = CGPA_MODES[key];
  const value = rule.percentToCgpa(p);
  return {
    ok: true,
    mode: key,
    formula: rule.label,
    value,
    formatted: formatNumber(value, 2),
    note: "No official GNDEC/PTU conversion rule is bundled; this is arithmetic using the conversion rule selected. Check your official marksheet for the applicable rule."
  };
}

export function sgpaFromCredits(items = []) {
  if (!Array.isArray(items) || !items.length) return { ok: false, error: "provide at least one course with credits and grade points" };
  if (items.length > 30) return { ok: false, error: "limit SGPA input to 30 courses" };
  let totalCredits = 0, totalPoints = 0;
  for (const item of items) {
    const credits = validNumber(item?.credits);
    const grade = validNumber(item?.gradePoints ?? item?.grade);
    if (credits == null || credits <= 0 || credits > 30) return { ok: false, error: "each course needs positive credits (up to 30)" };
    if (grade == null || grade < 0 || grade > 10) return { ok: false, error: "grade points must be from 0 to 10 on the 10-point scale" };
    totalCredits += credits;
    totalPoints += credits * grade;
  }
  if (!totalCredits) return { ok: false, error: "total credits must be positive" };
  const sgpa = totalPoints / totalCredits;
  return {
    ok: true,
    sgpa,
    formatted: formatNumber(sgpa, 2),
    totalCredits: Number(totalCredits.toFixed(3)),
    totalPoints: Number(totalPoints.toFixed(3)),
    note: "Computed as Σ(credits × grade points) ÷ Σ(credits) on a 10-point scale from the numbers you provided; it is not an official result."
  };
}

export function attendanceStats(attended, total, target = 75) {
  const a = validNumber(attended), t = validNumber(total), p = validNumber(target);
  if (a == null || t == null || p == null) return { ok: false, error: "attendance, total and target must be numbers" };
  if (!Number.isInteger(a) || !Number.isInteger(t)) return { ok: false, error: "attended and total classes must be whole numbers" };
  if (t <= 0) return { ok: false, error: "total classes must be greater than zero" };
  if (a < 0 || a > t) return { ok: false, error: "attended classes must be between 0 and total" };
  if (p <= 0 || p > 100) return { ok: false, error: "attendance target must be above 0 and at most 100" };
  const ratio = p / 100;
  const current = (a / t) * 100;
  const meets = current + 1e-9 >= p;
  let skipAllowed = 0;
  if (ratio < 1) skipAllowed = Math.max(0, Math.floor((a - ratio * t) / ratio + 1e-9));
  let attendNeeded = 0;
  if (!meets) {
    if (ratio >= 1) attendNeeded = null;
    else attendNeeded = Math.max(0, Math.ceil((ratio * t - a) / (1 - ratio) - 1e-9));
  }
  return {
    ok: true,
    attended: a,
    total: t,
    target: p,
    currentPercent: current,
    currentFormatted: formatNumber(current, 2),
    meets,
    skipAllowed,
    attendNeeded,
    possible: attendNeeded !== null,
    note: "Computed from the numbers you entered with a " + formatNumber(p, 2) + "% target; the college's official attendance record and rounding rules may differ."
  };
}
