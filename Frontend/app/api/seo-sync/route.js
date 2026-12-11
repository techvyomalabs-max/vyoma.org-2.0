import { NextResponse } from 'next/server';
import { resolveApiBase } from '@/lib/apiConfig';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const apiBase = resolveApiBase();
    const res = await fetch(`${apiBase}/public/seo/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    const body = await res.json().catch(() => null);
    return NextResponse.json(body || { success: false }, { status: res.status });
  } catch {
    return NextResponse.json(
      { success: false, message: 'SEO & engine telemetry temporarily unavailable.' },
      { status: 503 }
    );
  }
}

export async function POST() {
  try {
    const apiBase = resolveApiBase();
    const res = await fetch(`${apiBase}/public/seo/sync`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => null);
    return NextResponse.json(body || { success: false }, { status: res.status });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Failed to trigger SEO & GEO sync.' },
      { status: 503 }
    );
  }
}
