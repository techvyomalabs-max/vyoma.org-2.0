import { revalidatePath } from 'next/cache';
import { resolveApiBase } from '../../../lib/apiConfig.js';
import { clearFrontendCache, setFrontendCacheEnabled } from '../../../lib/upstreamBalancer.js';
import { toFastSsrBase } from '../../../services/apiClient.js';

export async function POST(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return Response.json({ error: 'Missing admin session.' }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  try {
    const verify = await fetch(`${toFastSsrBase(resolveApiBase())}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!verify.ok) {
      return Response.json({ error: 'Not authorized.' }, { status: verify.status });
    }
  } catch {
    return Response.json({ error: 'Unable to verify admin session.' }, { status: 502 });
  }

  if (body?.action === 'toggle' && typeof body.enabled === 'boolean') {
    setFrontendCacheEnabled(body.enabled);
  }
  clearFrontendCache();
  revalidatePath('/media/blog', 'layout');
  revalidatePath('/', 'layout');

  return Response.json({
    ok: true,
    action: body?.action || 'clear',
    revalidatedAt: new Date().toISOString(),
  });
}
