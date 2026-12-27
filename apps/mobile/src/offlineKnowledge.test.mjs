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


  it('retrieves expanded biology, physics and chemistry notes in all four offline languages', () => {
    assert.equal(searchOfflineKnowledge('biology cells and DNA')[0]?.id, 'biology-en');
    assert.equal(searchOfflineKnowledge('नेपाली जीवविज्ञान कोष र डीएनए')[0]?.id, 'biology-ne');
    assert.equal(searchOfflineKnowledge('हिंदी भौतिकी गति और बल')[0]?.id, 'physics-hi');
    assert.equal(searchOfflineKnowledge('日本語 化学 原子と分子')[0]?.id, 'chemistry-ja');
    assert.equal(searchOfflineKnowledge('नेपाली रसायनशास्त्र परमाणु')[0]?.id, 'chemistry-ne');
  });

  it('retrieves computing and critical-thinking references without network access', () => {
    assert.equal(searchOfflineKnowledge('computer science algorithm debugging')[0]?.id, 'computing-en');
    assert.equal(searchOfflineKnowledge('हिंदी कंप्यूटर विज्ञान एल्गोरिदम')[0]?.id, 'computing-hi');
    assert.equal(searchOfflineKnowledge('नेपाली आलोचनात्मक सोच प्रमाण तर्क')[0]?.id, 'critical-thinking-ne');
    assert.equal(searchOfflineKnowledge('批判的思考と証拠')[0]?.id, 'critical-thinking-ja');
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
