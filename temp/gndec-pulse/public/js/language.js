/* ==========================================================================
   Deterministic language normalisation for Compass Brain.
   Fixed transliteration tables, fixed Hinglish/Punjabi/SMS mappings and
   bounded Levenshtein/Dice helpers. No model, no embeddings, no network calls.
   Only clearly non-English/Hinglish words are rewritten, so standard English
   queries keep their original meaning.
   ========================================================================== */

const DEVANAGARI_MAP = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "अं": "an", "अः": "ah",
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
  "ॐ": "om", "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ँ": "n", "ः": "h", "्": "",
  "़": "", "ऽ": ""
};

const GURMUKHI_MAP = {
  "ੳ": "o", "ਅ": "a", "ੲ": "e", "ਸ": "s", "ਹ": "h", "ਕ": "k", "ਖ": "kh", "ਗ": "g", "ਘ": "gh", "ਙ": "ng",
  "ਚ": "ch", "ਛ": "chh", "ਜ": "j", "ਝ": "jh", "ਞ": "n", "ਟ": "t", "ਠ": "th", "ਡ": "d", "ਢ": "dh", "ਣ": "n",
  "ਤ": "t", "ਥ": "th", "ਦ": "d", "ਧ": "dh", "ਨ": "n", "ਪ": "p", "ਫ": "ph", "ਬ": "b", "ਭ": "bh", "ਮ": "m",
  "ਯ": "y", "ਰ": "r", "ਲ": "l", "ਵ": "v", "ੜ": "r", "ਸ਼": "sh", "ਖ਼": "kh", "ਗ਼": "g", "ਜ਼": "z", "ਫ਼": "ph",
  "ਆ": "aa", "ਇ": "i", "ਈ": "ee", "ਉ": "u", "ਊ": "oo", "ਏ": "e", "ਐ": "ai", "ਓ": "o", "ਔ": "au",
  "ੰ": "n", "ਂ": "n", "੍": "", "ੱ": "", "ੴ": "ik onkar",
  "ਾ": "aa", "ਿ": "i", "ੀ": "ee", "ੁ": "u", "ੂ": "oo", "ੇ": "e", "ੈ": "ai", "ੋ": "o", "ੌ": "au",
  "੦": "0", "੧": "1", "੨": "2", "੩": "3", "੪": "4", "੫": "5", "੬": "6", "੭": "7", "੮": "8", "੯": "9"
};

const SCRIPT_CONSONANTS = new Set(
  "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळਕਖਗਘਙਚਛਜਝਞਟਠਡਢਣਤਥਦਧਨਪਫਬਭਮਯਰਲਵੜਸ਼ਖ਼ਗ਼ਜ਼ਫ਼".split("")
);
const SCRIPT_VOWEL_SIGNS = new Set(
  "ािीुूृेैोौ्ंਁੰ੍ੱਾਿੀੁੂੇੈੋੌ".split("").filter((char) => !["ं", "ँ", "ः", "ੰ", "ਂ"].includes(char))
);
const SCRIPT_ALL = new Map(Object.entries({ ...DEVANAGARI_MAP, ...GURMUKHI_MAP }));

export function hasIndicScript(text = "") {
  return /[\u0900-\u097f\u0a00-\u0a7f]/.test(String(text || ""));
}

/** Fixed-table transliteration with inherent vowels. Approximate by design, never a model. */
export function transliterate(text = "") {
  const value = String(text || "");
  if (!hasIndicScript(value)) return value;
  let out = "";
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (!SCRIPT_ALL.has(char)) { out += char; continue; }
    out += SCRIPT_ALL.get(char);
    if (SCRIPT_CONSONANTS.has(char)) {
      const next = value[index + 1];
      const final = index + 1 >= value.length || /[\s.,!?;:()]/.test(next || " ");
      const hasVowel = next && SCRIPT_VOWEL_SIGNS.has(next);
      if (!hasVowel && !final) out += "a";
    }
  }
  return out;
}

