// QA Bug 5, Stage 2: a pure, offline, reusable search matching engine.
// Every function here is a pure function over plain data -- no CMS fetch,
// no API call, no database query, and nothing is rendered as HTML. The
// caller (a future Stage 3 aggregator, not built yet) is responsible for
// assembling the `entries` array from already-authorized public sources
// (e.g. Stage 1's searchRegistry.js, or a published-only blog/scheme list)
// and for re-applying its own visibility rules before entries ever reach
// this file -- this engine has no opinion on where an entry came from or
// what shape its *source* had (registry entries use `path`/`description`,
// a future blog entry might use `slug`/`excerpt` -- neither is assumed
// here).
//
// Canonical entry shape this engine actually consumes:
//   { href: string, title: string, text?: string }
// `href` is the entry's real, final destination URL (never invented).
// `title` is the primary name/heading, ranked above `text` (secondary
// body/description/excerpt content, optional, defaults to '').
//
// All text is ever only compared as plain strings -- nothing here
// constructs HTML, evaluates input, or otherwise treats query/entry text
// as anything but inert data.

export const MAX_QUERY_CODEPOINTS = 200;
export const PAGE_SIZE = 20;

// Case-insensitive, Latin-diacritic-insensitive folding, used identically
// on both the query and every candidate field so comparisons are symmetric.
//
// NFD decomposes a precomposed Latin letter-with-diacritic (as used
// throughout this codebase's own IAST Sanskrit transliteration, e.g. the
// "ī"/"ā"/"ṭ"/"ṇ"/"ṣ" already seen in Frontend/lib/mockData/donate.js's
// "Gītā" citation) into a bare base letter plus one or more combining marks
// in the U+0300-U+036F block, which are then stripped -- so "Gītā" folds to
// "gita", matching a plain-ASCII query of "Gita". This is a pure character
// fold, never a transliteration: it does not and must not claim to convert
// between scripts (Tamil U+0B80-U+0BFF, Devanagari U+0900-U+097F, and Latin
// remain their own distinct scripts before and after folding). Tamil has no
// case and no combining marks in that stripped range, and Devanagari's own
// combining vowel signs/virama live outside U+0300-U+036F, so both scripts
// pass through this fold unchanged other than the harmless, no-op
// `.toLowerCase()` call -- confirmed intentional, not an oversight: this one
// function is safe to reuse across all three scripts because it only ever
// *removes* Latin combining diacritics and *lowercases* Latin case, neither
// of which exists in Tamil or Devanagari text.
export function foldForSearch(text) {
  if (typeof text !== 'string') return '';
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Trims whitespace and enforces the 200-code-point cap by truncation (not
// rejection) -- a query longer than the cap is still searched, just capped
// at its first 200 Unicode code points, so an over-length paste degrades
// gracefully instead of being thrown away entirely. Counting by code point
// (via the string iterator, Array.from) rather than UTF-16 code unit is
// deliberate: a single Devanagari/Tamil character is one code point and
// (for every character actually used in this codebase's content) one UTF-16
// unit too, but this guards correctly against any future content using
// characters outside the Basic Multilingual Plane, which would otherwise be
// undercounted by `.length`. NFC (not NFD) is used here -- NFC is the
// composed, "one visible character on screen" form, the right choice for a
// user-facing length limit; NFD (decomposed) is reserved for foldForSearch's
// internal matching use only, never surfaced back to a caller.
export function normalizeSearchQuery(rawQuery) {
  if (typeof rawQuery !== 'string') return '';
  const trimmed = rawQuery.normalize('NFC').trim();
  if (trimmed.length === 0) return '';
  const codepoints = Array.from(trimmed);
  return codepoints.length > MAX_QUERY_CODEPOINTS ? codepoints.slice(0, MAX_QUERY_CODEPOINTS).join('') : trimmed;
}

// Scores one candidate entry against an already-folded, non-empty query.
// Returns null when the entry doesn't match at all, or isn't a usable
// shape (missing/non-string `href`/`title` -- skipped rather than thrown,
// consistent with this codebase's own established tolerance for a
// malformed/defensively-defaulted item, e.g. lib/contentArrays.js).
// `idx` (the entry's position in the caller's original list) is carried
// through purely for deterministic tie-breaking later -- never used in
// scoring itself.
export function matchEntry(entry, foldedQuery, idx = 0) {
  if (!entry || typeof entry.href !== 'string' || typeof entry.title !== 'string') return null;
  if (!foldedQuery) return null;

  const title = entry.title;
  const text = typeof entry.text === 'string' ? entry.text : '';
  const foldedTitle = foldForSearch(title);
  const foldedText = foldForSearch(text);

  let score = 0;
  if (foldedTitle.includes(foldedQuery)) score = 2;
  else if (foldedText.includes(foldedQuery)) score = 1;
  if (score === 0) return null;

  return { href: entry.href, title, text, score, idx };
}

// Deduplicates by `href` -- the canonical internal destination -- keeping
// only the best-ranked match for that destination. Two matches that merely
// share a title/text are never collapsed; only an identical `href` is. A
// genuinely different page or blog post always keeps its own `href` and is
// therefore never affected by this function, by construction.
export function dedupeByHref(matches) {
  const best = new Map();
  for (const m of matches) {
    const existing = best.get(m.href);
    if (!existing || m.score > existing.score || (m.score === existing.score && m.idx < existing.idx)) {
      best.set(m.href, m);
    }
  }
  return [...best.values()];
}

// Ranks title matches (score 2) above description/excerpt/body-only matches
// (score 1). Ties break deterministically by the entry's original input
// position (ascending) -- an explicit secondary sort key, not a reliance on
// `Array.prototype.sort`'s own stability guarantee, so the ordering is
// obviously deterministic from reading this function alone.
export function rankResults(matches) {
  return [...matches].sort((a, b) => b.score - a.score || a.idx - b.idx);
}

// Paginates an already-ranked list at a fixed page size. An invalid page
// (non-integer, zero, negative, or simply omitted) is clamped to page 1
// rather than thrown on. A page past the end of the result set is NOT
// clamped back to the last valid page -- it deliberately returns an empty
// `results` array for that page (while `total`/`totalPages` still describe
// the real result set), since silently substituting a different page than
// the one asked for would misrepresent what the caller requested; the
// caller can detect this itself by comparing `page` to `totalPages`.
export function paginate(list, page, pageSize = PAGE_SIZE) {
  const total = list.length;
  const totalPages = Math.ceil(total / pageSize);
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const start = (safePage - 1) * pageSize;
  const results = safePage > totalPages ? [] : list.slice(start, start + pageSize);
  return { page: safePage, pageSize, total, totalPages, results };
}

// The composed, end-to-end entry point: normalize -> fold -> match -> dedupe
// -> rank -> paginate. An empty/whitespace-only (or entirely non-string)
// query returns no results without matching/ranking/paginating anything, as
// required -- not merely because an empty substring would otherwise match
// everything (though it would), but because this is the deliberate, visible
// contract for "no query" rather than an accidental side effect of the
// substring check. `entries` is defensively treated as empty when it isn't
// an array at all (e.g. null/undefined), same tolerance as
// lib/contentArrays.js's own toContentArray().
export function searchEntries(entries, rawQuery, { page } = {}) {
  const query = normalizeSearchQuery(rawQuery);
  if (!query) {
    return { query: '', page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0, results: [] };
  }

  const list = Array.isArray(entries) ? entries : [];
  const foldedQuery = foldForSearch(query);

  const matches = [];
  list.forEach((entry, idx) => {
    const m = matchEntry(entry, foldedQuery, idx);
    if (m) matches.push(m);
  });

  const deduped = dedupeByHref(matches);
  const ranked = rankResults(deduped);
  const { page: safePage, pageSize, total, totalPages, results } = paginate(ranked, page);

  return {
    query,
    page: safePage,
    pageSize,
    total,
    totalPages,
    results: results.map(({ href, title, text, score }) => ({ href, title, text, score })),
  };
}

// --- Smart AI-style search (typo auto-fix, multi-word, domain synonyms) ---

const QUERY_SYNONYMS = {
  // Financial / Tax / Donation
  '80g': ['donate', 'tax', 'compliances', 'receipt'],
  tax: ['80g', 'compliances', 'donate'],
  exemption: ['80g', 'tax', 'donate'],
  receipt: ['donate', 'whatsapp', '80g'],
  fcra: ['donate', 'foreign', 'compliances'],
  money: ['donate', 'donation', 'corpus'],
  fund: ['donate', 'corpus', 'vidyarthi', 'csr'],
  pay: ['donate', 'donation'],
  sponsor: ['donate', 'csr', 'co-sponsors', 'patrons'],
  sponsorship: ['donate', 'sabha', 'csr'],
  contribution: ['donate', 'donation'],
  // People / Leadership / Founder
  founder: ['leadership', 'our story', 'team'],
  ceo: ['leadership', 'core team'],
  director: ['leadership', 'board'],
  trustee: ['leadership', 'board'],
  trustees: ['leadership', 'board'],
  management: ['leadership', 'core team'],
  staff: ['core team', 'anna'],
  teachers: ['guru', 'core team'],
  teacher: ['guru', 'dakshina'],
  // Learning / Courses / Schools
  course: ['our work', 'sanskrit from home', 'vidya'],
  courses: ['our work', 'sanskrit from home', 'vidya'],
  class: ['gurukulam', 'our work'],
  classes: ['gurukulam', 'our work'],
  student: ['vidya', 'vidyarthi', 'gurukulam'],
  students: ['vidya', 'vidyarthi', 'gurukulam'],
  children: ['bala gurukulam', 'value education'],
  kids: ['bala gurukulam'],
  learn: ['our work', 'what sanskrit', 'resources'],
  study: ['our work', 'resources', 'what sanskrit'],
  books: ['grantha', 'resources'],
  book: ['grantha', 'resources'],
  // Sanskrit spelling variations
  samskrit: ['sanskrit', 'samskrtam'],
  samskritam: ['sanskrit', 'samskrta'],
  sanskrt: ['sanskrit'],
  samskrt: ['sanskrit'],
  // Careers / Join Us
  job: ['careers', 'join us'],
  jobs: ['careers', 'join us'],
  hiring: ['careers', 'join us'],
  vacancy: ['careers', 'join us'],
  vacancies: ['careers', 'join us'],
  intern: ['internship', 'join us'],
  internships: ['internship', 'join us'],
  seva: ['volunteer', 'anna danam'],
  // History / Reports / Legal
  history: ['our story', 'roadmap', 'timeline'],
  timeline: ['our story'],
  started: ['our story', '2010'],
  financial: ['audit reports', 'annual reports', 'transparency'],
  audits: ['audit reports'],
  award: ['awards', 'recognition'],
  news: ['press', 'newsletter', 'blog'],
  article: ['blog', 'press'],
  articles: ['blog', 'press'],
  photo: ['gallery'],
  photos: ['gallery'],
  images: ['gallery'],
  help: ['faq', 'contact'],
  question: ['faq'],
  questions: ['faq'],
  phone: ['contact'],
  address: ['contact'],
  email: ['contact'],
};

const DOMAIN_VOCABULARY = [
  'sanskrit', 'samskritam', 'vyoma', 'donate', 'donation', 'donations', 'scheme', 'schemes',
  'scholarship', 'scholarships', 'gurukulam', 'dakshina', 'vidya', 'grantha', 'vidyarthi',
  'sabha', 'anna', 'corpus', 'volunteer', 'internship', 'careers', 'leadership', 'patrons',
  'roadmap', 'story', 'timeline', 'credibility', 'annual', 'reports', 'audit', 'compliances',
  'registrations', 'awards', 'recognition', 'collaterals', 'social', 'impact', 'media',
  'blog', 'events', 'gallery', 'newsletter', 'press', 'resources', 'testimonials', 'iks',
  'schools', 'contact', 'privacy', 'terms', 'faq', 'bengaluru', 'fcra', 'csr', 'ott',
  'digital', 'foundation', 'transparency', 'parayanam', 'vedanta', 'vyakarana', 'gita',
];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'for', 'on', 'with',
  'at', 'by', 'from', 'about', 'how', 'what', 'who', 'where', 'when', 'why', 'can', 'i', 'me',
  'my', 'we', 'our', 'you', 'your', 'do', 'does', 'get', 'find', 'show', 'tell', 'want', 'need',
]);

