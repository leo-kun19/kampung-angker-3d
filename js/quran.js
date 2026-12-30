/**
 * quran.js — Authentic protective verses (Al-Fatihah, Al-Ikhlas, Al-Falaq,
 * An-Nas, Ayat Kursi) plus a strict Arabic/Latin recitation validator.
 *
 * Zero dependencies. Vanilla ES module. Works in browser and Node.
 */

/* -------------------------------------------------------------------------- */
/* Data                                                                       */
/* -------------------------------------------------------------------------- */

const rawVerses = [
  {
    id: 'fatihah-1',
    surah: 'Al-Fatihah',
    ayat: 1,
    arabic: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
    latin: 'Bismillahir rahmanir rahim',
    aliases: ['bismillahirrahmanirrahim', 'bismillahi rahmanir rahim'],
    nextId: 'fatihah-2',
  },
  {
    id: 'fatihah-2',
    surah: 'Al-Fatihah',
    ayat: 2,
    arabic: 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ',
    latin: 'Alhamdulillahi rabbil alamin',
    aliases: ['alhamdulillahirobbil alamin', 'alhamdulillahi robbil alamin'],
    nextId: 'fatihah-3',
  },
  {
    id: 'fatihah-3',
    surah: 'Al-Fatihah',
    ayat: 3,
    arabic: 'الرَّحْمَٰنِ الرَّحِيمِ',
    latin: 'Ar rahmanir rahim',
    aliases: ['arrahmanirrahim', 'arrohmanirrohim'],
    nextId: 'fatihah-4',
  },
  {
    id: 'fatihah-4',
    surah: 'Al-Fatihah',
    ayat: 4,
    arabic: 'مَالِكِ يَوْمِ الدِّينِ',
    latin: 'Maliki yaumid din',
    aliases: ['maliki yaumiddin', 'maaliki yaumiddin'],
    nextId: null,
  },
  {
    id: 'ikhlas-1',
    surah: 'Al-Ikhlas',
    ayat: 1,
    arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ',
    latin: 'Qul huwallahu ahad',
    aliases: ['qul huwallohu ahad', 'kul huwallahu ahad'],
    nextId: 'ikhlas-2',
  },
  {
    id: 'ikhlas-2',
    surah: 'Al-Ikhlas',
    ayat: 2,
    arabic: 'اللَّهُ الصَّمَدُ',
    latin: 'Allahush shamad',
    aliases: ['allahus samad', 'allahus shomad', 'allohus somad'],
    nextId: 'ikhlas-3',
  },
  {
    id: 'ikhlas-3',
    surah: 'Al-Ikhlas',
    ayat: 3,
    arabic: 'لَمْ يَلِدْ وَلَمْ يُولَدْ',
    latin: 'Lam yalid wa lam yulad',
    aliases: ['lam yalid walam yulad', 'lam yalid wa lam yuulad'],
    nextId: 'ikhlas-4',
  },
  {
    id: 'ikhlas-4',
    surah: 'Al-Ikhlas',
    ayat: 4,
    arabic: 'وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ',
    latin: 'Wa lam yakul lahu kufuwan ahad',
    aliases: ['walam yakun lahu kufuwan ahad', 'wa lam yakun lahu kufuwan ahad'],
    nextId: null,
  },
  {
    id: 'falaq-1',
    surah: 'Al-Falaq',
    ayat: 1,
    arabic: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ',
    latin: "Qul a'udzu birabbil falaq",
    aliases: ['qul audzu birabbil falaq', 'qul auzu birobbil falaq', 'kul audzu birabbil falak'],
    nextId: 'falaq-2',
  },
  {
    id: 'falaq-2',
    surah: 'Al-Falaq',
    ayat: 2,
    arabic: 'مِنْ شَرِّ مَا خَلَقَ',
    latin: 'Min syarri ma khalaq',
    aliases: ['min syarri maa kholaq', 'min sharri ma khalaq', 'min syarri ma kholak'],
    nextId: 'falaq-3',
  },
  {
    id: 'falaq-3',
    surah: 'Al-Falaq',
    ayat: 3,
    arabic: 'وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ',
    latin: 'Wa min syarri ghasiqin idza waqab',
    aliases: ['wamin syarri ghasikin iza waqab', 'wa min sharri ghasiqin idza waqob'],
    nextId: 'falaq-4',
  },
  {
    id: 'falaq-4',
    surah: 'Al-Falaq',
    ayat: 4,
    arabic: 'وَمِنْ شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ',
    latin: "Wa min syarrin naffatsati fil 'uqad",
    aliases: ['wamin syarrin naffasati fil uqad', 'wa min sharrin naffatsati fil ukad'],
    nextId: 'falaq-5',
  },
  {
    id: 'falaq-5',
    surah: 'Al-Falaq',
    ayat: 5,
    arabic: 'وَمِنْ شَرِّ حَاسِدٍ إِذَا حَسَدَ',
    latin: 'Wa min syarri hasidin idza hasad',
    aliases: ['wamin syarri hasidin iza hasad', 'wa min sharri hasidin idza hasad'],
    nextId: null,
  },
  {
    id: 'nas-1',
    surah: 'An-Nas',
    ayat: 1,
    arabic: 'قُلْ أَعُوذُ بِرَبِّ النَّاسِ',
    latin: "Qul a'udzu birabbin nas",
    aliases: ['qul audzu birabbinnas', 'qul auzu birobbinnas', 'kul audzu birabbin nas'],
    nextId: 'nas-2',
  },
  {
    id: 'nas-2',
    surah: 'An-Nas',
    ayat: 2,
    arabic: 'مَلِكِ النَّاسِ',
    latin: 'Malikin nas',
    aliases: ['malikinnas', 'maalikin nas'],
    nextId: 'nas-3',
  },
  {
    id: 'nas-3',
    surah: 'An-Nas',
    ayat: 3,
    arabic: 'إِلَٰهِ النَّاسِ',
    latin: 'Ilahin nas',
    aliases: ['ilahinnas', 'ilaahin nas'],
    nextId: 'nas-4',
  },
  {
    id: 'nas-4',
    surah: 'An-Nas',
    ayat: 4,
    arabic: 'مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ',
    latin: 'Min syarril waswasil khannas',
    aliases: ['min sharril waswasil khannas', 'min syarril waswasil hannas'],
    nextId: 'nas-5',
  },
  {
    id: 'nas-5',
    surah: 'An-Nas',
    ayat: 5,
    arabic: 'الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ',
    latin: 'Alladzi yuwaswisu fi shudurin nas',
    aliases: ['allazi yuwaswisu fi sudurinnas', 'alladzi yuwaswisu fii shuduurin naas'],
    nextId: 'nas-6',
  },
  {
    id: 'nas-6',
    surah: 'An-Nas',
    ayat: 6,
    arabic: 'مِنَ الْجِنَّةِ وَالنَّاسِ',
    latin: 'Minal jinnati wan nas',
    aliases: ['minal jinnati wannas', 'minal jinati wan nas'],
    nextId: null,
  },
  {
    id: 'kursi-1',
    surah: 'Ayat Kursi (Al-Baqarah)',
    ayat: 255,
    arabic: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ',
    latin: 'Allahu la ilaha illa huwal hayyul qayyum',
    aliases: ['allahu laa ilaaha illa huwal hayyul qoyyum', 'allohu la ilaha illa huwal hayyul kayyum'],
    nextId: 'kursi-2',
  },
  {
    id: 'kursi-2',
    surah: 'Ayat Kursi (Al-Baqarah)',
    ayat: '255 (lanjutan)',
    arabic: 'لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ',
    latin: "La ta'khudzuhu sinatuw wa la naum",
    aliases: ['la takhuzuhu sinatun wala naum', 'laa takhudzuhu sinatuw walaa naum'],
    nextId: null,
  },
];

