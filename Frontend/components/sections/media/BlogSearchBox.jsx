'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { suggestBlogSearch } from '@/lib/blogSearchEngine';
import { foldForSearch } from '@/lib/searchEngine';

function buildBlogUrl({ category, tag, q, literal = false } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (tag) params.set('tag', tag);
  if (q) params.set('q', q);
  if (literal) params.set('literal', '1');
  const qs = params.toString();
  return qs ? `/media/blog?${qs}` : '/media/blog';
}

function HighlightMatch({ text = '', query = '' }) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery || !text) return <>{text}</>;

  const foldedText = foldForSearch(text);
  const tokens = foldForSearch(cleanQuery)
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return <>{text}</>;

  // Highlight the earliest matching token span cleanly without mutating original Unicode/IAST text
  let bestStart = -1;
  let bestLen = 0;
  for (const tok of tokens) {
    const idx = foldedText.indexOf(tok);
    if (idx !== -1 && (bestStart === -1 || idx < bestStart)) {
      bestStart = idx;
      bestLen = tok.length;
    }
  }

  // Fallback when NFD folding shifted indices slightly (e.g. combining marks) -> render plain
  if (bestStart === -1 || bestStart + bestLen > text.length) {
    return <>{text}</>;
  }

  return (
    <>
      {text.slice(0, bestStart)}
      <mark className="rounded bg-sky-mist px-0.5 font-semibold text-vyoma-blue-deep">
        {text.slice(bestStart, bestStart + bestLen)}
      </mark>
      {text.slice(bestStart + bestLen)}
    </>
  );
}

