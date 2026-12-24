import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const source = readFileSync(new URL('../app/index.tsx', import.meta.url), 'utf8');
describe('Android chat interaction reliability contracts', () => {
  it('uses an in-app photo menu with camera and gallery actions', () => {
    assert.match(source, /<Modal visible={showAttachmentMenu}/);
    assert.match(source, /pickPhoto\('camera'\)/);
    assert.match(source, /pickPhoto\('library'\)/);
    assert.doesNotMatch(source, /Alert\.alert\(/);
  });
  it('keeps photo and voice controls independent of chat loading state', () => {
    const start = source.indexOf('accessibilityLabel="Add photo"');
    const end = source.indexOf('accessibilityLabel="Toggle spoken replies"');
    const controls = source.slice(start - 350, end + 350);
    assert.doesNotMatch(controls, /disabled={busy}/);
    assert.match(controls, /accessibilityLabel="Voice input"/);
  });
  it('bounds permission and microphone startup with visible recovery errors', () => {
    assert.match(source, /requestPermissionsAsync\(\), 15_000/);
    assert.match(source, /voiceStartTimer\.current = setTimeout/);
    assert.match(source, /The microphone did not start/);
  });
  it('preserves saved sessions during temporary network failures at launch', () => {
    assert.match(source, /A temporary network outage must not erase a valid saved session/);
    assert.match(source, /controller\.abort\(\), 10_000/);
    assert.match(source, /response\.status === 401 \|\| response\.status === 403/);
    assert.match(source, /Keep the last access token and refresh cookie for the next attempt/);
    assert.match(source, /finally\(\(\) => \{ if \(active\) setAuthReady\(true\); \}\)/);
  });
  it('uses one bounded wake-up request and bounds the chat request', () => {
    assert.doesNotMatch(source, /healthTimeout = setTimeout\(\(\) => healthController\.abort\(\), 90_000\)/);
    assert.match(source, /controller\.abort\(\), 12_000/);
    assert.doesNotMatch(source, /withDeadline\(refreshAccessToken\(\), 65_000/);
    assert.match(source, /if \(chatResponse\.status === 401\)/);
    assert.match(source, /withDeadline\(\s*refreshAccessToken\(\),\s*15_000/);
    assert.ok(source.indexOf('let chatResponse = await makeChatRequest(accessToken)') < source.indexOf('if (chatResponse.status === 401)'), 'send the chat request before attempting token refresh');
    assert.match(source, /chatResponse = await makeChatRequest\(accessToken\)/);
    assert.ok(source.includes("expoFetch(`${API_URL}/api/chat`, {"), 'streaming chat fetch must retain its request options object');
    assert.match(source, /within 78 seconds/);
    assert.match(source, /requestTimeout = setTimeout\(\(\) => controller\.abort\(\), 75_000\)/);
    const streamRead = source.indexOf('readAiSdkTextStream(response');
    const timeoutCleanup = source.indexOf('if (requestTimeout) clearTimeout(requestTimeout)');
    assert.ok(streamRead >= 0 && timeoutCleanup > streamRead, 'the chat timeout must remain active until the response stream is fully consumed');
    assert.match(source, /stream: true/);
    assert.match(source, /fetch as expoFetch } from 'expo\/fetch'/);
    assert.match(source, /readAiSdkTextStream\(response/);
    assert.match(source, /reader\.read\(\)/);
    assert.match(source, /kind === '0'/);
    assert.match(source, /kind === '3'/);
    assert.match(source, /X-NepGPT-Conversation-Id/);
  });
});
