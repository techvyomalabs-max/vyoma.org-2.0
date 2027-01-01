// Pure framework-free helpers for the Visual Blog Builder Studio.
// Compiles modular blocks to clean semantic HTML that passes
// Backend/src/modules/blog/sanitizeBody.js cleanly, and parses existing
// WordPress/Rich-Text HTML back into editable builder blocks so every post
// (new or migrated) works in both Visual Block Builder and Rich Text modes.

export const BLOG_BLOCK_CATALOG = Object.freeze([
  { type: 'rich_text', label: 'Rich Text', hint: 'Formatted paragraphs, bold/italic, Sanskrit marks & inline links', icon: '¶' },
  { type: 'heading', label: 'Heading', hint: 'Section heading (H2, H3, H4) with alignment & auto-TOC', icon: 'H' },
  { type: 'image', label: 'Image / Photo', hint: 'Upload or pick from Media Library with alt text & caption', icon: '🖼' },
  { type: 'quote', label: 'Quote / Shloka', hint: 'Highlighted pull quote, verse, or attribution callout', icon: '❝' },
  { type: 'list', label: 'Bullet / Numbered List', hint: 'Key takeaways, steps, or highlighted points', icon: '☰' },
  { type: 'table', label: 'Table', hint: 'Structured comparison, schedule, or resource table', icon: '⊞' },
  { type: 'cta', label: 'Course / CTA Card', hint: 'Callout box with title, short summary, and action link', icon: '↗' },
  { type: 'divider', label: 'Divider', hint: 'Clean horizontal visual break between sections', icon: '—' },
]);

export const BLOG_STARTER_TEMPLATES = Object.freeze([
  {
    key: 'blank',
    label: 'Blank Article',
    description: 'Start clean with one Rich Text paragraph ready to write.',
    blocks: [
      { type: 'rich_text', html: '<p>Start writing your article here…</p>' },
    ],
  },
  {
    key: 'story',
    label: 'Story & Key Takeaways',
    description: 'Heading, narrative paragraph, photo slot, pull quote, and takeaway bullets.',
    blocks: [
      { type: 'heading', level: 'h2', align: 'left', text: 'Introduction' },
      { type: 'rich_text', html: '<p>Introduce the context, inspiration, or story behind this article.</p>' },
      { type: 'image', src: '', alt: '', caption: 'Add a photograph or illustration from the Media Library.' },
      { type: 'quote', text: 'संस्कृतं नाम दैवी वागन्वाख्याता महर्षिभिः।', citation: 'Classical Subhashita' },
      { type: 'heading', level: 'h2', align: 'left', text: 'Key Highlights' },
      { type: 'list', ordered: false, items: ['Highlight point one', 'Highlight point two', 'Highlight point three'] },
    ],
  },
  {
    key: 'course',
    label: 'Course / IKS Spotlight',
    description: 'Structured overview, comparison table, and Sanskrit From Home link card.',
    blocks: [
      { type: 'heading', level: 'h2', align: 'left', text: 'About This Initiative' },
      { type: 'rich_text', html: '<p>Describe the topic, traditional lineage, and how learners can benefit.</p>' },
      {
        type: 'table',
        rows: [
          ['Topic / Shastra', 'Key Focus'],
          ['Overview', 'Core principles & foundational texts'],
          ['Learning Path', 'Self-paced lectures & guided study'],
        ],
      },
      {
        type: 'cta',
        heading: 'Explore Related Course',
        text: 'Continue learning on Sanskrit From Home with guided lectures and study materials.',
        linkLabel: 'Explore on Sanskrit From Home',
        linkUrl: 'https://www.sanskritfromhome.org/',
      },
    ],
  },
]);

