import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { answerOfflineKnowledgeQuestion, searchOfflineKnowledge } from './offlineKnowledge.ts';

describe('bundled offline knowledge retrieval', () => {
  it('retrieves English study and science references without a network', () => {
    assert.equal(searchOfflineKnowledge('What is the scientific method?')[0]?.id, 'science-en');
    assert.equal(searchOfflineKnowledge('effective study methods')[0]?.id, 'learning-en');
  });

  it('retrieves Nepali references while preserving Devanagari words and matras', () => {
    assert.equal(searchOfflineKnowledge('नेपाली भाषा र व्याकरण')[0]?.id, 'nepali-grammar-ne');
    assert.ok(searchOfflineKnowledge('नेपालको भूगोल').some((document) => document.id === 'nepal-ne'));
  });

  it('retrieves Hindi grammar and science references', () => {
    assert.equal(searchOfflineKnowledge('हिंदी व्याकरण')[0]?.id, 'hindi-grammar-hi');
    assert.ok(searchOfflineKnowledge('विज्ञान और वैज्ञानिक पद्धति').some((document) => document.id === 'science-hi'));
  });

  it('retrieves Japanese material using overlapping CJK bigrams', () => {
    assert.equal(searchOfflineKnowledge('日本語の文法と助詞')[0]?.id, 'japanese-grammar-ja');
    assert.ok(searchOfflineKnowledge('科学的方法と証拠').some((document) => document.id === 'science-ja'));
  });

  it('formats local answers in the detected language and labels the library limitation', () => {
    assert.match(answerOfflineKnowledgeQuestion('नेपाली व्याकरण') || '', /उपकरणमै उपलब्ध ज्ञानबाट/);
    assert.match(answerOfflineKnowledgeQuestion('नेपालको भूगोल') || '', /उपकरणमै उपलब्ध ज्ञानबाट/);
    assert.match(answerOfflineKnowledgeQuestion('हिंदी व्याकरण') || '', /डिवाइस पर उपलब्ध ज्ञान से/);
    assert.match(answerOfflineKnowledgeQuestion('नेपाल के बारे में बताइए') || '', /डिवाइस पर उपलब्ध ज्ञान से/);
    assert.match(answerOfflineKnowledgeQuestion('日本語の文法') || '', /端末内の知識から/);
    assert.match(answerOfflineKnowledgeQuestion('English grammar') || '', /offline knowledge library/i);
  });

  it('does not invent answers for unsupported or time-sensitive questions', () => {
    assert.equal(answerOfflineKnowledgeQuestion('What is the latest stock price today?'), null);
    assert.equal(answerOfflineKnowledgeQuestion('Who won the match yesterday?'), null);
    assert.equal(answerOfflineKnowledgeQuestion('Tell me a new fact not in the library'), null);
  });

  it('bounds result counts and rejects empty queries', () => {
    assert.deepEqual(searchOfflineKnowledge(''), []);
    assert.ok(searchOfflineKnowledge('math', 100).length <= 5);
  });
});