// Optimal string alignment (Damerau-Levenshtein) distance with early threshold exit
export function editDistance(a, b, maxDist = 2) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
}

function tokenizeFolded(folded) {
  return folded
    .split(/[^a-z0-9\u0900-\u097f\u0b80-\u0bff]+/i)
    .filter((t) => t.length >= 2);
}

function buildVocabulary(entries) {
  const freq = new Map();
  const titleWords = new Set();

  for (const w of DOMAIN_VOCABULARY) {
    freq.set(w, (freq.get(w) || 0) + 5);
    titleWords.add(w);
  }

  for (const entry of entries) {
    if (!entry || typeof entry.title !== 'string') continue;
    for (const w of tokenizeFolded(foldForSearch(entry.title))) {
      if (w.length >= 3) {
        freq.set(w, (freq.get(w) || 0) + 4);
        titleWords.add(w);
      }
    }
    if (typeof entry.text === 'string') {
      for (const w of tokenizeFolded(foldForSearch(entry.text))) {
        if (w.length >= 3) {
          freq.set(w, (freq.get(w) || 0) + 1);
        }
      }
    }
  }
  return { freq, titleWords };
}

export function autoCorrectQuery(entries, rawQuery) {
  const normalized = normalizeSearchQuery(rawQuery);
  if (!normalized) return { correctedQuery: '', corrections: [], wasCorrected: false };

  const folded = foldForSearch(normalized);
  const tokens = tokenizeFolded(folded);
  if (tokens.length === 0) return { correctedQuery: normalized, corrections: [], wasCorrected: false };

  const { freq, titleWords } = buildVocabulary(entries);
  const vocabList = [...freq.keys()];
  const corrections = [];
  const fixedTokens = [];

  for (const tok of tokens) {
    if (tok.length < 3 || STOP_WORDS.has(tok) || freq.has(tok)) {
      fixedTokens.push(tok);
      continue;
    }
    // Skip correction if token is already a prefix of a real site word (e.g. "donat" -> matches substring)
    if (vocabList.some((v) => v.includes(tok))) {
      fixedTokens.push(tok);
      continue;
    }

    const maxDist = tok.length >= 6 ? 2 : 1;
    let bestWord = null;
    let bestRank = -Infinity;

    for (const candidate of vocabList) {
      if (Math.abs(candidate.length - tok.length) > maxDist) continue;
      const dist = editDistance(tok, candidate, maxDist);
      if (dist > maxDist) continue;

      const sameStart = candidate[0] === tok[0] ? 10 : 0;
      const inTitle = titleWords.has(candidate) ? 4 : 0;
      const rank = -dist * 20 + sameStart + inTitle + Math.min(freq.get(candidate) || 0, 8);
      if (rank > bestRank) {
        bestRank = rank;
        bestWord = candidate;
      }
    }

    if (bestWord && bestWord !== tok) {
      corrections.push({ from: tok, to: bestWord });
      fixedTokens.push(bestWord);
    } else {
      fixedTokens.push(tok);
    }
  }

  if (corrections.length === 0) {
    return { correctedQuery: normalized, corrections: [], wasCorrected: false };
  }

  return {
    correctedQuery: fixedTokens.join(' '),
    corrections,
    wasCorrected: true,
  };
}

