const AUTHOR_TITLE_HINT_RE =
  /\b(?:Vyoma|Foundation|Officer|CEO|COO|Founder|Co-founder|Director|Professor|Acharya|Scholar|Linguist|Teacher|Author|Research|M\.?A\.?|Ph\.?D)\b/i;
const AUTHOR_NAME_PREFIX_RE = /^(?:Dr\.?|Prof\.?|Sri|Smt\.?|Shri|Vid\.?|Vidwan)\s+/i;
const AUTHOR_IMAGE_HINT_RE = /(?:Vishwanathan|SKR|Venkat-sir|author\.|avatar|portrait|headshot)/i;

function decodeBasicEntities(text) {
  return String(text || '')
    .replace(/&nbsp;|\u00a0/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripTags(html) {
  return decodeBasicEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSingleAuthorCardHtml(cardHtml) {
  const avatarMatch = cardHtml.match(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/i);
  const altMatch = cardHtml.match(/<img\b[^>]*\balt="([^"]*)"[^>]*>/i);
  const nameMatch = cardHtml.match(/<strong[^>]*class="[^"]*blog-author-name[^"]*"[^>]*>([\s\S]*?)<\/strong>/i);
  const roleMatch = cardHtml.match(/<span[^>]*class="[^"]*blog-author-role[^"]*"[^>]*>([\s\S]*?)<\/span>/i);

  const name = stripTags(nameMatch ? nameMatch[1] : altMatch ? altMatch[1] : '');
  if (!name) return null;

  return {
    name,
    role: stripTags(roleMatch ? roleMatch[1] : ''),
    avatarUrl: avatarMatch ? avatarMatch[1] : null,
    avatarAlt: stripTags(altMatch ? altMatch[1] : '') || name,
  };
}

function extractMatchingBalancedDivs(html, className) {
  const found = [];
  let out = '';
  let cursor = 0;
  const openRe = new RegExp(`<div\\b[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>`, 'gi');

  while (cursor < html.length) {
    openRe.lastIndex = cursor;
    const match = openRe.exec(html);
    if (!match) {
      out += html.slice(cursor);
      break;
    }

    const start = match.index;
    out += html.slice(cursor, start);

    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = start;
    let depth = 0;
    let end = html.length;
    let t;
    while ((t = tagRe.exec(html)) !== null) {
      if (t[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) {
          end = tagRe.lastIndex;
          break;
        }
      } else {
        depth += 1;
      }
    }

    found.push(html.slice(start, end));
    cursor = end;
  }

  return { html: out, blocks: found };
}

function normalizeUrlForCompare(url) {
  return String(url || '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?/i, '')
    .toLowerCase();
}

export function prepareBlogArticleContent(bodyHtml, { coverUrl = null, fallbackAuthor = '' } = {}) {
  let working = typeof bodyHtml === 'string' ? bodyHtml : '';
  const authors = [];

  // 1. Extract multi-author grids produced by blogPresentation.js
  const multi = extractMatchingBalancedDivs(working, 'blog-authors-grid');
  working = multi.html;
  for (const gridHtml of multi.blocks) {
    const cards = extractMatchingBalancedDivs(gridHtml, 'blog-author-card');
    for (const cardHtml of cards.blocks) {
      const parsed = parseSingleAuthorCardHtml(cardHtml);
      if (parsed) authors.push(parsed);
    }
  }

  // 2. Extract standalone normalized single-author cards
  const single = extractMatchingBalancedDivs(working, 'blog-author-card');
  working = single.html;
  for (const cardHtml of single.blocks) {
    const parsed = parseSingleAuthorCardHtml(cardHtml);
    if (parsed) authors.push(parsed);
  }

  // 3. Fallback extraction for un-normalized WordPress author blocks (e.g. mock mode or custom admin portraits)
  working = working.replace(
    /<figure[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*?(?:\balt="([^"]*)")?[^>]*>\s*<\/figure>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*<strong>([\s\S]{1,120}?)<\/strong>\s*<\/p>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*([\s\S]{1,180}?)\s*<\/p>/gi,
    (fullMatch, src, alt, nameHtml, roleHtml) => {
      const cleanName = stripTags(nameHtml);
      const cleanRole = stripTags(roleHtml);
      const looksLikeAuthor =
        AUTHOR_IMAGE_HINT_RE.test(src) ||
        AUTHOR_NAME_PREFIX_RE.test(cleanName) ||
        AUTHOR_TITLE_HINT_RE.test(cleanRole);
      if (!looksLikeAuthor || !cleanName || cleanName.length > 80) {
        return fullMatch;
      }
      authors.push({
        name: cleanName,
        role: cleanRole,
        avatarUrl: src,
        avatarAlt: stripTags(alt) || cleanName,
      });
      return '';
    }
  );

  // 4. Fallback for split author blocks (Name before <figure>, Designation/Qualification after)
  working = working.replace(
    /<p[^>]*>\s*<strong>\s*Name\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<figure[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/figure>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*<strong>\s*Designation\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*<strong>\s*Qualification(?:\s+and\s+Specialization)?\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>/gi,
    (_, nameHtml, src, roleHtml, qualHtml) => {
      const cleanName = stripTags(nameHtml);
      const cleanRole = [stripTags(roleHtml), stripTags(qualHtml)].filter(Boolean).join(' · ');
      if (cleanName) {
        authors.push({
          name: cleanName,
          role: cleanRole,
          avatarUrl: src,
          avatarAlt: cleanName,
        });
      }
      return '';
    }
  );

  // 5. Research & Guidance text credit block (e.g. Dhanurveda)
  working = working.replace(
    /<p[^>]*>\s*<strong>\s*Research\s*<\/strong>\s*[–-]\s*([\s\S]*?)<br\s*\/?>\s*<strong>\s*Guidance\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>/gi,
    (_, researchHtml, guidanceHtml) => {
      const researcher = stripTags(researchHtml);
      const guidance = stripTags(guidanceHtml);
      if (researcher) {
        authors.push({ name: researcher, role: 'Research Author', avatarUrl: null, avatarAlt: researcher });
      }
      if (guidance) {
        authors.push({ name: guidance, role: 'Editorial Guidance', avatarUrl: null, avatarAlt: guidance });
      }
      return '';
    }
  );

  // 6. Clean empty headings, empty div shells, and empty paragraphs from WordPress imports
  working = working
    .replace(/<div>\s*(<figure[^>]*>[\s\S]*?<\/figure>)\s*<div>(?:\s*<h[1-6][^>]*>\s*<\/h[1-6]>|\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<\/div>\s*<\/div>/gi, '$1')
    .replace(/<h[1-6][^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/h[1-6]>/gi, '')
    .replace(/<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>/gi, '')
    .replace(/<figure[^>]*>\s*<\/figure>/gi, '')
    .trim();

  // 7. If an inline body image is acting as the hero fallback cover, avoid repeating the exact same image immediately below
  if (coverUrl) {
    const targetNorm = normalizeUrlForCompare(coverUrl);
    working = working.replace(
      /^\s*<figure[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*>\s*(?:<figcaption[^>]*>[\s\S]*?<\/figcaption>)?\s*<\/figure>\s*/i,
      (leadMatch, leadSrc) => (normalizeUrlForCompare(leadSrc) === targetNorm ? '' : leadMatch)
    );
  }

  // Deduplicate authors by normalized name while keeping order
  const dedupedAuthors = [];
  const seenNames = new Set();
  for (const a of authors) {
    const key = a.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    dedupedAuthors.push(a);
  }

  if (dedupedAuthors.length === 0 && fallbackAuthor) {
    const normalizedAuthor = String(fallbackAuthor).trim();
    if (normalizedAuthor) {
      dedupedAuthors.push({
        name: /^vyoma$/i.test(normalizedAuthor) ? 'Vyoma Editorial Team' : normalizedAuthor,
        role: 'Vyoma Linguistic Labs Foundation',
        avatarUrl: null,
        avatarAlt: normalizedAuthor,
      });
    }
  }

  const plainText = stripTags(working);
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;
  const readTimeMinutes = Math.max(1, Math.round(wordCount / 200));

  return {
    body: working,
    authors: dedupedAuthors,
    readTimeMinutes,
  };
}
