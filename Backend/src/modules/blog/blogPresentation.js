// Pure presentation/normalization helpers for public blog responses.
// Keeps public API output clean even when pre-existing MongoDB documents
// retain legacy WordPress migration quirks (e.g., stray space before ?,
// empty categories, typo category names, missing cover images, empty <a> tags,
// or bare plain-text URLs).

const LEGACY_CATEGORY_FALLBACKS = {
  'how-samskrtam': ['IKS'],
  'why-samskrtam': ['IKS'],
  'what-is-samskrtam': ['IKS'],
};

const LEGACY_CATEGORY_NAME_MAP = {
  'Guru- purnima': 'Guru Pūrṇimā',
};

const LEGACY_FEATURED_IMAGE_FALLBACKS = {
  'yoga-day': {
    url: 'https://vyoma.org/wp-content/uploads/2024/06/01_Yoga_Bundle.jpg',
    alt: 'Embracing Aṣṭāṅga Yoga',
  },
  ramanavami: {
    url: '/images/blog/ramanavami-cover.jpg',
    alt: 'Symbolism of Rāmanavamī',
  },
  mahasivaratri: {
    url: '/images/blog/mahasivaratri-cover.jpg',
    alt: 'Mahāśivarātri',
  },
  'bhishma-ashtami': {
    url: '/images/blog/bhishma-ashtami-cover.jpg',
    alt: 'Bhīṣma-aṣṭamī and Its Significance',
  },
  rathasaptami: {
    url: '/images/blog/rathasaptami-cover.jpg',
    alt: 'Rathasaptamī Revelations',
  },
  'medicinal-value-of-21-kinds-of-leaves-offered-in-ganesa-puja': {
    url: 'https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg',
    alt: 'Medicinal Value of 21 Kinds of Leaves offered in Gaṇeśa-pūjā',
  },
  'unveiling-the-mysteries-of-ganapati': {
    url: 'https://vyoma.org/wp-content/uploads/2023/09/Ganesha-new-1-1024x576.png',
    alt: 'Unveiling the Mysteries of Ganapati',
  },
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

export function resolveFeaturedImage(doc, viewData) {
  if (viewData?.featuredImage?.url) {
    return viewData.featuredImage;
  }
  return LEGACY_FEATURED_IMAGE_FALLBACKS[doc.slug] || null;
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

  // 2. Fix broken/encoded legacy WordPress internal links in migrated articles.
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
      /<a\b([^>]*?)href="(\/media\/blog\/what-is-samskrtam)"([^>]*)>https:\/\/www\.vyoma\.org\/blog-post\/what-is-[^<]*<\/a>/gi,
      '<a href="$2">What is Saṃskṛtam?</a>'
    )
    .replace(
      /<a\b([^>]*?)href="(\/media\/blog\/dhanurveda-the-science-of-warfare-and-wisdom-in-indian-knowledge-systems)"([^>]*)>https:\/\/www\.vyoma\.org\/blog-post\/dhanurveda-[^<]*<\/a>/gi,
      '<a href="$2">Dhanurveda: The Science of Warfare and Wisdom</a>'
    );

  // 3. Auto-link bare plain-text URLs outside existing <a>...</a> spans and HTML tags.
  const parts = cleaned.split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi);
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i]) {
      parts[i] = linkifyPlainUrls(parts[i]);
    }
  }
  return parts.join('');
}

export { LEGACY_CATEGORY_FALLBACKS, LEGACY_FEATURED_IMAGE_FALLBACKS };
