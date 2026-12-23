import { neon } from '@neondatabase/serverless';

export function getDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured.');
  return neon(url);
}

export async function searchStoredKnowledge(query: string, limit = 4) {
  if (!process.env.DATABASE_URL || !query.trim()) return [];
  const sql = getDatabase();
  return await sql`
    SELECT title, category, language, content, source_url
    FROM knowledge_documents
    WHERE review_status = 'approved'
      AND to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, ''))
          @@ plainto_tsquery('simple', ${query.slice(0, 1000)})
    ORDER BY ts_rank(
      to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, '')),
      plainto_tsquery('simple', ${query.slice(0, 1000)})
    ) DESC
    LIMIT ${limit}
  `;
}

export function isTrainingAuthorized(request: Request) {
  const expected = process.env.NEPGPT_ADMIN_TOKEN;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\\s+/i, '');
  return Boolean(expected && supplied && supplied === expected);
}
