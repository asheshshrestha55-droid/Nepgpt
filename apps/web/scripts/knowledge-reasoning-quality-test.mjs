import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { searchKnowledge, formatKnowledgeContext } from '../lib/knowledge.ts';
import { REASONING_QUALITY_POLICY } from '../lib/reasoning-policy.mjs';

// Offline retrieval-quality tests: no network, model endpoint, or API credits.
const cases = [
  ['programming Python debugging', 'programming-foundations'],
  ['binary search data structures complexity', 'algorithms-and-data-structures'],
  ['scientific hypothesis experiment evidence', 'scientific-method'],
  ['business revenue profit expenses', 'business-finance-basics'],
  ['Nepali spelling grammar लेखन', 'nepali-writing-and-grammar'],
  ['日本語 文法 助詞', 'japanese-language-foundations'],
  ['हिंदी व्याकरण भाषा', 'hindi-language-foundations'],
  ['English grammar punctuation writing', 'english-grammar-and-writing'],
  ['नेपाल हिमालय काठमाडौँ geography', 'nepal-overview'],
  ['cybersecurity API key privacy secrets', 'cybersecurity-and-privacy-basics'],
];
for (const [query, expectedId] of cases) {
  const results = searchKnowledge(query);
  assert.equal(results[0]?.id, expectedId, `Best result for "${query}" should be ${expectedId}, got ${results[0]?.id}`);
}
assert.equal(searchKnowledge('the and what is please')[0], undefined, 'Stop-word-only queries should not retrieve unrelated documents');
assert.deepEqual(searchKnowledge('programming debugging', 0), []);
assert.deepEqual(searchKnowledge('programming debugging', -2), []);
assert.ok(searchKnowledge('programming debugging', 100).length <= 20, 'Result limit must be bounded');
assert.ok(formatKnowledgeContext('binary search complexity').includes('Algorithms and data structures'));

for (const section of ['TASK UNDERSTANDING', 'PROBLEM SOLVING', 'CODING AND TECHNICAL WORK', 'TEACHING AND EXPLANATION', 'CONVERSATION CONTINUITY', 'HONESTY AND LIMITATIONS']) {
  assert.ok(REASONING_QUALITY_POLICY.includes(section), `Missing reasoning section: ${section}`);
}
const route = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
assert.ok(route.includes("import { REASONING_QUALITY_POLICY } from '../../../lib/reasoning-policy.mjs'"));
assert.ok(route.includes('[SYSTEM_PROMPT, REASONING_QUALITY_POLICY, EVIDENCE_GROUNDED_ANSWER_POLICY, knowledgeContext]'));
console.log(`PASS NepGPT retrieval and reasoning quality checks: ${cases.length + 4 + 6 + 2} deterministic assertions; no API credits used.`);