/** Add a human-readable reference label to each verse. */
export const QURAN_VERSES = rawVerses.map((v) => ({
  ...v,
  ref: `QS. ${v.surah} • Ayat ${v.ayat}`,
}));

const VERSE_BY_ID = new Map(QURAN_VERSES.map((v) => [v.id, v]));

/* -------------------------------------------------------------------------- */
/* Normalization                                                              */
/* -------------------------------------------------------------------------- */

const ARABIC_HARAKAT_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ARABIC_LETTER_RE = /[\u0600-\u06FF]/;
const NON_ARABIC_LETTER_RE = /[^\u0621-\u064A\s]/g;
const NON_LATIN_RE = /[^a-z\s]/g;

function collapseSpaces(text) {
  return text.replace(/\s+/g, ' ').trim();
}

export function normalizeArabic(text) {
  if (typeof text !== 'string') return '';
  let out = text;
  out = out.replace(ARABIC_HARAKAT_RE, '');
  out = out.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627'); // أ إ آ ٱ -> ا
  out = out.replace(/\u0629/g, '\u0647'); // ة -> ه
  out = out.replace(/[\u0649\u0626]/g, '\u064A'); // ى ئ -> ي
  out = out.replace(/\u0624/g, '\u0648'); // ؤ -> و
  out = out.replace(NON_ARABIC_LETTER_RE, ' ');
  return collapseSpaces(out);
}

