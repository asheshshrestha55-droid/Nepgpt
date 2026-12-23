import { NextRequest } from 'next/server';
import { getDatabase, isTrainingAuthorized } from '../../../lib/db';

export const runtime = 'nodejs';

function denied() {
  return Response.json({ error: 'Training Studio access denied. Check your admin token.' }, { status: 401 });
}

export async function GET(request: NextRequest) {
  if (!isTrainingAuthorized(request)) return denied();
  try {
    const sql = getDatabase();
    const documents = await sql`
      SELECT id, title, category, language, content, source_url, license, review_status, created_at
      FROM knowledge_documents ORDER BY created_at DESC LIMIT 100
    `;
    return Response.json({ documents }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Could not load documents. Check DATABASE_URL and database availability.' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!isTrainingAuthorized(request)) return denied();
  try {
    const body = await request.json();
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const language = typeof body.language === 'string' ? body.language.trim() : 'English';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const sourceUrl = typeof body.source_url === 'string' ? body.source_url.trim() : '';
    const license = typeof body.license === 'string' ? body.license.trim() : '';

    if (!title || !category || !content) {
      return Response.json({ error: 'Title, category, and content are required.' }, { status: 400 });
    }
    if (title.length > 180 || category.length > 100 || language.length > 40 || content.length > 30000) {
      return Response.json({ error: 'Document too large. Content limit is 30,000 characters.' }, { status: 400 });
    }
    if (sourceUrl && !/^https?:\\/\\//i.test(sourceUrl)) {
      return Response.json({ error: 'Source URL must begin with http:// or https://.' }, { status: 400 });
    }

    const sql = getDatabase();
    const rows = await sql`
      INSERT INTO knowledge_documents (title, category, language, content, source_url, license, review_status)
      VALUES (${title}, ${category}, ${language}, ${content}, ${sourceUrl || null}, ${license || null}, 'pending')
      RETURNING id, title, category, language, review_status, created_at
    `;
    return Response.json({ document: rows[0] }, { status: 201 });
  } catch {
    return Response.json({ error: 'Could not save document.' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isTrainingAuthorized(request)) return denied();
  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id : '';
    const status = body.review_status;
    if (!id || !['approved', 'rejected', 'pending'].includes(status)) {
      return Response.json({ error: 'Document ID and valid review status are required.' }, { status: 400 });
    }
    const sql = getDatabase();
    const rows = await sql`
      UPDATE knowledge_documents SET review_status = ${status}, updated_at = NOW()
      WHERE id = ${id}::uuid RETURNING id, title, category, review_status
    `;
    if (!rows.length) return Response.json({ error: 'Document not found.' }, { status: 404 });
    return Response.json({ document: rows[0] });
  } catch {
    return Response.json({ error: 'Could not update review status.' }, { status: 503 });
  }
}
