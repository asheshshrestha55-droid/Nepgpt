import { consumeChatRateLimit } from '../../../../lib/chat-rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const rateLimit = consumeChatRateLimit(request);
  if (!rateLimit.allowed) {
    return Response.json({ error: 'Too many sign-in attempts. Please wait and try again.' }, {
      status: 429,
      headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
    });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid sign-in request.' }, { status: 400 });
  const { email, password } = body as { email?: unknown; password?: unknown };
  if (typeof email !== 'string' || typeof password !== 'string' || email.length > 254 || password.length < 8 || password.length > 256) {
    return Response.json({ error: 'Enter a valid email and password.' }, { status: 400 });
  }
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) return Response.json({ error: 'Authentication is not configured.' }, { status: 503 });
  const origin = 'https://nepgpt.onrender.com';
  try {
    const signIn = await fetch(`${baseUrl}/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ email: email.trim(), password }),
      cache: 'no-store',
    });
    const signInData = await signIn.json().catch(() => ({}));
    if (!signIn.ok) {
      return Response.json({ error: 'Email or password is incorrect, or the email has not been verified.' }, { status: signIn.status === 429 ? 429 : 401 });
    }
    const setCookies = typeof signIn.headers.getSetCookie === 'function'
      ? signIn.headers.getSetCookie()
      : [signIn.headers.get('set-cookie') || ''];
    const cookie = setCookies.map(value => value.split(';')[0]).filter(Boolean).join('; ');
    if (!cookie) return Response.json({ error: 'Could not establish a secure mobile session.' }, { status: 502 });
    const tokenResponse = await fetch(`${baseUrl}/token`, {
      headers: { Cookie: cookie, Origin: origin },
      cache: 'no-store',
    });
    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof tokenData.token !== 'string') {
      return Response.json({ error: 'Could not create a mobile access token.' }, { status: 502 });
    }
    return Response.json({
      token: tokenData.token,
      sessionCookie: cookie,
      user: signInData.user ? { name: signInData.user.name, email: signInData.user.email } : { email: email.trim() },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Sign-in service is temporarily unavailable.' }, { status: 503 });
  }
}
