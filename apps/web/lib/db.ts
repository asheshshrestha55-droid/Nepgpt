import { neon } from '@neondatabase/serverless';

export function getDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured.');
  return neon(url);
}

/**
 * Build bounded substring terms for languages that PostgreSQL's simple
 * full-text parser does not segment reliably (notably Chinese and Japanese).
 * Latin one- and two-character noise is ignored; Devanagari and other scripts
 * retain short meaningful tokens.
 */
export function buildKnowledgeSearchTerms(query: string): string[] {
  const normalized = query.normalize('NFKC').toLocaleLowerCase();
  const parts = normalized.match(/[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]+|[\\p{L}\\p{N}]+/gu) ?? [];
  const terms = new Set<string>();

  for (const part of parts) {
    if (/^[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]+$/u.test(part)) {
      if (part.length <= 2) terms.add(part);
      else {
        for (let index = 0; index < part.length - 1; index += 1) {
          terms.add(part.slice(index, index + 2));
        }
      }
    } else if ([...part].length >= (/^[a-z0-9]+$/i.test(part) ? 3 : 2)) {
      terms.add(part);
    }
    if (terms.size >= 16) break;
  }

  return [...terms].slice(0, 16);
}

export async function searchStoredKnowledge(query: string, limit = 4) {
  const normalizedQuery = query.trim().slice(0, 1000);
  const searchTerms = buildKnowledgeSearchTerms(normalizedQuery);
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.min(10, Math.floor(limit))) : 4;
  if (!process.env.DATABASE_URL || !normalizedQuery || safeLimit === 0) return [];
  const sql = getDatabase();
  return await sql`
    SELECT title, category, language, content, source_url
    FROM knowledge_documents
    WHERE review_status = 'approved'
      AND (
        to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, ''))
          @@ plainto_tsquery('simple', ${normalizedQuery})
        OR EXISTS (
          SELECT 1
          FROM unnest(${searchTerms}::text[]) AS search_term
          WHERE position(
            lower(search_term),
            lower(coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, ''))
          ) > 0
        )
      )
    ORDER BY
      ts_rank(
        to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, '')),
        plainto_tsquery('simple', ${normalizedQuery})
      ) DESC,
      (
        SELECT count(*)
        FROM unnest(${searchTerms}::text[]) AS search_term
        WHERE position(
          lower(search_term),
          lower(coalesce(title, '') || ' ' || coalesce(category, '') || ' ' || coalesce(content, ''))
        ) > 0
      ) DESC
    LIMIT ${safeLimit}
  `;
}

export function isTrainingAuthorized(request: Request) {
  const expected = process.env.NEPGPT_ADMIN_TOKEN;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer\\s+/i, '');
  return Boolean(expected && supplied && supplied === expected);
}
