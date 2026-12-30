import sanitizeHtml from 'sanitize-html';
import crypto from 'node:crypto';
import { ApiError } from '../../utils/apiResponse.js';
import { WHAT_SANSKRIT_CATEGORIES, WHAT_SANSKRIT_ROWS } from '../../../scripts/seedData/whatSanskritData.js';
import {
  WHERE_IKS_SERIES,
  WHERE_IKS_CATEGORIES,
  WHERE_IKS_CATEGORY_META,
  WHERE_IKS_ROWS,
} from '../../../scripts/seedData/whereIksData.js';

export const IKS_SECTIONS = Object.freeze(['what-sanskrit', 'where-iks']);

export const IKS_SECTION_KEYS = Object.freeze({
  'what-sanskrit': Object.freeze({
    meta: 'WHAT_SANSKRIT_META',
    blocks: 'WHAT_SANSKRIT_BLOCKS',
    categories: 'WHAT_SANSKRIT_CATEGORIES',
    rows: 'WHAT_SANSKRIT_ROWS',
  }),
  'where-iks': Object.freeze({
    meta: 'WHERE_IKS_META',
    blocks: 'WHERE_IKS_BLOCKS',
    series: 'WHERE_IKS_SERIES',
    categories: 'WHERE_IKS_CATEGORIES',
    rows: 'WHERE_IKS_ROWS',
  }),
});

export const DEFAULT_META = Object.freeze({
  'what-sanskrit': Object.freeze({
    eyebrow: 'Media',
    title: 'What Sanskrit?',
    body: [
      'Illustrative representation of Knowledge repository in Sanskrit',
      'A few of the Vyoma courses & videos which introduce some of the topics from the above knowledge repository are listed below:',
    ],
    heroImage: null,
  }),
  'where-iks': Object.freeze({
    eyebrow: 'Media',
    title: 'Where IKS',
    body: [
      'O-MANTRI: a curated directory of resources for Indian Knowledge Systems, organised into Universal, Domain Specific, and Auxiliary Tools series.',
    ],
    heroImage: null,
  }),
});

export const BLOCK_TYPES = Object.freeze([
  'rich_text',
  'image_text',
  'image_banner',
  'cards_grid',
  'gallery_grid',
  'video_embed',
  'accordion_list',
  'cta_banner',
]);

const BLOCK_PLACEMENTS = new Set(['above', 'below']);
const BLOCK_TONES = new Set(['white', 'sky', 'warm']);
const IMAGE_ALIGNS = new Set(['left', 'right']);
const BANNER_ASPECTS = new Set(['contain', 'wide']);
const GRID_COLUMNS = new Set([2, 3]);

const ALLOWED_HTML_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'p', 'ol', 'ul', 'li',
  'strong', 'b', 'em', 'i', 'u', 's', 'blockquote',
  'a', 'br', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'mark', 'sup', 'sub',
];

function preserveSafeLink(tagName, attribs) {
  const next = { ...attribs };
  const href = typeof next.href === 'string' ? next.href.trim() : '';
  if (!isSafeHref(href)) {
    delete next.href;
  } else {
    next.href = href;
  }
  if (next.target === '_blank') {
    const relTokens = new Set((next.rel || '').split(/\s+/).filter(Boolean));
    relTokens.add('noopener');
    relTokens.add('noreferrer');
    next.rel = [...relTokens].join(' ');
  }
  return { tagName, attribs: next };
}

export function sanitizeBlockHtml(html) {
  if (typeof html !== 'string') return '';
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_HTML_TAGS,
    allowedAttributes: {
      a: ['href', 'rel', 'target'],
      ol: ['start'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: { a: preserveSafeLink },
  });
}

export function isSafeHref(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:' || parsed.protocol === 'tel:';
  } catch {
    return false;
  }
}

export function isSafeMediaUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function cleanText(value, maxLen = 2000) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeImageRef(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const url = cleanText(raw.url, 2000);
  if (!url || !isSafeMediaUrl(url)) return null;
  const out = {
    url,
    alt: cleanText(raw.alt, 500),
  };
  if (typeof raw.mediaId === 'string' && raw.mediaId.trim()) out.mediaId = raw.mediaId.trim().slice(0, 64);
  if (typeof raw.caption === 'string' && raw.caption.trim()) out.caption = cleanText(raw.caption, 500);
  return out;
}

