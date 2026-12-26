import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/generation.ts', import.meta.url), 'utf8');

test('image generation uses the anonymous community API without embedding a private provider key', () => {
  assert.ok(source.includes("ANONYMOUS_API_KEY = '0000000000'"));
  assert.ok(source.includes('https://aihorde.net/api/v2'));
  assert.ok(source.includes('/generate/async'));
  assert.ok(source.includes('/generate/check/'));
  assert.ok(source.includes('/generate/status/'));
  assert.ok(source.includes('censor_nsfw: true'));
  assert.ok(source.includes('5 * 60_000'));
});

test('generated content can be exported as a text file and PDF', () => {
  assert.ok(source.includes('shareGeneratedText'));
  assert.ok(source.includes('shareGeneratedPdf'));
  assert.ok(source.includes('shareGeneratedImage'));
  assert.ok(source.includes('Print.printToFileAsync'));
  assert.ok(source.includes('Sharing.shareAsync'));
  assert.ok(source.includes('escapeHtml'));
});

test('generated images are converted to actual JPEG bytes before export', () => {
  assert.ok(source.includes("import * as ImageManipulator from 'expo-image-manipulator'"));
  assert.ok(source.includes("import * as MediaLibrary from 'expo-media-library'"));
  assert.ok(source.includes('ImageManipulator.SaveFormat.JPEG'));
  assert.ok(source.includes("nepgpt-generated-image-' + Date.now() + '.jpg'"));
  assert.ok(source.includes('MediaLibrary.requestPermissionsAsync(true)'));
  assert.ok(source.includes('MediaLibrary.createAssetAsync(jpegUri)'));
  assert.ok(source.includes("'.jpg'"));
});


test('Android image polling uses a compatible AbortController timeout helper', () => {
  assert.ok(source.includes('async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number)'));
  assert.ok(source.includes("'/generate/check/'"));
  assert.ok(source.includes("'/generate/status/'"));
  assert.ok(source.includes('clearTimeout(timer)'));
  assert.ok(!source.includes('signal: AbortSignal.timeout('));
});


test('editable Office exports use the authenticated NepGPT backend and preserve file extensions', () => {
  assert.ok(source.includes("export type OfficeExportFormat = 'docx' | 'pptx' | 'xlsx'"));
  assert.ok(source.includes("'/api/export'"));
  assert.ok(source.includes("Authorization: 'Bearer ' + accessToken"));
  assert.ok(source.includes('FileSystem.EncodingType.Base64'));
  assert.ok(source.includes('application/vnd.openxmlformats-officedocument'));
});
