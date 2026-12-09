import { NextResponse } from 'next/server';
import { searchPublicContent } from '@/lib/searchAggregate';

const POPULAR_QUERIES = [
  'Donate',
  'Free Courses',
  '80G & FCRA',
  'Annual Reports',
  'Leadership',
  'Volunteer',
  'FAQ',
];

const CACHE_TTL_MS = 15_000;
const CACHE_MAX = 100;
const suggestCache = new Map();

function getCached(key) {
  const entry = suggestCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    suggestCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key, data) {
  if (suggestCache.size >= CACHE_MAX) {
    const oldest = suggestCache.keys().next().value;
    if (oldest !== undefined) suggestCache.delete(oldest);
  }
  suggestCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim();

  if (!q) {
    return NextResponse.json({
      query: '',
      correctedFrom: null,
      correctedTo: null,
      corrections: [],
      results: [],
      suggestions: POPULAR_QUERIES,
      popular: POPULAR_QUERIES,
    });
  }

  const cacheKey = q.toLowerCase();
  const cached = getCached(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    const res = await searchPublicContent(q, { page: 1 });
    const payload = {
      query: res.query,
      correctedFrom: res.correctedFrom || null,
      correctedTo: res.correctedTo || null,
      corrections: res.corrections || [],
      total: res.total || 0,
      results: (res.results || []).slice(0, 6).map(({ href, title, text }) => ({
        href,
        title,
        text: text && text.length > 110 ? `${text.slice(0, 107)}…` : text || '',
      })),
      suggestions: res.suggestions || [],
      popular: POPULAR_QUERIES,
    };
    setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({
      query: q,
      correctedFrom: null,
      correctedTo: null,
      corrections: [],
      total: 0,
      results: [],
      suggestions: POPULAR_QUERIES,
      popular: POPULAR_QUERIES,
    });
  }
}
