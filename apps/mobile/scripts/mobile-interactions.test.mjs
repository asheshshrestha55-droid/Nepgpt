import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const source = readFileSync(new URL('../app/index.tsx', import.meta.url), 'utf8');
describe('Android chat interaction reliability contracts', () => {
  it('uses a safe-area provider and insets on every app screen', () => {
    const layout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
    assert.match(layout, /SafeAreaProvider/);
    assert.match(source, /import \{ SafeAreaView \} from 'react-native-safe-area-context'/);
    assert.match(source, /edges=\{\['top', 'right', 'bottom', 'left'\]\}/);
    assert.match(source, /translucent=\{false\}/);
  });
  it('persists one global speaker preference and blocks playback while disabled', () => {
    assert.match(source, /VOICE_REPLIES_KEY = 'nepgpt_voice_replies_enabled'/);
    assert.match(source, /SecureStore\.getItemAsync\(VOICE_REPLIES_KEY\)/);
    assert.match(source, /SecureStore\.setItemAsync\(VOICE_REPLIES_KEY, String\(enabled\)\)/);
    assert.match(source, /if \(!voicePreferenceReady \|\| !voiceRepliesEnabled \|\| !reply\?\.trim\(\)\) return/);
    assert.match(source, /accessibilityRole="switch"/);
    assert.match(source, /'🔊' : '🔇'/);
    assert.match(source, /disabled=\{!voicePreferenceReady \|\| !voiceRepliesEnabled\}/);
  });
  it('resizes Android content for the keyboard and keeps composer controls touch sized', () => {
    const config = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
    assert.equal(config.expo.android.softwareKeyboardLayoutMode, 'resize');
    assert.match(source, /behavior=\{Platform\.OS === 'ios' \? 'padding' : 'height'\}/);
    assert.match(source, /minHeight: 42/);
    assert.match(source, /width: 44, height: 44/);
  });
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
    assert.match(source, /accessibilityLabel="Voice input"/);
  });
  it('bounds permission and microphone startup with visible recovery errors', () => {
    assert.match(source, /requestPermissionsAsync\(\)/);
    assert.match(source, /requestMicrophonePermissionsAsync\(\)/);
    assert.match(source, /withDeadline\(permissionRequest, 15_000/);
    assert.match(source, /voiceStartTimer\.current = setTimeout/);
    assert.match(source, /The microphone did not start/);
  });
  it('uses a bounded CPU thread count for the local model runtime', () => {
    const offlineVision = readFileSync(new URL('../src/offlineVision.ts', import.meta.url), 'utf8');
    assert.match(offlineVision, /n_threads: 4/);
    assert.match(offlineVision, /n_ctx: 2048/);
    assert.match(offlineVision, /n_batch: 128/);
  });
  it('forces on-device speech recognition in Offline mode and uses microphone-only permission', () => {
    assert.match(source, /supportsOnDeviceRecognition\(\)/);
    assert.match(source, /requestMicrophonePermissionsAsync\(\)/);
    assert.match(source, /requiresOnDeviceRecognition: requiresOfflineSpeech/);
    assert.match(source, /offline speech pack/i);
    assert.match(source, /androidTriggerOfflineModelDownload\(\{ locale: voiceLanguage \}\)/);
    assert.match(source, /Download offline speech pack/);
    assert.match(source, /offlineExplanation/);
    assert.match(source, /language pack is not installed/);
  });
  it('uses the local knowledge library before requiring the large model and grounds model prompts', () => {
    assert.match(source, /answerOfflineKnowledgeQuestion\(value\)/);
    const offlineVision = readFileSync(new URL('../src/offlineVision.ts', import.meta.url), 'utf8');
    assert.match(offlineVision, /formatOfflineKnowledgeContext\(question\)/);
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
