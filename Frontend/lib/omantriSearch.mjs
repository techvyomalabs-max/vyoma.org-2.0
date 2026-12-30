// Precision client-side search engine for O-MANTRI (/media/where-iks):
// - Indexes each topic's own exact topic label, descriptions, cleaned URLs, and domain title
//   (never pollutes sibling topics with shared category intro text)
// - Word-boundary precision for short acronyms ("ai", "ocr") to eliminate substring noise
// - Directional domain concepts & typo/phonetic fallbacks with strong multi-signal ranking

const TRANSLITERATION_MAP = {
  'ā': 'a',
  'ī': 'i',
  'ū': 'u',
  'ṛ': 'ri',
  'ṝ': 'ri',
  'ḷ': 'li',
  'ś': 'sh',
  'ṣ': 'sh',
  'ṅ': 'n',
  'ñ': 'ny',
  'ṭ': 't',
  'ḍ': 'd',
  'ṇ': 'n',
  'ṃ': 'm',
  'ṁ': 'm',
  'ḥ': 'h',
};

const PHONETIC_REPLACEMENTS = [
  ['chh', 'ch'],
  ['sh', 's'],
  ['kh', 'k'],
  ['gh', 'g'],
  ['jh', 'j'],
  ['th', 't'],
  ['dh', 'd'],
  ['ph', 'f'],
  ['bh', 'b'],
  ['aa', 'a'],
  ['ee', 'i'],
  ['ii', 'i'],
  ['oo', 'u'],
  ['uu', 'u'],
  ['ai', 'e'],
  ['au', 'o'],
  ['w', 'v'],
];

// Directional query expansion: maps user's search term -> equivalent IKS terms without
// creating noisy cliques between distinct sibling shastras.
const QUERY_EXPANSIONS = {
  ai: ['llm', 'gpt', 'chatgpt', 'gemini', 'artificial intelligence', 'shaabdabodha', 'shabdabodha', 'dakshgpt'],
  'artificial intelligence': ['ai', 'llm', 'gpt', 'chatgpt', 'gemini'],
  music: ['gandharva', 'natyashastra', 'sangeet', 'sangeeta', 'performing arts'],
  dance: ['natyashastra', 'natya', 'performing arts', 'abhinaya'],
  drama: ['natyashastra', 'natya', 'performing arts', 'roopaka'],
  medicine: ['ayurveda', 'ayurvedic', 'charaka', 'caraka', 'sushruta', 'medical', 'health sciences'],
  medical: ['ayurveda', 'medical sciences', 'health sciences'],
  health: ['ayurveda', 'health sciences', 'yoga'],
  math: ['mathematics', 'ganita', 'bijaganita', 'lilavati', 'sulba'],
  maths: ['mathematics', 'ganita', 'bijaganita', 'lilavati', 'sulba'],
  mathematics: ['ganita', 'bijaganita', 'trikonamiti', 'lilavati'],
  ganita: ['mathematics', 'mathematical', 'bijaganita'],
  astronomy: ['jyotishya', 'jyotisha', 'astronomical', 'siddhanta'],
  astrology: ['jyotishya', 'jyotisha', 'panchanga'],
  jyotisha: ['jyotishya', 'astronomical', 'astronomy'],
  jyotishya: ['jyotisha', 'astronomical', 'astronomy'],
  grammar: ['vyakarana', 'ashtadhyayi', 'panini', 'paninian', 'sandhi', 'samasa'],
  vyakarana: ['grammar', 'ashtadhyayi', 'panini', 'linguistics'],
  dictionary: ['kosha', 'kosa', 'amarakosha', 'lexicon', 'lexicons', 'glossaries', 'nirukta'],
  dictionaries: ['kosha', 'kosa', 'amarakosha', 'lexicon', 'lexicons', 'glossaries'],
  kosa: ['kosha', 'amarakosha', 'shabdakalpadruma', 'dictionary'],
  kosha: ['kosa', 'amarakosha', 'shabdakalpadruma', 'dictionary'],
  logic: ['tarkashastra', 'nyaya', 'tarka', 'vaisheshika'],
  nyaya: ['tarkashastra', 'tarka', 'epistemology'],
  philosophy: ['darshana', 'darshanas', 'vedanta', 'samkhya', 'mimamsa', 'philosophical'],
  economics: ['arthashastra', 'artha', 'economic'],
  politics: ['arthashastra', 'dandaniti', 'rajaniti', 'niti', 'political'],
  chanakya: ['arthashastra', 'kautilya', 'chanakya niti'],
  kautilya: ['arthashastra', 'chanakya'],
  architecture: ['vastu', 'vastushastra', 'shilpa', 'sthapatya', 'architectural'],
  vastu: ['vastushastra', 'shilpa', 'sthapatya', 'architecture'],
  culinary: ['pakashastra', 'bhojana', 'kshema'],
  cooking: ['pakashastra', 'culinary', 'bhojana'],
  agriculture: ['krishi', 'agricultural', 'vrikshayurveda', 'botany'],
  farming: ['krishi', 'agricultural', 'animal husbandry'],
  veterinary: ['animal husbandry', 'ashva', 'gaja', 'pashu'],
  chandas: ['chandashastra', 'meters', 'metres', 'prosody', 'chhandas'],
  chhandas: ['chandas', 'chandashastra', 'meters', 'prosody'],
  phonetics: ['shiksha', 'pronunciation'],
  vedanga: ['shiksha', 'vyakarana', 'chandas', 'nirukta', 'jyotishya', 'kalpa', 'linguistics'],
  upaveda: ['ayurveda', 'dhanurveda', 'gandharva', 'arthashastra'],
  manuscript: ['manuscripts', 'samhita', 'archive'],
  ocr: ['optical character recognition', 'vision', 'digitisation'],
};

