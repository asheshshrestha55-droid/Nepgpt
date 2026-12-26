import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/generation.ts', import.meta.url), 'utf8');

test('image generation uses the anonymous community API without embedding a private provider key', () => {
  assert.match(source, /ANONYMOUS_API_KEY = '0000000000'/);
  assert.ok(source.includes('https://aihorde.net/api/v2'));
  assert.ok(source.includes('generate/async'));
  assert.ok(source.includes('generate/status'));
  assert.match(source, /censor_nsfw: true/);
  assert.match(source, /5 \\* 60_000/);
});

test('generated content can be exported as a text file and PDF', () => {
  assert.match(source, /shareGeneratedText/);
  assert.match(source, /shareGeneratedPdf/);
  assert.match(source, /Print\\.printToFileAsync/);
  assert.match(source, /Sharing\\.shareAsync/);
  assert.match(source, /escapeHtml/);
});
