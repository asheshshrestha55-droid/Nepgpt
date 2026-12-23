import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NEPGPT_LANGUAGES, formatKnowledgeContext, searchKnowledge } from '../lib/knowledge.ts';
import { buildKnowledgeSearchTerms } from '../lib/db.ts';

// Credit-free, deterministic multilingual regression benchmark.
// It checks retrieval and prompt wiring; it does not claim to measure model
// generation quality and never calls Groq or another external AI service.
const mandatoryLanguages = [
  { code: 'ne', name: 'Nepali', query: 'देवनागरी स्वर र मात्रा', expected: 'nepali-script-and-vowels', script: 'अ, आ, इ, ई, उ, ऊ, ऋ, ए, ऐ, ओ, औ' },
  { code: 'hi', name: 'Hindi', query: 'हिंदी व्याकरण और देवनागरी', expected: 'hindi-language-foundations', script: 'नमस्ते' },
  { code: 'en', name: 'English', query: 'English grammar and punctuation', expected: 'english-grammar-and-writing', script: 'English' },
  { code: 'ja', name: 'Japanese', query: '日本語の文法と助詞を学びたい', expected: 'japanese-language-foundations', script: 'ひらがな' },
];

const configured = new Map(NEPGPT_LANGUAGES.map(({ code, name }) => [code, name]));
for (const language of mandatoryLanguages) {
  assert.equal(configured.get(language.code), language.name, `Mandatory language ${language.name} must be configured`);
  const results = searchKnowledge(language.query);
  assert.ok(results.length > 0, `${language.name}: expected knowledge retrieval for "${language.query}"`);
  assert.equal(results[0].id, language.expected, `${language.name}: expected ${language.expected} first, got ${results[0].id}`);
  const context = formatKnowledgeContext(language.query);
  assert.ok(context.includes(language.script), `${language.name}: retrieved context must preserve its native script`);
}

// Romanized Nepali and full-width Latin input should normalize to the same
// reviewed language material, while Japanese must be segmented without spaces.
assert.equal(searchKnowledge('Nepali swor ra matra')[0]?.id, 'nepali-script-and-vowels');
assert.equal(searchKnowledge('Ｎｅｐａｌｉ matra')[0]?.id, 'nepali-script-and-vowels');
assert.ok(searchKnowledge('ひらがな カタカナ 漢字').some((doc) => doc.id === 'japanese-language-foundations'));
assert.ok(searchKnowledge('हिंदी में संज्ञा और क्रिया').some((doc) => doc.id === 'hindi-language-foundations'));

// Database query terms must retain Devanagari combining marks, normalize
// compatibility characters, and produce overlapping Japanese bigrams.
const nepaliTerms = buildKnowledgeSearchTerms('नेपाली भाषा');
assert.ok(nepaliTerms.includes('नेपाली'), 'Devanagari matras/combining marks must remain attached to Nepali words');
const hindiTerms = buildKnowledgeSearchTerms('हिंदी व्याकरण');
assert.ok(hindiTerms.includes('हिंदी'), 'Hindi words must preserve combining marks');
const japaneseTerms = buildKnowledgeSearchTerms('日本語の文法');
assert.ok(japaneseTerms.includes('日本') && japaneseTerms.includes('本語'), 'Japanese search must include overlapping bigrams');
assert.ok(buildKnowledgeSearchTerms('Ｎｅｐａｌｉ').includes('nepali'), 'NFKC normalization must handle full-width Latin input');

// The chat route must explicitly support the four launch languages and retain
// script-specific guidance. These assertions test wiring, not generated quality.
const chatRoute = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
for (const phrase of [
  'Support English, Nepali, Hindi, Bengali, Chinese, and Japanese.',
  'JAPANESE LANGUAGE ACCURACY',
  'NEPALI LANGUAGE ACCURACY',
  'MIXED-LANGUAGE AND TRANSLATION',
  'हिजो, आज, भोलि, and बिहान',
  '日本語',
]) {
  assert.ok(chatRoute.includes(phrase), `Chat instructions must include: ${phrase}`);
}

console.log('PASS multilingual offline benchmark: Nepali, Hindi, English, Japanese retrieval, Unicode, and prompt wiring');
