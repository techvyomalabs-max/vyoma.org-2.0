const NAMED_HTML_ENTITIES = {
  quot: '"',
  apos: "'",
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

/** Decodes common named and numeric HTML entities cleanly for plain-text display. */
export function decodeHtmlEntities(input) {
  if (input == null) return '';
  return String(input)
    .replace(/\u00a0/g, ' ')
    .replace(/&([a-z]+);/gi, (match, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match)
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    });
}

const METADATA_LINE_RE = /^[A-Z][A-Za-z\s]{1,28}:\s/;

/**
 * Formats an imported event description into clean paragraphs:
 * - Decodes HTML entities (`&quot;`, `&nbsp;`, numeric entities, etc.).
 * - Preserves intentional blank-line paragraph breaks and `Label: Value` lines.
 * - Joins accidental mid-sentence hard wraps into smooth prose.
 */
export function formatEventParagraphs(rawNote) {
  const decoded = decodeHtmlEntities(rawNote).replace(/\r\n?/g, '\n').trim();
  if (!decoded) return [];

  const paragraphs = [];
  for (const block of decoded.split(/\n\s*\n+/)) {
    const lines = block
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let current = lines[0];
    for (let i = 1; i < lines.length; i += 1) {
      const next = lines[i];
      if (METADATA_LINE_RE.test(next) || METADATA_LINE_RE.test(current)) {
        paragraphs.push(current);
        current = next;
      } else {
        current = `${current} ${next}`;
      }
    }
    if (current) paragraphs.push(current);
  }
  return paragraphs;
}
