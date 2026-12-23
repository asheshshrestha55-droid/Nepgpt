import assert from 'node:assert/strict';
import { buildKnowledgeSearchTerms } from '../lib/db.ts';

const cases = [
  { query: '日本語の文法と助詞', expected: ['日本', '本語', '語の', 'の文', '文法'] },
  { query: '汉字和拼音', expected: ['汉字', '字和', '和拼', '拼音'] },
  { query: 'नेपाली भाषा र व्याकरण', expected: ['नेपाली', 'भाषा', 'व्याकरण'] },
  { query: 'Hindi grammar and learning', expected: ['hindi', 'grammar', 'and', 'learning'] },
];

for (const testCase of cases) {
  const terms = buildKnowledgeSearchTerms(testCase.query);
  for (const expected of testCase.expected) {
    assert.ok(terms.includes(expected), `Expected "${expected}" in terms for "${testCase.query}"; got ${terms.join(', ')}`);
  }
}
assert.deepEqual(buildKnowledgeSearchTerms(''), []);
assert.deepEqual(buildKnowledgeSearchTerms('a b'), []);
assert.ok(buildKnowledgeSearchTerms('日本語'.repeat(20)).length <= 16, 'Search terms must be bounded');
console.log('PASS multilingual stored-knowledge query term generation');
