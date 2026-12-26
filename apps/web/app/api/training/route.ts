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

const japaneseAccuracyPack = {
  title: 'Japanese Language Accuracy and Advanced Grammar',
  category: 'Education and science',
  language: 'Japanese',
  license: 'Original AI-generated educational content',
  content: `# Japanese Language Accuracy and Advanced Grammar

Use these principles for Japanese explanations, translation, and study help.

1. Keep hiragana, katakana, kanji, and romaji distinct. Do not replace Japanese script with romaji unless requested.
2. A kanji may have multiple readings. Explain the reading in the actual word or sentence; distinguish 音読み (on'yomi) and 訓読み (kun'yomi) when useful.
3. Explain particles by context. は often marks a topic or contrast; が often marks a subject or identifies new/focused information. Neither has one universal English equivalent.
4. に and で have different functions. に can mark a destination, time, recipient, or location of existence; で commonly marks the place or means of an action. Check the sentence before explaining.
5. Distinguish polite 丁寧語, respectful 尊敬語, and humble 謙譲語. Choose register for the relationship and situation.
6. Explain verb tense and aspect carefully. ている can describe an ongoing action, a resulting state, or a habitual action depending on the verb and context.
7. Preserve long vowels, small っ, and ん in kana and transliteration. Do not omit them in pronunciation guidance.
8. Distinguish literal translation from natural translation. Preserve tone, implied subjects, politeness, names, numbers, and paragraph structure.
9. For grammar multiple-choice questions, explain why the correct option fits and why plausible alternatives do not.
10. For difficult kanji, give a reading and meaning in context; do not invent readings, etymologies, or pitch-accent claims.
11. Use furigana when it helps the learner, especially at beginner levels; avoid unnecessary annotation in fluent prose.
12. State when an interpretation depends on context, dialect, or missing surrounding text.

Examples:
- 私は学生です。 — 私 marks the topic; は is not simply a word meaning “I”.
- 図書館で勉強します。 — で marks the place where the action occurs.
- 東京に住んでいます。 — に marks the location of residence.
- 雨が降っています。 — ている describes an ongoing event.

Adapt explanations to the learner's level (beginner through advanced/JLPT N1).`
};

const englishQualityPack = {
  title: 'Advanced English Writing and Reasoning',
  category: 'Education and science',
  language: 'English',
  license: 'Original AI-generated educational content',
  content: `# Advanced English Writing and Reasoning

Use these principles for English language, writing, and complex tasks.

1. Preserve meaning and the writer's voice when editing. Do not rewrite correct sentences merely to impose a personal style.
2. Distinguish grammar, spelling, punctuation, clarity, tone, and style; identify which kind of issue is present.
3. Follow the requested variety (US, UK, or another English convention) consistently.
4. Explain difficult grammar with the sentence's actual context; avoid claiming that a rule has no exceptions when it does.
5. For academic writing, make claims precise, connect evidence to conclusions, and never invent sources, quotations, or page numbers.
6. For professional writing, match the audience and purpose while keeping language clear, respectful, and concise.
7. For complex questions, separate facts, assumptions, interpretations, and unknowns.
8. For multi-part instructions, track every requested output and constraint so none are silently omitted.
9. For summaries, preserve the source's qualifications, uncertainty, and opposing views.
10. For mathematics and technical work, show auditable steps, define assumptions, and check calculations, units, and edge cases.
11. When correcting a sentence, provide the corrected version and a brief explanation of the actual error.
12. If multiple phrasings are valid, explain the difference in tone or emphasis rather than labeling one universally wrong.

Adapt depth and vocabulary to the user's level and requested format.`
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

    const extraPack = body.action === 'install_japanese_accuracy_pack'
      ? japaneseAccuracyPack
      : body.action === 'install_english_quality_pack'
        ? englishQualityPack
        : null;
    if (extraPack) {
      const sql = getDatabase();
      const existing = await sql`
        SELECT id, title, review_status FROM knowledge_documents
        WHERE title = ${extraPack.title}
          AND category = ${extraPack.category}
          AND language = ${extraPack.language}
        ORDER BY created_at DESC LIMIT 1
      `;
      if (existing.length) return Response.json({ document: existing[0], already_installed: true });
      const rows = await sql`
        INSERT INTO knowledge_documents (title, category, language, content, source_url, license, review_status)
        VALUES (${extraPack.title}, ${extraPack.category}, ${extraPack.language},
          ${extraPack.content}, NULL, ${extraPack.license}, 'approved')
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
    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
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
