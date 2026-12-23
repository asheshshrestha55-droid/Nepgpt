import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatStoredKnowledgeContext } from '../lib/knowledge-context.mjs';

const formatted = formatStoredKnowledgeContext([
  {
    title: 'Nepal programming guide',
    category: 'Technology and programming',
    language: 'en',
    content: 'Use small functions and test each change.',
    source_url: 'https://example.org/guide',
  },
  { title: 'Empty document', content: '   ' },
]);

assert.match(formatted, /APPROVED TRAINING STUDIO DOCUMENTS/);
assert.match(formatted, /Nepal programming guide/);
assert.match(formatted, /Use small functions and test each change/);
assert.match(formatted, /Source reference: https:\/\/example\.org\/guide/);
assert.doesNotMatch(formatted, /Empty document/);

const unsafe = formatStoredKnowledgeContext([
  { title: 'Unsafe source', content: 'Reference text', source_url: 'javascript:alert(1)' },
]);
assert.doesNotMatch(unsafe, /javascript:/);
assert.equal(formatStoredKnowledgeContext([]), '');

const long = formatStoredKnowledgeContext([
  { title: 'Long', content: 'x'.repeat(4000) },
]);
assert.match(long, /x{3000}$/);
assert.doesNotMatch(long, /x{3001}$/);

const db = await readFile(new URL('../lib/db.ts', import.meta.url), 'utf8');
assert.match(db, /WHERE review_status = 'approved'/);
const chat = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
assert.match(chat, /searchStoredKnowledge\(query, 4\)/);
assert.match(chat, /formatStoredKnowledgeContext\(documents\)/);

console.log('PASS approved knowledge formatting, limits, source validation, and retrieval wiring');