export function makeBlogBlockId(prefix = 'bblk') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Produces a URL-safe kebab-case slug matching Backend SLUG_RE (/^[a-z0-9]+(-[a-z0-9]+)*$/).
export function slugifyBlogTitle(title) {
  return String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function createBlogBlock(type) {
  const id = makeBlogBlockId();
  switch (type) {
    case 'heading':
      return { id, type: 'heading', level: 'h2', align: 'left', text: 'Section Heading' };
    case 'image':
      return { id, type: 'image', src: '', alt: '', caption: '' };
    case 'quote':
      return { id, type: 'quote', text: 'Add an inspiring quote or shloka here.', citation: '' };
    case 'list':
      return { id, type: 'list', ordered: false, items: ['First point', 'Second point'] };
    case 'table':
      return {
        id,
        type: 'table',
        rows: [
          ['Column 1', 'Column 2'],
          ['Detail 1', 'Detail 2'],
        ],
      };
    case 'cta':
      return {
        id,
        type: 'cta',
        heading: 'Learn More',
        text: 'Share a helpful callout or course recommendation for readers.',
        linkLabel: 'Visit Sanskrit From Home',
        linkUrl: 'https://www.sanskritfromhome.org/',
      };
    case 'divider':
      return { id, type: 'divider' };
    case 'rich_text':
    default:
      return { id, type: 'rich_text', html: '<p>Write your paragraph here…</p>' };
  }
}

export function instantiateTemplateBlocks(templateKey) {
  const tpl = BLOG_STARTER_TEMPLATES.find((t) => t.key === templateKey) || BLOG_STARTER_TEMPLATES[0];
  return tpl.blocks.map((b) => ({
    ...b,
    id: makeBlogBlockId(),
    ...(b.items ? { items: [...b.items] } : {}),
    ...(b.rows ? { rows: b.rows.map((r) => [...r]) } : {}),
  }));
}

export function duplicateBlogBlock(block) {
  if (!block || typeof block !== 'object') return block;
  return {
    ...block,
    id: makeBlogBlockId(),
    ...(Array.isArray(block.items) ? { items: [...block.items] } : {}),
    ...(Array.isArray(block.rows) ? { rows: block.rows.map((r) => [...r]) } : {}),
  };
}

export function moveBlogBlock(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeHtml(html) {
  return String(html || '')
    .replace(/&nbsp;|\u00a0/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripTags(html) {
  return decodeHtml(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function safeHref(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s) || (s.startsWith('/') && !s.startsWith('//'))) {
    return s;
  }
  return '';
}

// Serializes builder blocks strictly using tags/attributes/classes allowed by
// Backend/src/modules/blog/sanitizeBody.js so saved HTML round-trips cleanly.
export function compileBlocksToHtml(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return '';
  const parts = [];

  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    switch (b.type) {
      case 'heading': {
        const tag = ['h2', 'h3', 'h4'].includes(b.level) ? b.level : 'h2';
        const alignClass =
          b.align === 'center' ? ' class="has-text-align-center"' : b.align === 'right' ? ' class="has-text-align-right"' : '';
        const text = escapeHtml(String(b.text || '').trim());
        if (text) parts.push(`<${tag}${alignClass}>${text}</${tag}>`);
        break;
      }
      case 'image': {
        const src = String(b.src || '').trim();
        if (!src) break;
        const alt = escapeHtml(String(b.alt || '').trim());
        const caption = String(b.caption || '').trim();
        const imgTag = `<figure><img src="${escapeHtml(src)}" alt="${alt}" /></figure>`;
        if (caption) {
          parts.push(`${imgTag}\n<p class="has-text-align-center"><em>${escapeHtml(caption)}</em></p>`);
        } else {
          parts.push(imgTag);
        }
        break;
      }
      case 'quote': {
        const text = escapeHtml(String(b.text || '').trim());
        if (!text) break;
        const citation = String(b.citation || '').trim();
        const citeHtml = citation ? `<p><strong>— ${escapeHtml(citation)}</strong></p>` : '';
        parts.push(`<blockquote><p>${text}</p>${citeHtml}</blockquote>`);
        break;
      }
      case 'list': {
        const tag = b.ordered ? 'ol' : 'ul';
        const items = (Array.isArray(b.items) ? b.items : [])
          .map((item) => String(item || '').trim())
          .filter(Boolean);
        if (items.length) {
          parts.push(`<${tag}>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</${tag}>`);
        }
        break;
      }
      case 'table': {
        const rows = (Array.isArray(b.rows) ? b.rows : []).filter((r) => Array.isArray(r) && r.length > 0);
        if (rows.length) {
          const rowHtml = rows
            .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`)
            .join('');
          parts.push(`<figure><table><tbody>${rowHtml}</tbody></table></figure>`);
        }
        break;
      }
      case 'cta': {
        const heading = String(b.heading || '').trim();
        const text = String(b.text || '').trim();
        const linkLabel = String(b.linkLabel || '').trim() || 'Learn more';
        const url = safeHref(b.linkUrl);
        if (!heading && !text && !url) break;
        const inner = [
          heading ? `<h3>${escapeHtml(heading)}</h3>` : '',
          text ? `<p>${escapeHtml(text)}</p>` : '',
          url ? `<p><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)}</a></p>` : '',
        ]
          .filter(Boolean)
          .join('');
        parts.push(`<div>${inner}</div>`);
        break;
      }
      case 'divider':
        parts.push('<hr />');
        break;
      case 'rich_text':
      default: {
        const html = String(b.html || '').trim();
        if (html) parts.push(html);
        break;
      }
    }
  }

  return parts.join('\n\n');
}

const VOID_TAGS = new Set(['br', 'hr', 'img']);

// Scans top-level HTML nodes without requiring a DOM so the same parser works
// identically in Node tests and browser components.
function splitTopLevelHtmlChunks(html) {
  const source = String(html || '').trim();
  if (!source) return [];
  const chunks = [];
  let pos = 0;

  while (pos < source.length) {
    while (pos < source.length && /\s/.test(source[pos])) pos += 1;
    if (pos >= source.length) break;

    if (source[pos] !== '<') {
      const nextTag = source.indexOf('<', pos);
      const rawText = (nextTag === -1 ? source.slice(pos) : source.slice(pos, nextTag)).trim();
      if (rawText) chunks.push(`<p>${escapeHtml(rawText)}</p>`);
      pos = nextTag === -1 ? source.length : nextTag;
      continue;
    }

    const closeAngle = source.indexOf('>', pos);
    if (closeAngle === -1) break;
    const openTagText = source.slice(pos, closeAngle + 1);
    const tagMatch = openTagText.match(/^<\s*\/?\s*([a-zA-Z0-9]+)/);
    if (!tagMatch) {
      pos = closeAngle + 1;
      continue;
    }

    const tagName = tagMatch[1].toLowerCase();
    const isClosing = /^<\s*\//.test(openTagText);
    const isSelfClosing = /\/\s*>$/.test(openTagText) || VOID_TAGS.has(tagName);
    if (isClosing || isSelfClosing) {
      if (isSelfClosing) chunks.push(openTagText);
      pos = closeAngle + 1;
      continue;
    }

    let depth = 1;
    let scan = closeAngle + 1;
    const tagTokenRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
    tagTokenRe.lastIndex = scan;
    let m;
    let endPos = source.length;
    while ((m = tagTokenRe.exec(source)) !== null) {
      const token = m[0];
      const selfClose = /\/\s*>$/.test(token) || VOID_TAGS.has(tagName);
      if (m[1]) {
        depth -= 1;
        if (depth === 0) {
          endPos = tagTokenRe.lastIndex;
          break;
        }
      } else if (!selfClose) {
        depth += 1;
      }
    }
    chunks.push(source.slice(pos, endPos));
    pos = endPos;
  }

  return chunks;
}

function pushOrMergeRichText(blocks, chunk) {
  const prev = blocks[blocks.length - 1];
  if (prev && prev.type === 'rich_text') {
    prev.html = `${prev.html}\n${chunk}`.trim();
  } else {
    blocks.push({ id: makeBlogBlockId(), type: 'rich_text', html: chunk });
  }
}

// Tags whose structure or interactive behavior cannot be represented as plain
// text inside simplified heading / table / quote builder blocks — chunks
// containing any of these stay as rich_text blocks so images, links,
// highlights, and nested structures are never silently stripped on load/save.
const RICH_INLINE_OR_NESTED_RE = /<(?:img|a|mark|u|sup|ins|h[1-6]|ul|ol|div|blockquote|table)\b/i;

export function parseHtmlToBlocks(html) {
  const chunks = splitTopLevelHtmlChunks(html);
  if (!chunks.length) return [];

  const blocks = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i].trim();
    if (!chunk) continue;

    // 1. Standalone divider
    if (/^<hr\b[^>]*\/?>$/i.test(chunk)) {
      blocks.push({ id: makeBlogBlockId(), type: 'divider' });
      continue;
    }

    // 2. Headings h2/h3/h4 (without inner links/images/marks/underlines — complex headings stay rich_text)
    const headingMatch = chunk.match(/^<(h[234])([^>]*)>([\s\S]*?)<\/\1>$/i);
    if (headingMatch && !/<(?!strong\b|b\b|em\b|i\b|\/(?:strong|b|em|i)\b)/i.test(headingMatch[3])) {
      const level = headingMatch[1].toLowerCase();
      const attrs = headingMatch[2] || '';
      const align = /has-text-align-center/i.test(attrs)
        ? 'center'
        : /has-text-align-right/i.test(attrs)
          ? 'right'
          : 'left';
      const text = stripTags(headingMatch[3]);
      if (text) {
        blocks.push({ id: makeBlogBlockId(), type: 'heading', level, align, text });
        continue;
      }
    }

    // 3. Plain-text table inside <figure> or standalone <table> (tables with images, links, marks, etc. stay rich_text)
    if (
      /^<(?:figure\b[^>]*>\s*)?<table\b/i.test(chunk) &&
      !RICH_INLINE_OR_NESTED_RE.test(chunk.replace(/<\/?table\b[^>]*>/gi, ''))
    ) {
      const rows = [];
      const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
      let trM;
      while ((trM = trRe.exec(chunk)) !== null) {
        const rowCells = [];
        const tdRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
        let tdM;
        while ((tdM = tdRe.exec(trM[1])) !== null) {
          rowCells.push(stripTags(tdM[1]));
        }
        if (rowCells.length) rows.push(rowCells);
      }
      if (rows.length) {
        blocks.push({ id: makeBlogBlockId(), type: 'table', rows });
        continue;
      }
    }

    // 4. Image inside <figure> or standalone <p><img ...></p> or bare <img>
    const imgMatch = chunk.match(
      /^(?:<figure\b[^>]*>\s*|<p\b[^>]*>\s*)?<img\b([^>]*)>(?:\s*<\/figure>|\s*<\/p>)?$/i
    );
    if (imgMatch) {
      const attrs = imgMatch[1] || '';
      const src = decodeHtml((attrs.match(/\bsrc="([^"]+)"/i) || [])[1] || '');
      const alt = decodeHtml((attrs.match(/\balt="([^"]*)"/i) || [])[1] || '');
      if (src) {
        let caption = '';
        const nextChunk = chunks[i + 1]?.trim() || '';
        const capMatch = nextChunk.match(/^<p\b[^>]*class="has-text-align-center"[^>]*>\s*<em>([\s\S]*?)<\/em>\s*<\/p>$/i);
        if (capMatch) {
          caption = stripTags(capMatch[1]);
          i += 1;
        }
        blocks.push({ id: makeBlogBlockId(), type: 'image', src, alt, caption });
        continue;
      }
    }

    // 5. Simple blockquote (blockquotes with inner links, images, or rich markup stay rich_text)
    const quoteMatch = chunk.match(/^<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>$/i);
    if (quoteMatch && !RICH_INLINE_OR_NESTED_RE.test(quoteMatch[1])) {
      const inner = quoteMatch[1].trim();
      const citeMatch = inner.match(/<p\b[^>]*>\s*<strong>—\s*([\s\S]*?)<\/strong>\s*<\/p>\s*$/i);
      const citation = citeMatch ? stripTags(citeMatch[1]) : '';
      const quoteBodyHtml = citeMatch ? inner.slice(0, citeMatch.index) : inner;
      const text = stripTags(quoteBodyHtml);
      if (text) {
        blocks.push({ id: makeBlogBlockId(), type: 'quote', text, citation });
        continue;
      }
    }

    // 6. Simple flat ul/ol (without nested links/HTML we want to preserve cleanly as rich_text)
    const listMatch = chunk.match(/^<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>$/i);
    if (listMatch && !/<(?!li\b|\/li\b)/i.test(listMatch[2])) {
      const ordered = listMatch[1].toLowerCase() === 'ol';
      const items = [...listMatch[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((m) => stripTags(m[1]))
        .filter(Boolean);
      if (items.length) {
        blocks.push({ id: makeBlogBlockId(), type: 'list', ordered, items });
        continue;
      }
    }

    // 7. Anything else (rich formatted paragraphs, embedded links, tables/lists with links, WordPress markup)
    pushOrMergeRichText(blocks, chunk);
  }

  return blocks;
}
