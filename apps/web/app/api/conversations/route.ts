import { getAccountContext } from '../../../lib/account';
import { getDatabase } from '../../../lib/db';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const account = await getAccountContext(request);
  if (!account) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const sql = getDatabase();
  const conversations = await sql`
    SELECT id, title, created_at, updated_at
    FROM nepgpt_conversations
    WHERE user_id = ${account.id}::uuid
    ORDER BY updated_at DESC
    LIMIT 100
  `;
  return Response.json({ conversations });
}
