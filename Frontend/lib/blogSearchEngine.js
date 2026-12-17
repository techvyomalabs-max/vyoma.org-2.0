import { foldForSearch, normalizeSearchQuery, editDistance } from './searchEngine.js';

// Curated Vyoma Knowledge Hub vocabulary so domain & Sanskrit terms always have
// strong typo-correction targets even on partial subsets.
const BLOG_DOMAIN_VOCABULARY = [
  'sanskrit', 'samskritam', 'samskrtam', 'vyoma', 'gurukulam', 'bala', 'children', 'kids',
  'panchatantra', 'stories', 'story', 'amarakosha', 'vocabulary', 'sung',
  'gandharvaveda', 'music', 'dance', 'dhanurveda', 'warfare', 'archery', 'wisdom',
  'iks', 'indian', 'knowledge', 'systems', 'symbolism', 'vahana', 'lion', 'goddess',
  'guru', 'purnima', 'panchaka', 'yoga', 'ashtanga', 'astanga', 'ramanavami', 'rama',
  'mahasivaratri', 'mahashivaratri', 'shivaratri', 'bhishma', 'bhisma', 'ashtami',
  'rathasaptami', 'surya', 'sun', 'ganapati', 'ganapathi', 'ganesha', 'ganesa', 'vinayaka',
  'puja', 'pooja', 'medicinal', 'leaves', 'herbs', 'ayurveda', 'raksha', 'bandhan', 'rakhi',
  'festivals', 'festival', 'rigveda', 'vedas', 'spiritual', 'culture', 'heritage', 'online',
];

const BLOG_SYNONYMS = {
  sanskrit: ['samskritam', 'samskrtam', 'amarakosha', 'vyakarana', 'language'],
  samskrit: ['sanskrit', 'samskritam', 'samskrtam'],
  samskritam: ['sanskrit', 'samskrtam'],
  samskrtam: ['sanskrit', 'samskritam'],
  samskrt: ['sanskrit', 'samskritam', 'samskrtam'],
  language: ['sanskrit', 'samskritam', 'amarakosha'],
  grammar: ['amarakosha', 'sanskrit', 'vyakarana'],
  vocabulary: ['amarakosha', 'sung', 'memorize'],
  dictionary: ['amarakosha', 'sung'],
  song: ['sung', 'amarakosha', 'gandharvaveda', 'music'],
  sing: ['sung', 'amarakosha', 'gandharvaveda'],
  singing: ['sung', 'amarakosha', 'gandharvaveda'],
  kids: ['children', 'bala', 'gurukulam', 'panchatantra', 'stories'],
  child: ['children', 'bala', 'gurukulam', 'panchatantra'],
  children: ['bala', 'gurukulam', 'panchatantra', 'stories'],
  school: ['gurukulam', 'bala', 'children'],
  story: ['panchatantra', 'stories', 'symbolism'],
  stories: ['panchatantra', 'children', 'symbolism'],
  fable: ['panchatantra', 'stories'],
  moral: ['panchatantra', 'stories', 'virtue'],
  music: ['gandharvaveda', 'dance', 'sung', 'art'],
  dance: ['gandharvaveda', 'music', 'natya'],
  war: ['dhanurveda', 'warfare', 'bhishma'],
  warfare: ['dhanurveda', 'wisdom', 'warrior'],
  archery: ['dhanurveda', 'warfare'],
  weapon: ['dhanurveda', 'warfare'],
  martial: ['dhanurveda', 'warfare'],
  warrior: ['bhishma', 'dhanurveda'],
  ganesha: ['ganapati', 'ganapathi', 'ganesa', 'vinayaka', 'ganeshachaturthi'],
  ganesh: ['ganapati', 'ganapathi', 'ganesa', 'vinayaka', 'ganeshachaturthi'],
  ganapathi: ['ganapati', 'ganesa', 'vinayaka'],
  ganapati: ['ganapathi', 'ganesa', 'vinayaka', 'leaves'],
  vinayaka: ['ganapati', 'ganesa', 'heramba'],
  shiva: ['mahasivaratri', 'mahashivaratri'],
  siva: ['mahasivaratri', 'mahashivaratri'],
  shivaratri: ['mahasivaratri', 'mahashivaratri'],
  mahashivaratri: ['mahasivaratri'],
  ram: ['ramanavami', 'rama'],
  rama: ['ramanavami', 'ramayana'],
  ramayana: ['ramanavami'],
  rakhi: ['raksha', 'bandhan', 'gift'],
  gift: ['raksha', 'bandhan', 'year'],
  teacher: ['guru', 'purnima', 'panchaka'],
  teachers: ['guru', 'purnima', 'panchaka'],
  guru: ['purnima', 'panchaka', 'gurukulam'],
  sun: ['rathasaptami', 'surya'],
  surya: ['rathasaptami', 'gratitude'],
  herb: ['medicinal', 'leaves', 'ganesa'],
  herbs: ['medicinal', 'leaves', 'ganesa'],
  plant: ['medicinal', 'leaves'],
  plants: ['medicinal', 'leaves'],
  leaves: ['medicinal', 'ganesa', 'puja'],
  medicine: ['medicinal', 'leaves', 'ayurveda'],
  ayurveda: ['medicinal', 'leaves', 'yoga'],
  health: ['yoga', 'medicinal', 'ashtanga', 'rathasaptami'],
  fitness: ['yoga', 'ashtanga'],
  meditation: ['yoga', 'ashtanga', 'awakening'],
  wellness: ['yoga', 'ashtanga', 'awakening'],
  lion: ['vahana', 'goddess', 'symbolism'],
  goddess: ['lion', 'vahana', 'symbolism'],
  devi: ['goddess', 'lion', 'vahana', 'symbolism'],
  durga: ['goddess', 'lion', 'vahana'],
  festival: ['raksha', 'bandhan', 'ramanavami', 'mahasivaratri', 'rathasaptami', 'ganesa', 'bhisma', 'purnima'],
  festivals: ['raksha', 'bandhan', 'ramanavami', 'mahasivaratri', 'rathasaptami', 'ganesa', 'bhisma'],
  puja: ['ganesa', 'leaves', 'purnima', 'mahasivaratri'],
  pooja: ['ganesa', 'leaves', 'purnima', 'mahasivaratri'],
  science: ['iks', 'gandharvaveda', 'dhanurveda', 'indian', 'knowledge'],
  heritage: ['iks', 'culture', 'tradition', 'indian', 'knowledge'],
  culture: ['iks', 'tradition', 'symbolism', 'festivals'],
  religion: ['symbolism', 'festival', 'spiritual', 'goddess'],
  spirituality: ['rathasaptami', 'yoga', 'guru', 'awakening'],
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'to', 'of', 'in', 'for', 'on',
  'with', 'at', 'by', 'from', 'about', 'how', 'what', 'who', 'where', 'when', 'why', 'can',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'do', 'does', 'did', 'get', 'find', 'show',
  'tell', 'want', 'need', 'and', 'or', 'its', 'it', 'this', 'that', 'these', 'those', 'into',
]);