/* Multi-word phrases are applied before single-word substitutions. */
const PHRASES = [
  [/\b(?:good\s+morning|gd\s+mrng|gudmrng)\b/gi, " hello "],
  [/\b(?:good\s+evening|good\s+afternoon)\b/gi, " hello "],
  [/\b(?:good\s+night|gd\s+nite|gudnite)\b/gi, " bye "],
  [/\b(?:sat\s*sri\s*akal|sat\s+shri\s+akal|waheguru(?:ji)?|wjkk\s*wjkf|namaste(?:\s+ji)?|namaskar|jai\s*hind|vande\s*mataram)\b/gi, " hello "],
  [/\b(?:assalamu\s*alaikum|salaam\s*alaikum)\b/gi, " hello "],
  [/\b(?:shukriya|dhanyavad|dhanyawad|thank\s*you)\b/gi, " thanks "],
  [/\b(?:phir\s*milte|phir\s*milde|good\s*bye)\b/gi, " bye "],
  [/\bparso\b/gi, " day after tomorrow "],
  [/\b(?:full|whole|entire)\s+hafta\b/gi, " whole week "],
  [/\b(?:every|each|all)\s+din(?:o)?\b/gi, " every day "],
  [/\b(?:free|khali|khaali|khalee|vacant|vacent|vele|fursat)\s+(?:period|periods|slot|slots|bell|bells|time|ka\s+time|ke\s+period)\b/gi, " free period "],
  [/\b(?:next|agla|agli|agle)\s+(?:class|lecture|period|periods)\b/gi, " next class "],
  [/\b(?:current|ongoing|running|abhi|abi|chalu)\s+(?:class|lecture|period)\b/gi, " current class "],
  [/\b(?:my|mera|meri)\s+(?:section|group)\b/gi, " my section "],
  [/\b(?:which|kaun\s*si|konsi|kaunsi)\s+section\b/gi, " which section "],
  [/\b(?:time\s*table|time\s*tabel|timetabel|timetble|timetbale|timetabl|timetbel|ttbl|taaimeetebal|taimtebal|taimtabel|taimtebyl|timetebal|taaimatebal|taaeematebal|taaimtebal|taimtaabal|taaim\s+tebal|taim\s+tebal)\b/gi, " timetable "],
  [/\b(?:date\s*sheet|dateshet|datasheet|datasheat|datashit|dateshit|datesheet|detsheet|detshit)\b/gi, " datesheet "],
  [/\b(?:mid\s*term|mid\s*sem(?:ester)?|mst)\b/gi, " midterm "],
  [/\bmse\s*[-–]?\s*(?:ii|2)\b/gi, " mse 2 "],
  [/\b(?:question\s*bank|que\s*bank|q\s*bank|pyqs?)\b/gi, " question bank "],
  [/\b(?:kahan|kithe|kithay|kidhar|kidder|kider|kaha|kithon|kahaan|kahaa|kithon|kithe|kithay)\s+(?:hai|hain|han|aa|is|are|a)\b/gi, " where is "],
  [/\b(?:kaun|kauno|koun|kon|kisne)\s+(?:hai|hain|is|are|a)\b/gi, " who is "],
  [/\b(?:kab|kadon|kiddan|kado|kade)\s+(?:hai|hain|is|a)\b/gi, " when is "],
  [/\b(?:kya|kia|kyaa)\s+(?:hai|hain|is|a)\b/gi, " what is "],
  [/\b(?:kitni|kitna|kitne|how\s+many|how\s+much)\s+(?:class|classes|lecture|lectures|period|periods)\b/gi, " how many classes "],
  [/\b(?:pura|saara|poora|sara)\s+din\b/gi, " whole day "],
  [/\b(?:bunk|skip)\s+(?:kar|karna|karni)\b/gi, " skip "],
  [/\b(?:attendance\s+short|short\s+attendance|att\s+short|attshort|attendance\s+kam)\b/gi, " attendance shortage "],
  [/\b(?:how\s+to\s+reach|how\s+do\s+i\s+reach|kaise\s+pahunche|kiven\s+pahuncha)\b/gi, " how to reach "],
  [/\b(?:percentage\s+from\s+cgpa|cgpa\s+to\s+percentage|cgpa\s+into\s+percentage)\b/gi, " cgpa to percentage "],
  [/\b(?:percentage\s+to\s+cgpa)\b/gi, " percentage to cgpa "],
  [/\b(?:semester\s+one|sem\s+one|1st\s+semester)\b/gi, " semester 1 "],
  [/\b(?:semester\s+two|sem\s+two|2nd\s+semester)\b/gi, " semester 2 "],
  [/\b(?:semester\s+three|sem\s+three|3rd\s+semester)\b/gi, " semester 3 "],
  [/\b(?:semester\s+four|sem\s+four|4th\s+semester)\b/gi, " semester 4 "],
  [/\b(?:semester\s+five|sem\s+five|5th\s+semester)\b/gi, " semester 5 "],
  [/\b(?:semester\s+six|sem\s+six|6th\s+semester)\b/gi, " semester 6 "]
];

