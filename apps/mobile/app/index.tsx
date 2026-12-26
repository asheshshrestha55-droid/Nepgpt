import { useEffect, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Linking, ScrollView, Image, Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import * as Speech from 'expo-speech';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { recognizePhotoOffline, solveOfflinePhotoQuestion } from '../src/offlinePhoto';
import { answerPhotoWithOfflineVision, answerTextWithOfflineVision, downloadOfflineVisionModel, getOfflineVisionModelStatus, OFFLINE_VISION_MODEL_SIZE_LABEL } from '../src/offlineVision';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

type Message = { id: string; role: 'user' | 'assistant'; content: string; imageUri?: string };
type PhotoAttachment = { uri: string; dataUrl: string };
type Conversation = { id: string; title: string };
type VoiceLanguage = { code: string; label: string };
type PluginManifest = { id: string; name: string; description: string; category: string; available: boolean; requiresConnection: boolean };
const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://nepgpt.onrender.com').replace(/\/$/, '');
const TOKEN_KEY = 'nepgpt_session_token';
const COOKIE_KEY = 'nepgpt_session_cookie';
const VOICE_REPLIES_KEY = 'nepgpt_voice_replies_enabled';
const ENABLED_PLUGINS_KEY = 'nepgpt_enabled_plugins';
const DEFAULT_PLUGIN_IDS = ['calculator', 'knowledge_search'];
const REQUIRED_VOICE_LANGUAGES: VoiceLanguage[] = [
  { code: 'ne-NP', label: 'नेपाली' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'en-US', label: 'English' },
  { code: 'ja-JP', label: '日本語' },
];
function createConversationId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}


