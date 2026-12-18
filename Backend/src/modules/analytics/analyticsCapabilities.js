import { PROPOSED_CUSTOM_DIMENSIONS } from './analyticsQuery.js';

// What the connected GA4 property actually offers, read from the Data API
// metadata endpoint (cached for an hour per property):
//   - custom dimensions registered on the property (customEvent:*), so a
//     report never queries one that does not exist (category 4 otherwise);
//   - existing key events: the metadata lists one 'keyEvents:<eventName>'
//     metric per key event configured on the property. These are the
//     property's existing conversion definitions; they are only READ here,
//     never changed.
// A metadata failure is not fatal: modules then treat custom dimensions as
// unavailable and key events as unknown (never as "none").

const METADATA_TTL_MS = 60 * 60 * 1000;

export function capabilitiesFromMetadata(meta) {
  const metrics = new Set(meta?.metrics || []);
  const dimensions = new Set(meta?.dimensions || []);
  return {
    known: true,
    customDimensions: PROPOSED_CUSTOM_DIMENSIONS.filter((d) => dimensions.has(d)),
    keyEvents: [...metrics].filter((m) => m.startsWith('keyEvents:')).map((m) => m.slice('keyEvents:'.length)).sort(),
  };
}

export const UNKNOWN_CAPABILITIES = Object.freeze({ known: false, customDimensions: Object.freeze([]), keyEvents: Object.freeze([]) });

export async function resolveCapabilities({ data, cache, propertyId }) {
  if (!data?.getMetadata) return UNKNOWN_CAPABILITIES;
  const key = `${propertyId}|metadata`;
  const cached = cache?.get(key);
  if (cached) return cached;
  try {
    const capabilities = capabilitiesFromMetadata(await data.getMetadata());
    cache?.set(key, capabilities, METADATA_TTL_MS);
    return capabilities;
  } catch {
    return UNKNOWN_CAPABILITIES;
  }
}
