import { useEffect, useRef, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Linking, ScrollView, Image, Modal, type TextProps } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Markdown from '@ronradtke/react-native-markdown-display';
import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import * as Speech from 'expo-speech';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { recognizePhotoOffline, solveOfflinePhotoQuestion } from '../src/offlinePhoto';
import { solveOfflineTextQuestion } from '../src/offlinePhotoSolver';
import { answerPhotoWithOfflineVision, answerTextWithOfflineVision, downloadOfflineVisionModel, getOfflineVisionModelStatus, OFFLINE_VISION_MODEL_SIZE_LABEL, type OfflineHistoryMessage } from '../src/offlineVision';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

type Message = { id: string; role: 'user' | 'assistant'; content: string; imageUri?: string };
const SelectableMarkdownText = (props: TextProps) => <Text {...props} selectable />;
type PhotoAttachment = { uri: string; dataUrl: string };
type Conversation = { id: string; title: string };
type VoiceLanguage = { code: string; label: string };
const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://nepgpt.onrender.com').replace(/\/$/, '');
const TOKEN_KEY = 'nepgpt_session_token';
const COOKIE_KEY = 'nepgpt_session_cookie';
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
  const [localOfflineAccess, setLocalOfflineAccess] = useState(false);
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
  const [isListening, setIsListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const voiceStartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const isDark = themeMode === 'dark';
  const colors = isDark
    ? { background: '#000000', surface: '#202020', surfaceRaised: '#252525', border: '#454545', text: '#ffffff', secondaryText: '#aaaaaa', mutedText: '#888888', userBubble: '#292929', code: '#191919', chip: '#171717', input: '#252525', placeholder: '#a0a0a0' }
    : { background: '#ffffff', surface: '#f3f3f3', surfaceRaised: '#eeeeee', border: '#d5d5d5', text: '#171717', secondaryText: '#555555', mutedText: '#666666', userBubble: '#e8e8e8', code: '#f0f0f0', chip: '#f5f5f5', input: '#f0f0f0', placeholder: '#777777' };
  const [photoBusy, setPhotoBusy] = useState(false);
  const [chatMode, setChatMode] = useState<'online' | 'offline'>('online');
  const [showVoiceLanguages, setShowVoiceLanguages] = useState(false);
  const [offlineVisionReady, setOfflineVisionReady] = useState(false);
  const [offlineVisionDownloading, setOfflineVisionDownloading] = useState(false);
  const [offlineVisionProgress, setOfflineVisionProgress] = useState(0);
  const [copiedMessageId, setCopiedMessageId] = useState('');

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
    void SecureStore.getItemAsync('nepgpt_theme_mode').then((saved) => {
      if (saved === 'dark' || saved === 'light') setThemeMode(saved);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    void SecureStore.setItemAsync('nepgpt_theme_mode', themeMode).catch(() => {});
  }, [themeMode]);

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
        try {
          const refreshController = new AbortController();
          const refreshTimeout = setTimeout(() => refreshController.abort(), 8_000);
          let response: Response;
          try {
            response = await fetch(`${API_URL}/api/mobile/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionCookie: cookie }),
              signal: refreshController.signal,
            });
          } finally {
            clearTimeout(refreshTimeout);
          }
          const data = await response.json().catch(() => ({}));
          if (response.ok && typeof data.token === 'string') {
            await SecureStore.setItemAsync(TOKEN_KEY, data.token);
            setToken(data.token);
            return;
          }
          if (response.status === 401 || response.status === 403) {
            await SecureStore.deleteItemAsync(COOKIE_KEY);
            await SecureStore.deleteItemAsync(TOKEN_KEY);
            setToken('');
            return;
          }
        } catch {
          // Keep the last local session available for on-device tools when offline.
        }
        setToken(value || '');
        setLocalOfflineAccess(true);
        return;
      }
      if (value) { setToken(value); return; }
      setToken('');
    }).catch(() => {
      setToken('');
    }).finally(() => setAuthReady(true));
  }, []);

  async function loadConversations(accessToken: string) {
    const response = await fetch(`${API_URL}/api/conversations`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.status === 401) { await signOut(); return; }
    if (!response.ok) return;
    const data = await response.json();
    setConversations(data.conversations || []);
  }

  useEffect(() => { if (token && !localOfflineAccess) void loadConversations(token); }, [token, localOfflineAccess]);

  useEffect(() => {
    let active = true;
    void getOfflineVisionModelStatus().then((status) => { if (active) setOfflineVisionReady(status.ready); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function copyReply(messageId: string, content: string) {
    try {
      await Clipboard.setStringAsync(content);
      setCopiedMessageId(messageId);
    } catch {
      setError('Could not copy this answer. Please try selecting the text and copying again.');
    }
  }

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
    setToken(''); setLocalOfflineAccess(false); setMessages([]); setConversations([]); setPassword(''); setAttachment(null);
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

  function speakReply(reply: string) {
    if (!voiceRepliesEnabled || !reply?.trim()) return;
    void Speech.stop();
    Speech.speak(reply, {
      language: voiceLanguage,
      rate: 0.95,
      onError: () => setVoiceError('A voice for this language may not be installed. Check your phone text-to-speech language settings.'),
    });
  }

  async function send() {
    const value = text.trim();
    if ((!value && !attachment) || busy) return;
    if (chatMode === 'online' && !token) {
      setError('Sign in while connected to the internet to use Online AI. You can switch to Offline for on-device tools.');
      return;
    }
    if (isListening) ExpoSpeechRecognitionModule.stop();
    const userMessage: Message = {
      id: String(Date.now()),
      role: 'user',
      content: value || 'Please inspect this photo and solve or explain the task shown.',
      ...(attachment ? { imageUri: attachment.uri } : {}),
    };
    const nextMessages: Message[] = [...messages, userMessage];
    const recentOfflineHistory: OfflineHistoryMessage[] = messages.slice(-4).map(({ role, content }) => ({ role, content }));
    setMessages(nextMessages); setText(''); setAttachment(null); setError(''); setVoiceError(''); setBusy(true);
    setBusyLabel(chatMode === 'online' ? 'Connecting to NepGPT…' : 'NepGPT is thinking…');
    try {
      if (chatMode === 'online') setBusyLabel('Connecting to NepGPT…');
      if (attachment && chatMode === 'offline') {
        setBusyLabel('Reading text from photo…');
        const recognizedText = await withDeadline(
          recognizePhotoOffline(attachment.uri),
          25_000,
          'Reading this photo took too long. Try a clearer, brighter image.',
        ).catch(() => '');
        let offlineReply = '';
        if (offlineVisionReady) {
          try {
            const photoQuestion = [
              value,
              recognizedText ? `Text detected in the photo (OCR):\n${recognizedText}` : '',
            ].filter(Boolean).join('\n\n');
            setBusyLabel('Starting offline image AI…');
            offlineReply = await answerPhotoWithOfflineVision(attachment.uri, photoQuestion, (tokens) => {
              setBusyLabel(`Offline image AI is working… ${tokens} tokens`);
            }, recentOfflineHistory);
          } catch (visionError) {
            const basicAnswer = solveOfflinePhotoQuestion(recognizedText);
            offlineReply = `${basicAnswer}\n\nAdvanced offline vision could not run on this phone: ${visionError instanceof Error ? visionError.message : 'unknown model error'}`;
          }
        } else {
          offlineReply = `${solveOfflinePhotoQuestion(recognizedText)}\n\nFor questions beyond basic arithmetic, download the advanced offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) while online. The detected text above was read locally on your phone.`;
        }
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      if (chatMode === 'offline') {
        // Handle basic arithmetic entirely in JavaScript before touching llama.rn.
        // This keeps simple offline maths available even when the large model is absent
        // or its native runtime cannot initialize on a particular Android device.
        const basicReply = solveOfflineTextQuestion(value);
        if (basicReply) {
          setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: basicReply }]);
          speakReply(basicReply);
          return;
        }
        if (!offlineVisionReady) throw new Error(`Basic arithmetic works offline without a model. For general offline AI answers, download the advanced model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) first. Select Online to use cloud AI now.`);
        setBusyLabel('Starting offline AI model…');
        const offlineReply = await answerTextWithOfflineVision(value, (tokens) => {
          setBusyLabel(`Offline AI is working… ${tokens} tokens`);
        }, recentOfflineHistory);
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      // Use the already-issued access token first. Refreshing through Neon before
      // every message can stall an otherwise healthy chat request on cold starts.
      let photoOcrText = '';
      if (attachment) {
        setBusyLabel('Reading text from photo…');
        photoOcrText = await withDeadline(
          recognizePhotoOffline(attachment.uri),
          25_000,
          'Photo text extraction took too long. The image will still be sent for visual analysis.',
        ).catch(() => '');
      }
      let accessToken = token;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 75_000);
      let response: Response;
      let data: any;
      try {
        const result = await withDeadline((async () => {
          const requestMessages = nextMessages.map((message, index) => ({
            role: message.role,
            content: index === nextMessages.length - 1 && attachment && photoOcrText
              ? `${message.content}\n\nText extracted from the attached photo (OCR). Use this as a guide, verify it against the image, and solve the actual question:\n${photoOcrText}`
              : message.content,
            ...(index === nextMessages.length - 1 && attachment ? { imageData: attachment.dataUrl } : {}),
          }));
          const requestBody = JSON.stringify({ messages: requestMessages, stream: true, conversationId });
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
      setLocalOfflineAccess(false);
      void loadConversations(accessToken);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unknown error.';
      if (chatMode === 'offline') {
        setError(`Offline mode stopped safely: ${detail} You can retry; no internet or AI credits were used.`);
      } else {
        const timedOut = err instanceof Error && (err.name === 'AbortError' || /aborted|timeout|too long|within 78 seconds/i.test(err.message));
        setError(timedOut
          ? 'NepGPT took too long to respond. Please check your internet and try again.'
          : detail || 'Connection failed. Please try again.');
      }
    } finally { setBusy(false); setBusyLabel('NepGPT is thinking…'); }
  }

  function newChat() {
    setConversationId(createConversationId());
    setMessages([]); setError(''); setAttachment(null);
    void Speech.stop();
  }

  if (!authReady) return <SafeAreaView style={{ flex: 1, backgroundColor: '#090d18', justifyContent: 'center' }}><ActivityIndicator color="#a99aff" /></SafeAreaView>;

  if (!token && !localOfflineAccess) return (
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
        <Pressable onPress={() => { setError(''); setLocalOfflineAccess(true); setChatMode('offline'); }} style={{ padding: 15, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: '#51448e', borderRadius: 12 }}>
          <Text style={{ color: '#cfc6ff', fontWeight: '700' }}>Use Offline Tools Without Signing In</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  const filteredConversations = conversations.filter((item) => item.title.toLowerCase().includes(searchQuery.toLowerCase()));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ height: 64, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={() => setShowDrawer(true)} accessibilityRole="button" accessibilityLabel="Open navigation menu" style={{ width: 44, height: 44, borderRadius: 24, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontSize: 25 }}>☰</Text></Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>NepGPT</Text><View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.surfaceRaised }}><Text style={{ color: colors.secondaryText, fontSize: 10, fontWeight: '700' }}>{chatMode === 'online' ? 'ONLINE' : 'OFFLINE'}</Text></View></View>
          <Pressable onPress={startListening} disabled={voiceStarting || isListening} accessibilityRole="button" accessibilityLabel="Start voice conversation" style={{ width: 44, height: 44, borderRadius: 24, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontSize: 22 }}>◌</Text></Pressable>
        </View>
        {messages.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 26, paddingBottom: 50 }}>
            <View style={{ width: 86, height: 86, borderRadius: 28, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}><Text style={{ color: colors.text, fontSize: 48 }}>✳</Text></View>
            <Text style={{ color: colors.text, fontSize: 30, fontWeight: '700', textAlign: 'center' }}>What can I help with?</Text>
            <Text style={{ color: colors.mutedText, fontSize: 14, marginTop: 12, textAlign: 'center', lineHeight: 21 }}>Ask anything, explore ideas, or share a photo.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 9, marginTop: 25 }}>
              <Pressable onPress={() => setText('Explain this topic simply: ')} style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: colors.chip, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 10 }}><Text style={{ color: colors.secondaryText, fontSize: 12 }}>✦ Learn something</Text></Pressable>
              <Pressable onPress={addPhoto} style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: colors.chip, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 10 }}><Text style={{ color: colors.secondaryText, fontSize: 12 }}>▧ Add a photo</Text></Pressable>
              <Pressable onPress={() => setChatMode(chatMode === 'online' ? 'offline' : 'online')} style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: colors.chip, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 10 }}><Text style={{ color: colors.secondaryText, fontSize: 12 }}>◉ Switch mode</Text></Pressable>
            </View>
          </View>
        ) : (
          <FlatList style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 20 }} data={messages} keyExtractor={(message) => message.id} renderItem={({ item }) => (
            <View style={{ marginBottom: 22, alignSelf: item.role === 'user' ? 'flex-end' : 'stretch', maxWidth: item.role === 'user' ? '88%' : '100%', backgroundColor: item.role === 'user' ? colors.userBubble : 'transparent', borderRadius: 22, padding: item.role === 'user' ? 14 : 2 }}>
              {item.role === 'assistant' && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 8 }}><View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontSize: 17 }}>✳</Text></View><Text style={{ color: colors.text, fontWeight: '700' }}>NepGPT</Text></View>}
              <Markdown textcomponent={SelectableMarkdownText} colorScheme={isDark ? "dark" : "light"} style={{
                body: { color: colors.text, fontSize: 16, lineHeight: 25 },
                heading1: { color: colors.text, fontSize: 23, fontWeight: '800', marginTop: 10, marginBottom: 6 },
                heading2: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 9, marginBottom: 5 },
                heading3: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 8, marginBottom: 4 },
                strong: { color: colors.text, fontWeight: '800' }, em: { color: colors.secondaryText, fontStyle: 'italic' },
                code_inline: { color: colors.text, backgroundColor: colors.userBubble, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
                code_block: { color: colors.text, backgroundColor: colors.code, padding: 10, borderRadius: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
                fence: { color: colors.text, backgroundColor: colors.code, padding: 10, borderRadius: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
                bullet_list: { marginVertical: 5 }, ordered_list: { marginVertical: 5 }, list_item: { marginVertical: 2 },
                blockquote: { backgroundColor: colors.surface, borderLeftColor: colors.mutedText, borderLeftWidth: 3, paddingHorizontal: 10 },
                link: { color: '#9ec5ff', textDecorationLine: 'underline' }, hr: { backgroundColor: colors.border, height: 1 },
              }}>{item.content}</Markdown>
              {!!item.imageUri && <Image source={{ uri: item.imageUri }} resizeMode="contain" style={{ width: 220, height: 160, borderRadius: 12, marginTop: 10, backgroundColor: colors.chip }} />}
              {item.role === 'assistant' && <View style={{ flexDirection: 'row', gap: 16, marginTop: 12 }}><Pressable onPress={() => void copyReply(item.id, item.content)} accessibilityRole="button" accessibilityLabel="Copy AI response"><Text style={{ color: colors.secondaryText, fontSize: 13 }}>{copiedMessageId === item.id ? '✓ Copied' : '▢ Copy'}</Text></Pressable><Pressable onPress={() => speakReply(item.content)}><Text style={{ color: colors.secondaryText, fontSize: 13 }}>◖ Listen</Text></Pressable></View>}
            </View>
          )} />
        )}
        {busy && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 22, paddingVertical: 10 }}><ActivityIndicator color="#ffffff" /><Text style={{ color: colors.secondaryText }}>{busyLabel}</Text></View>}
        {isListening && <Text style={{ color: colors.secondaryText, textAlign: 'center', paddingVertical: 5 }}>Listening… speak now.</Text>}
        {!!voiceError && <Text style={{ color: '#ffbd83', marginHorizontal: 22, marginVertical: 5 }}>{voiceError}</Text>}
        {!!error && <Text style={{ color: '#ff9b9b', marginHorizontal: 22, marginVertical: 5 }}>{error}</Text>}
        {!!attachment && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, marginHorizontal: 18, marginBottom: 8, backgroundColor: colors.surfaceRaised, borderRadius: 14 }}><Image source={{ uri: attachment.uri }} style={{ width: 52, height: 52, borderRadius: 8 }} /><View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: '700' }}>Photo ready</Text><Text style={{ color: colors.placeholder, fontSize: 11 }}>Ready to send</Text></View><Pressable onPress={() => setAttachment(null)}><Text style={{ color: '#ffaaaa', padding: 8 }}>Remove</Text></Pressable></View>}
        {chatMode === 'offline' && !offlineVisionReady && <Pressable onPress={() => void installOfflineVisionModel()} disabled={offlineVisionDownloading} style={{ paddingHorizontal: 22, paddingVertical: 7 }}><Text style={{ color: colors.secondaryText, fontSize: 11 }}>{offlineVisionDownloading ? 'Downloading offline AI model… ' + offlineVisionProgress + '%' : '↓ Download offline AI model · ' + OFFLINE_VISION_MODEL_SIZE_LABEL + ' (needed for general questions and photo understanding)'}</Text>{offlineVisionDownloading && <View style={{ height: 3, backgroundColor: colors.border, borderRadius: 3, marginTop: 5, overflow: 'hidden' }}><View style={{ height: 3, width: offlineVisionProgress + '%', backgroundColor: colors.text }} /></View>}</Pressable>}
        {chatMode === 'offline' && offlineVisionReady && <Text style={{ color: colors.secondaryText, fontSize: 11, paddingHorizontal: 22, paddingVertical: 7 }}>✓ Offline AI model installed · answers run on this phone</Text>}
        <View style={{ marginHorizontal: 14, marginBottom: 7, paddingHorizontal: 8, paddingVertical: 5, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: colors.input, borderRadius: 30, borderWidth: 1, borderColor: colors.border, minHeight: 58 }}>
          <Pressable onPress={addPhoto} disabled={photoBusy} accessibilityRole="button" accessibilityLabel="Add photo" style={{ width: 42, height: 46, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontSize: 30, fontWeight: '300' }}>{photoBusy ? '…' : '+'}</Text></Pressable>
          <TextInput value={text} onChangeText={setText} placeholder="Ask NepGPT" placeholderTextColor="#a0a0a0" multiline style={{ flex: 1, color: colors.text, paddingHorizontal: 7, paddingTop: 12, paddingBottom: 9, maxHeight: 115, fontSize: 16 }} />
          <Pressable onPress={isListening ? () => ExpoSpeechRecognitionModule.stop() : startListening} disabled={voiceStarting} accessibilityRole="button" accessibilityLabel="Voice input" style={{ width: 42, height: 46, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontSize: 22 }}>{voiceStarting ? '…' : isListening ? '■' : '🎙'}</Text></Pressable>
          <Pressable onPress={send} disabled={busy || (!text.trim() && !attachment)} accessibilityRole="button" accessibilityLabel="Send message" style={{ width: 42, height: 42, borderRadius: 22, backgroundColor: busy ? colors.secondaryText : colors.text, alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}><Text style={{ color: colors.background, fontSize: 20, fontWeight: '800' }}>↑</Text></Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingBottom: 5 }}>
          <Pressable onPress={() => setChatMode('online')} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: chatMode === 'online' ? colors.surfaceRaised : 'transparent' }}><Text style={{ color: chatMode === 'online' ? colors.text : colors.mutedText, fontSize: 11 }}>Online</Text></Pressable>
          <Text style={{ color: colors.secondaryText }}>·</Text>
          <Pressable onPress={() => setChatMode('offline')} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: chatMode === 'offline' ? colors.surfaceRaised : 'transparent' }}><Text style={{ color: chatMode === 'offline' ? colors.text : colors.mutedText, fontSize: 11 }}>Offline</Text></Pressable>
          <Text style={{ color: colors.mutedText, fontSize: 10 }}>· {voiceLanguage}</Text>
          <Pressable onPress={() => setShowVoiceLanguages(true)}><Text style={{ color: colors.secondaryText, fontSize: 11 }}>Language</Text></Pressable>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={showDrawer} transparent animationType="fade" onRequestClose={() => setShowDrawer(false)}>
        <View style={{ flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.58)' }}>
          <View style={{ width: '82%', maxWidth: 340, height: '100%', backgroundColor: colors.surface, paddingTop: 18, paddingHorizontal: 22 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}><Text style={{ color: colors.text, fontSize: 21, fontWeight: '700' }}>NepGPT</Text><Pressable onPress={() => { setShowDrawer(false); setShowSearch(true); }} accessibilityRole="button" accessibilityLabel="Search conversations"><Text style={{ color: colors.text, fontSize: 24 }}>⌕</Text></Pressable></View>
            {[
              { label: 'Images', symbol: '▧', action: () => { setShowDrawer(false); addPhoto(); } },
              { label: 'Library', symbol: '▤', action: () => { setShowDrawer(false); setShowSearch(true); } },
              { label: 'Customize', symbol: '☷', action: () => { setShowDrawer(false); setVoiceRepliesEnabled(!voiceRepliesEnabled); } },
              { label: 'Projects', symbol: '▱', action: () => { setShowDrawer(false); newChat(); } },
              { label: 'Remote', symbol: '▣', action: () => { setShowDrawer(false); setError('Remote control is not available in this version.'); } },
              { label: 'Explore', symbol: '⌘', action: () => { setShowDrawer(false); void Linking.openURL(API_URL); } },
            ].map((item) => <Pressable key={item.label} onPress={item.action} style={{ flexDirection: 'row', alignItems: 'center', gap: 19, paddingVertical: 15 }}><Text style={{ color: colors.text, fontSize: 23, width: 27, textAlign: 'center' }}>{item.symbol}</Text><Text style={{ color: colors.text, fontSize: 17 }}>{item.label}</Text></Pressable>)}
            <Pressable onPress={() => setThemeMode(isDark ? 'light' : 'dark')} accessibilityRole="button" accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'} style={{ flexDirection: 'row', alignItems: 'center', gap: 19, paddingVertical: 15, borderRadius: 12, backgroundColor: colors.surfaceRaised, paddingHorizontal: 10 }}>
              <Text style={{ color: colors.text, fontSize: 22, width: 27, textAlign: 'center' }}>{isDark ? '☀' : '☾'}</Text>
              <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{isDark ? 'Light mode' : 'Dark mode'}</Text><Text style={{ color: colors.secondaryText, fontSize: 11 }}>Change app appearance</Text></View>
              <Text style={{ color: colors.secondaryText, fontSize: 11 }}>{isDark ? 'OFF' : 'ON'}</Text>
            </Pressable>
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 20 }} />
            <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Recent chats</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {conversations.slice(0, 12).map((item) => <Pressable key={item.id} onPress={() => { setShowDrawer(false); void openConversation(item.id); }} style={{ paddingVertical: 12 }}><Text numberOfLines={1} style={{ color: colors.text, fontSize: 15 }}>{item.title}</Text></Pressable>)}
              {conversations.length === 0 && <Text style={{ color: colors.mutedText, paddingVertical: 12, fontSize: 13 }}>Your saved chats will appear here.</Text>}
            </ScrollView>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 18, borderTopWidth: 1, borderTopColor: colors.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#8b4db6', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.text, fontWeight: '700' }}>N</Text></View>
              <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: '600' }}>NepGPT account</Text><Text style={{ color: colors.secondaryText, fontSize: 11 }}>{localOfflineAccess ? 'Offline mode' : 'Personal workspace'}</Text></View>
              <Pressable onPress={() => { setShowDrawer(false); void signOut(); }}><Text style={{ color: colors.text, fontSize: 12 }}>Sign out</Text></Pressable>
            </View>
          </View>
          <Pressable style={{ flex: 1 }} onPress={() => setShowDrawer(false)} accessibilityLabel="Close navigation menu" />
        </View>
      </Modal>

      <Modal visible={showSearch} transparent animationType="fade" onRequestClose={() => setShowSearch(false)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 55, paddingHorizontal: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 }}><Pressable onPress={() => setShowSearch(false)}><Text style={{ color: colors.text, fontSize: 25 }}>‹</Text></Pressable><TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Search your chats" placeholderTextColor="#888888" autoFocus style={{ flex: 1, color: colors.text, backgroundColor: colors.surfaceRaised, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 12 }} /></View>
          <ScrollView>{filteredConversations.map((item) => <Pressable key={item.id} onPress={() => { setShowSearch(false); setSearchQuery(''); void openConversation(item.id); }} style={{ paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: colors.input }}><Text style={{ color: colors.text, fontSize: 15 }}>{item.title}</Text></Pressable>)}</ScrollView>
        </View>
      </Modal>

      <Modal visible={showAttachmentMenu} transparent animationType="fade" onRequestClose={() => setShowAttachmentMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}><Pressable style={{ flex: 1 }} onPress={() => setShowAttachmentMenu(false)} accessibilityLabel="Close photo options" />
          <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Add to NepGPT</Text><Text style={{ color: colors.secondaryText, fontSize: 13, marginBottom: 16 }}>Choose how you want to share your question.</Text>
            <Pressable onPress={() => void pickPhoto('camera')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: colors.surfaceRaised, marginBottom: 9 }}><Text style={{ color: colors.text, fontWeight: '700' }}>▣  Take a photo</Text></Pressable>
            <Pressable onPress={() => void pickPhoto('library')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: colors.surfaceRaised, marginBottom: 9 }}><Text style={{ color: colors.text, fontWeight: '700' }}>▧  Choose from gallery</Text></Pressable>
            <Pressable onPress={() => setShowAttachmentMenu(false)} accessibilityRole="button" style={{ padding: 13, alignItems: 'center' }}><Text style={{ color: colors.secondaryText, fontWeight: '700' }}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={showVoiceLanguages} transparent animationType="fade" onRequestClose={() => setShowVoiceLanguages(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}><View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 14 }}>Voice language</Text>
          {voiceLanguages.map((language) => <Pressable key={language.code} onPress={() => { setVoiceLanguage(language.code); setVoiceError(''); setShowVoiceLanguages(false); void Speech.stop(); }} style={{ paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.border }}><Text style={{ color: voiceLanguage === language.code ? colors.text : colors.secondaryText, fontSize: 15 }}>{language.label} {voiceLanguage === language.code ? '✓' : ''}</Text></Pressable>)}
          <Pressable onPress={() => setShowVoiceLanguages(false)} style={{ padding: 14, alignItems: 'center' }}><Text style={{ color: colors.secondaryText }}>Close</Text></Pressable>
        </View></View>
      </Modal>
    </SafeAreaView>
  );
}
