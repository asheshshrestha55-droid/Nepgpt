import { getAccountContext } from '../../../../lib/account';
import { getDatabase } from '../../../../lib/db';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const account = await getAccountContext(request);
  if (!account) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!account.isAdmin) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sql = getDatabase();
  const accounts = await sql`
    SELECT u.id, u.name, u.email, u."emailVerified" AS email_verified,
      COALESCE(e.is_unlimited, false) AS is_unlimited,
      COALESCE(e.is_admin, false) AS is_admin,
      COALESCE(e.daily_message_limit, 25) AS daily_message_limit
    FROM neon_auth."user" u
    LEFT JOIN nepgpt_account_entitlements e ON e.user_id = u.id
    ORDER BY u."createdAt" DESC
    LIMIT 250
  `;
  return Response.json({ accounts });
}

export async function PATCH(request: Request) {
  const account = await getAccountContext(request);
  if (!account) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!account.isAdmin) return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid request.' }, { status: 400 });
  const payload = body as { email?: unknown; isUnlimited?: unknown; dailyMessageLimit?: unknown };
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: 'Enter a valid account email.' }, { status: 400 });
  }
  if (typeof payload.isUnlimited !== 'boolean') return Response.json({ error: 'isUnlimited must be true or false.' }, { status: 400 });
  const dailyLimit = payload.dailyMessageLimit === undefined ? 25 : Number(payload.dailyMessageLimit);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 10000) {
    return Response.json({ error: 'Daily limit must be between 0 and 10000.' }, { status: 400 });
  }
  const sql = getDatabase();
  const users = await sql`SELECT id FROM neon_auth."user" WHERE lower(email) = ${email} LIMIT 1`;
  if (!users.length) return Response.json({ error: 'No account with that email exists yet. Ask the person to sign up first.' }, { status: 404 });
  const userId = (users[0] as { id: string }).id;
  await sql`
    INSERT INTO nepgpt_account_entitlements (user_id, is_unlimited, daily_message_limit, updated_by)
    VALUES (${userId}::uuid, ${payload.isUnlimited}, ${dailyLimit}, ${account.id}::uuid)
    ON CONFLICT (user_id) DO UPDATE SET
      is_unlimited = EXCLUDED.is_unlimited,
      daily_message_limit = EXCLUDED.daily_message_limit,
      updated_at = now(),
      updated_by = EXCLUDED.updated_by
  `;
  return Response.json({ success: true, email, isUnlimited: payload.isUnlimited, dailyMessageLimit: dailyLimit });
}