/* Only clearly Hinglish/Punjabi/SMS/typo words. Never remap ordinary English words. */
const WORDS = {
  tmrw: "tomorrow", tmr: "tomorrow", tmro: "tomorrow", tomorow: "tomorrow", tommorow: "tomorrow", tommorrow: "tomorrow", tomrow: "tomorrow",
  aaj: "today", aj: "today", ajj: "today",
  kal: "tomorrow", kall: "tomorrow",
  yday: "yesterday", ystrday: "yesterday",
  abhi: "now", abi: "now",
  nxt: "next", nx: "next",
  curr: "current", crnt: "current",
  wt: "what", wht: "what", wat: "what", wen: "when", whn: "when", wr: "where", wher: "where", hu: "who", wich: "which",
  plz: "please", pls: "please", plzz: "please", plss: "please",
  thx: "thanks", thnx: "thanks", thanx: "thanks", ty: "thanks", tysm: "thanks",
  cls: "class", clss: "class", clas: "class", claz: "class", klass: "class", klaas: "class", classs: "class",
  lec: "lecture", lecs: "lecture", lect: "lecture",
  prd: "period", prds: "period", periods: "periods",
  schedul: "schedule", schedual: "schedule", scheduel: "schedule", shedule: "schedule", shedual: "schedule",
  sub: "subject", sbj: "subject", subj: "subject", sbjct: "subject", subjet: "subject",
  teachr: "teacher", techer: "teacher", teacer: "teacher", techr: "teacher", tchr: "teacher", teachaar: "teacher", teechar: "teacher", tichar: "teacher", proffesor: "teacher", proffessor: "teacher",
  fac: "faculty", faclty: "faculty",
  rm: "room", rms: "room", rom: "room", romm: "room", kamra: "room", kamre: "room", kamraa: "room",
  sec: "section", sect: "section", sction: "section", secton: "section",
  grp: "group", grup: "group",
  exm: "exam", exma: "exam", eaxm: "exam", exam1: "exam", exms: "exams",
  pariksha: "exam", imtihan: "exam",
  phy: "physics", phyz: "physics", phys: "physics", physcs: "physics", phyics: "physics", phisics: "physics", fyziqs: "physics", fyzics: "physics", fiziks: "physics", phijiks: "physics",
  chem: "chemistry", chemstry: "chemistry", chemisty: "chemistry", kemistry: "chemistry", kemistr: "chemistry", chimistry: "chemistry", chmistry: "chemistry",
  math: "maths", mth: "maths",
  eco: "economics", econ: "economics",
  eng: "english", englsh: "english", inglish: "english",
  workshop: "workshop", workshp: "workshop", wshop: "workshop",
  programing: "programming", progrmming: "programming",
  electical: "electrical", electronics: "electronics", electroncs: "electronics", electronic: "electronics",
  stats: "statistics", statstics: "statistics",
  prob: "probability", probablity: "probability",
  bussiness: "business", buisness: "business",
  attndnce: "attendance", atndnce: "attendance", atndance: "attendance", atendance: "attendance", attendence: "attendance", attendanc: "attendance",
  abst: "absent", absnt: "absent", absntee: "absent", bunk: "absent", bunking: "absent", bunked: "absent",
  prsnt: "present", presnt: "present",
  prxy: "proxy", shortage: "shortage", shrtage: "shortage",
  prcnt: "percentage", persent: "percentage", perct: "percentage", percnt: "percentage", persantage: "percentage", persntage: "percentage",
  calclt: "calculate", calclte: "calculate",
  cgpa: "cgpa", sgpa: "sgpa",
  kaksha: "class", kakshaa: "class", pareeksha: "exam", pareekshaa: "exam", pariksha: "exam",
  chhuttee: "holiday",
  kitana: "how many", kitanaa: "how many",
  kamara: "room", kamaraa: "room",
  teechar: "teacher", silebas: "syllabus",
  pustakaalay: "library", kaintin: "canteen",
  edamishan: "admission", edmishan: "admission", addmission: "admission", admisson: "admission", admision: "admission", sel: "cell",
  syll: "syllabus", sylb: "syllabus", sylbus: "syllabus", syllbus: "syllabus", sylabus: "syllabus", silabus: "syllabus", syllabbus: "syllabus", curriculam: "syllabus", curiculum: "syllabus",
  deptt: "dept", dpt: "dept", departmentt: "dept", departmnt: "dept", deprtment: "dept", dipartment: "dept",
  dt: "date", dte: "date", tareekh: "date", tarikh: "date",
  sem: "semester", smstr: "semester", semestr: "semester", semster: "semester", smester: "semester",
  loc: "location", locn: "location", adrs: "address", addr: "address", pata: "address",
  cabn: "office", cbin: "office", ofc: "office", offc: "office",
  hstl: "hostel", hostl: "hostel", hostal: "hostel",
  librry: "library", libry: "library", libary: "library", librery: "library", kitabghar: "library",
  cantn: "canteen", canten: "canteen", cantin: "canteen", kanteen: "canteen",
  timtbl: "timetable", tmtbl: "timetable", ttable: "timetable",
  khali: "free", khaali: "free", khalee: "free", vacant: "free", vacent: "free", vele: "free", fursat: "free",
  kahan: "where", kaha: "where", kahaan: "where", kahaa: "where", kithe: "where", kithay: "where", kidhar: "where", kider: "where", kithon: "where",
  kaun: "who", kon: "who", koun: "who", kauno: "who",
  kab: "when", kado: "when", kadon: "when", kade: "when",
  kya: "what", kia: "what", kyaa: "what",
  kaise: "how", kese: "how", kiven: "how", kive: "how", kaisa: "how", kaisaa: "how", kesa: "how",
  batao: "show", btao: "show", bata: "show", bta: "show", bolo: "show", sunao: "show", dikhao: "show", dikha: "show", dikhaao: "show", daso: "show", dasho: "show", dass: "show", dasdo: "show", btado: "show", bataao: "show", bataiye: "show", batayein: "show", batao: "show",
  chutti: "holiday", chhutti: "holiday", chuti: "holiday", chhuti: "holiday",
  hafta: "week", hafte: "week", hapta: "week", hapte: "week",
  din: "day", dino: "day",
  mera: "my", meri: "my", mere: "my", meraa: "my", meree: "my", apna: "my", apni: "my",
  hai: "is", hain: "is",
  nahi: "not", nhi: "not", nai: "not", naa: "not",
  haan: "yes", yep: "yes", yeah: "yes",
  kitna: "how many", kitne: "how many", kine: "how many",
  kaunsa: "which", konsa: "which", kaunsi: "which", konsi: "which",
  agla: "next", agli: "next", agle: "next", agley: "next", agalee: "next",
  pichla: "previous", pichle: "previous", pichhla: "previous", prev: "previous",
  pehla: "first", pehli: "first", phla: "first", phli: "first", frst: "first",
  aakhri: "last", akhri: "last", akhiri: "last", antim: "last", lst: "last",
  subah: "morning", savere: "morning", svere: "morning",
  dopahar: "afternoon", duphar: "afternoon",
  shaam: "evening", sham: "evening",
  somvar: "monday", somvaar: "monday", somwar: "monday", somawaar: "monday",
  mangalvar: "tuesday", mangalvaar: "tuesday", mangalwar: "tuesday", mangalwaar: "tuesday",
  budhvar: "wednesday", budhvaar: "wednesday", budhwar: "wednesday", budhwaar: "wednesday",
  guruvar: "thursday", guruvaar: "thursday", guruwar: "thursday", guroovar: "thursday",
  shukarvar: "friday", shukravar: "friday", shukarwar: "friday", shukravaar: "friday",
  shanivar: "saturday", shanivaar: "saturday", shanicharvar: "saturday",
  ravivar: "sunday", ravivaar: "sunday", itvar: "sunday", itvaar: "sunday",
  wensday: "wednesday", wendesday: "wednesday", wendsday: "wednesday", wednsday: "wednesday", wednseday: "wednesday",
  thusday: "thursday", thrusday: "thursday", thursdy: "thursday", thurday: "thursday",
  tusday: "tuesday", tuseday: "tuesday", tuesdy: "tuesday",
  saturdy: "saturday", saterday: "saturday", sunda: "sunday", fryday: "friday",
  mondy: "monday", fridy: "friday", satrday: "saturday",
  mon: "monday", tue: "tuesday", wed: "wednesday", thu: "thursday", fri: "friday", sat: "saturday", sun: "sunday",
  ludhina: "ludhiana", ludhyana: "ludhiana",
  gndc: "gndec", gndce: "gndec",
  labrotary: "laboratory", labratory: "laboratory",
  notic: "notices", notis: "notices",
  holidy: "holiday", holday: "holiday", holydays: "holiday",
  calender: "calendar", calandar: "calendar",
  practicals: "practical", prctcl: "practical", prac: "practical",
  milega: "available", milegi: "available", milenge: "available", milta: "available", milti: "available",
  kripya: "please", kripyaa: "please"
};

