const SOURCE_URL = "/notices/ese-centres-nov-2026";

export const ESE_CENTRE_ALLOCATIONS = Object.freeze([
  Object.freeze({
    number: 1,
    name: "MBA Block",
    rooms: ["G-12 to G-18", "F-115 to F-118", "S-213 to S-219", "IT Block above Admission Cell: F-118, F-119, S-220, S-221"],
    programmes: ["B.Tech CSE", "B.Tech ECE", "B.VOC", "MCA", "M.Tech Electronics Engineering", "M.Tech Structural Engineering"],
    aliases: ["CSE", "Computer Science & Engineering", "ECE", "Electronics & Communication Engineering", "Electronics and Communication Engineering", "EC", "ECB", "B.VOC", "BVOC", "MCA", "M.Tech Electronics", "M.Tech Structural"]
  }),
  Object.freeze({
    number: 2,
    name: "Block-I (Admin Block)",
    rooms: ["G-1 to G-3", "F-101 to F-107", "S-201 to S-210"],
    programmes: ["B.Tech IT", "B.Tech ME", "B.Tech RAI", "MBA", "BBA", "M.Tech Computer Science & IT", "M.Tech Power"],
    aliases: ["IT", "Information Technology", "ME", "Mechanical", "RAI", "MBA", "BBA", "M.Tech Computer Science IT", "M.Tech Power"]
  }),
  Object.freeze({
    number: 3,
    name: "Block-II (Admin Block)",
    rooms: ["Production Engineering Block: G-9, G-10, G-11, G-11A, G-11B, G-11C, F-108 to F-114", "Electrical Engineering Department: G-4, G-5", "Electronics Engineering Department: G-6, G-7, G-8"],
    programmes: ["B.Tech EE", "B.Tech CE", "B.Tech CE (working professionals)", "BCA", "B.COM", "M.Tech Environmental Engineering", "M.Tech Computer Science"],
    aliases: ["EE", "Electrical Engineering", "CE", "Civil Engineering", "BCA", "B.COM", "BCom", "M.Tech Environmental", "M.Tech Computer Science"]
  })
]);

export const ESE_CENTRE_NOTICE = Object.freeze({
  title: "End Semester Examination Nov 2026: Centre and room allocation",
  date: "2026-11-30",
  sourceNumber: "COE/111/977",
  url: SOURCE_URL,
  sourceLabel: "Transcribed from the user-supplied GNDEC Examination Branch image"
});

function normalize(value = "") {
  return String(value).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function findAllocation(value = "") {
  const normalized = normalize(value);
  if (!normalized) return null;
  const words = normalized.split(" ").filter(Boolean);
  const sectionCodes = [...normalized.matchAll(/\b(?:d[1-4])?([a-z]{2,4})\d+\b/g)]
    .map((match) => match[1])
    .filter(Boolean);
  const sectionPrefixes = sectionCodes.map((code) => {
    if (/^(?:cs|cse)/.test(code)) return "cse";
    if (/^(?:ec|ece)/.test(code)) return "ece";
    if (/^it/.test(code)) return "it";
    if (/^me/.test(code)) return "me";
    if (/^ce/.test(code)) return "ce";
    if (/^ee/.test(code)) return "ee";
    if (/^rai/.test(code)) return "rai";
    return "";
  }).filter(Boolean);
  const sectionText = [normalized, ...sectionCodes, ...sectionPrefixes].join(" ");
  const matches = ESE_CENTRE_ALLOCATIONS.flatMap((allocation) => allocation.aliases
    .filter((alias) => {
      const key = normalize(alias);
      return key && ((` ${sectionText} `).includes(` ${key} `)
        || (key.length >= 2 && words.some((word) => new RegExp(`^(?:d[1-4])?${key}\\d+$`).test(word))));
    })
    .map(() => allocation));
  return [...new Set(matches)].length === 1 ? matches[0] : null;
}

export function resolveEseCentreAllocation(profileText = "") {
  const allocation = findAllocation(profileText);
  return allocation ? { matched: true, allocation } : { matched: false, allocation: null };
}

function allocationHtml(allocation) {
  return `<strong>Centre No. ${allocation.number} · ${allocation.name}</strong><br><strong>Rooms:</strong> ${allocation.rooms.join("; ")}<br><strong>Programmes:</strong> ${allocation.programmes.join(", ")}`;
}

export function answerEseCentreQuestion(question = "", profileBranch = "") {
  const text = String(question || "").trim();
  if (!/\b(?:ese|end\s*semester|end[- ]sem|end semester examination)\b/i.test(text)
    || !/\b(?:centre|center|venue|room|where|allocation|branch|programme|program)\b/i.test(text)) return null;

  const explicit = findAllocation(text);
  const active = explicit ? null : findAllocation(profileBranch);
  const selected = explicit || active;
  const sourceLink = `<a href="${SOURCE_URL}">Open the transcribed notice</a>`;
  const uncertainty = `<p><strong>Scope:</strong> This notice assigns rooms to programmes/branches. It does not give an individual student's exact room or seat. Check the college's latest instructions before the exam.</p>`;
  if (selected) {
    return {
      html: `<p><strong>End Semester Examination · November 2026</strong></p><p>${allocationHtml(selected)}</p><p>${sourceLink} · Notice No. COE/111/977, dated 30 November 2026.</p>${uncertainty}`,
      intent: "ESE_CENTRE_ALLOCATION", confidence: 1,
      plan: ["match the explicit branch or active profile branch to the transcribed notice", "return only its published centre allocation", "state that the notice does not assign individual seats"],
      entities: { centreNumber: selected.number, branchMatched: explicit ? "explicit query" : "active profile" },
      suggestions: ["Show all ESE exam centres", "Open ESE centre notice"]
    };
  }

  return {
    html: `<p><strong>End Semester Examination · November 2026 centre allocation</strong></p>${ESE_CENTRE_ALLOCATIONS.map((allocation) => `<p>${allocationHtml(allocation)}</p>`).join("")}<p>${sourceLink} · Notice No. COE/111/977, dated 30 November 2026.</p>${uncertainty}`,
    intent: "ESE_CENTRE_ALLOCATION", confidence: 1,
    plan: ["read the published programme-level centre allocation", "show all centres when the branch cannot be identified safely", "state that the notice does not assign individual seats"],
    entities: {}, suggestions: ["Where is my ESE centre?", "Open ESE centre notice"]
  };
}
