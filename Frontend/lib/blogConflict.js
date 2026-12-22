// Pure helpers for the blog editor's concurrent-editing protection (see
// useBlogPostEditor.js and the backend's blogConcurrency.js). No React, no
// network: everything here is plain data in, plain data out.

export const BLOG_EDITABLE_FIELDS = ['title', 'excerpt', 'body', 'featuredImage', 'author', 'categories', 'tags', 'seo'];

const FIELD_LABELS = {
  title: 'Title',
  excerpt: 'Excerpt',
  body: 'Body',
  featuredImage: 'Featured image',
  author: 'Author',
  categories: 'Categories',
  tags: 'Tags',
  seo: 'SEO',
};

// The revision token carried by an admin post response, or undefined when
// the server does not send one (then the previous request contract is used).
export function revisionOf(response) {
  return typeof response?.revision === 'string' && response.revision ? response.revision : undefined;
}

// Adds `baseRevision` to a request body only when a token is known.
export function withBaseRevision(body, token) {
  return token ? { ...(body || {}), baseRevision: token } : body;
}

// A 409 that means "the post changed since you loaded it" (as opposed to,
// for example, the structural-content-loss guard or a slug clash).
export function isRevisionConflict(err) {
  return err?.status === 409 && err?.code === 'CONTENT_CONFLICT';
}

// A 428 refusing a write sent without a revision token (required for
// department sessions such as the Blog Editor). Nothing was written.
export function isMissingRevision(err) {
  return err?.status === 428 && err?.code === 'PRECONDITION_REQUIRED';
}

// Refusals the editor resolves like a conflict: the edits on screen are
// kept and the user decides how to continue.
export function needsRevisionResolution(err) {
  return isRevisionConflict(err) || isMissingRevision(err);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function sameValue(a, b) {
  return stableJson(a) === stableJson(b);
}

// True when the editor holds edits that were never saved.
export function hasUnsavedEdits(draftValue, lastSyncedValue) {
  if (!draftValue) return false;
  return !sameValue(draftValue, lastSyncedValue);
}

// The editable content a post response represents (pending draft first,
// then the published data), merged over `blank` defaults.
export function editableValueOf(post, blank = {}) {
  return { ...blank, ...(post?.draftData ?? post?.data ?? {}) };
}

// Fields whose value in the latest server version differs from the version
// the editor originally loaded -- i.e. what someone else changed.
export function fieldsChangedSince(loadedValue, latestValue) {
  return BLOG_EDITABLE_FIELDS.filter((key) => !sameValue(loadedValue?.[key], latestValue?.[key]));
}

export function fieldLabel(key) {
  return FIELD_LABELS[key] || key;
}

// Plain-text copy of the editor's unsaved values, so a user can keep their
// work outside the page whatever they decide next.
export function editsAsText(value) {
  const lines = [];
  for (const key of BLOG_EDITABLE_FIELDS) {
    const v = value?.[key];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const text = typeof v === 'string' ? v : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(', ') : JSON.stringify(v, null, 2);
    lines.push(`${fieldLabel(key)}:\n${text}`);
  }
  return lines.join('\n\n');
}

// What the conflict notice shows. `latest` is the post as it is now (or
// null if it could not be fetched); `loadedValue` is what the editor loaded.
// `code` is the refusal's code: CONTENT_CONFLICT (default) or
// PRECONDITION_REQUIRED.
export function describeConflict({ message, latest, loadedValue, blank, code = 'CONTENT_CONFLICT' }) {
  const latestValue = latest ? editableValueOf(latest, blank) : null;
  return {
    code,
    message: message || 'This post was changed since you loaded it.',
    changedFields: latestValue ? fieldsChangedSince(loadedValue, latestValue) : [],
    latestStatus: latest?.status ?? null,
    latestRevision: revisionOf(latest),
  };
}