const CURATED_AI_TOPICS = [
  { label: 'Sanskrit For Children', query: 'children' },
  { label: 'Panchatantra Stories', query: 'Panchatantra' },
  { label: 'Indian Knowledge Systems', query: 'IKS' },
  { label: 'Yoga & Wellness', query: 'Yoga' },
  { label: 'Festivals & Symbolism', query: 'Symbolism' },
  { label: 'Medicinal Herbs & Puja', query: 'Medicinal Leaves' },
  { label: 'Amarakosha & Memory', query: 'Amarakosha' },
  { label: 'Ganapati Mysteries', query: 'Ganapati' },
];

export function stripHtml(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&rsquo;|&lsquo;|&#8217;|&#8216;/gi, "'")
    .replace(/&rdquo;|&ldquo;|&#8220;|&#8221;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// Handles IAST diacritic folding plus common Indian English / Sanskrit transliteration variants
// (e.g., sh <-> s, ee <-> i, oo <-> u, aa <-> a, samskrtam <-> sanskritam, pooja <-> puja).
export function phoneticFold(text) {
  const base = foldForSearch(text);
  if (!base) return '';
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/samskrt/g, 'sanskrit')
    .replace(/sanskrt/g, 'sanskrit')
    .replace(/samskr/g, 'sanskr')
    .replace(/sh/g, 's')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeBlogText(folded) {
  if (!folded) return [];
  return folded
    .split(/[^a-z0-9\u0900-\u097f\u0b80-\u0bff]+/i)
    .filter((t) => t.length >= 2);
}

function getBodyText(post) {
  if (typeof post?.bodyText === 'string') return post.bodyText;
  return stripHtml(post?.body || '');
}

function normalizePostRecord(post) {
  const title = typeof post?.title === 'string' ? post.title : '';
  const excerpt = typeof post?.excerpt === 'string' ? post.excerpt : '';
  const slug = typeof post?.slug === 'string' ? post.slug : '';
  const categories = Array.isArray(post?.categories) ? post.categories.filter(Boolean) : [];
  const tags = Array.isArray(post?.tags) ? post.tags.filter(Boolean) : [];
  const bodyText = getBodyText(post);
  const taxText = [...categories, ...tags, slug.replace(/-/g, ' ')].join(' ');

  return {
    post,
    title,
    excerpt,
    slug,
    categories,
    tags,
    foldedTitle: foldForSearch(title),
    phonTitle: phoneticFold(title),
    titleTokens: tokenizeBlogText(foldForSearch(title)),
    titlePhonTokens: tokenizeBlogText(phoneticFold(title)),
    foldedTax: foldForSearch(taxText),
    phonTax: phoneticFold(taxText),
    taxTokens: tokenizeBlogText(foldForSearch(taxText)),
    taxPhonTokens: tokenizeBlogText(phoneticFold(taxText)),
    foldedExcerpt: foldForSearch(excerpt),
    phonExcerpt: phoneticFold(excerpt),
    excerptTokens: tokenizeBlogText(foldForSearch(excerpt)),
    foldedBody: foldForSearch(bodyText),
    phonBody: phoneticFold(bodyText),
    bodyTokens: tokenizeBlogText(foldForSearch(bodyText)),
  };
}

export function buildBlogVocabulary(posts = []) {
  const entries = new Map();

  const register = (word, weight, isPrimary = false) => {
    if (!word || word.length < 3 || STOP_WORDS.has(word)) return;
    const prev = entries.get(word);
    if (prev) {
      prev.weight += weight;
      if (isPrimary) prev.isPrimary = true;
    } else {
      entries.set(word, { word, phon: phoneticFold(word), weight, isPrimary });
    }
  };

  for (const w of BLOG_DOMAIN_VOCABULARY) {
    register(foldForSearch(w), 6, true);
  }

  for (const post of posts) {
    if (!post) continue;
    for (const w of tokenizeBlogText(foldForSearch(post.title || ''))) {
      register(w, 8, true);
    }
    for (const cat of post.categories || []) {
      for (const w of tokenizeBlogText(foldForSearch(cat))) register(w, 7, true);
    }
    for (const tag of post.tags || []) {
      for (const w of tokenizeBlogText(foldForSearch(tag))) register(w, 6, true);
    }
    for (const w of tokenizeBlogText(foldForSearch((post.slug || '').replace(/-/g, ' ')))) {
      register(w, 5, true);
    }
    for (const w of tokenizeBlogText(foldForSearch(post.excerpt || ''))) {
      register(w, 2, false);
    }
    for (const w of tokenizeBlogText(foldForSearch(getBodyText(post)))) {
      register(w, 0.4, false);
    }
  }

  return entries;
}

function findBestTokenCorrection(tok, vocabEntries) {
  if (!tok || tok.length < 3 || STOP_WORDS.has(tok)) return null;
  if (vocabEntries.has(tok)) return null;

  const phonTok = phoneticFold(tok);

  // If the phonetic key matches an exact primary vocab word (e.g. "bheeshma" -> "bhisma"),
  // prefer that exact phonetic twin as canonical suggestion if helpful, else treat cleanly.
  let best = null;
  let bestRank = -Infinity;
  const maxDist = tok.length >= 6 ? 2 : 1;

  for (const entry of vocabEntries.values()) {
    const candidate = entry.word;
    const distRaw = Math.abs(candidate.length - tok.length) <= maxDist ? editDistance(tok, candidate, maxDist) : maxDist + 1;
    const distPhon = Math.abs(entry.phon.length - phonTok.length) <= maxDist ? editDistance(phonTok, entry.phon, maxDist) : maxDist + 1;
    const dist = Math.min(distRaw, distPhon);
    if (dist > maxDist) continue;

    // Preserve prefix words like "sansk" -> wait: only skip if it's already a prefix of multiple words
    // whereas "snask" is NOT a prefix and gets auto-corrected!
    const sameStart = candidate[0] === tok[0] ? 12 : 0;
    const sameEnd = candidate[candidate.length - 1] === tok[tok.length - 1] ? 4 : 0;
    const primaryBoost = entry.isPrimary ? 10 : 0;
    const phonExactBoost = entry.phon === phonTok ? 20 : 0;
    const rank = phonExactBoost - dist * 22 + sameStart + sameEnd + primaryBoost + Math.min(entry.weight, 16);

    if (rank > bestRank) {
      bestRank = rank;
      best = candidate;
    }
  }

  return best && best !== tok ? best : null;
}

export function autoCorrectBlogQuery(posts, rawQuery) {
  const normalized = normalizeSearchQuery(rawQuery);
  if (!normalized) return { correctedQuery: '', corrections: [], wasCorrected: false };

  const folded = foldForSearch(normalized);
  const tokens = tokenizeBlogText(folded);
  if (tokens.length === 0) return { correctedQuery: normalized, corrections: [], wasCorrected: false };

  const vocabEntries = buildBlogVocabulary(posts);
  const vocabList = [...vocabEntries.values()];

  // First check 2-token compound Sanskrit words written with a space or typo (e.g., "maha shivratri", "ram navmi")
  if (tokens.length === 2) {
    const joined = tokens.join('');
    if (vocabEntries.get(joined)?.isPrimary) {
      return {
        correctedQuery: joined,
        corrections: [{ from: normalized, to: joined }],
        wasCorrected: true,
      };
    }
    const bestJoined = findBestTokenCorrection(joined, vocabEntries);
    if (bestJoined && vocabEntries.get(bestJoined)?.isPrimary) {
      return {
        correctedQuery: bestJoined,
        corrections: [{ from: normalized, to: bestJoined }],
        wasCorrected: true,
      };
    }
  }

  const corrections = [];
  const fixedTokens = [];

  for (const tok of tokens) {
    if (tok.length < 3 || STOP_WORDS.has(tok) || vocabEntries.has(tok)) {
      fixedTokens.push(tok);
      continue;
    }

    // Do not rewrite a clean partial typing prefix (like "amarak" or "panchat") that already starts a primary word.
    const isCleanPrefix =
      tok.length >= 3 &&
      vocabList.some((v) => v.isPrimary && v.word.startsWith(tok));
    if (isCleanPrefix) {
      fixedTokens.push(tok);
      continue;
    }

    const best = findBestTokenCorrection(tok, vocabEntries);
    if (best && best !== tok) {
      corrections.push({ from: tok, to: best });
      fixedTokens.push(best);
    } else {
      fixedTokens.push(tok);
    }
  }

  // Also check adjacent split-word typos (e.g., "ram navmi" -> "ramanavami", "maha shivratri" -> "mahasivaratri")
  if (corrections.length === 0 && fixedTokens.length === 2) {
    const joined = fixedTokens.join('');
    const bestJoined = findBestTokenCorrection(joined, vocabEntries);
    if (bestJoined) {
      return {
        correctedQuery: bestJoined,
        corrections: [{ from: normalized, to: bestJoined }],
        wasCorrected: true,
      };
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

function tokenBestFieldHit(tok, phonTok, tokensList, phonTokensList, allowFuzzy = true) {
  if (!tok) return null;

  for (let i = 0; i < tokensList.length; i += 1) {
    const word = tokensList[i];
    const pWord = phonTokensList ? phonTokensList[i] : word;
    if (word === tok || pWord === phonTok) return { kind: 'exact', mult: 1.0 };
  }

  for (let i = 0; i < tokensList.length; i += 1) {
    const word = tokensList[i];
    const pWord = phonTokensList ? phonTokensList[i] : word;
    if (
      (tok.length >= 3 && (word.startsWith(tok) || pWord.startsWith(phonTok))) ||
      (word.includes(tok) && tok.length >= 4) ||
      (pWord.includes(phonTok) && phonTok.length >= 4)
    ) {
      return { kind: 'prefix', mult: 0.72 };
    }
  }

  if (allowFuzzy && tok.length >= 4) {
    const maxDist = tok.length >= 7 ? 2 : 1;
    for (let i = 0; i < tokensList.length; i += 1) {
      const word = tokensList[i];
      const pWord = phonTokensList ? phonTokensList[i] : word;
      if (Math.abs(word.length - tok.length) <= maxDist && editDistance(tok, word, maxDist) <= maxDist) {
        return { kind: 'fuzzy', mult: 0.48 };
      }
      if (Math.abs(pWord.length - phonTok.length) <= maxDist && editDistance(phonTok, pWord, maxDist) <= maxDist) {
        return { kind: 'fuzzy', mult: 0.45 };
      }
    }
  }

  return null;
}

function scoreNormalizedPost(rec, rawQuery, idx = 0) {
  const foldedQuery = foldForSearch(rawQuery);
  const phonQuery = phoneticFold(rawQuery);
  if (!foldedQuery) return null;

  const rawTokens = tokenizeBlogText(foldedQuery);
  const contentTokens = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const activeTokens = contentTokens.length > 0 ? contentTokens : rawTokens;

  let score = 0;
  let matchKind = null;
  let fuzzyHits = 0;
  let strongHits = 0;

  // 1. Exact & Phonetic Phrase Scoring
  if (rec.foldedTitle === foldedQuery || rec.phonTitle === phonQuery) {
    score += 42;
    matchKind = 'Exact Title';
    strongHits += 1;
  } else if (rec.foldedTitle.includes(foldedQuery) || (phonQuery && rec.phonTitle.includes(phonQuery))) {
    score += 24;
    matchKind = 'Title Match';
    strongHits += 1;
  }

  if (rec.foldedTax.includes(foldedQuery) || (phonQuery && rec.phonTax.includes(phonQuery))) {
    score += 15;
    if (!matchKind) matchKind = 'Category & Tag';
    strongHits += 1;
  }

  if (rec.foldedExcerpt.includes(foldedQuery) || (phonQuery && rec.phonExcerpt.includes(phonQuery))) {
    score += 9;
    if (!matchKind) matchKind = 'Summary Match';
  }

  if (rec.foldedBody.includes(foldedQuery) || (phonQuery && rec.phonBody.includes(phonQuery))) {
    score += 6;
    if (!matchKind) matchKind = 'Article Content';
  }

  // 2. Per-Token Scoring with Typo Tolerance
  if (activeTokens.length > 0) {
    let matchedTokenCount = 0;
    for (const tok of activeTokens) {
      const pTok = phoneticFold(tok);
      const tHit = tokenBestFieldHit(tok, pTok, rec.titleTokens, rec.titlePhonTokens, true);
      const xHit = tokenBestFieldHit(tok, pTok, rec.taxTokens, rec.taxPhonTokens, true);
      const eHit = tokenBestFieldHit(tok, pTok, rec.excerptTokens, null, true);
      const bHit = tokenBestFieldHit(tok, pTok, rec.bodyTokens, null, tok.length >= 5);

      let tokenMatched = false;
      if (tHit) {
        score += 11 * tHit.mult;
        tokenMatched = true;
        if (tHit.kind === 'fuzzy') fuzzyHits += 1;
        else strongHits += 1;
        if (!matchKind) matchKind = tHit.kind === 'fuzzy' ? 'Fuzzy Title Match' : 'Title Match';
      }
      if (xHit) {
        score += 7.5 * xHit.mult;
        tokenMatched = true;
        if (xHit.kind === 'fuzzy') fuzzyHits += 1;
        else strongHits += 1;
        if (!matchKind) matchKind = xHit.kind === 'fuzzy' ? 'Fuzzy Topic Match' : 'Topic Match';
      }
      if (eHit) {
        score += 4.5 * eHit.mult;
        tokenMatched = true;
        if (eHit.kind === 'fuzzy') fuzzyHits += 1;
        if (!matchKind) matchKind = eHit.kind === 'fuzzy' ? 'Fuzzy Match' : 'Summary Match';
      }
      if (bHit) {
        score += 2.2 * bHit.mult;
        tokenMatched = true;
        if (bHit.kind === 'fuzzy') fuzzyHits += 1;
        if (!matchKind) matchKind = bHit.kind === 'fuzzy' ? 'Fuzzy Content Match' : 'Article Content';
      }
      if (tokenMatched) matchedTokenCount += 1;
    }

    if (activeTokens.length > 1) {
      if (matchedTokenCount === activeTokens.length) {
        score += 10;
      } else if (matchedTokenCount === 0) {
        // Defer to synonym expansion below before failing
      } else if (matchedTokenCount < Math.ceil(activeTokens.length * 0.5)) {
        // Penalize weak single-word overlaps in long queries so tight matches stay clear
        score *= 0.45;
      }
    }
  }

  // 3. Semantic Synonym / AI Intent Expansion
  const expanded = new Set();
  for (const tok of activeTokens) {
    const syns = BLOG_SYNONYMS[tok] || BLOG_SYNONYMS[phoneticFold(tok)];
    if (syns) syns.forEach((s) => expanded.add(s));
  }
  if (expanded.size > 0) {
    for (const syn of expanded) {
      if (rec.foldedTitle.includes(syn) || rec.phonTitle.includes(syn)) {
        score += 5.5;
        if (!matchKind) matchKind = 'AI Intent Match';
      } else if (rec.foldedTax.includes(syn) || rec.phonTax.includes(syn)) {
        score += 4;
        if (!matchKind) matchKind = 'AI Topic Match';
      } else if (rec.foldedExcerpt.includes(syn) || rec.foldedBody.includes(syn)) {
        score += 2;
        if (!matchKind) matchKind = 'AI Related';
      }
    }
  }

  if (score < 1.5) return null;

  return {
    post: rec.post,
    score,
    matchKind: matchKind || 'Relevant',
    usedFuzzyOnly: strongHits === 0 && fuzzyHits > 0,
    idx,
  };
}

export function recommendBlogPosts(posts = [], { query = '', matchedPosts = [], limit = 3 } = {}) {
  const list = Array.isArray(posts) ? posts : [];
  if (list.length === 0) return [];

  const matchedSlugs = new Set(matchedPosts.map((p) => p.slug));
  const pool = list.filter((p) => p && !matchedSlugs.has(p.slug));
  const candidates = pool.length > 0 ? pool : list;

  const interestCats = new Set();
  const interestTags = new Set();
  for (const p of matchedPosts) {
    (p.categories || []).forEach((c) => interestCats.add(c));
    (p.tags || []).forEach((t) => interestTags.add(foldForSearch(t)));
  }

  const normalizedQuery = normalizeSearchQuery(query);
  const foldedQuery = foldForSearch(normalizedQuery);
  const tokens = tokenizeBlogText(foldedQuery).filter((t) => !STOP_WORDS.has(t));
  const expanded = new Set();
  for (const tok of tokens) {
    const syns = BLOG_SYNONYMS[tok];
    if (syns) syns.forEach((s) => expanded.add(s));
  }

  const scored = candidates.map((post, idx) => {
    let recScore = 0;
    let reason = 'Recommended Sanskrit Read';

    const sharedCat = (post.categories || []).find((c) => interestCats.has(c));
    if (sharedCat) {
      recScore += 10;
      reason = `More in ${sharedCat}`;
    }

    const sharedTag = (post.tags || []).find((t) => interestTags.has(foldForSearch(t)));
    if (sharedTag) {
      recScore += 7;
      if (!sharedCat) reason = `Related to #${sharedTag}`;
    }

    const rec = normalizePostRecord(post);
    for (const syn of expanded) {
      if (rec.foldedTitle.includes(syn) || rec.foldedTax.includes(syn) || rec.foldedExcerpt.includes(syn)) {
        recScore += 6;
        if (!sharedCat && !sharedTag) reason = 'AI Topic Pick';
      }
    }

    for (const tok of tokens) {
      if (tok.length >= 3 && (rec.foldedTitle.includes(tok) || rec.foldedExcerpt.includes(tok))) {
        recScore += 4;
      }
    }

    if (post.featuredImage) recScore += 1.5;
    if ((post.categories || []).length > 0) recScore += 1;

    return { post, recScore, reason, idx };
  });

  scored.sort((a, b) => b.recScore - a.recScore || a.idx - b.idx);
  return scored.slice(0, limit).map(({ post, reason }) => ({
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    categories: post.categories || [],
    featuredImage: post.featuredImage || null,
    reason,
  }));
}

export function predictBlogQueries(posts = [], categories = [], rawQuery = '', maxPredictions = 5) {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) {
    return CURATED_AI_TOPICS.slice(0, 5).map((t) => ({
      text: t.query,
      label: t.label,
      type: 'curated',
    }));
  }

  const folded = foldForSearch(q);
  const phon = phoneticFold(q);
  const seen = new Set();
  const predictions = [];

  const pushPred = (text, label, type, score) => {
    const key = foldForSearch(text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    predictions.push({ text, label: label || text, type, score });
  };

  // 1. Typo correction suggestion right at the top when typing misses vocab
  const autoFix = autoCorrectBlogQuery(posts, q);
  if (autoFix.wasCorrected && foldForSearch(autoFix.correctedQuery) !== folded) {
    pushPred(autoFix.correctedQuery, autoFix.correctedQuery, 'correction', 100);
  } else {
    // Prefix-tolerant typo prediction while user is mid-word (e.g. "snask" -> "sanskrit")
    const rawToks = tokenizeBlogText(folded);
    if (rawToks.length === 1 && rawToks[0].length >= 4) {
      const tok = rawToks[0];
      const vocab = buildBlogVocabulary(posts);
      const hasExactPrefix = [...vocab.values()].some((v) => v.isPrimary && v.word.startsWith(tok));
      if (!hasExactPrefix) {
        let bestPrefWord = null;
        let bestPrefRank = -Infinity;
        for (const entry of vocab.values()) {
          if (!entry.isPrimary || entry.word.length < tok.length) continue;
          const pref1 = entry.word.slice(0, tok.length);
          const pref2 = entry.word.slice(0, Math.min(entry.word.length, tok.length + 1));
          const d = Math.min(editDistance(tok, pref1, 1), editDistance(tok, pref2, 1));
          if (d <= 1) {
            const rank = (entry.word[0] === tok[0] ? 10 : 0) - d * 15 + Math.min(entry.weight, 15);
            if (rank > bestPrefRank) {
              bestPrefRank = rank;
              bestPrefWord = entry.word;
            }
          }
        }
        if (bestPrefWord) {
          pushPred(bestPrefWord, bestPrefWord, 'correction', 96);
        }
      }
    }
  }

  // 2. Category completions (what user is about to search)
  for (const cat of categories || []) {
    const fc = foldForSearch(cat);
    const pc = phoneticFold(cat);
    if (fc.startsWith(folded) || pc.startsWith(phon)) {
      pushPred(cat, cat, 'category', 88);
    } else if (fc.includes(folded) || pc.includes(phon)) {
      pushPred(cat, cat, 'category', 72);
    }
  }

  // 3. Semantic intent expansions (AI topic completions for partial keywords)
  const tokens = tokenizeBlogText(folded).filter((t) => !STOP_WORDS.has(t));
  for (const tok of tokens) {
    const syns = BLOG_SYNONYMS[tok] || BLOG_SYNONYMS[phoneticFold(tok)];
    if (syns) {
      syns.slice(0, 3).forEach((s, i) => pushPred(s, s, 'intent', 66 - i));
    }
  }

  // 4. Tag & Post title smart completions
  for (const post of posts || []) {
    for (const tag of post.tags || []) {
      const ft = foldForSearch(tag);
      const pt = phoneticFold(tag);
      if (ft.startsWith(folded) || pt.startsWith(phon)) {
        pushPred(tag, tag, 'tag', 76);
      } else if (ft.includes(folded) || pt.includes(phon)) {
        pushPred(tag, tag, 'tag', 60);
      }
    }

    const title = post.title || '';
    const fTitle = foldForSearch(title);
    const pTitle = phoneticFold(title);
    if (fTitle.startsWith(folded) || pTitle.startsWith(phon)) {
      pushPred(title, title, 'title', 84);
    } else if (fTitle.includes(folded) || pTitle.includes(phon)) {
      pushPred(title, title, 'title', 64);
    } else if (tokens.length === 1 && tokens[0].length >= 3) {
      // Single-word prefix inside title -> propose crisp 2-word title completion
      const words = title.split(/\s+/);
      for (let i = 0; i < words.length; i += 1) {
        const fw = foldForSearch(words[i]);
        const pw = phoneticFold(words[i]);
        if (fw.startsWith(tokens[0]) || pw.startsWith(phoneticFold(tokens[0]))) {
          const phrase = words.slice(i, Math.min(words.length, i + 2)).join(' ').replace(/[?:.,!]+$/, '');
          if (phrase.length >= 3) pushPred(phrase, phrase, 'phrase', 70);
          break;
        }
      }
    }
  }

  predictions.sort((a, b) => b.score - a.score);
  return predictions.slice(0, maxPredictions).map(({ text, label, type }) => ({ text, label, type }));
}

export function searchBlogPostsSmart(
  posts = [],
  rawQuery = '',
  { category = null, tag = null, literal = false } = {}
) {
  const list = Array.isArray(posts) ? posts.filter(Boolean) : [];
  let scoped = list;
  if (category) scoped = scoped.filter((p) => p.categories?.includes(category));
  if (tag) scoped = scoped.filter((p) => p.tags?.includes(tag));

  const query = normalizeSearchQuery(rawQuery);
  if (!query) {
    return {
      query: '',
      effectiveQuery: '',
      correctedFrom: null,
      correctedTo: null,
      corrections: [],
      autoCorrected: false,
      didYouMean: null,
      unfilteredCount: scoped.length,
      items: scoped,
      matchMeta: {},
      recommendations: recommendBlogPosts(list, { limit: 3 }),
      relatedTopics: CURATED_AI_TOPICS.slice(0, 5).map((t) => t.query),
    };
  }

  const runRanked = (targetList, qStr) => {
    const normalized = targetList.map((p) => normalizePostRecord(p));
    const scored = [];
    normalized.forEach((rec, idx) => {
      const hit = scoreNormalizedPost(rec, qStr, idx);
      if (hit) scored.push(hit);
    });
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
    return scored;
  };

  let scored = runRanked(scoped, query);
  let effectiveQuery = query;
  let correctedFrom = null;
  let correctedTo = null;
  let corrections = [];
  let autoCorrected = false;
  let didYouMean = null;

  if (!literal) {
    const autoFix = autoCorrectBlogQuery(list, query);

    if (scored.length === 0 && autoFix.wasCorrected) {
      const fixedScored = runRanked(scoped, autoFix.correctedQuery);
      if (fixedScored.length > 0) {
        scored = fixedScored;
        effectiveQuery = autoFix.correctedQuery;
        correctedFrom = query;
        correctedTo = autoFix.correctedQuery;
        corrections = autoFix.corrections;
        autoCorrected = true;
      }
    } else if (autoFix.wasCorrected && foldForSearch(autoFix.correctedQuery) !== foldForSearch(query)) {
      const fixedScored = runRanked(scoped, autoFix.correctedQuery);
      // If direct hits only came from fuzzy tolerances or had fewer results, auto-correct or offer Did You Mean
      const allFuzzy = scored.length > 0 && scored.every((s) => s.usedFuzzyOnly);
      if (allFuzzy && fixedScored.length >= scored.length) {
        scored = fixedScored;
        effectiveQuery = autoFix.correctedQuery;
        correctedFrom = query;
        correctedTo = autoFix.correctedQuery;
        corrections = autoFix.corrections;
        autoCorrected = true;
      } else if (fixedScored.length > scored.length) {
        didYouMean = autoFix.correctedQuery;
      }
    }
  }

  const items = scored.map((s) => s.post);
  const matchMeta = {};
  for (const s of scored) {
    matchMeta[s.post.slug] = {
      score: Math.round(s.score * 10) / 10,
      reason: s.matchKind,
    };
  }

  // Compute how many results exist across ALL categories if category narrowed results to 0
  let unfilteredCount = items.length;
  if (items.length === 0 && (category || tag)) {
    const allHit = runRanked(list, effectiveQuery);
    unfilteredCount = allHit.length;
  }

  const recommendations = recommendBlogPosts(list, {
    query: effectiveQuery,
    matchedPosts: items.slice(0, 6),
    limit: 3,
  });

  // Derive smart related topic pills
  const topicSet = new Set();
  for (const p of items.slice(0, 5)) {
    (p.categories || []).forEach((c) => {
      if (c !== category) topicSet.add(c);
    });
  }
  const activeTokens = tokenizeBlogText(foldForSearch(effectiveQuery));
  for (const tok of activeTokens) {
    const syns = BLOG_SYNONYMS[tok] || BLOG_SYNONYMS[phoneticFold(tok)];
    if (syns) syns.slice(0, 2).forEach((s) => topicSet.add(s));
  }
  for (const t of CURATED_AI_TOPICS) {
    if (topicSet.size >= 5) break;
    topicSet.add(t.query);
  }

  return {
    query,
    effectiveQuery,
    correctedFrom,
    correctedTo,
    corrections,
    autoCorrected,
    didYouMean,
    unfilteredCount,
    items,
    matchMeta,
    recommendations,
    relatedTopics: [...topicSet].slice(0, 5),
  };
}

export function suggestBlogSearch(posts = [], categories = [], rawQuery = '', { category = null } = {}) {
  const q = normalizeSearchQuery(rawQuery);
  const predictions = predictBlogQueries(posts, categories, q, 5);

  if (!q) {
    return {
      query: '',
      correctedFrom: null,
      correctedTo: null,
      autoCorrected: false,
      didYouMean: null,
      predictions,
      articles: recommendBlogPosts(posts, { limit: 4 }).map((r) => ({
        slug: r.slug,
        title: r.title,
        category: r.categories?.[0] || null,
        excerpt: r.excerpt,
        reason: r.reason,
      })),
      total: posts.length,
    };
  }

  let searchRes = searchBlogPostsSmart(posts, q, { category });

  // When user is mid-typing a misspelled prefix (e.g., "snask" -> "sanskrit"),
  // serve live predicted-fix matches immediately in the dropdown instead of 0 matches.
  if (searchRes.items.length === 0 && predictions[0]?.type === 'correction') {
    const fixedPred = searchBlogPostsSmart(posts, predictions[0].text, { category });
    if (fixedPred.items.length > 0) {
      searchRes = {
        ...fixedPred,
        correctedFrom: q,
        correctedTo: predictions[0].text,
        autoCorrected: true,
      };
    }
  }

  return {
    query: searchRes.effectiveQuery,
    correctedFrom: searchRes.correctedFrom,
    correctedTo: searchRes.correctedTo,
    autoCorrected: searchRes.autoCorrected,
    didYouMean: searchRes.didYouMean,
    predictions,
    articles: searchRes.items.slice(0, 5).map((p) => ({
      slug: p.slug,
      title: p.title,
      category: p.categories?.[0] || null,
      excerpt: p.excerpt,
      reason: searchRes.matchMeta[p.slug]?.reason || 'Matched',
    })),
    total: searchRes.items.length,
    unfilteredCount: searchRes.unfilteredCount,
    fallbackRecommendations: searchRes.items.length === 0 ? searchRes.recommendations : [],
  };
}
