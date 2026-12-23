export const runtime = 'nodejs';

export async function POST(request: Request) {
  const { consumeChatRateLimit } = await import('../../../../lib/chat-rate-limit');
  const rateLimit = consumeChatRateLimit(request);
  if (!rateLimit.allowed) return Response.json({ error: 'Too many refresh requests.' }, { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const cookie = body && typeof body === 'object' ? (body as { sessionCookie?: unknown }).sessionCookie : undefined;
  if (typeof cookie !== 'string' || cookie.length < 20 || cookie.length > 4096 || /[\r\n]/.test(cookie)) {
    return Response.json({ error: 'A valid mobile session is required.' }, { status: 401 });
  }
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) return Response.json({ error: 'Authentication is not configured.' }, { status: 503 });
  try {
    const response = await fetch(`${baseUrl}/token`, {
      headers: { Cookie: cookie, Origin: 'https://nepgpt.onrender.com' },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.token !== 'string') {
      return Response.json({ error: 'Your session expired. Please sign in again.' }, { status: 401 });
    }
    return Response.json({ token: data.token }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Could not refresh your session.' }, { status: 503 });
  }
}