const WORD_RULES = new Map();
for (const [word, replacement] of Object.entries(WORDS)) {
  if (!WORD_RULES.has(word)) WORD_RULES.set(word, new RegExp(`^${word}$`, "i"));
}

function normaliseToken(token) {
  const parts = token.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}]+)([^\p{L}\p{N}]*)$/u);
  if (!parts) return token;
  const [, lead, core, tail] = parts;
  const key = core.toLowerCase();
  return WORD_RULES.has(key) ? `${lead}${WORDS[key]}${tail}` : token;
}

/**
 * Normalise a campus query without touching punctuation tokens the rest of the
 * engine relies on (codes, times, ranges). English words are left intact.
 */
export function normalizeCampusQuery(text = "") {
  let value = transliterate(String(text || ""));
  value = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Drop possessives on ordinary words/names ("Rattan's office" -> "Rattan office")
  // while keeping contractions ("today's", "what's", "who's", ...) as before.
  const contractionWords = new Set(["what", "that", "it", "there", "here", "he", "she", "let", "who", "where", "when", "how", "why", "today", "tomorrow", "yesterday"]);
  value = value.replace(/([a-z]+)[’']s\b/g, (match, word) => (contractionWords.has(word) ? match : word));
  value = value.replace(/[’']/g, "");
  for (const [re, replacement] of PHRASES) value = value.replace(re, replacement);
  const tokens = value.trim().split(/\s+/).filter(Boolean).map(normaliseToken);
  return tokens.join(" ").replace(/\s+/g, " ").trim();
}

/** Deterministic synonym/spelling normalisation used by subject and syllabus matching. */
export function canonicalize(question = "") {
  let text = normalizeCampusQuery(question);
  text = text
    .replace(/(^|\s)programme(?=\s|$)/g, "$1program")
    .replace(/(^|\s)centre(?=\s|$)/g, "$1center")
    .replace(/(^|\s)colour(?=\s|$)/g, "$1color")
    .replace(/(^|\s)behaviour(?=\s|$)/g, "$1behavior")
    .replace(/(^|\s)honours(?=\s|$)/g, "$1honors")
    .replace(/(^|\s)analyse(?=\s|$)/g, "$1analyze")
    .replace(/(^|\s)practise(?=\s|$)/g, "$1practice")
    .replace(/\b([a-z]{2,5})[\s-]+(\d{3,4})\b/g, "$1$2")
    .replace(/(^|\s)m1(?=\s|$)/g, "$1math 1")
    .replace(/(^|\s)m2(?=\s|$)/g, "$1math 2")
    .replace(/(^|\s)dbms(?=\s|$)/g, "$1database management system")
    .replace(/(^|\s)oop(?=\s|$)/g, "$1object oriented programming")
    .replace(/\s+/g, " ")
    .trim();
  return text;
}

/** Bounded Levenshtein distance. Returns max + 1 once exceeded. */
export function editDistance(a = "", b = "", max = 3) {
  const left = String(a);
  const right = String(b);
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > max) return max + 1;
  const previous = new Array(right.length + 1);
  const current = new Array(right.length + 1);
  for (let j = 0; j <= right.length; j += 1) previous[j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    let rowMin = current[0];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (current[j] < rowMin) rowMin = current[j];
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= right.length; j += 1) previous[j] = current[j];
  }
  return previous[right.length];
}

export function diceSimilarity(a = "", b = "") {
  const left = String(a);
  const right = String(b);
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return 0;
  const bigrams = new Map();
  for (let i = 0; i < left.length - 1; i += 1) {
    const gram = left.slice(i, i + 2);
    bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < right.length - 1; i += 1) {
    const gram = right.slice(i, i + 2);
    const count = bigrams.get(gram) || 0;
    if (count > 0) { bigrams.set(gram, count - 1); hits += 1; }
  }
  return (2 * hits) / (left.length + right.length - 2);
}

export function tokenSimilar(a = "", b = "") {
  const left = String(a).toLowerCase();
  const right = String(b).toLowerCase();
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length >= 4 && right.startsWith(left)) return 0.93;
  if (right.length >= 4 && left.startsWith(right)) return 0.9;
  if (left.length <= 2 || right.length <= 2) return 0;
  const max = left.length >= 8 && right.length >= 8 ? 2 : 1;
  if (left[0] === right[0] && editDistance(left, right, max) <= max) return 0.88;
  if (left.length >= 4 && right.length >= 4) {
    const foldLeft = left.replace(/(.)\1+/g, "$1");
    const foldRight = right.replace(/(.)\1+/g, "$1");
    if (foldLeft === foldRight) return 0.9;
  }
  const dice = diceSimilarity(left, right);
  return dice >= 0.8 ? dice * 0.9 : 0;
}

export function phoneticKey(word = "") {
  return String(word).toLowerCase()
    .replace(/ph/g, "f").replace(/ck|qu/g, "k").replace(/x/g, "ks")
    .replace(/gh/g, "g").replace(/kh/g, "k").replace(/sh/g, "s")
    .replace(/th/g, "t").replace(/wh/g, "w").replace(/ch/g, "c")
    .replace(/ae|ai|ay|ei|ey/g, "a").replace(/ie|ea|ee|oo|ou/g, "o")
    .replace(/[aeiou]+/g, "").replace(/(.)\1+/g, "$1").trim();
}

/** Fixed word-number lookup for small calculator/query numbers. */
export const WORD_NUMBERS = Object.freeze({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100
});

/** Replace standalone small number words (used only where callers opt in). */
export function replaceWordNumbers(text = "", max = 100) {
  return String(text || "").replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/gi, (word) => {
    const n = WORD_NUMBERS[word.toLowerCase()];
    return n != null && n <= max ? String(n) : word;
  });
}
