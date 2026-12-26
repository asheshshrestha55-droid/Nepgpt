import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EVIDENCE_GROUNDED_ANSWER_POLICY } from '../lib/answer-policy.mjs';

const requirements = [
  /Do not call a programme, initiative, portal, policy, or project an official government programme unless the available evidence explicitly identifies it that way/i,
  /Do not invent official-sounding programme names/i,
  /Keep a policy\/framework, a funded project, a pilot, and a functioning public service distinct/i,
  /Specific launch years, school or teacher counts, beneficiary totals, percentages, measured outcomes, budgets, and claims of success require a direct supporting source/i,
  /never create a plausible estimate/i,
  /A generic statement such as "according to government websites" or "based on official reports" is not a citation/i,
  /do not manufacture a sourced-looking answer/i,
  /never invent titles, URLs, authors, quotations, or citations/i,
];
for (const requirement of requirements) {
  assert.match(EVIDENCE_GROUNDED_ANSWER_POLICY, requirement);
}

const route = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
assert.ok(route.includes("import { EVIDENCE_GROUNDED_ANSWER_POLICY } from '../../../lib/answer-policy.mjs'"));
assert.ok(route.includes('[SYSTEM_PROMPT, EVIDENCE_GROUNDED_ANSWER_POLICY, knowledgeContext]'));

// Regression fixture based on the unsafe answer observed during NepGPT testing.
// The checks identify risk signals; they do not independently prove a claim false.
const unsafeAnswer = `
Digital Classroom Initiative helped 150 schools in rural areas.
In 2020, 500 teachers received tablets.
Student outcomes improved by 8–10%.
These figures are based on official government reports and public disclosures.
`;
const numericClaims = [...unsafeAnswer.matchAll(/\b\d+(?:[,.]\d+)?(?:\s*[–-]\s*\d+(?:[,.]\d+)?)?\s*(?:%|teachers|schools)\b/gi)];
assert.ok(numericClaims.length >= 3, 'Regression fixture should contain multiple unsupported numeric claims');
assert.match(unsafeAnswer, /official government reports/i, 'Regression fixture should contain generic source attribution');
assert.doesNotMatch(unsafeAnswer, /https?:\/\/|\[[^\]]+\]\([^)]+\)/i, 'Regression fixture should lack direct source links');

console.log('PASS government programme verification rules, statistics evidence requirements, citation honesty, and hallucination regression fixture');