export function normalizeWithMap(value) {
  const text = String(value || '');
  let normalized = '';
  const positions = [];
  let offset = 0;

  for (const ch of text) {
    const lower = ch.toLowerCase();
    const mapped = TRANSLITERATION_MAP[lower] || lower;
    const plain = mapped.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (const nch of plain) {
      normalized += nch;
      positions.push({ start: offset, end: offset + ch.length });
    }
    offset += ch.length;
  }

  return { text, normalized, positions };
}

export function normalizeSearchValue(value) {
  return normalizeWithMap(value)
    .normalized
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeWords(normalized) {
  return String(normalized || '')
    .replace(/\./g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function phoneticTokens(value) {
  return tokenizeWords(normalizeSearchValue(value)).map((token) => {
    let cur = token;
    for (const [src, dest] of PHONETIC_REPLACEMENTS) {
      cur = cur.replaceAll(src, dest);
    }
    cur = cur.replace(/(.)\1+/g, '$1');
    return cur.slice(0, 1) + cur.slice(1).replace(/[aeiouy]/g, '');
  });
}

export function phoneticQuery(value) {
  return phoneticTokens(value).join(' ');
}

export function levenshtein(left, right) {
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  const previous = Array.from({ length: right.length + 1 }, (_, idx) => idx);
  const current = new Array(right.length + 1);
  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    for (let j = 0; j <= right.length; j += 1) {
      previous[j] = current[j];
    }
  }
  return previous[right.length];
}

export function shortenUrl(value) {
  try {
    const url = new URL(value);
    const text = url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '');
    return text.length > 72 ? `${text.slice(0, 72)}...` : text;
  } catch {
    return String(value || '');
  }
}

function cleanUrlForIndex(rawUrl) {
  try {
    const u = new URL(rawUrl);
    // Use hostname + decoded pathname only — never random query parameters (?fbclid=...)
    const host = u.hostname.replace(/^www\./i, '');
    const pathname = decodeURIComponent(u.pathname || '').replace(/\/$/, '');
    return `${host} ${pathname}`.replace(/[/_.-]+/g, ' ').trim();
  } catch {
    return String(rawUrl || '');
  }
}

export function highlightSegments(value, query) {
  const source = normalizeWithMap(value);
  const cleanQ = normalizeWithMap(query).normalized.trim();
  if (!cleanQ) return [{ text: source.text, match: false }];

  const idx = source.normalized.indexOf(cleanQ);
  if (idx === -1) return [{ text: source.text, match: false }];

  const start = source.positions[idx]?.start ?? 0;
  const end = source.positions[idx + cleanQ.length - 1]?.end ?? start;
  const parts = [];
  if (start > 0) parts.push({ text: source.text.slice(0, start), match: false });
  parts.push({ text: source.text.slice(start, end), match: true });
  if (end < source.text.length) parts.push({ text: source.text.slice(end), match: false });
  return parts;
}

const SKIP_KEYWORD_PATTERNS = [/^\d+\./, /^tools & links:?$/i, /^activities:?$/i, /^general cautions/i];

function isIndexableTopic(topic) {
  const t = String(topic || '').trim();
  if (!t) return false;
  return !SKIP_KEYWORD_PATTERNS.some((rx) => rx.test(t));
}

export function buildOmantriCatalog({ series = [], categories = [], rows = {} }) {
  const categoryToSeries = new Map();
  for (const s of series) {
    for (const cat of s.categories || []) {
      categoryToSeries.set(cat, s.label);
    }
  }

  const orderedCats = categories.length ? categories : Object.keys(rows || {});
  const documents = [];
  const keywordSet = new Set();

  for (const cat of orderedCats) {
    const list = rows[cat] || [];
    const seriesLabel = categoryToSeries.get(cat) || '';
    const byTopic = new Map();

    for (const item of list) {
      if (!item?.link) continue; // Search indexes actionable clickable links
      const topic = (item.topic || '').trim() || 'Resources';
      if (isIndexableTopic(item.topic)) keywordSet.add(item.topic.trim());

      if (!byTopic.has(topic)) {
        byTopic.set(topic, {
          id: `${cat}::${topic}`,
          series: seriesLabel,
          domain: cat,
          topic,
          resources: [],
          entries: [],
          descriptions: [],
        });
      }
      const doc = byTopic.get(topic);
      if (!doc.resources.includes(item.link)) {
        doc.resources.push(item.link);
        doc.entries.push({ href: item.link, desc: item.desc || '' });
      }
      if (item.desc && !doc.descriptions.includes(item.desc)) {
        doc.descriptions.push(item.desc);
      }
    }

    const domainTopics = [...byTopic.keys()].filter((t) => t !== 'Resources');
    for (const doc of byTopic.values()) {
      const relatedTopics = domainTopics.filter((t) => t !== doc.topic).slice(0, 6);
      const topicNorm = normalizeSearchValue(doc.topic);
      // Domain title alone (excluding generic series boilerplate)
      const domainNorm = normalizeSearchValue(doc.domain);
      const descNorm = normalizeSearchValue(doc.descriptions.join(' '));
      const urlNorm = normalizeSearchValue(doc.resources.map(cleanUrlForIndex).join(' '));

      const topicWords = tokenizeWords(topicNorm);
      const domainWords = tokenizeWords(domainNorm);
      const descWords = tokenizeWords(descNorm);
      const urlWords = tokenizeWords(urlNorm);

      documents.push({
        ...doc,
        relatedTopics,
        topicNorm,
        domainNorm,
        descNorm,
        urlNorm,
        topicWords,
        domainWords,
        descWords,
        urlWords,
        normalizedText: `${topicNorm} ${domainNorm} ${descNorm} ${urlNorm}`.trim(),
        phoneticText: phoneticQuery(`${doc.topic} ${doc.domain} ${doc.descriptions.join(' ')}`),
      });
    }
  }

  const phrases = new Set();
  const tokens = new Set();
  for (const doc of documents) {
    for (const field of [doc.topic, doc.domain]) {
      const norm = normalizeSearchValue(field);
      if (!norm) continue;
      phrases.add(norm);
      for (const t of tokenizeWords(norm)) {
        if (t.length >= 4) tokens.add(t);
      }
    }
  }

  const keywords = [...keywordSet].sort((a, b) => a.localeCompare(b));
  return { documents, keywords, phrases: [...phrases], tokens: [...tokens] };
}

function closestVocabularyTerm(value, vocabulary) {
  const norm = normalizeSearchValue(value);
  if (norm.length < 4) return '';
  let best = '';
  let bestDist = Infinity;
  const maxAllowedDist = norm.length <= 5 ? 1 : 2;

  for (const candidate of vocabulary) {
    if (norm[0] !== candidate[0]) continue;
    const lenDiff = Math.abs(candidate.length - norm.length);
    if (lenDiff > maxAllowedDist) continue;
    const dist = levenshtein(norm, candidate);
    if (dist > 0 && dist <= maxAllowedDist && dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function scoreDirectTermOnDoc(doc, term) {
  const isShort = term.length <= 3;

  // 1. Direct Topic match
  if (doc.topicWords.includes(term)) return 500;
  if (!isShort && doc.topicWords.some((w) => w.startsWith(term))) return 280;

  // 2. Direct Domain/Category title match
  if (doc.domainWords.includes(term)) return 190;
  if (!isShort && doc.domainWords.some((w) => w.startsWith(term))) return 130;

  // 3. Direct Resource Description match
  if (doc.descWords.includes(term)) return 160;
  if (!isShort && doc.descWords.some((w) => w.startsWith(term))) return 95;

  // 4. Clean URL host / path word match
  if (doc.urlWords.includes(term)) return 90;
  if (!isShort && doc.urlWords.some((w) => w.startsWith(term))) return 45;

  // 5. Sanskrit compound substring inside Topic / Desc / Domain (never inside short 1-3 char terms)
  if (!isShort) {
    if (doc.topicNorm.includes(term)) return 110;
    if (doc.descNorm.includes(term)) return 45;
    if (term.length >= 5 && doc.urlNorm.includes(term)) return 22;
  }

  return 0;
}

function scoreTermWithExpansions(doc, term) {
  const direct = scoreDirectTermOnDoc(doc, term);
  if (direct > 0) return direct;

  // Directional query expansion — check topic, desc, url, or domain
  const expanded = QUERY_EXPANSIONS[term];
  if (expanded) {
    let best = 0;
    for (const alt of expanded) {
      const altWords = tokenizeWords(alt);
      if (altWords.length === 1) {
        const w = altWords[0];
        if (doc.topicWords.includes(w)) best = Math.max(best, 150);
        else if (doc.descWords.includes(w)) best = Math.max(best, 80);
        else if (doc.domainWords.includes(w)) best = Math.max(best, 60);
        else if (doc.urlWords.includes(w)) best = Math.max(best, 40);
      } else {
        if (doc.topicNorm.includes(alt)) best = Math.max(best, 150);
        else if (doc.descNorm.includes(alt)) best = Math.max(best, 80);
        else if (doc.domainNorm.includes(alt)) best = Math.max(best, 60);
      }
    }
    if (best > 0) return best;
  }

  return 0;
}

function scoreAndRankDocs(docs, query) {
  const normQ = normalizeSearchValue(query);
  const terms = tokenizeWords(normQ);
  if (!terms.length) return docs.map((doc) => ({ doc, score: 1 }));

  const phraseExpansions = QUERY_EXPANSIONS[normQ];

  const scored = [];
  for (const doc of docs) {
    let termSum = 0;
    let matchedAll = true;
    for (const term of terms) {
      const s = scoreTermWithExpansions(doc, term);
      if (s <= 0) {
        matchedAll = false;
        break;
      }
      termSum += s;
    }

    if (!matchedAll && phraseExpansions) {
      for (const alt of phraseExpansions) {
        if (doc.topicNorm.includes(alt) || doc.descNorm.includes(alt) || doc.domainNorm.includes(alt)) {
          matchedAll = true;
          termSum = 120;
          break;
        }
      }
    }

    if (!matchedAll) continue;

    let boost = 0;
    if (doc.topicNorm === normQ) boost += 2500;
    else if (doc.topicNorm.startsWith(normQ) && normQ.length >= 3) boost += 400;
    else if (doc.topicNorm.includes(normQ) && normQ.length >= 4) boost += 220;

    if (doc.domainNorm.includes(normQ) && normQ.length >= 4) boost += 90;
    if (doc.descNorm.includes(normQ) && normQ.length >= 4) boost += 70;

    // Slight tie-breaker when multi-resource curated topics exist vs single generic link
    const linkBonus = Math.min(doc.resources.length, 15);
    scored.push({ doc, score: termSum + boost + linkBonus });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.doc.topic.localeCompare(b.doc.topic);
  });
  return scored;
}

export function sortEntriesByQuery(entries, query) {
  const list = Array.isArray(entries) ? entries : [];
  const normQ = normalizeSearchValue(query);
  const terms = tokenizeWords(normQ);
  if (!terms.length) return list;

  return [...list]
    .map((entry, originalIndex) => {
      const descText = normalizeSearchValue(entry.desc || '');
      const urlText = normalizeSearchValue(cleanUrlForIndex(entry.href || ''));
      let score = 0;
      for (const t of terms) {
        if (tokenizeWords(descText).includes(t)) score += 4;
        else if (t.length >= 4 && descText.includes(t)) score += 2;
        if (tokenizeWords(urlText).includes(t)) score += 3;
        else if (t.length >= 4 && urlText.includes(t)) score += 1;
      }
      return { entry, originalIndex, score };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.originalIndex - b.originalIndex))
    .map((x) => x.entry);
}

export function searchOmantriCatalog(catalog, { query = '', keyword = '' } = {}) {
  const cleanQ = String(query || '').trim();
  const cleanK = String(keyword || '').trim();
  if (!cleanQ && !cleanK) {
    return { active: false, items: [], matchMode: 'none', effectiveQuery: '', phoneticLabel: '' };
  }

  const pool = cleanK
    ? catalog.documents.filter((doc) => doc.topic.toLowerCase() === cleanK.toLowerCase())
    : catalog.documents;

  if (!cleanQ) {
    return { active: true, items: pool, matchMode: 'keyword', effectiveQuery: cleanK, phoneticLabel: '' };
  }

  const direct = scoreAndRankDocs(pool, cleanQ);
  if (direct.length) {
    return {
      active: true,
      items: direct.map((x) => x.doc),
      matchMode: 'exact',
      effectiveQuery: cleanQ,
      phoneticLabel: '',
    };
  }

  // Strict typo-correction fallback
  const normQ = normalizeSearchValue(cleanQ);
  const correctedTokens = tokenizeWords(normQ).map((tok) => closestVocabularyTerm(tok, catalog.tokens) || tok);
  const corrected = correctedTokens.join(' ');
  if (corrected && corrected !== normQ) {
    const correctedMatches = scoreAndRankDocs(pool, corrected);
    if (correctedMatches.length) {
      return {
        active: true,
        items: correctedMatches.map((x) => x.doc),
        matchMode: 'spelling',
        effectiveQuery: corrected,
        phoneticLabel: '',
      };
    }
  }

  // Phonetic fallback
  const pQuery = phoneticQuery(cleanQ);
  const compact = pQuery.replace(/\s+/g, '');
  if (normQ.length >= 4 && compact.length >= 2) {
    const qWords = pQuery.split(/\s+/).filter(Boolean);
    const phoneticMatches = pool
      .map((doc) => {
        const topicPhon = phoneticTokens(doc.topic);
        const bodyPhon = phoneticTokens(`${doc.domain} ${doc.descriptions.join(' ')}`);
        let score = 0;
        for (const qw of qWords) {
          if (topicPhon.some((dt) => dt === qw)) score += 200;
          else if (topicPhon.some((dt) => qw.length >= 3 && (dt.startsWith(qw) || levenshtein(dt, qw) <= 1))) score += 100;
          else if (bodyPhon.some((dt) => dt === qw)) score += 50;
        }
        return { doc, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    if (phoneticMatches.length) {
      return {
        active: true,
        items: phoneticMatches.map((x) => x.doc),
        matchMode: 'phonetic',
        effectiveQuery: cleanQ,
        phoneticLabel: phoneticMatches[0].doc.topic || cleanQ,
      };
    }
  }

  return { active: true, items: [], matchMode: 'exact', effectiveQuery: cleanQ, phoneticLabel: '' };
}
