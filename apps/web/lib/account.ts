import { jwtVerify, createRemoteJWKSet } from 'jose';
import { auth } from './auth/server';
import { getDatabase } from './db';

export type AccountContext = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  isUnlimited: boolean;
  dailyMessageLimit: number;
};

let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;
function getJwks() {
  if (!process.env.NEON_AUTH_JWKS_URL) throw new Error('NEON_AUTH_JWKS_URL is not configured.');
  remoteJwks ??= createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
  return remoteJwks;
}

export async function getAccountContext(request?: Request): Promise<AccountContext | null> {
  let user: { id?: string; name?: string; email?: string } | undefined;
  const authorization = request?.headers.get('authorization') || '';
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];

  if (bearer) {
    try {
      const { payload } = await jwtVerify(bearer, getJwks(), {
        issuer: new URL(process.env.NEON_AUTH_BASE_URL!).origin,
      });
      if (!payload.sub || !/^[0-9a-f-]{36}$/i.test(payload.sub)) return null;
      const sql = getDatabase();
      const rows = await sql`
        SELECT id, name, email
        FROM neon_auth."user"
        WHERE id = ${payload.sub}::uuid
          AND "emailVerified" = true
          AND COALESCE(banned, false) = false
        LIMIT 1
      `;
      user = rows[0] as { id: string; name: string; email: string } | undefined;
    } catch {
      return null;
    }
  } else {
    const { data: session } = await auth.getSession();
    user = session?.user as { id?: string; name?: string; email?: string } | undefined;
  }
  if (!user?.id || !user.email) return null;

  const email = user.email.trim().toLowerCase();
  const admins = (process.env.NEPGPT_ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const isAdmin = admins.includes(email);
  const sql = getDatabase();

  if (isAdmin) {
    await sql`
      INSERT INTO nepgpt_account_entitlements (user_id, is_admin, is_unlimited, daily_message_limit)
      VALUES (${user.id}::uuid, true, true, 25)
      ON CONFLICT (user_id) DO UPDATE
      SET is_admin = true, is_unlimited = true, updated_at = now()
    `;
  } else {
    await sql`
      INSERT INTO nepgpt_account_entitlements (user_id)
      VALUES (${user.id}::uuid)
      ON CONFLICT (user_id) DO NOTHING
    `;
  }

  const rows = await sql`
    SELECT is_admin, is_unlimited, daily_message_limit
    FROM nepgpt_account_entitlements
    WHERE user_id = ${user.id}::uuid
    LIMIT 1
  `;
  const entitlement = rows[0] as { is_admin: boolean; is_unlimited: boolean; daily_message_limit: number } | undefined;
  return {
    id: user.id,
    name: user.name || email,
    email,
    isAdmin: isAdmin || Boolean(entitlement?.is_admin),
    isUnlimited: Boolean(entitlement?.is_unlimited) || isAdmin,
    dailyMessageLimit: Number(entitlement?.daily_message_limit ?? 25),
  };
}

export async function consumeDailyMessage(userId: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false;
  const sql = getDatabase();
  const rows = await sql`
    INSERT INTO nepgpt_daily_usage (user_id, usage_date, message_count)
    VALUES (${userId}::uuid, (now() AT TIME ZONE 'UTC')::date, 1)
    ON CONFLICT (user_id, usage_date) DO UPDATE
      SET message_count = nepgpt_daily_usage.message_count + 1
      WHERE nepgpt_daily_usage.message_count < ${limit}
    RETURNING message_count
  `;
  return rows.length > 0;
}

export async function saveChatTurn(
  userId: string,
  conversationId: string,
  userText: string,
  assistantText: string,
): Promise<void> {
  const sql = getDatabase();
  const owned = await sql`
    INSERT INTO nepgpt_conversations (id, user_id, title)
    VALUES (${conversationId}::uuid, ${userId}::uuid, ${userText.slice(0, 80) || 'New chat'})
    ON CONFLICT (id) DO UPDATE
      SET updated_at = now()
      WHERE nepgpt_conversations.user_id = ${userId}::uuid
    RETURNING id
  `;
  if (!owned.length) throw new Error('conversation_access_denied');

  await sql`
    INSERT INTO nepgpt_messages (conversation_id, user_id, role, content)
    VALUES
      (${conversationId}::uuid, ${userId}::uuid, 'user', ${userText.slice(0, 12000)}),
      (${conversationId}::uuid, ${userId}::uuid, 'assistant', ${assistantText.slice(0, 24000)})
  `;
  await sql`
    UPDATE nepgpt_conversations SET updated_at = now()
    WHERE id = ${conversationId}::uuid AND user_id = ${userId}::uuid
  `;
}
