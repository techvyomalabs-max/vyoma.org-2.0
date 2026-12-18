// Field handling for the generic department section editor: which control a
// value gets, which fields are required, and validation. Pure functions --
// the editor never adds, removes or renames keys, so every existing CMS data
// structure (including unknown fields) is preserved.

const IMAGE_KEY = /(^|_|[a-z])(image|img|logo|photo|picture|avatar|thumbnail|banner|poster|cover)s?$/i;
const IMAGE_URL = /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i;
const HTML = /<\/?(p|br|ul|ol|li|h[1-6]|strong|em|b|i|a|blockquote|table|span|div)\b[^>]*>/i;
// Keys that identify an item; an item without one is not usable on the page.
const REQUIRED_KEYS = new Set(['title', 'name', 'heading', 'label', 'question', 'year']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function fieldKind(key, value) {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (isPlainObject(value) && typeof value.url === 'string' && (IMAGE_KEY.test(key || '') || 'mediaId' in value || 'alt' in value)) return 'image';
  if (typeof value === 'string') {
    if (IMAGE_KEY.test(key || '') && (value === '' || IMAGE_URL.test(value) || /^https?:\/\/|^\//.test(value))) return 'imageUrl';
    if (HTML.test(value)) return 'richText';
    if (value.length > 80 || value.includes('\n') || /^(body|description|desc|text|summary|note|quote|bio|answer|content)$/i.test(key || '')) return 'longText';
    return 'text';
  }
  if (Array.isArray(value)) return 'list';
  if (isPlainObject(value)) return 'object';
  return 'empty';
}

export function isRequiredKey(key) {
  return REQUIRED_KEYS.has(String(key || '').toLowerCase());
}

// A new list item copies the SHAPE of an existing item with empty values.
export function emptyLike(sample) {
  if (Array.isArray(sample)) return [];
  if (isPlainObject(sample)) return Object.fromEntries(Object.keys(sample).map((k) => [k, emptyLike(sample[k])]));
  if (typeof sample === 'number') return 0;
  if (typeof sample === 'boolean') return true;
  if (sample === null) return null;
  return '';
}

// Paths of required text fields that are empty (e.g. "BOARD › Item 2 › Name").
export function missingRequired(value, label = '') {
  const missing = [];
  const walk = (node, path) => {
    if (Array.isArray(node)) node.forEach((item, i) => walk(item, [...path, `Item ${i + 1}`]));
    else if (isPlainObject(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (isRequiredKey(key) && typeof child === 'string' && !child.trim()) missing.push([...path, key].join(' › '));
        else walk(child, [...path, key]);
      }
    }
  };
  walk(value, label ? [label] : []);
  return missing;
}

// Section status for indicators: unsaved local edits, and saved draft
// changes not yet published.
export function sectionStatus({ key, draft, synced, view }) {
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const unsaved = !same(draft?.[key], synced?.[key]);
  const published = view?.data?.[key];
  const saved = view?.draftData != null && key in (view.draftData || {}) ? view.draftData[key] : published;
  return { unsaved, unpublished: !same(saved, published) };
}

// Media picker search: sent to the server as `q` (department lists search
// filename and alt text inside the department scope) and also applied
// locally, so the core list -- which has no search parameter -- is filtered
// the same way.
export function matchesMediaSearch(item, term) {
  const t = String(term || '').trim().toLowerCase();
  if (!t) return true;
  return [item?.filename, item?.altText].some((v) => typeof v === 'string' && v.toLowerCase().includes(t));
}
