import { ApiError } from './apiResponse.js';

// Safe free-text search for scoped admin list endpoints.
// - Only a plain string is accepted (an object/array query value such as
//   q[$ne]=x is refused with 422, never passed to MongoDB).
// - Length-limited; control characters refused.
// - The term is regex-ESCAPED and matched case-insensitively as a literal
//   substring of an explicit list of fields chosen by the caller.
// - The clause is always combined with the caller's scope filter as an
//   independent $and term, so it can only narrow results.

export const MAX_SEARCH_LENGTH = 100;

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseSearchTerm(value, fieldName = 'q') {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new ApiError(422, 'VALIDATION_ERROR', `${fieldName} must be a plain string value.`);
  const term = value.trim();
  if (!term) return undefined;
  if (term.length > MAX_SEARCH_LENGTH) throw new ApiError(422, 'VALIDATION_ERROR', `${fieldName} must be at most ${MAX_SEARCH_LENGTH} characters.`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(term)) throw new ApiError(422, 'VALIDATION_ERROR', `${fieldName} contains unsupported characters.`);
  return term;
}

export function buildSearchClause(term, fields) {
  if (!term) return null;
  if (!Array.isArray(fields) || !fields.length) throw new Error('Search fields must be listed explicitly.');
  const pattern = escapeRegex(term);
  return { $or: fields.map((field) => ({ [field]: { $regex: pattern, $options: 'i' } })) };
}