function normalizeLink(raw, { requireBoth = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const label = cleanText(raw.label, 120);
  const href = cleanText(raw.href, 2000);
  if (!label && !href) return null;
  if (requireBoth && (!label || !isSafeHref(href))) {
    return null;
  }
  return {
    label: label || 'Learn more',
    href: isSafeHref(href) ? href : '',
  };
}

function normalizeBlock(block, index) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Content block ${index + 1} is invalid.`);
  }
  const type = typeof block.type === 'string' ? block.type.trim() : '';
  if (!BLOCK_TYPES.includes(type)) {
    throw new ApiError(422, 'VALIDATION_ERROR', `Content block ${index + 1} has unsupported type "${type}".`);
  }

  const base = {
    id: cleanText(block.id, 64) || crypto.randomUUID(),
    type,
    placement: BLOCK_PLACEMENTS.has(block.placement) ? block.placement : 'above',
    visible: block.visible !== false,
    tone: BLOCK_TONES.has(block.tone) ? block.tone : 'white',
    badge: cleanText(block.badge, 120),
    heading: cleanText(block.heading, 240),
    subheading: cleanText(block.subheading, 600),
  };

  if (type === 'rich_text') {
    return {
      ...base,
      bodyHtml: sanitizeBlockHtml(block.bodyHtml || ''),
    };
  }

  if (type === 'image_text') {
    return {
      ...base,
      align: IMAGE_ALIGNS.has(block.align) ? block.align : 'left',
      image: normalizeImageRef(block.image),
      bodyHtml: sanitizeBlockHtml(block.bodyHtml || ''),
      cta: normalizeLink(block.cta),
    };
  }

  if (type === 'image_banner') {
    return {
      ...base,
      aspect: BANNER_ASPECTS.has(block.aspect) ? block.aspect : 'contain',
      image: normalizeImageRef(block.image),
      caption: cleanText(block.caption, 500),
    };
  }

  if (type === 'cards_grid') {
    const rawItems = Array.isArray(block.items) ? block.items : [];
    const items = rawItems.slice(0, 60).map((item) => ({
      id: cleanText(item?.id, 64) || crypto.randomUUID(),
      image: normalizeImageRef(item?.image),
      badge: cleanText(item?.badge, 80),
      title: cleanText(item?.title, 200),
      description: cleanText(item?.description, 1000),
      linkLabel: cleanText(item?.linkLabel, 80) || 'Explore',
      linkUrl: isSafeHref(cleanText(item?.linkUrl, 2000)) ? cleanText(item?.linkUrl, 2000) : '',
    }));
    return {
      ...base,
      columns: GRID_COLUMNS.has(Number(block.columns)) ? Number(block.columns) : 3,
      items,
    };
  }

  if (type === 'gallery_grid') {
    const rawItems = Array.isArray(block.items) ? block.items : [];
    const items = rawItems.slice(0, 60).map((item) => ({
      id: cleanText(item?.id, 64) || crypto.randomUUID(),
      image: normalizeImageRef(item?.image),
      caption: cleanText(item?.caption, 400),
    }));
    return {
      ...base,
      columns: GRID_COLUMNS.has(Number(block.columns)) ? Number(block.columns) : 3,
      items,
    };
  }

  if (type === 'video_embed') {
    const rawUrl = cleanText(block.videoUrl, 2000);
    if (rawUrl && !isSafeHref(rawUrl)) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Video block ${index + 1}: enter a valid https:// video URL.`);
    }
    return {
      ...base,
      videoUrl: rawUrl,
      bodyHtml: sanitizeBlockHtml(block.bodyHtml || ''),
    };
  }

  if (type === 'accordion_list') {
    const rawItems = Array.isArray(block.items) ? block.items : [];
    const items = rawItems.slice(0, 100).map((item) => ({
      id: cleanText(item?.id, 64) || crypto.randomUUID(),
      title: cleanText(item?.title, 300),
      bodyHtml: sanitizeBlockHtml(item?.bodyHtml || ''),
    }));
    return {
      ...base,
      items,
    };
  }

  // cta_banner
  return {
    ...base,
    bodyHtml: sanitizeBlockHtml(block.bodyHtml || ''),
    primaryCta: normalizeLink(block.primaryCta),
    secondaryCta: normalizeLink(block.secondaryCta),
  };
}