function scoreEntrySmart(entry, foldedQuery, tokens, expandedTerms, idx = 0) {
  if (!entry || typeof entry.href !== 'string' || typeof entry.title !== 'string') return null;

  const title = entry.title;
  const text = typeof entry.text === 'string' ? entry.text : '';
  const foldedTitle = foldForSearch(title);
  const foldedText = foldForSearch(text);
  const foldedHref = foldForSearch(entry.href);

  let score = 0;

  // 1. Exact phrase match (highest weight)
  if (foldedTitle === foldedQuery) score += 12;
  else if (foldedTitle.includes(foldedQuery)) score += 8;
  if (foldedText.includes(foldedQuery)) score += 4;
  if (foldedHref.includes(foldedQuery.replace(/\s+/g, '-'))) score += 3;

  // 2. Multi-word token matching (for natural phrases / questions)
  const contentTokens = tokens.filter((t) => !STOP_WORDS.has(t));
  const activeTokens = contentTokens.length > 0 ? contentTokens : tokens;
  if (activeTokens.length > 1) {
    let titleHits = 0;
    let bodyHits = 0;
    for (const tok of activeTokens) {
      if (foldedTitle.includes(tok)) titleHits += 1;
      else if (foldedText.includes(tok) || foldedHref.includes(tok)) bodyHits += 1;
    }
    const totalHits = titleHits + bodyHits;
    if (totalHits === activeTokens.length) {
      score += 5 + titleHits * 2;
    } else if (totalHits >= Math.ceil(activeTokens.length * 0.6)) {
      score += titleHits * 2 + bodyHits;
    }
  } else if (activeTokens.length === 1 && score === 0) {
    const tok = activeTokens[0];
    if (foldedTitle.includes(tok)) score += 6;
    else if (foldedText.includes(tok)) score += 3;
    else if (foldedHref.includes(tok)) score += 2;
  }

  // 3. Synonym / intent boost (only triggers if query didn't fail completely or matches intent term)
  if (expandedTerms.length > 0) {
    for (const syn of expandedTerms) {
      if (foldedTitle.includes(syn)) score += 3.5;
      else if (foldedText.includes(syn)) score += 1.5;
    }
  }

  if (score <= 0) return null;
  return { href: entry.href, title, text, score, idx };
}

