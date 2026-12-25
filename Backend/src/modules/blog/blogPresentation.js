// Pure presentation/normalization helpers for public blog responses.
// Keeps public API output clean even when pre-existing MongoDB documents
// retain legacy WordPress migration quirks (e.g., stray space before ?,
// empty categories, typo category names, missing cover images, empty <a> tags,
// or bare plain-text URLs).

// TEMPORARY: categories (and the link rewrites in normalizeBlogBody below)
// patch legacy WordPress-migration data at read time. Editors do not see
// these in the admin. Remove each entry once the post is corrected in the CMS.
const LEGACY_CATEGORY_FALLBACKS = {
  'how-samskrtam': ['IKS'],
  'why-samskrtam': ['IKS'],
  'what-is-samskrtam': ['IKS'],
};

const LEGACY_CATEGORY_NAME_MAP = {
  'Guru- purnima': 'Guru Pūrṇimā',
};

export function normalizeBlogTitle(title) {
  if (typeof title !== 'string') return '';
  return title.replace(/\u00a0/g, ' ').replace(/\s+\?/g, '?');
}

export function normalizeCategoryName(name) {
  if (typeof name !== 'string') return name;
  return LEGACY_CATEGORY_NAME_MAP[name] || name;
}

export function expandCategoryFilter(category) {
  if (!category) return null;
  if (category === 'Guru Pūrṇimā' || category === 'Guru- purnima') {
    return { $in: ['Guru Pūrṇimā', 'Guru- purnima'] };
  }
  if (category === 'IKS') {
    return {
      $or: [
        { 'data.categories': 'IKS' },
        {
          slug: { $in: Object.keys(LEGACY_CATEGORY_FALLBACKS) },
          'data.categories': { $size: 0 },
        },
      ],
    };
  }
  return { 'data.categories': category };
}

export function resolveCategories(doc, viewData) {
  const raw = Array.isArray(viewData?.categories) ? viewData.categories.filter(Boolean) : [];
  if (raw.length === 0) {
    return LEGACY_CATEGORY_FALLBACKS[doc.slug] || [];
  }
  // Raksha Bandhan article was tagged with ['Digital-Sanskrit', 'Festivals'] on WP,
  // which caused cards to show 'Digital-Sanskrit' and doubled category counts.
  if (
    doc.slug === 'raksha-bandhan-gift-a-year-of-sanskrit' &&
    raw.length === 2 &&
    raw.includes('Digital-Sanskrit') &&
    raw.includes('Festivals')
  ) {
    return ['Festivals'];
  }
  return raw.map(normalizeCategoryName);
}

// Cover images come only from the CMS (featuredImage set in the blog editor,
// stored in S3/CloudFront). No per-slug fallbacks in code.
export function resolveFeaturedImage(_doc, viewData) {
  return viewData?.featuredImage?.url ? viewData.featuredImage : null;
}