function normalizeMeta(section, rawMeta) {
  const defaults = DEFAULT_META[section];
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return { eyebrow: defaults.eyebrow, title: defaults.title, body: [...defaults.body], heroImage: null };
  }
  const title = cleanText(rawMeta.title, 200) || defaults.title;
  const eyebrow = cleanText(rawMeta.eyebrow, 80);
  const rawBody = Array.isArray(rawMeta.body)
    ? rawMeta.body
    : typeof rawMeta.body === 'string'
      ? rawMeta.body.split(/\r?\n/)
      : defaults.body;
  const body = rawBody.map((line) => cleanText(line, 1000)).filter(Boolean).slice(0, 10);
  return {
    eyebrow,
    title,
    body: body.length ? body : [...defaults.body],
    heroImage: normalizeImageRef(rawMeta.heroImage),
  };
}

export function normalizeAndValidateIksPayload(section, payload) {
  if (!IKS_SECTIONS.includes(section)) {
    throw new ApiError(404, 'IKS_SECTION_NOT_FOUND', `Unknown IKS section "${section}".`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Request body must be a structured section object.');
  }

  const meta = normalizeMeta(section, payload.meta);
  const rawBlocks = Array.isArray(payload.blocks) ? payload.blocks : [];
  if (rawBlocks.length > 80) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'A page can have at most 80 content blocks.');
  }
  const blocks = rawBlocks.map((b, idx) => normalizeBlock(b, idx));

  if (section === 'what-sanskrit') {
    const rawCats = Array.isArray(payload.categories) ? payload.categories : [];
    const seen = new Set();
    const categories = [];
    for (const c of rawCats) {
      const name = cleanText(c, 160);
      if (name && !seen.has(name)) {
        seen.add(name);
        categories.push(name);
      }
    }
    const rawRows = payload.rows && typeof payload.rows === 'object' && !Array.isArray(payload.rows) ? payload.rows : {};
    const rows = {};
    for (const cat of categories) {
      const list = Array.isArray(rawRows[cat]) ? rawRows[cat] : [];
      rows[cat] = list.map((item, idx) => {
        const title = cleanText(item?.title, 400);
        const link = cleanText(item?.link, 2000);
        if (!title) {
          throw new ApiError(422, 'VALIDATION_ERROR', `What Sanskrit? (${cat}) entry ${idx + 1}: Title is required.`);
        }
        if (link && !isSafeHref(link)) {
          throw new ApiError(422, 'VALIDATION_ERROR', `What Sanskrit? (${cat}) entry ${idx + 1}: Enter a valid URL (starting with https:// or /).`);
        }
        return {
          subcategory: cleanText(item?.subcategory, 160),
          title,
          link,
          description: cleanText(item?.description, 600),
          badge: cleanText(item?.badge, 80),
        };
      });
    }
    return { meta, blocks, categories, rows };
  }

  // where-iks
  const rawSeries = Array.isArray(payload.series) ? payload.series : [];
  const series = [];
  const seriesKeys = new Set();
  const categories = [];
  const catSeen = new Set();

  for (let i = 0; i < rawSeries.length; i += 1) {
    const s = rawSeries[i];
    const key = cleanText(s?.key, 40);
    const label = cleanText(s?.label, 200);
    if (!key || !label) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Series ${i + 1}: both key and label are required.`);
    }
    if (seriesKeys.has(key)) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Duplicate series key "${key}".`);
    }
    seriesKeys.add(key);

    const seriesCats = [];
    for (const cat of Array.isArray(s.categories) ? s.categories : []) {
      const catName = cleanText(cat, 200);
      if (catName && !catSeen.has(catName)) {
        catSeen.add(catName);
        categories.push(catName);
        seriesCats.push(catName);
      }
    }
    series.push({
      key,
      label,
      ...(cleanText(s?.description, 1500) ? { description: cleanText(s.description, 1500) } : {}),
      categories: seriesCats,
    });
  }

  const rawRows = payload.rows && typeof payload.rows === 'object' && !Array.isArray(payload.rows) ? payload.rows : {};
  const rows = {};
  for (const cat of categories) {
    const list = Array.isArray(rawRows[cat]) ? rawRows[cat] : [];
    rows[cat] = list.map((item, idx) => {
      const title = cleanText(item?.title, 400);
      const link = cleanText(item?.link, 2000);
      if (!title) {
        throw new ApiError(422, 'VALIDATION_ERROR', `Where IKS (${cat}) entry ${idx + 1}: Title is required.`);
      }
      if (link && !isSafeHref(link)) {
        throw new ApiError(422, 'VALIDATION_ERROR', `Where IKS (${cat}) entry ${idx + 1}: Enter a valid URL (starting with https:// or /).`);
      }
      return {
        topic: cleanText(item?.topic, 200),
        title,
        desc: cleanText(item?.desc, 1200),
        link,
      };
    });
  }

  const categoryMeta = source.WHERE_IKS_CATEGORY_META && typeof source.WHERE_IKS_CATEGORY_META === 'object'
    ? source.WHERE_IKS_CATEGORY_META
    : WHERE_IKS_CATEGORY_META;
  return { meta, blocks, series, categories, categoryMeta, rows };
}

