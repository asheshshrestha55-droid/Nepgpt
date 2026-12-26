import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Deterministic regression checks for the reviewed Nepali training pack and
// the Nepali-specific instructions sent to the language model.
// These tests do not call Groq or require API/database secrets.
const trainingRoute = await readFile(new URL('../app/api/training/route.ts', import.meta.url), 'utf8');
const chatRoute = await readFile(new URL('../app/api/chat/route.ts', import.meta.url), 'utf8');

const required = [
  'Japanese Language Accuracy and Advanced Grammar',
  'Advanced English Writing and Reasoning',
  'install_japanese_accuracy_pack',
  'install_english_quality_pack',
  '音読み',
  '謙譲語',
  'US, UK, or another English convention',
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

// Check that model instructions explicitly address the mistakes seen in
// actual NepGPT answers: missing vowels, incorrect matras, and Hindi mixing.
const promptRequirements = [
  'NEPALI LANGUAGE ACCURACY',
  'अ, आ, इ, ई, उ, ऊ, ऋ, ए, ऐ, ओ, औ',
  'क + आ = का',
  'क + ई = की',
  'क + उ = कु',
  'क + ऊ = कू',
  'हिजो, आज, भोलि, and बिहान',
  'कल or nonstandard mixtures such as सकाळमा',
  'पढेँ',
];
for (const phrase of promptRequirements) {
  assert.ok(chatRoute.includes(phrase), `NepGPT system prompt must include: ${phrase}`);
}

// Ensure the fixed pack is the only content auto-approved by the installer;
// ordinary user-submitted training documents must remain pending review.
assert.match(trainingRoute, /body\.action === 'install_nepali_accuracy_pack'/);
assert.match(trainingRoute, /body\.action === 'install_japanese_accuracy_pack'/);
assert.match(trainingRoute, /body\.action === 'install_english_quality_pack'/);
assert.match(trainingRoute, /VALUES \(\$\{title\}, \$\{category\}, \$\{language\}, \$\{content\}, \$\{sourceUrl \|\| null\}, \$\{license \|\| null\}, 'pending'\)/);
assert.match(trainingRoute, /\$\{nepaliAccuracyPack\.content\}.*'approved'/s);

// Confirm approved stored documents are connected to chat context.
assert.match(chatRoute, /searchStoredKnowledge\(query, 4\)/);
assert.match(chatRoute, /formatStoredKnowledgeContext\(documents\)/);

console.log('PASS Nepali training content, model language guidance, approval safety, and chat retrieval wiring');
