import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const source = readFileSync(new URL('../app/index.tsx', import.meta.url), 'utf8');
const offlineVisionSource = readFileSync(new URL('../src/offlineVision.ts', import.meta.url), 'utf8');
describe('Android chat interaction reliability contracts', () => {
  it('renders formatted Markdown and makes AI responses copyable/selectable', () => {
    assert.match(source, /from '@ronradtke\/react-native-markdown-display'/);
    assert.match(source, /<Markdown[\s\S]*?{item\.content}[\s\S]*?<\/Markdown>/);
    assert.match(source, /selectable/);
    assert.match(source, /textcomponent=\{SelectableMarkdownText\}/);
    assert.match(source, /const SelectableMarkdownText = \(props: TextProps\) => <Text \{\.\.\.props\} selectable \/>/);
    assert.match(source, /from 'expo-clipboard'/);
    assert.match(source, /Clipboard\.setStringAsync\(content\)/);
    assert.match(source, /copiedMessageId === item\.id \? '✓ Copied' : '▢ Copy'/);
    assert.match(source, /accessibilityLabel="Copy AI response"/);
  });
  it('keeps on-device tools available when sign-in refresh cannot reach the server', () => {
    assert.match(source, /const \[localOfflineAccess, setLocalOfflineAccess\] = useState\(false\)/);
    assert.match(source, /setLocalOfflineAccess\(true\)/);
    assert.match(source, /refreshController\.abort\(\), 8_000/);
    assert.match(source, /if \(!token && !localOfflineAccess\) return/);
    assert.match(source, /Use Offline Tools Without Signing In/);
    assert.match(source, /if \(chatMode === 'online' && !token\)/);
    assert.match(source, /if \(token && !localOfflineAccess\) void loadConversations\(token\)/);
  });
  it('extracts photo text locally and supplies OCR context to online and offline photo answers', () => {
    assert.match(source, /recognizePhotoOffline\(attachment\.uri\)/);
    assert.match(source, /Text extracted from the attached photo \(OCR\)/);
    assert.match(source, /Text detected in the photo \(OCR\)/);
    assert.match(source, /Reading text from photo…/);
    assert.match(source, /25_000/);
  });
  it('cleans up and serializes advanced offline model initialization', () => {
    assert.match(offlineVisionSource, /let contextInitialization: Promise<LocalLlamaContext> \| null = null/);
    assert.match(offlineVisionSource, /if \(contextInitialization\) return contextInitialization/);
    assert.match(offlineVisionSource, /n_ctx: 2048/);
    assert.match(offlineVisionSource, /n_batch: 128/);
    assert.match(offlineVisionSource, /context\.release\(\)/);
    assert.match(offlineVisionSource, /contextInitialization = null/);
  });
  it('bounds offline model startup, download, and generation so the UI cannot think forever', () => {
    assert.match(offlineVisionSource, /INITIALIZATION_TIMEOUT_MS = 120_000/);
    assert.match(offlineVisionSource, /GENERATION_TIMEOUT_MS = 180_000/);
    assert.match(offlineVisionSource, /DOWNLOAD_TIMEOUT_MS = 20 \* 60 \* 1000/);
    assert.match(offlineVisionSource, /context\.stopCompletion\(\)/);
    assert.match(offlineVisionSource, /task\.pauseAsync\(\)/);
    assert.match(offlineVisionSource, /enable_thinking: false/);
    assert.match(offlineVisionSource, /onProgress\?\.\(generatedTokens\)/);
    assert.match(offlineVisionSource, /history\.slice\(-4\)/);
    assert.match(source, /recentOfflineHistory/);
    assert.match(source, /Offline AI is working/);
    assert.match(source, /Offline mode stopped safely:/);
    assert.match(source, /Offline AI model installed/);
  });
  it('renders the ChatGPT-inspired dark home, composer, navigation drawer, and chat search', () => {
    assert.match(source, /background: '#000000'/);
    assert.match(source, /backgroundColor: colors\.background/);
    assert.match(source, /What can I help with\?/);
    assert.match(source, /placeholder="Ask NepGPT"/);
    assert.match(source, /accessibilityLabel="Open navigation menu"/);
    assert.match(source, /Modal visible=\{showDrawer\}/);
    for (const label of ['Images', 'Library', 'Customize', 'Projects', 'Remote', 'Explore']) {
      assert.ok(source.includes("label: '" + label + "'"), 'drawer should include ' + label);
    }
    assert.match(source, /Recent chats/);
    assert.match(source, /Modal visible=\{showSearch\}/);
    assert.match(source, /placeholder="Search your chats"/);
    assert.match(source, /accessibilityLabel="Send message"/);
    assert.match(source, /accessibilityLabel="Voice input"/);
  });
  it('supports persistent dark and light appearance modes', () => {
    assert.match(source, /useState<'dark' \| 'light'>\('dark'\)/);
    assert.match(source, /getItemAsync\('nepgpt_theme_mode'\)/);
    assert.match(source, /setItemAsync\('nepgpt_theme_mode', themeMode\)/);
    assert.match(source, /setThemeMode\(isDark \? 'light' : 'dark'\)/);
    assert.match(source, /Switch to light mode/);
    assert.match(source, /Switch to dark mode/);
    assert.match(source, /background: '#ffffff'/);
    assert.match(source, /background: '#000000'/);
    assert.match(source, /colorScheme=\{isDark \? "dark" : "light"\}/);
  });
  it('uses an in-app photo menu with camera and gallery actions', () => {
    assert.match(source, /<Modal visible={showAttachmentMenu}/);
    assert.match(source, /pickPhoto\('camera'\)/);
    assert.match(source, /pickPhoto\('library'\)/);
    assert.doesNotMatch(source, /Alert\.alert\(/);
  });
  it('keeps photo and voice controls independent of chat loading state', () => {
    const start = source.indexOf('accessibilityLabel="Add photo"');
    const end = source.indexOf('accessibilityLabel="Send message"');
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
