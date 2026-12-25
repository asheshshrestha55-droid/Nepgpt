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
    assert.match(source, /controller\.abort\(\), 75_000/);
    assert.match(source, /stream: true/);
    assert.match(source, /fetch as expoFetch } from 'expo\/fetch'/);
    assert.match(source, /readAiSdkTextStream\(response/);
    assert.match(source, /reader\.read\(\)/);
    assert.match(source, /kind === '0'/);
    assert.match(source, /kind === '3'/);
    assert.match(source, /X-NepGPT-Conversation-Id/);
  });
});


describe('spoken reply and plugin controls', () => {
  it('persists voice reply preference and offers a stop-speaking action', () => {
    assert.match(source, /VOICE_REPLIES_KEY/);
    assert.match(source, /SecureStore\.setItemAsync\(VOICE_REPLIES_KEY/);
    assert.match(source, /Voice replies \{voiceRepliesEnabled \? 'ON' : 'OFF'\}/);
    assert.match(source, /accessibilityLabel="Stop speaking"/);
    assert.match(source, /onStopped: \(\) => setIsSpeaking\(false\)/);
  });
  it('loads an authenticated plugin catalog and persists enabled plugin IDs', () => {
    assert.match(source, /\/api\/plugins/);
    assert.match(source, /ENABLED_PLUGINS_KEY/);
    assert.match(source, /pluginIds: enabledPluginIds/);
    assert.match(source, /Plugins · \{enabledPluginIds\.length\}/);
  });
});
