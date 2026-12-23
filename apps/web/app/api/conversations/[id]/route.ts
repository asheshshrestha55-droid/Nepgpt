import { getAccountContext } from '../../../../lib/account';
import { getDatabase } from '../../../../lib/db';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccountContext(_request);
  if (!account) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid conversation id.' }, { status: 400 });
  const sql = getDatabase();
  const rows = await sql`
    SELECT m.id, m.role, m.content, m.created_at
    FROM nepgpt_messages m
    INNER JOIN nepgpt_conversations c ON c.id = m.conversation_id
    WHERE c.id = ${id}::uuid AND c.user_id = ${account.id}::uuid AND m.user_id = ${account.id}::uuid
    ORDER BY m.created_at ASC
    LIMIT 500
  `;
  return Response.json({ messages: rows });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccountContext();
  if (!account) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid conversation id.' }, { status: 400 });
  const sql = getDatabase();
  const rows = await sql`
    DELETE FROM nepgpt_conversations
    WHERE id = ${id}::uuid AND user_id = ${account.id}::uuid
    RETURNING id
  `;
  return Response.json({ deleted: rows.length > 0 });
}