export function extractIksSectionFromData(section, data = {}) {
  const source = data && typeof data === 'object' ? data : {};
  const meta = normalizeMeta(section, source[IKS_SECTION_KEYS[section].meta]);
  const blocks = Array.isArray(source[IKS_SECTION_KEYS[section].blocks]) ? source[IKS_SECTION_KEYS[section].blocks] : [];

  if (section === 'what-sanskrit') {
    const categories = Array.isArray(source.WHAT_SANSKRIT_CATEGORIES) && source.WHAT_SANSKRIT_CATEGORIES.length
      ? source.WHAT_SANSKRIT_CATEGORIES
      : WHAT_SANSKRIT_CATEGORIES;
    const rows = source.WHAT_SANSKRIT_ROWS && Object.keys(source.WHAT_SANSKRIT_ROWS).length
      ? source.WHAT_SANSKRIT_ROWS
      : WHAT_SANSKRIT_ROWS;
    return { meta, blocks, categories, rows };
  }

  const series = Array.isArray(source.WHERE_IKS_SERIES) && source.WHERE_IKS_SERIES.length
    ? source.WHERE_IKS_SERIES
    : WHERE_IKS_SERIES;
  const categories = Array.isArray(source.WHERE_IKS_CATEGORIES) && source.WHERE_IKS_CATEGORIES.length
    ? source.WHERE_IKS_CATEGORIES
    : WHERE_IKS_CATEGORIES;
  const rows = source.WHERE_IKS_ROWS && Object.keys(source.WHERE_IKS_ROWS).length
    ? source.WHERE_IKS_ROWS
    : WHERE_IKS_ROWS;
  const categoryMeta = source.WHERE_IKS_CATEGORY_META && typeof source.WHERE_IKS_CATEGORY_META === 'object'
    ? source.WHERE_IKS_CATEGORY_META
    : WHERE_IKS_CATEGORY_META;
  return { meta, blocks, series, categories, categoryMeta, rows };
}

export function buildIksSectionFieldMap(section, normalized) {
  if (section === 'what-sanskrit') {
    return {
      WHAT_SANSKRIT_META: normalized.meta,
      WHAT_SANSKRIT_BLOCKS: normalized.blocks,
      WHAT_SANSKRIT_CATEGORIES: normalized.categories,
      WHAT_SANSKRIT_ROWS: normalized.rows,
    };
  }
  return {
    WHERE_IKS_META: normalized.meta,
    WHERE_IKS_BLOCKS: normalized.blocks,
    WHERE_IKS_SERIES: normalized.series,
    WHERE_IKS_CATEGORIES: normalized.categories,
    WHERE_IKS_ROWS: normalized.rows,
  };
}