function getSuggestedQueries(entries, query) {
  const defaults = ['Donate', 'Our Work', 'Leadership', 'Annual Reports', 'Volunteer', 'FAQ'];
  const folded = foldForSearch(query);
  if (!folded) return defaults;

  const { freq } = buildVocabulary(entries);
  const tokens = tokenizeFolded(folded);
  const candidates = new Set();

  for (const tok of tokens) {
    const syns = QUERY_SYNONYMS[tok];
    if (syns) syns.slice(0, 2).forEach((s) => candidates.add(s));

    for (const word of freq.keys()) {
      if (word.length >= 4 && word !== tok && (word.startsWith(tok.slice(0, 3)) || editDistance(tok, word, 2) <= 2)) {
        candidates.add(word);
        if (candidates.size >= 5) break;
      }
    }
  }

  for (const d of defaults) {
    if (candidates.size >= 5) break;
    candidates.add(d);
  }
  return [...candidates].slice(0, 5);
}

export function searchEntriesSmart(entries, rawQuery, { page } = {}) {
  const query = normalizeSearchQuery(rawQuery);
  if (!query) {
    return {
      query: '',
      correctedFrom: null,
      correctedTo: null,
      corrections: [],
      suggestions: getSuggestedQueries(Array.isArray(entries) ? entries : [], ''),
      page: 1,
      pageSize: PAGE_SIZE,
      total: 0,
      totalPages: 0,
      results: [],
    };
  }

  const list = Array.isArray(entries) ? entries : [];
  const runSearch = (qStr) => {
    const folded = foldForSearch(qStr);
    const tokens = tokenizeFolded(folded);
    const expanded = [];
    for (const tok of tokens) {
      const syns = QUERY_SYNONYMS[tok];
      if (syns) expanded.push(...syns);
    }
    const matches = [];
    list.forEach((entry, idx) => {
      const m = scoreEntrySmart(entry, folded, tokens, expanded, idx);
      if (m) matches.push(m);
    });
    return rankResults(dedupeByHref(matches));
  };

  let ranked = runSearch(query);
  let effectiveQuery = query;
  let correctedFrom = null;
  let correctedTo = null;
  let corrections = [];

  // Automatic typo recovery: when the typed query gets zero results, auto-fix typos and re-search
  if (ranked.length === 0) {
    const fixed = autoCorrectQuery(list, query);
    if (fixed.wasCorrected) {
      const fixedRanked = runSearch(fixed.correctedQuery);
      if (fixedRanked.length > 0) {
        ranked = fixedRanked;
        effectiveQuery = fixed.correctedQuery;
        correctedFrom = query;
        correctedTo = fixed.correctedQuery;
        corrections = fixed.corrections;
      }
    }
  }

  const { page: safePage, pageSize, total, totalPages, results } = paginate(ranked, page);

  return {
    query: effectiveQuery,
    correctedFrom,
    correctedTo,
    corrections,
    suggestions: ranked.length === 0 ? getSuggestedQueries(list, query) : [],
    page: safePage,
    pageSize,
    total,
    totalPages,
    results: results.map(({ href, title, text, score }) => ({ href, title, text, score })),
  };
}
