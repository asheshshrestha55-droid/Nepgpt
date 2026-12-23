import { getKnowledgeCatalog } from '../../../lib/knowledge';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json(getKnowledgeCatalog(), {
    headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' },
  });
}
