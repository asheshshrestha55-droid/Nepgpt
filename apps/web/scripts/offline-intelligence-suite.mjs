import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateExpression } from '../lib/plugins/calculator.ts';
import { searchKnowledge, NEPGPT_LANGUAGES } from '../lib/knowledge.ts';

// Deterministic, credential-free checks only. This suite never calls a live
// model, Render, Groq, or any external AI endpoint.
const arithmeticCases = [];
for (let i = 1; i <= 25; i++) {
  const a = i + 7;
  const b = (i % 9) + 2;
  arithmeticCases.push({ expression: `${a} + ${b}`, expected: a + b, category: 'addition' });
  arithmeticCases.push({ expression: `${a + b} - ${b}`, expected: a, category: 'subtraction' });
  arithmeticCases.push({ expression: `${a} * ${b}`, expected: a * b, category: 'multiplication' });
  arithmeticCases.push({ expression: `${a * b} / ${b}`, expected: a, category: 'division' });
}

assert.equal(arithmeticCases.length, 100, 'The arithmetic benchmark must contain 100 cases.');
for (const testCase of arithmeticCases) {
  assert.equal(
    evaluateExpression(testCase.expression),
    testCase.expected,
    `Calculator mismatch for ${testCase.expression}`,
  );
}

const advancedCases = [
  ['2 + 3 * 4', 14],
  ['(2 + 3) * 4', 20],
  ['2 ^ 3', 8],
  ['2 ^ 3 ^ 2', 512],
  ['-5 + 12', 7],
  ['-(5 + 2) * 3', -21],
  ['18 / (2 + 1)', 6],
  ['0.5 * 0.2', 0.1],
  ['3 + -2', 1],
  ['2 * (3 + (4 * 5))', 46],
];
for (const [expression, expected] of advancedCases) {
  assert.equal(evaluateExpression(expression), expected, `Advanced calculator mismatch for ${expression}`);
}

const invalidCases = [
  '', ' ', '1 / 0', '0 / 0', '1 +', '(2 + 3', '2 + 3)', 'hello',
  'process.exit()', 'require("fs")', '2 ** 3', '1e9 + 1', 'NaN', 'Infinity',
  '1; console.log(1)', '2 // 2', '1 / (3 - 3)', '9 ^ 999', '1 + '.repeat(110),
  '2 + 3 trailing text',
];
for (const expression of invalidCases) {
  assert.equal(evaluateExpression(expression), null, `Unsafe or invalid expression should be rejected: ${expression}`);
}

const retrievalCases = [
  ['study and revision', 'study revision active recall', 'learning-how-to-learn'],
  ['science evidence', 'scientific method hypothesis evidence', 'scientific-method'],
  ['Nepal geography', 'Nepal Kathmandu Himalaya geography', 'nepal-overview'],
  ['Nepal history', 'history of Nepal republic', 'nepal-history-caution'],
  ['programming', 'programming Python debugging', 'programming-foundations'],
  ['finance', 'business finance revenue profit', 'business-finance-basics'],
  ['mathematics', 'mathematics algebra percentage', 'mathematics-problem-solving'],
  ['current information', 'latest current news verification', 'news-verification'],
  ['critical thinking', 'critical thinking sources facts', 'general-critical-thinking'],
  ['Nepali script', 'Nepali Devanagari vowels matra', 'nepali-script-and-vowels'],
  ['Nepali writing', 'Nepali grammar spelling writing', 'nepali-writing-and-grammar'],
  ['English grammar', 'English grammar writing punctuation', 'english-grammar-and-writing'],
  ['web development', 'web frontend backend API', 'web-development-foundations'],
  ['software testing', 'software testing debugging regression', 'software-testing-and-debugging'],
  ['cybersecurity', 'cybersecurity privacy API key secrets', 'cybersecurity-and-privacy-basics'],
  ['algorithms', 'algorithms data structures complexity', 'algorithms-and-data-structures'],
  ['research sources', 'research source evaluation evidence', 'research-and-source-evaluation'],
  ['planning', 'planning goals decision checklist', 'practical-planning-and-decision-making'],
  ['Hindi', 'हिंदी भाषा व्याकरण', 'hindi-language-foundations'],
  ['Bengali', 'বাংলা ভাষা ব্যাকরণ', 'bengali-language-foundations'],
  ['Chinese', '中文 汉语 拼音 汉字', 'chinese-language-foundations'],
  ['Japanese', '日本語 文法 助詞', 'japanese-language-foundations'],
];
for (const [label, query, expectedId] of retrievalCases) {
  assert.ok(
    searchKnowledge(query).some((document) => document.id === expectedId),
    `Knowledge retrieval failed for ${label} (${query})`,
  );
}

const languageCodes = new Set(NEPGPT_LANGUAGES.map((language) => language.code));
for (const code of ['ne', 'hi', 'en', 'ja']) {
  assert.ok(languageCodes.has(code), `Mandatory launch language missing: ${code}`);
}

const answerPolicy = await readFile(new URL('../lib/answer-policy.mjs', import.meta.url), 'utf8');
for (const phrase of [
  'independently check the result',
  'identify the requested outcome, constraints',
  'transcribe only text that is actually legible',
  'prioritize primary and current sources',
  'Match the user',
]) {
  assert.ok(answerPolicy.includes(phrase), `Answer quality policy missing: ${phrase}`);
}

const total = arithmeticCases.length + advancedCases.length + invalidCases.length + retrievalCases.length + 4 + 5;
console.log(`PASS NepGPT offline intelligence suite: ${total} deterministic checks`);
console.log(`  Arithmetic: ${arithmeticCases.length + advancedCases.length} valid cases`);
console.log(`  Invalid-input safety: ${invalidCases.length} cases`);
console.log(`  Knowledge retrieval: ${retrievalCases.length} cases`);
console.log('  Launch-language configuration: 4 checks');
console.log('  Answer-quality guidance: 5 checks');
console.log('No live model requests or API credits were used.');
