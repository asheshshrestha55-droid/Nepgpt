import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Deterministic regression checks for the reviewed Nepali training pack.
// These tests do not call Groq or require API/database secrets.
const trainingRoute = await readFile(new URL('../app/api/training/route.ts', import.meta.url), 'utf8');
const chatRoute = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');

const required = [
  'अ, आ, इ, ई, उ, ऊ, ऋ, ए, ऐ, ओ, औ',
  'औषधि',
  'पढेँ',
  'क + आ = का',
  'क + ई = की',
  'क + ऊ = कू',
  'क + उ = कु',
  'क + ऊ = कू',
  'म पुस्तक पढ्दै छु।',
  'म पुस्तक पढ्नेछु।',
];
for (const phrase of required) {
  assert.ok(trainingRoute.includes(phrase), `Nepali accuracy pack must include: ${phrase}`);
}

const forbidden = ['औँट', 'कू is a syllable, not a Nepali word meaning धन'];
for (const phrase of forbidden) {
  assert.ok(trainingRoute.includes(phrase), `The pack should explicitly guard against: ${phrase}`);
}

// Ensure the fixed pack is the only content auto-approved by the installer;
// ordinary user-submitted training documents must remain pending review.
assert.match(trainingRoute, /body\.action === 'install_nepali_accuracy_pack'/);
assert.match(trainingRoute, /VALUES \(\$\{title\}, \$\{category\}, \$\{language\}, \$\{content\}, \$\{sourceUrl \|\| null\}, \$\{license \|\| null\}, 'pending'\)/);
assert.match(trainingRoute, /\$\{nepaliAccuracyPack\.content\}.*'approved'/s);

// Confirm approved stored documents are connected to chat context.
assert.match(chatRoute, /searchStoredKnowledge\(query, 4\)/);
assert.match(chatRoute, /formatStoredKnowledgeContext\(documents\)/);

console.log('PASS Nepali accuracy pack vocabulary, vowels, matras, tense examples, approval safety, and chat retrieval wiring');