export function normalizeLatin(text) {
  if (typeof text !== 'string') return '';
  let out = text.toLowerCase();
  // Strip apostrophes / dashes / punctuation early (keep letters + spaces).
  out = out.replace(/['`\u2019\u2018-]/g, '');

  // Indonesian/Arabic transliteration digraph folding.
  out = out.replace(/ts/g, 's');
  out = out.replace(/th/g, 's');
  out = out.replace(/sy/g, 's');
  out = out.replace(/sh/g, 's');
  out = out.replace(/dz/g, 'z');
  out = out.replace(/dh/g, 'z');
  out = out.replace(/zh/g, 'z');
  out = out.replace(/kh/g, 'h');
  out = out.replace(/gh/g, 'g');
  out = out.replace(/q/g, 'k');

  out = out.replace(NON_LATIN_RE, ' ');

  // Vowel folding: o -> a (alloh -> allah, robb -> rabb, shomad -> samad ...).
  out = out.replace(/o/g, 'a');

  // Collapse runs of the same letter (double consonants etc.).
  out = out.replace(/([a-z])\1+/g, '$1');

  return collapseSpaces(out);
}

/* -------------------------------------------------------------------------- */
/* Similarity helpers                                                         */
/* -------------------------------------------------------------------------- */

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  // Iterative two-row DP.
  let prev = new Array(b.length + 1);
  let curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[b.length];
}

function similarity(a, b) {
  if (!a && !b) return 1;
  const max = Math.max(a.length, b.length);
  if (!max) return 1;
  return 1 - levenshtein(a, b) / max;
}

/** Space-free form with repeated letters folded, so joined speech still matches. */
function compactText(normalized) {
  return normalized.replace(/\s+/g, '').replace(/(.)\1+/g, '$1');
}

function tokenStats(inputTokens, targetTokens) {
  if (!inputTokens.length || !targetTokens.length) {
    return { precision: 0, recall: 0, f1: 0, coverage: 0 };
  }

  let precisionSum = 0;
  for (const it of inputTokens) {
    let best = 0;
    for (const tt of targetTokens) {
      const s = similarity(it, tt);
      if (s > best) best = s;
    }
    precisionSum += best;
  }

  let recallSum = 0;
  let covered = 0;
  for (const tt of targetTokens) {
    let best = 0;
    for (const it of inputTokens) {
      const s = similarity(it, tt);
      if (s > best) best = s;
    }
    recallSum += best;
    if (best >= TOKEN_MATCH_MIN) covered += 1;
  }

  const precision = precisionSum / inputTokens.length;
  const recall = recallSum / targetTokens.length;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return { precision, recall, f1, coverage: covered / targetTokens.length };
}

/**
 * Score one normalized input against one normalized target.
 * Combines compact character similarity with token-level F1 and reports
 * how much of the target every word covers.
 */
function scoreVariant(inputNorm, targetNorm) {
  const inputTokens = inputNorm.split(' ').filter(Boolean);
  const targetTokens = targetNorm.split(' ').filter(Boolean);
  const compactInput = compactText(inputNorm);
  const compactTarget = compactText(targetNorm);

  const compactSim = similarity(compactInput, compactTarget);
  const stats = tokenStats(inputTokens, targetTokens);
  const score = 0.5 * compactSim + 0.5 * stats.f1;
  const lengthRatio = compactTarget.length
    ? compactInput.length / compactTarget.length
    : 0;

  return { score, compactSim, coverage: stats.coverage, lengthRatio };
}

/**
 * Acceptance gate: either the whole ayah lines up (word-perfect, word order
 * intact) or the speech transcription joined the words together.
 */
function isAccepted(metrics) {
  const joinedOk =
    metrics.compactSim >= JOINED_SIM_MIN &&
    metrics.lengthRatio >= 0.85 &&
    metrics.lengthRatio <= 1.3;

  const scoredOk =
    metrics.score >= SCORE_MIN &&
    metrics.coverage >= COVERAGE_MIN &&
    metrics.lengthRatio >= LENGTH_RATIO_MIN &&
    metrics.lengthRatio <= 1.6;

  return joinedOk || scoredOk;
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

const EMPTY_REASON = 'Bacaan masih kosong atau terlalu singkat.';
const MISMATCH_REASON =
  'Bacaan belum sesuai ayat yang diminta. Periksa lafaz dan coba lagi.';

/** Shared gates used by both scripts. */
const SCORE_MIN = 0.8; // composite: 0.5 * compact char-sim + 0.5 * token F1
const COVERAGE_MIN = 0.8; // share of target words individually matched
const TOKEN_MATCH_MIN = 0.8; // per-word similarity needed to count as matched
const JOINED_SIM_MIN = 0.85; // whole-string match when speech joins words
const LENGTH_RATIO_MIN = 0.55; // blocks single-word cheating

function fail(score, reason) {
  const safe = Number.isFinite(score) ? score : 0;
  return { ok: false, score: Number(safe.toFixed(4)), reason };
}

function pass(score) {
  const safe = Number.isFinite(score) ? score : 0;
  return { ok: true, score: Number(safe.toFixed(4)), reason: '' };
}

function validateArabic(input, verse) {
  const normInput = normalizeArabic(input);
  const normTarget = normalizeArabic(verse.arabic);
  if (!normInput || !normTarget) {
    return fail(0, EMPTY_REASON);
  }

  const metrics = scoreVariant(normInput, normTarget);
  return isAccepted(metrics)
    ? pass(metrics.score)
    : fail(metrics.score, MISMATCH_REASON);
}

function validateLatin(input, verse) {
  const normInput = normalizeLatin(input);
  if (!normInput) {
    return fail(0, EMPTY_REASON);
  }

  const candidates = [verse.latin, ...(verse.aliases || [])];
  let best = null;

  for (const candidate of candidates) {
    const normTarget = normalizeLatin(candidate);
    if (!normTarget) continue;
    const metrics = scoreVariant(normInput, normTarget);
    if (
      !best ||
      (isAccepted(metrics) && !isAccepted(best)) ||
      (isAccepted(metrics) === isAccepted(best) && metrics.score > best.score)
    ) {
      best = metrics;
    }
  }

  if (!best) {
    return fail(0, MISMATCH_REASON);
  }
  return isAccepted(best) ? pass(best.score) : fail(best.score, MISMATCH_REASON);
}

/**
 * Validate a recitation attempt against a verse.
 *
 * @param {string} input - What the player typed or had transcribed (Arabic or Latin).
 * @param {{arabic:string, latin:string, aliases?:string[]}} verse
 * @returns {{ok:boolean, score:number, reason:string}}
 */
export function validateRecitation(input, verse) {
  if (!verse || typeof verse !== 'object') {
    return fail(0, MISMATCH_REASON);
  }
  if (typeof input !== 'string') {
    return fail(0, EMPTY_REASON);
  }

  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.replace(/[^\u0600-\u06FFa-zA-Z]/g, '').length < 3) {
    return fail(0, EMPTY_REASON);
  }

  if (ARABIC_LETTER_RE.test(trimmed)) {
    // Arabic input is graded on the Arabic text only — never falls through to Latin.
    return validateArabic(trimmed, verse);
  }
  return validateLatin(trimmed, verse);
}

/* -------------------------------------------------------------------------- */
/* Challenge pickers                                                          */
/* -------------------------------------------------------------------------- */
function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Pick a random verse for a full-recitation challenge.
 * Avoids `excludeId` when there is more than one verse.
 */
export function pickRecitationChallenge(excludeId = null) {
  const pool = QURAN_VERSES.filter((v) => v.id !== excludeId);
  const source = pool.length ? pool : QURAN_VERSES;
  return randomItem(source);
}

/**
 * Pick a "what comes next?" challenge.
 *
 * @param {string|null} excludeId - Verse id to avoid using as the prompt.
 * @returns {{promptVerse:object, correctVerse:object, choices:object[]}}
 */
export function pickContinuationChallenge(excludeId = null) {
  const promptPool = QURAN_VERSES.filter(
    (v) => v.nextId && v.id !== excludeId && VERSE_BY_ID.has(v.nextId)
  );
  const promptSource = promptPool.length
    ? promptPool
    : QURAN_VERSES.filter((v) => v.nextId && VERSE_BY_ID.has(v.nextId));

  const promptVerse = randomItem(promptSource);
  const correctVerse = VERSE_BY_ID.get(promptVerse.nextId);

  const distractorPool = QURAN_VERSES.filter(
    (v) => v.id !== promptVerse.id && v.id !== correctVerse.id
  );
  const distractors = shuffle(distractorPool).slice(0, 3);

  const choices = shuffle([correctVerse, ...distractors]);
  return { promptVerse, correctVerse, choices };
}

export default {
  QURAN_VERSES,
  normalizeArabic,
  normalizeLatin,
  validateRecitation,
  pickRecitationChallenge,
  pickContinuationChallenge,
};