function linkifyPlainUrls(textChunk) {
  return textChunk.replace(/(\bhttps?:\/\/[^\s<>"')]+|\bwww\.[^\s<>"')]+)/gi, (match) => {
    // Strip trailing sentence punctuation that is unlikely to be part of the URL.
    const trimmed = match.replace(/[.,;:!?]+$/, '');
    const trailing = match.slice(trimmed.length);
    const href = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${trimmed}</a>${trailing}`;
  });
}

export function normalizeBlogBody(bodyHtml) {
  if (typeof bodyHtml !== 'string' || !bodyHtml) return '';

  // 1. Remove empty legacy anchors (<a ...></a>) migrated from WordPress.
  let cleaned = bodyHtml.replace(/<a\b[^>]*>\s*<\/a>/gi, '');

  // 2. Fix broken/encoded legacy WordPress internal links in migrated articles
  //    and rewrite any internal /media/blog/ hrefs to the canonical /blog/ route.
  cleaned = cleaned
    .replace(
      /<a\b([^>]*?)href="https:\/\/www\.vyoma\.org\/what-sanskrit\/#"([^>]*)>[\s\S]*?<\/a>/gi,
      '<a href="/media/what-sanskrit">What is Sanskrit? (Illustrative Overview)</a>'
    )
    .replace(
      /<a\b([^>]*?)href="https:\/\/www\.vyoma\.org\/new-letter\/"([^>]*)>[\s\S]*?<\/a>/gi,
      '<a href="/media/newsletter"><strong>Vyoma Newsletter</strong></a>'
    )
    .replace(
      /<a\b([^>]*?)href="\/(?:media\/)?blog\/what-is-samskrtam"([^>]*)>https:\/\/www\.vyoma\.org\/blog-post\/what-is-[^<]*<\/a>/gi,
      '<a href="/blog/what-is-samskrtam">What is Saṃskṛtam?</a>'
    )
    .replace(
      /<a\b([^>]*?)href="\/(?:media\/)?blog\/dhanurveda-the-science-of-warfare-and-wisdom-in-indian-knowledge-systems"([^>]*)>https:\/\/www\.vyoma\.org\/blog-post\/dhanurveda-[^<]*<\/a>/gi,
      '<a href="/blog/dhanurveda-the-science-of-warfare-and-wisdom-in-indian-knowledge-systems">Dhanurveda: The Science of Warfare and Wisdom</a>'
    )
    .replace(/href="\/media\/blog(\/[^"]*)?"/gi, 'href="/blog$1"');

  // 3. Convert multi-author photo+bio tables and standalone author blocks into clean cards.
  //    Multi-author 2-row table (row 1: portrait imgs, row 2: name/role cells).
  cleaned = cleaned.replace(
    /<figure[^>]*>\s*<table[^>]*>\s*<tbody>\s*<tr[^>]*>([\s\S]*?)<\/tr>\s*<tr[^>]*>([\s\S]*?)<\/tr>\s*<\/tbody>\s*<\/table>\s*<\/figure>/gi,
    (fullMatch, rowImgsHtml, rowMetaHtml) => {
      if (!/(?:Vishwanathan|SKR|Venkat-sir|author\.)/i.test(rowImgsHtml)) {
        return fullMatch;
      }
      const imgCells = [...rowImgsHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      const metaCells = [...rowMetaHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      if (imgCells.length === 0 || imgCells.length !== metaCells.length) {
        return fullMatch;
      }
      const cards = imgCells
        .map((imgCell, idx) => {
          const srcMatch = imgCell.match(/\bsrc="([^"]+)"/i);
          if (!srcMatch) return null;
          const altMatch = imgCell.match(/\balt="([^"]*)"/i);
          const metaCell = metaCells[idx];
          const strongMatch = metaCell.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);
          const emMatch = metaCell.match(/<em[^>]*>([\s\S]*?)<\/em>/i);
          const cleanName = (strongMatch ? strongMatch[1] : metaCell).replace(/\u00a0/g, ' ').trim();
          const cleanRole = (emMatch ? emMatch[1] : '').replace(/\u00a0/g, ' ').trim();
          const cleanAlt = (altMatch ? altMatch[1].trim() : '') || cleanName.replace(/<[^>]+>/g, '');
          return `<div class="blog-author-card blog-author-card--stacked"><img src="${srcMatch[1]}" alt="${cleanAlt.replace(/"/g, '&quot;')}" class="blog-author-avatar" /><div class="blog-author-meta"><strong class="blog-author-name">${cleanName}</strong>${cleanRole ? `<span class="blog-author-role">${cleanRole}</span>` : ''}</div></div>`;
        })
        .filter(Boolean);
      if (cards.length !== imgCells.length) return fullMatch;
      return `<div class="blog-authors-grid">${cards.join('')}</div>`;
    }
  );

  //    Pattern A: <figure><img src="..." /></figure>
  //               followed by <p><strong>Name</strong></p> and <p><em>Role</em></p>
  //               (matches known WP portrait names OR any portrait paired with an academic/Vyoma title).
  cleaned = cleaned.replace(
    /<figure[^>]*>\s*<img\b[^>]*\bsrc="([^"]+)"[^>]*?(?:\balt="([^"]*)")?[^>]*>\s*<\/figure>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*<strong>([\s\S]{1,120}?)<\/strong>\s*<\/p>(?:\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<p[^>]*>\s*([\s\S]{1,180}?)\s*<\/p>/gi,
    (fullMatch, src, alt, nameHtml, roleHtml) => {
      const cleanName = nameHtml.replace(/\u00a0/g, ' ').trim();
      const cleanRole = roleHtml.replace(/<\/?em>/gi, '').replace(/\u00a0/g, ' ').trim();
      const isAuthorBlock =
        /(?:SKR|Venkat-sir|Vishwanathan|author\.|portrait|avatar|headshot)/i.test(src) ||
        /^(?:Dr\.?|Prof\.?|Sri|Smt\.?|Shri)\s+/i.test(cleanName.replace(/<[^>]+>/g, '')) ||
        /\b(?:Vyoma|Foundation|Officer|CEO|COO|Founder|Director|Professor|Acharya|Scholar|Linguist|Teacher)\b/i.test(
          cleanRole.replace(/<[^>]+>/g, '')
        );
      if (!isAuthorBlock) return fullMatch;
      const cleanAlt = (alt || cleanName.replace(/<[^>]+>/g, '')).replace(/"/g, '&quot;');
      return `<div class="blog-author-card"><img src="${src}" alt="${cleanAlt}" class="blog-author-avatar" /><div class="blog-author-meta"><strong class="blog-author-name">${cleanName}</strong><span class="blog-author-role">${cleanRole}</span></div></div>`;
    }
  );

  //    Pattern B (e.g. Ganesa-puja leaves): <p><strong>Name</strong> – X</p>
  //               followed by <figure><img src="...author..." /></figure>
  //               and Designation / Qualification paragraphs.
  cleaned = cleaned.replace(
    /<p[^>]*>\s*<strong>\s*Name\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>(?:\s*<p[^>]*>\s*<\/p>)*\s*<figure[^>]*>\s*<img\b[^>]*src="([^"]*author\.[^"]*)"[^>]*>\s*<\/figure>(?:\s*<p[^>]*>\s*<\/p>)*\s*<p[^>]*>\s*<strong>\s*Designation\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>(?:\s*<p[^>]*>\s*<\/p>)*\s*<p[^>]*>\s*<strong>\s*Qualification(?:\s+and\s+Specialization)?\s*<\/strong>\s*[–-]\s*([\s\S]*?)<\/p>/gi,
    (_, nameHtml, src, roleHtml, qualHtml) => {
      const cleanName = nameHtml.replace(/\u00a0/g, ' ').trim();
      const cleanRole = [roleHtml, qualHtml]
        .map((s) => s.replace(/\u00a0/g, ' ').trim())
        .filter(Boolean)
        .join(' · ');
      const plainAlt = cleanName.replace(/<[^>]+>/g, '').replace(/"/g, '&quot;');
      return `<div class="blog-author-card"><img src="${src}" alt="${plainAlt}" class="blog-author-avatar" /><div class="blog-author-meta"><strong class="blog-author-name">${cleanName}</strong><span class="blog-author-role">${cleanRole}</span></div></div>`;
    }
  );

  // 4. Clean empty spacer paragraphs/figures/headings and minor migrated markup artifacts.
  cleaned = cleaned
    .replace(/<div>\s*(<figure[^>]*>[\s\S]*?<\/figure>)\s*<div>(?:\s*<h[1-6][^>]*>\s*<\/h[1-6]>|\s*<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>)*\s*<\/div>\s*<\/div>/gi, '$1')
    .replace(/<h[1-6][^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/h[1-6]>/gi, '')
    .replace(/<p[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/p>/gi, '')
    .replace(/<figure[^>]*>\s*<\/figure>/gi, '')
    .replace(/\bn<strong>ever\b/g, '<strong>never</strong>')
    .replace(
      /<p[^>]*class="[^"]*has-text-align-right[^"]*"[^>]*>\s*(<em>\s*Connect with us\s*<\/em>)\s*<\/p>/gi,
      '<p class="blog-connect-heading">$1</p>'
    );

  // 5. Auto-link bare plain-text URLs outside existing <a>...</a> spans and HTML tags.
  const parts = cleaned.split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi);
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i]) {
      parts[i] = linkifyPlainUrls(parts[i]);
    }
  }
  return parts.join('');
}

export { LEGACY_CATEGORY_FALLBACKS };
