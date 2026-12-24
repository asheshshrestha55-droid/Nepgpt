import test from 'node:test';
import assert from 'node:assert/strict';
import { withDeadline } from '../src/requestDeadline.ts';

test('withDeadline returns a completed operation result', async () => {
  assert.equal(await withDeadline(Promise.resolve('ok'), 100, 'timed out'), 'ok');
});

test('withDeadline rejects when an operation never settles', async () => {
  await assert.rejects(
    withDeadline(new Promise(() => {}), 15, 'health check deadline reached'),
    /health check deadline reached/,
  );
});

test('withDeadline preserves an operation error', async () => {
  await assert.rejects(
    withDeadline(Promise.reject(new Error('network failed')), 100, 'timed out'),
    /network failed/,
  );
});

import { readFile } from 'node:fs/promises';

test('mobile health wake-up has a hard deadline and controls stay tappable while busy', async () => {
  const app = await readFile(new URL('../app/index.tsx', import.meta.url), 'utf8');
  assert.match(app, /withDeadline\(\s*fetch\(\`\$\{API_URL\}\/api\/health\`/);
  assert.match(app, /onPress=\{addPhoto\} accessibilityRole="button"/);
  assert.match(app, /onPress=\{isListening \? \(\) => ExpoSpeechRecognitionModule\.stop\(\) : startListening\}/);
  assert.doesNotMatch(app, /onPress=\{addPhoto\} disabled=\{busy\}/);
  assert.doesNotMatch(app, /onPress=\{isListening \?[^\n]*disabled=\{busy\}/);
  assert.doesNotMatch(app, /if \(isListening \|\| busy\) return/);
  assert.match(app, /ExpoSpeechRecognitionModule\.requestPermissionsAsync\(\)/);
  assert.match(app, /ExpoSpeechRecognitionModule\.start\(\{/);
  assert.match(app, /'audio-capture': 'Android could not access the microphone/);
  assert.match(app, /'language-not-supported': 'This phone does not support speech recognition/);
  assert.doesNotMatch(app, /await Speech\.stop\(\)/);
});
