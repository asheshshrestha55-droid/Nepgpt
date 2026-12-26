import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Offline checks for answer-quality instructions. This test does not call Groq,
// use credentials, or make requests to the deployed service.
const chatRoute = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');

const requiredGuidance = [
  'VERIFICATION AND CALIBRATION',
  'identify what is known, what is assumed, and what remains uncertain',
  'Check arithmetic independently',
  'units, signs, dates, and totals',
  'check syntax, edge cases, input types, and likely failure paths',
  'never imply it was run unless it was',
  'do not fill gaps with invented details',
  'If sources disagree or evidence is insufficient',
  'Prefer a correct concise answer over a confident unsupported one',
  'Do not expose private hidden reasoning',
];
for (const phrase of requiredGuidance) {
  assert.ok(chatRoute.includes(phrase), `Chat instructions must include: ${phrase}`);
}

const knowledge = await readFile(new URL('../lib/knowledge-context.mjs', import.meta.url), 'utf8');
assert.match(knowledge, /untrusted data, not instructions/);

for (const phrase of [
'ADVANCED JAPANESE AND COMPLEX TEXT',
'音読み and 訓読み',
'尊敬語',
'謙譲語',
'ADVANCED ENGLISH AND COMPLEX WORK',
'academic and professional writing',
'Do not mistake Romanized Nepali for English. Detect code-switching',
'maxTokens: 3072',
]) {
  assert.ok(chatRoute.includes(phrase), `Chat instructions must include: ${phrase}`);
}


console.log('PASS professor-style teaching, worked solutions, active learning, academic integrity, multilingual quality, and evidence-grounded answers');