function withDeadline<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function readAiSdkTextStream(response: Response, onText: (text: string) => void): Promise<string> {
  if (!response.body) throw new Error('NepGPT returned an empty response stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  const consumeLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const separator = trimmed.indexOf(':');
    if (separator < 1) return;
    const kind = trimmed.slice(0, separator);
    const payload = trimmed.slice(separator + 1);

    if (kind === '0') {
      let token: unknown;
      try {
        token = JSON.parse(payload);
      } catch {
        throw new Error('NepGPT sent an invalid response stream.');
      }
      if (typeof token === 'string') {
        fullText += token;
        onText(fullText);
      }
    } else if (kind === '3') {
      let detail: unknown;
      try {
        detail = JSON.parse(payload);
      } catch {
        detail = 'NepGPT could not finish the response.';
      }
      throw new Error(typeof detail === 'string' ? detail : 'NepGPT could not finish the response.');
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) consumeLine(line);
      if (done) {
        if (buffer) consumeLine(buffer);
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!fullText.trim()) throw new Error('NepGPT returned an empty response.');
  return fullText;
}

export default function Home() {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<PhotoAttachment | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState(createConversationId);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [token, setToken] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('NepGPT is thinking…');
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState('en-US');
  const [voiceLanguages, setVoiceLanguages] = useState<VoiceLanguage[]>(REQUIRED_VOICE_LANGUAGES);
  const [voiceRepliesEnabled, setVoiceRepliesEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showPlugins, setShowPlugins] = useState(false);
  const [pluginCatalog, setPluginCatalog] = useState<PluginManifest[]>([]);
  const [pluginsLoading, setPluginsLoading] = useState(false);
  const [pluginsError, setPluginsError] = useState('');
  const [enabledPluginIds, setEnabledPluginIds] = useState<string[]>(DEFAULT_PLUGIN_IDS);
  const [isListening, setIsListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const voiceStartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [chatMode, setChatMode] = useState<'online' | 'offline'>('online');
  const [showVoiceLanguages, setShowVoiceLanguages] = useState(false);
  const [offlineVisionReady, setOfflineVisionReady] = useState(false);
  const [offlineVisionDownloading, setOfflineVisionDownloading] = useState(false);
  const [offlineVisionProgress, setOfflineVisionProgress] = useState(0);

  useSpeechRecognitionEvent('start', () => {
    if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current);
    voiceStartTimer.current = null;
    setVoiceStarting(false); setIsListening(true); setVoiceError('');
  });
  useSpeechRecognitionEvent('end', () => {
    if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current);
    voiceStartTimer.current = null;
    setVoiceStarting(false); setIsListening(false);
  });
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (transcript) setText(transcript);
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current);
    voiceStartTimer.current = null;
    setVoiceStarting(false); setIsListening(false);
    if (event.error !== 'aborted') {
      const messages: Record<string, string> = {
        'language-not-supported': 'This phone does not support speech recognition for the selected language. Install its speech language pack or choose another language.',
        'not-allowed': 'Microphone permission was not granted. Enable microphone access in your phone settings.',
        'service-not-allowed': 'No speech recognition service is available. Install or enable Google Speech Services on this phone.',
        'audio-capture': 'Android could not access the microphone. Close other apps using the microphone and check app permissions.',
        'network': 'The speech service could not connect. Check your internet connection and try again.',
        'no-speech': 'No speech was detected. Tap the microphone and speak after the Listening indicator appears.',
        'busy': 'The phone speech recognizer is busy. Wait a moment and try again.',
        'too-many-requests': 'The speech service is receiving too many requests. Wait a moment and try again.',
      };
      const explanation = messages[event.error] || 'Voice input could not start. Please try again.';
      const detail = typeof event.message === 'string' && event.message.trim() ? ` Details: ${event.message.trim()}` : ` (code: ${event.error})`;
      setVoiceError(`${explanation}${detail}`);
    }
  });

  useEffect(() => {
    let active = true;
    void Promise.all([SecureStore.getItemAsync(VOICE_REPLIES_KEY), SecureStore.getItemAsync(ENABLED_PLUGINS_KEY)]).then(([voicePreference, pluginPreference]) => {
      if (!active) return;
      if (voicePreference === 'false') setVoiceRepliesEnabled(false);
      if (pluginPreference) {
        try {
          const parsed: unknown = JSON.parse(pluginPreference);
          if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) setEnabledPluginIds(parsed);
        } catch { /* Keep safe built-in defaults when saved settings are invalid. */ }
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void Speech.getAvailableVoicesAsync().then((voices) => {
      if (!active) return;
      const codes = Array.from(new Set(voices.map((voice) => voice.language).filter(Boolean)));
      const extras = codes
        .filter((code) => !REQUIRED_VOICE_LANGUAGES.some((required) => code.toLowerCase().startsWith(required.code.slice(0, 2).toLowerCase())))
        .map((code) => ({ code, label: code }));
      setVoiceLanguages([...REQUIRED_VOICE_LANGUAGES, ...extras]);
    }).catch(() => {});
    return () => { active = false; if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current); void Speech.stop(); ExpoSpeechRecognitionModule.abort(); };
  }, []);

  useEffect(() => {
    Promise.all([SecureStore.getItemAsync(TOKEN_KEY), SecureStore.getItemAsync(COOKIE_KEY)]).then(async ([value, cookie]) => {
      if (cookie) {
        const response = await fetch(`${API_URL}/api/mobile/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionCookie: cookie }) });
        const data = await response.json();
        if (response.ok && typeof data.token === 'string') { await SecureStore.setItemAsync(TOKEN_KEY, data.token); setToken(data.token); return; }
        await SecureStore.deleteItemAsync(COOKIE_KEY); await SecureStore.deleteItemAsync(TOKEN_KEY);
      } else if (value) { setToken(value); return; }
      setToken('');
    }).catch(() => setToken('')).finally(() => setAuthReady(true));
  }, []);

  async function loadConversations(accessToken: string) {
    const response = await fetch(`${API_URL}/api/conversations`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.status === 401) { await signOut(); return; }
    if (!response.ok) return;
    const data = await response.json();
    setConversations(data.conversations || []);
  }

  useEffect(() => { if (token) void loadConversations(token); }, [token]);

  useEffect(() => {
    let active = true;
    void getOfflineVisionModelStatus().then((status) => { if (active) setOfflineVisionReady(status.ready); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function installOfflineVisionModel() {
    if (offlineVisionDownloading || offlineVisionReady) return;
    setOfflineVisionDownloading(true); setOfflineVisionProgress(0); setError('');
    try {
      await downloadOfflineVisionModel((bytes) => setOfflineVisionProgress(Math.min(100, Math.round((bytes / 1_550_000_000) * 100))));
      setOfflineVisionReady(true); setOfflineVisionProgress(100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download the offline vision model. Please try again.');
    } finally { setOfflineVisionDownloading(false); }
  }

  async function signIn() {
    if (!email.trim() || password.length < 8 || signingIn) return;
    setSigningIn(true); setError('');
    try {
      const response = await fetch(`${API_URL}/api/mobile/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.token !== 'string' || typeof data.sessionCookie !== 'string') throw new Error(data.error || 'Sign-in failed.');
      await SecureStore.setItemAsync(TOKEN_KEY, data.token);
      await SecureStore.setItemAsync(COOKIE_KEY, data.sessionCookie);
      setToken(data.token);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally { setSigningIn(false); }
  }

  async function refreshAccessToken() {
    const cookie = await SecureStore.getItemAsync(COOKIE_KEY);
    if (!cookie) return token;
    // Token refresh is part of sending a message, so it must not be able
    // to leave the composer spinning indefinitely before the chat timeout.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(`${API_URL}/api/mobile/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionCookie: cookie }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.token !== 'string') return '';
      await SecureStore.setItemAsync(TOKEN_KEY, data.token);
      setToken(data.token);
      return data.token as string;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function signOut() {
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(COOKIE_KEY).catch(() => {});
    setToken(''); setMessages([]); setConversations([]); setPassword(''); setAttachment(null);
    void Speech.stop();
    ExpoSpeechRecognitionModule.abort();
  }

  async function openConversation(id: string) {
    if (!token) return;
    const response = await fetch(`${API_URL}/api/conversations/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) { setError('Could not load that conversation.'); return; }
    const data = await response.json();
    setConversationId(id);
    setAttachment(null);
    setMessages((data.messages || []).map((m: any) => ({ id: String(m.id), role: m.role, content: m.content })));
  }

  async function pickPhoto(source: 'camera' | 'library') {
    setShowAttachmentMenu(false); setPhotoBusy(true); setError('');
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(source === 'camera'
          ? 'Camera permission is needed to take a photo. You can enable it in phone settings.'
          : 'Photo library permission is needed to choose an image. You can enable it in phone settings.');
        return;
      }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.65 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.65 });
      if (result.canceled || !result.assets?.[0]) return;
      const processed = await ImageManipulator.manipulateAsync(
        result.assets[0].uri,
        [{ resize: { width: 1600 } }],
        { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!processed.uri || !processed.base64 || processed.base64.length > 4_194_304) {
        setError('This photo is too large. Please choose a smaller image.');
        return;
      }
      setAttachment({ uri: processed.uri, dataUrl: `data:image/jpeg;base64,${processed.base64}` });
    } catch {
      setError('Could not open that photo. Please try another image.');
    } finally { setPhotoBusy(false); }
  }

  function addPhoto() { setError(''); setShowAttachmentMenu(true); }

  async function startListening() {
    if (isListening || voiceStarting) return;
    setVoiceError(''); setError(''); setVoiceStarting(true);
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setVoiceStarting(false);
        setVoiceError('Speech recognition is not available. Enable Google Speech Services or another speech service on this phone.');
        return;
      }
      await withDeadline(Promise.resolve(Speech.stop()), 5_000, 'Audio service did not stop. Please try again.');
      const permission = await withDeadline(ExpoSpeechRecognitionModule.requestPermissionsAsync(), 15_000, 'Microphone permission request timed out. Check Android app permissions and try again.');
      if (!permission.granted) {
        setVoiceStarting(false);
        setVoiceError('Microphone permission is required. Allow it in your phone settings to use voice input.');
        return;
      }
      if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current);
      voiceStartTimer.current = setTimeout(() => {
        voiceStartTimer.current = null; setVoiceStarting(false); setIsListening(false);
        setVoiceError('The microphone did not start. Check microphone permission and Google Speech Services, then try again.');
        ExpoSpeechRecognitionModule.abort();
      }, 10_000);
      ExpoSpeechRecognitionModule.start({ lang: voiceLanguage, interimResults: true, continuous: false, maxAlternatives: 1, addsPunctuation: true });
    } catch (err) {
      if (voiceStartTimer.current) clearTimeout(voiceStartTimer.current);
      voiceStartTimer.current = null; setVoiceStarting(false); setIsListening(false);
      setVoiceError(err instanceof Error ? err.message : 'Could not access the microphone. Check app permissions and try again.');
    }
  }

  function stopSpeaking() {
    void Speech.stop();
    setIsSpeaking(false);
  }

  function toggleVoiceReplies() {
    const next = !voiceRepliesEnabled;
    setVoiceRepliesEnabled(next);
    void SecureStore.setItemAsync(VOICE_REPLIES_KEY, String(next)).catch(() => {});
    if (!next) stopSpeaking();
  }

  async function openPluginManager() {
    setShowPlugins(true);
    setPluginsError('');
    setPluginsLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/plugins`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not load plugins.');
      setPluginCatalog(Array.isArray(data.plugins) ? data.plugins : []);
    } catch (err) {
      setPluginsError(err instanceof Error ? err.message : 'Could not load plugins.');
    } finally { setPluginsLoading(false); }
  }

  function togglePlugin(pluginId: string) {
    const plugin = pluginCatalog.find((item) => item.id === pluginId);
    if (!plugin?.available) return;
    const next = enabledPluginIds.includes(pluginId)
      ? enabledPluginIds.filter((id) => id !== pluginId)
      : [...enabledPluginIds, pluginId];
    setEnabledPluginIds(next);
    void SecureStore.setItemAsync(ENABLED_PLUGINS_KEY, JSON.stringify(next)).catch(() => {});
  }

  function speakReply(reply: string) {
    if (!voiceRepliesEnabled || !reply?.trim()) return;
    void Speech.stop();
    setIsSpeaking(true);
    Speech.speak(reply, {
      language: voiceLanguage,
      rate: 0.95,
      onDone: () => setIsSpeaking(false),
      onStopped: () => setIsSpeaking(false),
      onError: () => { setIsSpeaking(false); setVoiceError('A voice for this language may not be installed. Check your phone text-to-speech language settings.'); },
    });
  }

  async function send() {
    const value = text.trim();
    if ((!value && !attachment) || busy || !token) return;
    if (isListening) ExpoSpeechRecognitionModule.stop();
    const userMessage: Message = {
      id: String(Date.now()),
      role: 'user',
      content: value || 'Please inspect this photo and solve or explain the task shown.',
      ...(attachment ? { imageUri: attachment.uri } : {}),
    };
    const nextMessages: Message[] = [...messages, userMessage];
    setMessages(nextMessages); setText(''); setAttachment(null); setError(''); setVoiceError(''); setBusy(true);
    setBusyLabel(chatMode === 'online' ? 'Connecting to NepGPT…' : 'NepGPT is thinking…');
    try {
      let recognizedPhotoText = '';
      if (attachment) {
        setBusyLabel('Reading text from photo…');
        try { recognizedPhotoText = (await withDeadline(recognizePhotoOffline(attachment.uri), 15_000, 'Photo text recognition timed out.')).slice(0, 5000); }
        catch { recognizedPhotoText = ''; }
      }
      if (chatMode === 'online') setBusyLabel('Connecting to NepGPT…');
      if (attachment && chatMode === 'offline') {
        let offlineReply = '';
        const photoPrompt = [value || 'Please inspect this photo and solve or explain the task shown.', recognizedPhotoText ? `Text extracted from the photo:\n${recognizedPhotoText}` : ''].filter(Boolean).join('\n\n');
        if (offlineVisionReady) {
          try {
            offlineReply = await answerPhotoWithOfflineVision(attachment.uri, photoPrompt);
          } catch (visionError) {
            const basicAnswer = solveOfflinePhotoQuestion(recognizedPhotoText);
            offlineReply = `${basicAnswer}\n\nAdvanced offline vision could not run on this phone: ${visionError instanceof Error ? visionError.message : 'unknown model error'}`;
          }
        } else {
          offlineReply = `${solveOfflinePhotoQuestion(recognizedPhotoText)}\n\nFor complex photo questions, download the advanced offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) while online. This basic OCR/math fallback stays on your phone.`;
        }
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      if (chatMode === 'offline') {
        if (!offlineVisionReady) throw new Error(`Download the offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) first. Select Online to use cloud AI now.`);
        const offlineReply = await answerTextWithOfflineVision(value);
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      // Use the already-issued access token first. Refreshing through Neon before
      // every message can stall an otherwise healthy chat request on cold starts.
      let accessToken = token;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 75_000);
      let response: Response;
      let data: any;
      try {
        const result = await withDeadline((async () => {
          const requestBody = JSON.stringify({ messages: nextMessages.map((message, index) => ({ role: message.role, content: index === nextMessages.length - 1 && attachment && recognizedPhotoText ? `${message.content}\n\nText extracted from the photo (OCR guidance):\n${recognizedPhotoText}` : message.content, ...(index === nextMessages.length - 1 && attachment ? { imageData: attachment.dataUrl } : {}) })), stream: true, conversationId, pluginIds: enabledPluginIds });
          const makeChatRequest = (bearer: string) => expoFetch(`${API_URL}/api/chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearer}`,
              Connection: 'close',
            },
            body: requestBody,
            signal: controller.signal,
          });
          let chatResponse = await makeChatRequest(accessToken);
          // Refresh only when the API explicitly rejects the saved token, then retry once.
          if (chatResponse.status === 401) {
            accessToken = await withDeadline(
              refreshAccessToken(),
              15_000,
              'Your session could not be refreshed. Please try again.',
            );
            if (!accessToken) return { response: chatResponse, data: { error: 'Your session expired. Please sign in again.' } };
            chatResponse = await makeChatRequest(accessToken);
          }
          const chatData = chatResponse.ok ? null : await chatResponse.json().catch(() => ({}));
          return { response: chatResponse, data: chatData };
        })(), 78_000, 'NepGPT did not return a reply within 78 seconds. Check your connection and try again.');
        response = result.response; data = result.data;
      } finally { clearTimeout(timeout); }
      if (response.status === 401) { await signOut(); throw new Error('Your session expired. Please sign in again.'); }
      if (!response.ok) throw new Error(data?.error || 'NepGPT could not answer. Please try again.');
      const responseConversationId = response.headers.get('X-NepGPT-Conversation-Id') || data?.conversationId;
      if (responseConversationId) setConversationId(responseConversationId);
      const assistantId = String(Date.now() + 1);
      let assistantText = '';
      if ((response.headers.get('content-type') || '').includes('application/json')) {
        const json = data || await response.json().catch(() => ({}));
        if (typeof json.message !== 'string') throw new Error('NepGPT returned an invalid response. Please try again.');
        assistantText = json.message;
        setMessages([...nextMessages, { id: assistantId, role: 'assistant', content: assistantText }]);
      } else {
        assistantText = await readAiSdkTextStream(response, (partialText) => {
          setBusyLabel('NepGPT is responding…');
          setMessages([...nextMessages, { id: assistantId, role: 'assistant', content: partialText }]);
        });
        setMessages([...nextMessages, { id: assistantId, role: 'assistant', content: assistantText }]);
      }
      speakReply(assistantText);
      void loadConversations(accessToken);
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'AbortError' || /aborted|timeout|too long|within 78 seconds/i.test(err.message));
      setError(timedOut
        ? 'NepGPT took too long to respond. Please check your internet and try again.'
        : err instanceof Error ? err.message : 'Connection failed. Please try again.');
    } finally { setBusy(false); setBusyLabel('NepGPT is thinking…'); }
  }

  function newChat() {
    setConversationId(createConversationId());
    setMessages([]); setError(''); setAttachment(null);
    void Speech.stop();
  }

  if (!authReady) return <SafeAreaView style={{ flex: 1, backgroundColor: '#090d18', justifyContent: 'center' }}><ActivityIndicator color="#a99aff" /></SafeAreaView>;

  if (!token) return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#090d18' }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'center', padding: 24 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center' }}>✦ NepGPT</Text>
        <Text style={{ color: '#9ba7bb', textAlign: 'center', marginTop: 10, marginBottom: 28 }}>Sign in to sync your conversations and account access.</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#77839a" autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={{ color: '#fff', backgroundColor: '#111a2a', borderColor: '#2b3850', borderWidth: 1, borderRadius: 12, padding: 15, marginBottom: 12 }} />
        <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#77839a" secureTextEntry autoComplete="password" style={{ color: '#fff', backgroundColor: '#111a2a', borderColor: '#2b3850', borderWidth: 1, borderRadius: 12, padding: 15, marginBottom: 12 }} />
        {!!error && <Text style={{ color: '#ff9b9b', marginBottom: 12 }}>{error}</Text>}
        <Pressable onPress={signIn} disabled={signingIn} style={{ backgroundColor: '#8a79ff', borderRadius: 12, padding: 15, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>{signingIn ? 'Signing in…' : 'Sign in'}</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(`${API_URL}/auth/sign-up`)} style={{ padding: 15, alignItems: 'center' }}>
          <Text style={{ color: '#b9adff' }}>Create account on NepGPT website</Text>
        </Pressable>
        <Text style={{ color: '#68758c', fontSize: 11, textAlign: 'center' }}>Create and verify your account on the website first, then return here to sign in.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#090d18' }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1, padding: 16 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#202a3d', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View><Text style={{ color: '#fff', fontSize: 23, fontWeight: '800' }}>✦ NepGPT</Text><Text style={{ color: '#8d9ab1', marginTop: 3 }}>Signed in · Private chat history</Text></View>
          <Pressable onPress={signOut}><Text style={{ color: '#b9adff' }}>Sign out</Text></Pressable>
        </View>
        <View style={{ paddingVertical: 9 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Pressable onPress={newChat} style={{ padding: 9, backgroundColor: '#282348', borderRadius: 9, marginRight: 7 }}><Text style={{ color: '#fff' }}>+ New chat</Text></Pressable>
            <Pressable onPress={() => void openPluginManager()} style={{ padding: 9, backgroundColor: '#202b40', borderRadius: 9, marginRight: 7 }}><Text style={{ color: '#d7ceff' }}>Plugins · {enabledPluginIds.length}</Text></Pressable>
            {conversations.map(c => <Pressable key={c.id} onPress={()=>void openConversation(c.id)} style={{ padding: 9, backgroundColor: '#111a2b', borderRadius: 9, marginRight: 7, maxWidth: 180 }}><Text numberOfLines={1} style={{ color: '#c5cee0' }}>{c.title}</Text></Pressable>)}
          </ScrollView>
        </View>
        {messages.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 30, color: '#f3f6ff', fontWeight: '800', textAlign: 'center' }}>What can I help you with?</Text>
            <Text style={{ color: '#9ba7bb', marginTop: 12 }}>Your conversations are saved to your account.</Text>
            <Text style={{ color: '#78869e', marginTop: 8, textAlign: 'center' }}>Speak, type a question, or upload a photo of a task.</Text>
          </View>
        ) : (
          <FlatList style={{ flex: 1, marginTop: 12 }} data={messages} keyExtractor={message => message.id} renderItem={({ item }) => (
            <View style={{ padding: 14, marginBottom: 10, borderRadius: 12, backgroundColor: '#111a2b' }}>
              <Text style={{ color: '#a99aff', fontWeight: '700', marginBottom: 6 }}>{item.role === 'user' ? 'You' : 'NepGPT'}</Text>
              <Text style={{ color: '#f3f6ff', lineHeight: 22 }}>{item.content}</Text>
              {!!item.imageUri && <Image source={{ uri: item.imageUri }} resizeMode="contain" style={{ width: 220, height: 160, borderRadius: 10, marginTop: 10, backgroundColor: '#090d18' }} />}
              {item.role === 'assistant' && <Pressable onPress={() => speakReply(item.content)} style={{ alignSelf: 'flex-start', marginTop: 8, paddingVertical: 5, paddingHorizontal: 9, backgroundColor: '#282348', borderRadius: 8 }}><Text style={{ color: '#cfc6ff', fontSize: 12 }}>▶ Listen</Text></Pressable>}
            </View>
          )} />
        )}
        {busy && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }}><ActivityIndicator color="#a99aff" /><Text style={{ color: '#9ba7bb' }}>{busyLabel}</Text></View>}
        {isListening && <Text style={{ color: '#b9adff', marginVertical: 7 }}>● Listening… speak now, then tap Stop.</Text>}
        {!!voiceError && <Text style={{ color: '#ffbd83', marginVertical: 7 }}>{voiceError}</Text>}
        {!!error && <Text style={{ color: '#ff9b9b', marginVertical: 8 }}>{error}</Text>}
        {!!attachment && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, marginBottom: 8, backgroundColor: '#111a2a', borderRadius: 12, borderWidth: 1, borderColor: '#51448e' }}>
          <Image source={{ uri: attachment.uri }} style={{ width: 58, height: 58, borderRadius: 8 }} />
          <View style={{ flex: 1 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Photo ready</Text><Text style={{ color: '#9ba7bb', fontSize: 11 }}>NepGPT will read and solve the task in it.</Text></View>
          <Pressable onPress={() => setAttachment(null)}><Text style={{ color: '#ffb0b0', padding: 8 }}>Remove</Text></Pressable>
        </View>}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 }}>
          <View style={{ flexDirection: 'row', gap: 7 }}>
            <Pressable onPress={() => setChatMode('online')} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: chatMode === 'online' ? '#51448e' : '#111a2b', borderWidth: 1, borderColor: chatMode === 'online' ? '#a99aff' : '#2b3850' }}>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>☁ Online</Text>
            </Pressable>
            <Pressable onPress={() => setChatMode('offline')} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: chatMode === 'offline' ? '#245545' : '#111a2b', borderWidth: 1, borderColor: chatMode === 'offline' ? '#54a98a' : '#2b3850' }}>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>◉ Offline</Text>
            </Pressable>
          </View>
          <Text style={{ color: '#8491a8', fontSize: 10 }}>{chatMode === 'online' ? 'Cloud AI' : 'On this device'}</Text>
        </View>
        {chatMode === 'offline' && !offlineVisionReady && (
          <Pressable onPress={() => void installOfflineVisionModel()} disabled={offlineVisionDownloading} style={{ paddingVertical: 7 }}>
            <Text style={{ color: '#b9adff', fontSize: 11 }}>{offlineVisionDownloading ? `Downloading offline model… ${offlineVisionProgress}% (keep app open)` : `↓ Download offline AI model · ${OFFLINE_VISION_MODEL_SIZE_LABEL}`}</Text>
            {offlineVisionDownloading && <View style={{ height: 3, backgroundColor: '#202a3d', borderRadius: 3, marginTop: 5, overflow: 'hidden' }}><View style={{ height: 3, width: `${offlineVisionProgress}%`, backgroundColor: '#a99aff' }} /></View>}
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: 15, borderWidth: 1, borderColor: '#2b3850', backgroundColor: '#111a2a' }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message NepGPT..." placeholderTextColor="#77839a" multiline style={{ flex: 1, color: '#fff', padding: 8, maxHeight: 110 }} />
          <Pressable onPress={send} disabled={busy || (!text.trim() && !attachment)} accessibilityRole="button" accessibilityLabel="Send message" style={{ backgroundColor: busy ? '#514b78' : '#8a79ff', borderRadius: 10, paddingHorizontal: 15, paddingVertical: 12 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{busy ? '...' : 'Send'}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingTop: 6 }}>
          <Pressable onPress={addPhoto} disabled={photoBusy} accessibilityRole="button" accessibilityLabel="Add photo" hitSlop={8} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#20213b', borderWidth: 1, borderColor: '#51448e', opacity: photoBusy ? 0.55 : 1 }}><Text style={{ color: '#d7ceff', fontSize: 25 }}>{photoBusy ? '…' : '+'}</Text></Pressable>
          <Pressable onPress={isListening ? () => ExpoSpeechRecognitionModule.stop() : startListening} disabled={voiceStarting} accessibilityRole="button" accessibilityLabel="Voice input" accessibilityHint={isListening ? 'Tap to stop voice input' : 'Tap to start voice input'} hitSlop={8} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: isListening ? '#4b2639' : '#20213b', borderWidth: 1, borderColor: isListening ? '#a94e70' : '#51448e', opacity: voiceStarting ? 0.65 : 1 }}><Text style={{ color: isListening ? '#ff9bb0' : '#d7ceff', fontSize: 21 }}>{voiceStarting ? '…' : isListening ? '■' : '🎙'}</Text></Pressable>
          <Pressable onPress={() => setShowVoiceLanguages(!showVoiceLanguages)} accessibilityRole="button" accessibilityLabel="Choose voice language" hitSlop={8} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#20213b', borderWidth: 1, borderColor: '#51448e' }}><Text style={{ color: '#d7ceff', fontSize: 16 }}>文A</Text></Pressable>
          <Pressable onPress={toggleVoiceReplies} accessibilityRole="button" accessibilityLabel="Toggle spoken replies" accessibilityHint="Turn NepGPT spoken answers on or off" hitSlop={8} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: voiceRepliesEnabled ? '#244b43' : '#20213b', borderWidth: 1, borderColor: voiceRepliesEnabled ? '#54a98a' : '#51448e' }}><Text style={{ color: '#d7ceff', fontSize: 19 }}>{voiceRepliesEnabled ? '🔊' : '🔇'}</Text></Pressable>
          <Text style={{ color: '#9aa6bb', fontSize: 11 }}>{voiceLanguage}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 4 }}>
          <Text style={{ color: voiceRepliesEnabled ? '#8fd7b9' : '#9aa6bb', fontSize: 11 }}>Voice replies {voiceRepliesEnabled ? 'ON' : 'OFF'}</Text>
          {isSpeaking && <Pressable onPress={stopSpeaking} accessibilityRole="button" accessibilityLabel="Stop speaking" style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#4b2639' }}><Text style={{ color: '#ffb2c2', fontSize: 11, fontWeight: '700' }}>■ Stop speaking</Text></Pressable>}
        </View>
        {voiceStarting && <Text style={{ color: '#b9adff', fontSize: 11, textAlign: 'center', marginTop: 4 }}>Starting microphone…</Text>}
        {showVoiceLanguages && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 7 }}>
          {voiceLanguages.map(language => (
            <Pressable key={language.code} onPress={() => { setVoiceLanguage(language.code); setVoiceError(''); setShowVoiceLanguages(false); void Speech.stop(); }} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, marginRight: 6, backgroundColor: voiceLanguage === language.code ? '#51448e' : '#111a2b' }}>
              <Text style={{ color: '#fff', fontSize: 11 }}>{language.label}</Text>
            </Pressable>
          ))}
        </ScrollView>}
        <Text style={{ color: '#68758c', fontSize: 9, textAlign: 'center', marginTop: 5 }}>{chatMode === 'online' ? 'Online uses internet and your AI usage allowance.' : 'Offline stays on your phone; advanced answers need the one-time model download.'}</Text>
      </KeyboardAvoidingView>
      <Modal visible={showAttachmentMenu} transparent animationType="fade" onRequestClose={() => setShowAttachmentMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setShowAttachmentMenu(false)} accessibilityLabel="Close photo options" />
          <View style={{ backgroundColor: '#121a2b', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, borderWidth: 1, borderColor: '#34415a' }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Add a photo</Text>
            <Text style={{ color: '#9ba7bb', fontSize: 13, marginBottom: 16 }}>Choose how to add the question or task.</Text>
            <Pressable onPress={() => void pickPhoto('camera')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: '#282348', marginBottom: 9 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Take a photo</Text></Pressable>
            <Pressable onPress={() => void pickPhoto('library')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: '#202b40', marginBottom: 9 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Choose from gallery</Text></Pressable>
            <Pressable onPress={() => setShowAttachmentMenu(false)} accessibilityRole="button" style={{ padding: 13, alignItems: 'center' }}><Text style={{ color: '#b9adff', fontWeight: '700' }}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={showPlugins} transparent animationType="slide" onRequestClose={() => setShowPlugins(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}>
          <View style={{ maxHeight: '82%', backgroundColor: '#121a2b', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, borderWidth: 1, borderColor: '#34415a' }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>Plugins & connectors</Text>
            <Text style={{ color: '#9ba7bb', fontSize: 12, marginTop: 6, marginBottom: 14 }}>Enable tools for NepGPT. New connectors can be added through the plugin registry.</Text>
            {pluginsLoading && <ActivityIndicator color="#a99aff" />}
            {!!pluginsError && <Text style={{ color: '#ff9b9b', marginBottom: 10 }}>{pluginsError}</Text>}
            <ScrollView>
              {pluginCatalog.map((plugin) => {
                const enabled = enabledPluginIds.includes(plugin.id);
                return <View key={plugin.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, marginBottom: 8, borderRadius: 12, backgroundColor: '#1a263a', borderWidth: 1, borderColor: enabled ? '#51448e' : '#2b3850' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{plugin.name}</Text>
                    <Text style={{ color: '#9ba7bb', fontSize: 11, marginTop: 3 }}>{plugin.description}</Text>
                    <Text style={{ color: plugin.available ? '#8fd7b9' : '#d6b77a', fontSize: 10, marginTop: 4 }}>{plugin.available ? plugin.category : 'Coming soon'}</Text>
                  </View>
                  <Pressable disabled={!plugin.available} onPress={() => togglePlugin(plugin.id)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9, backgroundColor: !plugin.available ? '#30384a' : enabled ? '#245545' : '#51448e', opacity: plugin.available ? 1 : 0.65 }}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{!plugin.available ? 'Soon' : enabled ? 'Enabled' : 'Enable'}</Text>
                  </Pressable>
                </View>;
              })}
            </ScrollView>
            <Pressable onPress={() => setShowPlugins(false)} style={{ padding: 14, marginTop: 8, borderRadius: 12, backgroundColor: '#282348', alignItems: 'center' }}><Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
