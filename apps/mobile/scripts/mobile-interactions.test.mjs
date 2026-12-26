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
    assert.match(source, /requestPermissionsAsync\(\), 15_000/);
    assert.match(source, /voiceStartTimer\.current = setTimeout/);
    assert.match(source, /The microphone did not start/);
  });

  it('exposes generation tools from the existing chat composer without a separate mode', () => {
    assert.match(source, /accessibilityLabel="Open creation tools"/);
    assert.match(source, /Create with NepGPT/);
    assert.match(source, /Create an image/);
    assert.match(source, /Write a document/);
    assert.match(source, /Generate code/);
    assert.match(source, /Create a presentation/);
    assert.match(source, /Create a spreadsheet/);
    assert.match(source, /Create a diagram/);
    assert.match(source, /generateCommunityImage/);
    assert.match(source, /shareGeneratedPdf/);
    assert.match(source, /shareGeneratedText/);
    assert.match(source, /research partner, LAION/);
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


  it('formats generated document, code, presentation, spreadsheet and diagram requests explicitly', () => {
    assert.match(source, /Return clean Markdown/);
    assert.match(source, /correctly labelled fenced code blocks/);
    assert.match(source, /speaker notes/);
    assert.match(source, /Return ONLY valid CSV/);
    assert.match(source, /valid Mermaid diagram/);
  });

  it('exports generated CSV, Mermaid and common code languages with useful file extensions', () => {
    assert.match(source, /nepgpt-spreadsheet\.csv/);
    assert.match(source, /nepgpt-diagram\.mmd/);
    assert.match(source, /nepgpt-code\./);
    assert.match(source, /nepgpt-document\.md/);
  });


  it('routes direct image and logo prompts into the image generator from chat', () => {
    assert.match(source, /directImageIntent/);
    assert.match(source, /chatMode === 'online' && !attachment && directImageIntent/);
    assert.match(source, /await createImage\(value\)/);
  });


  it('offers editable DOCX, PPTX and XLSX exports in the assistant response actions', () => {
    assert.match(source, /exportGeneratedOfficeFile\(API_URL, token, format/);
    assert.match(source, /exportOffice\(item.content, 'docx'\)/);
    assert.match(source, /exportOffice\(item.content, 'pptx'\)/);
    assert.match(source, /exportOffice\(item.content, 'xlsx'\)/);
    assert.match(source, /Create a presentation \(PPTX \/ PDF\)/);
    assert.match(source, /Create a spreadsheet \(CSV \/ XLSX\)/);
  });
