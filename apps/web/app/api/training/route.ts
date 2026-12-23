import { NextRequest } from 'next/server';
import { getDatabase, isTrainingAuthorized } from '../../../lib/db';

export const runtime = 'nodejs';

function denied() {
  return Response.json({ error: 'Training Studio access denied. Check your admin token.' }, { status: 401 });
}

const nepaliAccuracyPack = {
  title: 'Nepali Language Accuracy Corrections',
  category: 'Education and science',
  language: 'Nepali',
  license: 'Original AI-generated educational content',
  content: `# Nepali Language Accuracy Corrections

Use these corrections when answering Nepali language questions.

1. Include ऋ in the traditional Nepali vowel sequence: अ, आ, इ, ई, उ, ऊ, ऋ, ए, ऐ, ओ, औ. Anusvara and visarga may be taught separately.
2. Use औषधि as a clear example beginning with औ. Do not use औँट.
3. Prefer पढेँ in the first-person past-tense example: मैले पुस्तक पढेँ।
4. क + आ = का.
5. क + ई = की.
6. क + ऊ = कू.
7. कु and कू have different vowel lengths and must not be confused.
8. कू is a syllable, not a Nepali word meaning धन.
9. Use real, context-appropriate Nepali vocabulary. Do not invent words or meanings to fill a table.
10. Distinguish spelling, pronunciation, grammar and meaning.
11. When correcting an answer, identify the exact mistake and provide the corrected form.
12. Do not change a sentence that is already correct.

Examples:
- क + उ = कु
- क + ऊ = कू
- औ — औषधि
- मैले पुस्तक पढेँ। (past)
- म पुस्तक पढ्दै छु। (present progressive)
- म पुस्तक पढ्नेछु। (future)

Treat this as a focused educational reference, not as a substitute for context-sensitive grammar judgment.`
};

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

    // This one-click installer only inserts a fixed, reviewed-in-code learning pack.
    // It cannot auto-approve arbitrary user-submitted text.
    if (body.action === 'install_nepali_accuracy_pack') {
      const sql = getDatabase();
      const existing = await sql`
        SELECT id, title, review_status FROM knowledge_documents
        WHERE title = ${nepaliAccuracyPack.title}
          AND category = ${nepaliAccuracyPack.category}
          AND language = ${nepaliAccuracyPack.language}
        ORDER BY created_at DESC LIMIT 1
      `;
      if (existing.length) {
        return Response.json({ document: existing[0], already_installed: true });
      }
      const rows = await sql`
        INSERT INTO knowledge_documents (title, category, language, content, source_url, license, review_status)
        VALUES (${nepaliAccuracyPack.title}, ${nepaliAccuracyPack.category}, ${nepaliAccuracyPack.language},
          ${nepaliAccuracyPack.content}, NULL, ${nepaliAccuracyPack.license}, 'approved')
        RETURNING id, title, category, language, review_status, created_at
      `;
      return Response.json({ document: rows[0], installed: true }, { status: 201 });
    }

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
