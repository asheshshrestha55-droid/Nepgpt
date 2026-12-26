import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { REASONING_QUALITY_POLICY } from '../lib/reasoning-policy.mjs';

const requiredSections = [
  'TASK UNDERSTANDING AND PLAN',
  'PROBLEM-SOLVING',
  'ANSWER QUALITY CHECK',
  'CODING AND TECHNICAL TASKS',
  'TEACHING AND EXPLANATION',
  'CONVERSATION CONTINUITY',
  'HONESTY AND LIMITATIONS',
];
for (const section of requiredSections) {
  assert.ok(REASONING_QUALITY_POLICY.includes(section), `Missing reasoning guidance: ${section}`);
}

const normalizedPolicy = REASONING_QUALITY_POLICY.toLowerCase();
for (const requirement of [
  'Do not invent missing values',
  'verify it with a second method',
  'check edge cases, invalid input, failure paths, security, and compatibility',
  'never claim a build, test, deployment, or device check succeeded unless it was verified',
  'Do not ask users to repeat information already available',
  'Do not expose private hidden reasoning',
]) {
  assert.ok(normalizedPolicy.includes(requirement.toLowerCase()), `Missing quality requirement: ${requirement}`);
}

const route = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');
assert.ok(route.includes("import { REASONING_QUALITY_POLICY } from '../../../lib/reasoning-policy.mjs'"));
assert.ok(route.includes('[SYSTEM_PROMPT, REASONING_QUALITY_POLICY, EVIDENCE_GROUNDED_ANSWER_POLICY, knowledgeContext]'));

console.log('PASS reasoning quality policy and chat route integration; no live AI/API calls made');