export function BlogSearchBox({
  corpus = [],
  categories = [],
  activeCategory = null,
  activeTag = null,
  initialQuery = '',
  idPrefix = 'blog-search',
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery || '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setValue(initialQuery || '');
  }, [initialQuery]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (!containerRef.current?.contains(e.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const trimmed = value.trim();

  const suggest = useMemo(
    () => suggestBlogSearch(corpus, categories, trimmed, { category: activeCategory }),
    [corpus, categories, trimmed, activeCategory]
  );

  // Keyboard-navigable flat action list: predictions first, then matching/recommended articles
  const navItems = useMemo(() => {
    const list = [];
    for (const p of suggest.predictions || []) {
      list.push({ kind: 'query', query: p.text, label: p.label });
    }
    for (const a of suggest.articles || []) {
      list.push({ kind: 'article', slug: a.slug, title: a.title });
    }
    return list;
  }, [suggest]);

  const runSearchQuery = (qText, { preserveCategory = true, literal = false } = {}) => {
    const clean = String(qText || '').trim();
    setOpen(false);
    setActiveIndex(-1);
    router.push(
      buildBlogUrl({
        category: preserveCategory ? activeCategory : null,
        tag: preserveCategory ? activeTag : null,
        q: clean || undefined,
        literal,
      })
    );
  };

  const openArticle = (slug) => {
    setOpen(false);
    setActiveIndex(-1);
    router.push(`/media/blog/${slug}`);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (activeIndex >= 0 && navItems[activeIndex]) {
      const picked = navItems[activeIndex];
      if (picked.kind === 'article') {
        openArticle(picked.slug);
      } else {
        setValue(picked.query);
        runSearchQuery(picked.query);
      }
      return;
    }
    runSearchQuery(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open || navItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? navItems.length - 1 : prev - 1));
    }
  };

  const listboxId = `${idPrefix}-listbox`;
  const hasArticles = (suggest.articles?.length || 0) > 0;
  const fallbackRecs = suggest.fallbackRecommendations || [];

  return (
    <div ref={containerRef} className="relative z-30">
      <form
        action="/media/blog"
        method="get"
        onSubmit={handleSubmit}
        className="flex items-stretch overflow-hidden rounded-2xl border border-vyoma-blue/20 bg-white p-1.5 shadow-[0_8px_24px_-10px_rgba(0,51,136,0.14)] transition-all focus-within:border-vyoma-blue focus-within:ring-2 focus-within:ring-vyoma-blue/25"
      >
        {activeCategory && <input type="hidden" name="category" value={activeCategory} />}
        {activeTag && <input type="hidden" name="tag" value={activeTag} />}
        <div className="flex items-center pl-2.5 text-vyoma-blue" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
          </svg>
        </div>
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          name="q"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label="Search blog articles with AI suggestions and typo tolerance"
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search topics, Sanskrit, festivals…"
          className="min-w-0 flex-1 bg-transparent px-2.5 py-2 font-sans text-sm text-charcoal placeholder:text-charcoal/55 focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setValue('');
              setActiveIndex(-1);
              inputRef.current?.focus();
              if (initialQuery) {
                router.push(buildBlogUrl({ category: activeCategory, tag: activeTag }));
              }
            }}
            aria-label="Clear blog search"
            className="mr-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center self-center rounded-full text-xs text-charcoal/55 transition-colors hover:bg-sky-mist hover:text-vyoma-blue-deep"
          >
            ✕
          </button>
        )}
        <button
          type="submit"
          aria-label="Search articles"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-vyoma-blue-deep to-vyoma-blue text-white shadow-sm transition-all hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        </button>
      </form>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          onMouseDown={(e) => {
            if (e.target.tagName !== 'INPUT') e.preventDefault();
          }}
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-vyoma-blue/20 bg-white/95 p-3 shadow-[0_22px_50px_-14px_rgba(0,31,84,0.28)] ring-1 ring-vyoma-blue/10 backdrop-blur-md"
        >
          {/* Header status strip */}
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>AI Smart Blog Search</span>
            </span>
            <span className="font-sans text-[11px] font-medium text-charcoal/55">
              {trimmed
                ? `${suggest.total} ${suggest.total === 1 ? 'match' : 'matches'}`
                : 'Typo-tolerant'}
            </span>
          </div>

          {/* Wrong search -> Correct search notice */}
          {trimmed && suggest.autoCorrected && suggest.correctedTo && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vyoma-blue/20 bg-sky-tint px-3 py-2 font-sans text-xs text-vyoma-blue-deep">
              <span>
                Corrected typo: showing matches for{' '}
                <strong className="font-bold">&ldquo;{suggest.correctedTo}&rdquo;</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setValue(suggest.correctedTo);
                  runSearchQuery(suggest.correctedTo);
                }}
                className="cursor-pointer font-semibold text-vyoma-blue underline underline-offset-2 hover:text-vyoma-blue-deep"
              >
                Use fix
              </button>
            </div>
          )}

          {trimmed && !suggest.autoCorrected && suggest.didYouMean && (
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-vyoma-blue/15 bg-sky-tint/80 px-3 py-1.5 font-sans text-xs text-charcoal">
              <span>Did you mean</span>
              <button
                type="button"
                onClick={() => {
                  setValue(suggest.didYouMean);
                  runSearchQuery(suggest.didYouMean);
                }}
                className="cursor-pointer font-bold text-vyoma-blue underline underline-offset-2 hover:text-vyoma-blue-deep"
              >
                {suggest.didYouMean}
              </button>
              <span>?</span>
            </div>
          )}

          {/* Predictive "what user is about to search" completions / AI starter topics */}
          {suggest.predictions?.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 font-sans text-[11px] font-bold uppercase tracking-wider text-charcoal/55">
                {trimmed ? 'Predicted Searches' : 'AI Suggested Topics'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggest.predictions.map((pred, idx) => {
                  const isHighlighted = activeIndex === idx;
                  const isFix = pred.type === 'correction';
                  return (
                    <button
                      key={`${pred.type}-${pred.text}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onClick={() => {
                        setValue(pred.text);
                        runSearchQuery(pred.text);
                      }}
                      className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-xs font-medium transition-colors ${
                        isHighlighted
                          ? 'border-vyoma-blue bg-vyoma-blue text-white'
                          : isFix
                          ? 'border-vyoma-blue/35 bg-sky-mist font-semibold text-vyoma-blue-deep hover:border-vyoma-blue'
                          : 'border-vyoma-blue/15 bg-sky-tint text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist'
                      }`}
                    >
                      {isFix && (
                        <span className={`text-[10px] font-bold uppercase ${isHighlighted ? 'text-white/90' : 'text-teal'}`}>
                          Fix:
                        </span>
                      )}
                      <span className="truncate">
                        {isHighlighted ? pred.label : <HighlightMatch text={pred.label} query={trimmed} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Instant matching articles OR AI recommended articles */}
          {hasArticles && (
            <div>
              <div className="mb-1.5 font-sans text-[11px] font-bold uppercase tracking-wider text-charcoal/55">
                {trimmed ? 'Top Matching Articles' : 'AI Recommended Reads'}
              </div>
              <ul className="flex max-h-[250px] flex-col gap-1 overflow-y-auto">
                {suggest.articles.map((article, idx) => {
                  const itemIndex = (suggest.predictions?.length || 0) + idx;
                  const isHighlighted = activeIndex === itemIndex;
                  return (
                    <li key={article.slug}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onClick={() => openArticle(article.slug)}
                        className={`flex w-full cursor-pointer flex-col rounded-xl px-2.5 py-2 text-left transition-colors ${
                          isHighlighted ? 'bg-sky-mist ring-1 ring-vyoma-blue/30' : 'hover:bg-sky-tint'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="line-clamp-1 font-sans text-[13px] font-semibold text-vyoma-blue-deep">
                            <HighlightMatch text={article.title} query={suggest.correctedTo || trimmed} />
                          </span>
                          <span className="shrink-0 rounded-full bg-sky-mist px-2 py-0.5 font-sans text-[10px] font-bold text-vyoma-blue-deep">
                            {article.reason}
                          </span>
                        </div>
                        {article.category && (
                          <span className="mt-0.5 font-sans text-[11px] font-medium text-teal">
                            {article.category}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Category-scoped empty state + AI fallback recommendations */}
          {trimmed && !hasArticles && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-sky-tint/60 p-3">
              <p className="font-sans text-xs font-medium text-charcoal">
                No direct match for &ldquo;{trimmed}&rdquo;
                {activeCategory ? ` inside "${activeCategory}"` : ''}.
              </p>
              {activeCategory && suggest.unfilteredCount > 0 && (
                <button
                  type="button"
                  onClick={() => runSearchQuery(trimmed, { preserveCategory: false })}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full bg-vyoma-blue px-3 py-1 font-sans text-xs font-semibold text-white hover:bg-vyoma-blue-deep"
                >
                  Search all categories ({suggest.unfilteredCount}{' '}
                  {suggest.unfilteredCount === 1 ? 'match' : 'matches'}) →
                </button>
              )}
              {fallbackRecs.length > 0 && (
                <div className="mt-2.5">
                  <div className="mb-1 font-sans text-[11px] font-bold uppercase tracking-wider text-teal">
                    AI Recommended Instead
                  </div>
                  <ul className="flex flex-col gap-1">
                    {fallbackRecs.map((rec) => (
                      <li key={rec.slug}>
                        <button
                          type="button"
                          onClick={() => openArticle(rec.slug)}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-left font-sans text-xs font-semibold text-vyoma-blue-deep shadow-sm hover:bg-sky-mist"
                        >
                          <span className="line-clamp-1">{rec.title}</span>
                          <span className="shrink-0 text-[10px] font-bold text-teal">{rec.reason}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {trimmed && hasArticles && (
            <button
              type="button"
              onClick={() => runSearchQuery(trimmed)}
              className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1 rounded-xl border border-vyoma-blue/20 bg-sky-tint px-3 py-2 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-mist hover:text-vyoma-blue-deep"
            >
              <span>
                View {suggest.total} {suggest.total === 1 ? 'result' : 'results'} for &ldquo;
                {suggest.correctedTo || trimmed}&rdquo;
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
