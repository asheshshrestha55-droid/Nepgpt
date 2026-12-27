import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Linking, ScrollView, Image, Modal, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { fetchLatestAppUpdate } from '../src/updateChecker';
import { fetch as expoFetch } from 'expo/fetch';
import * as Speech from 'expo-speech';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { generateCommunityImage, shareGeneratedImage, shareGeneratedPdf, shareGeneratedText } from '../src/generation';
import { isGraphicGenerationPrompt } from '../src/graphicDesign';
import { createLocalGraphic } from '../src/localGraphics';
import { recognizePhotoOffline, solveOfflinePhotoQuestion } from '../src/offlinePhoto';
import { solveOfflineTextQuestion } from '../src/offlinePhotoSolver';
import { answerOfflineKnowledgeQuestion } from '../src/offlineKnowledge';
import { answerPhotoWithOfflineVision, answerTextWithOfflineVision, downloadOfflineVisionModel, getOfflineVisionModelStatus, OFFLINE_VISION_MODEL_SIZE_LABEL } from '../src/offlineVision';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import * as IntentLauncher from 'expo-intent-launcher';
import { parseDeviceCommand, type DeviceCommand } from '../src/deviceCommands';
import { pairWindowsPc, sendWindowsPcCommand } from '../src/pcCompanion';

type Message = { id: string; role: 'user' | 'assistant'; content: string; imageUri?: string };
type PhotoAttachment = { uri: string; dataUrl: string };
type Conversation = { id: string; title: string };
type VoiceLanguage = { code: string; label: string };
const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://nepgpt.onrender.com').replace(/\/$/, '');
const TOKEN_KEY = 'nepgpt_session_token';
const COOKIE_KEY = 'nepgpt_session_cookie';
const VOICE_REPLIES_KEY = 'nepgpt_voice_replies_enabled';
const PC_ADDRESS_KEY = 'nepgpt_pc_address';
const PC_TOKEN_KEY = 'nepgpt_pc_token';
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
  const [voicePreferenceReady, setVoicePreferenceReady] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const voiceStartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [showImageGenerator, setShowImageGenerator] = useState(false);
  const [imagePrompt, setImagePrompt] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [chatMode, setChatMode] = useState<'online' | 'offline'>('online');
  const [showVoiceLanguages, setShowVoiceLanguages] = useState(false);
  const [offlineVisionReady, setOfflineVisionReady] = useState(false);
  const [offlineVisionDownloading, setOfflineVisionDownloading] = useState(false);
  const [offlineVisionProgress, setOfflineVisionProgress] = useState(0);
  const [updateCheckBusy, setUpdateCheckBusy] = useState(false);
  const [showPcPairing, setShowPcPairing] = useState(false);
  const [pcAddress, setPcAddress] = useState('');
  const [pcPin, setPcPin] = useState('');
  const [pcToken, setPcToken] = useState('');
  const [pcBusy, setPcBusy] = useState(false);
  const [pcError, setPcError] = useState('');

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
    void Promise.all([SecureStore.getItemAsync(PC_ADDRESS_KEY), SecureStore.getItemAsync(PC_TOKEN_KEY)]).then(([address, savedToken]) => {
      if (!active) return;
      if (address) setPcAddress(address);
      if (savedToken) setPcToken(savedToken);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(VOICE_REPLIES_KEY).then((saved) => {
      if (!active) return;
      setVoiceRepliesEnabled(saved === null ? true : saved === 'true');
    }).catch(() => {
      // Keep the default enabled state if secure storage is temporarily unavailable.
    }).finally(() => { if (active) setVoicePreferenceReady(true); });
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

  useEffect(() => { void checkForUpdates(false); }, []);

  useEffect(() => {
    let active = true;
    void getOfflineVisionModelStatus().then((status) => { if (active) setOfflineVisionReady(status.ready); }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function checkForUpdates(showResult = false) {
    if (updateCheckBusy) return;
    setUpdateCheckBusy(true);
    try {
      const installedBuild = Number(Constants.nativeBuildVersion || 0);
      const update = await fetchLatestAppUpdate(installedBuild);
      if (update.available) {
        const notes = update.releaseNotes.replace(/https?:\/\/\S+/g, '').trim().slice(0, 420);
        Alert.alert('NepGPT update available', 'Version ' + update.latestBuild + ' is ready. You have build ' + installedBuild + '.' + (notes ? '\n\nRelease notes: ' + notes : ''), [
          { text: 'Later', style: 'cancel' },
          { text: 'Download APK', onPress: () => { void Linking.openURL(update.downloadUrl); } },
        ]);
      } else if (showResult) {
        Alert.alert('NepGPT is up to date', 'You are using the latest available APK (build ' + update.latestBuild + ').');
      }
    } catch (err) {
      if (showResult) Alert.alert('Update check failed', err instanceof Error ? err.message : 'Could not check for updates. Please try again.');
    } finally {
      setUpdateCheckBusy(false);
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

  function startCreateAction(kind: 'document' | 'code' | 'presentation' | 'spreadsheet' | 'diagram') {
    const prompts = {
      document: 'Create a polished, well-structured document about: ',
      code: 'Generate complete, readable and secure code for: Include setup instructions and tests.',
      presentation: 'Create a presentation on: Provide a title and slide-by-slide content, with speaker notes and visual suggestions.',
      spreadsheet: 'Create a spreadsheet for: Return valid CSV only, with a header row and no Markdown fences.',
      diagram: 'Create a clear Mermaid diagram for: Return only valid Mermaid code in a fenced code block.',
    };
    setShowCreateMenu(false);
    setChatMode('online');
    setText(prompts[kind]);
  }

  async function createImage() {
    if (busy || !imagePrompt.trim()) return;
    setShowImageGenerator(false);
    setBusy(true);
    setBusyLabel('Preparing your image…');
    setError('');
    try {
      const imageUri = await generateCommunityImage(imagePrompt, setBusyLabel);
      setMessages(current => [...current, {
        id: String(Date.now()),
        role: 'assistant',
        content: 'Your image is ready. The image was created using the community-powered AI image service.',
        imageUri,
      }]);
      setImagePrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image generation failed. Please try again.');
    } finally {
      setBusy(false);
      setBusyLabel('NepGPT is thinking…');
    }
  }

  async function exportImage(imageUri: string) {
    try {
      setError('');
      await shareGeneratedImage(imageUri);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share the generated image.');
    }
  }

  async function exportPdf(content: string) {
    try {
      setError('');
      await shareGeneratedPdf('NepGPT generated document', content);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the PDF.');
    }
  }

  async function exportText(content: string) {
    try {
      setError('');
      const firstLine = content.split(String.fromCharCode(10))[0] || '';
      const isCsv = firstLine.split(',').length >= 2 && !firstLine.includes('```');
      await shareGeneratedText(content, isCsv ? 'nepgpt-spreadsheet.csv' : 'nepgpt-document.txt', isCsv ? 'text/csv' : 'text/plain');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export this content.');
    }
  }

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

  function setVoiceRepliesPreference(enabled: boolean) {
    setVoiceRepliesEnabled(enabled);
    if (!enabled) void Speech.stop();
    void SecureStore.setItemAsync(VOICE_REPLIES_KEY, String(enabled)).catch(() => {
      setVoiceError('Could not save the speaker preference. Please try again.');
    });
  }

  function speakReply(reply: string) {
    if (!voicePreferenceReady || !voiceRepliesEnabled || !reply?.trim()) return;
    void Speech.stop();
    Speech.speak(reply, {
      language: voiceLanguage,
      rate: 0.95,
      onError: () => setVoiceError('A voice for this language may not be installed. Check your phone text-to-speech language settings.'),
    });
  }

  async function connectWindowsPc() {
    if (pcBusy) return;
    setPcBusy(true); setPcError('');
    try {
      const paired = await pairWindowsPc(pcAddress, pcPin);
      await SecureStore.setItemAsync(PC_ADDRESS_KEY, paired.address);
      await SecureStore.setItemAsync(PC_TOKEN_KEY, paired.token);
      setPcAddress(paired.address); setPcToken(paired.token); setPcPin('');
      setShowPcPairing(false);
      Alert.alert('Windows PC connected', 'NepGPT is paired with your PC on this local network. Keep the Windows companion running.');
    } catch (err) {
      setPcError(err instanceof Error ? err.message : 'Could not connect to the Windows PC.');
    } finally { setPcBusy(false); }
  }

  async function disconnectWindowsPc() {
    await SecureStore.deleteItemAsync(PC_ADDRESS_KEY);
    await SecureStore.deleteItemAsync(PC_TOKEN_KEY);
    setPcToken(''); setPcPin(''); setPcError('');
  }

  async function executeDeviceCommand(command: DeviceCommand): Promise<string> {
    if (command.type === 'pc') {
      if (!pcAddress || !pcToken) throw new Error('Connect your Windows PC from the NepGPT sidebar before using PC voice commands.');
      await sendWindowsPcCommand(pcAddress, pcToken, command.action, command.app);
      return `Sent the command to your Windows PC: ${command.label}.`;
    }
    if (command.type === 'settings') {
      if (Platform.OS === 'android') await IntentLauncher.startActivityAsync(command.action);
      else await Linking.openSettings();
      return command.note || `Opened ${command.label}. Android keeps final setting changes under your control.`;
    }
    if (command.type === 'app') {
      if (Platform.OS === 'android') {
        try { IntentLauncher.openApplication(command.packageName); }
        catch { await Linking.openURL(command.url); }
      } else {
        await Linking.openURL(command.url);
      }
      return `Requested ${command.label} to open.`;
    }
    if (command.type === 'alarm') {
      if (Platform.OS !== 'android') throw new Error('Creating alarms by voice is currently supported on Android only.');
      await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', {
        extra: {
          'android.intent.extra.alarm.HOUR': command.hour,
          'android.intent.extra.alarm.MINUTES': command.minute,
          'android.intent.extra.alarm.MESSAGE': 'NepGPT alarm',
        },
      });
      return `Sent a request to Clock for an alarm at ${String(command.hour).padStart(2, '0')}:${String(command.minute).padStart(2, '0')}. Check the Clock app to confirm it was saved.`;
    }
    if (command.type === 'timer') {
      if (Platform.OS !== 'android') throw new Error('Creating timers by voice is currently supported on Android only.');
      await IntentLauncher.startActivityAsync('android.intent.action.SET_TIMER', {
        extra: {
          'android.intent.extra.alarm.LENGTH': command.seconds,
          'android.intent.extra.alarm.MESSAGE': 'NepGPT timer',
        },
      });
      return `Sent a request to Clock for a ${command.seconds}-second timer. Check the Clock app to confirm it started.`;
    }
    if (command.type === 'call') {
      await Linking.openURL(`tel:${command.number}`);
      return `Opened the dialer for ${command.number}. Review the number and tap Call yourself.`;
    }
    if (command.type === 'sms') {
      await Linking.openURL(`sms:${command.number}?body=${encodeURIComponent(command.body)}`);
      return 'Opened a message draft. Review it and tap Send yourself; NepGPT never sends it automatically.';
    }
    if (command.type === 'navigate') {
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(command.destination)}`);
      return `Opened map directions to ${command.destination}.`;
    }
    await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(command.query)}`);
    return `Opened web search for ${command.query}.`;
  }

  async function send() {
    const value = text.trim();
    if ((!value && !attachment) || busy || !token) return;
    if (!attachment) {
      const deviceCommand = parseDeviceCommand(value);
      if (deviceCommand) {
        if (isListening) ExpoSpeechRecognitionModule.stop();
        setMessages(current => [...current, { id: String(Date.now()), role: 'user', content: value }]);
        setText(''); setError(''); setVoiceError(''); setBusy(true); setBusyLabel('Opening device control…');
        try {
          const reply = await executeDeviceCommand(deviceCommand);
          setMessages(current => [...current, { id: String(Date.now() + 1), role: 'assistant', content: reply }]);
          speakReply(reply);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'NepGPT could not complete that device action.');
        } finally {
          setBusy(false); setBusyLabel('NepGPT is thinking…');
        }
        return;
      }
    }
    if (!attachment && chatMode === 'online' && isGraphicGenerationPrompt(value)) {
      if (isListening) ExpoSpeechRecognitionModule.stop();
      const userGraphicRequest: Message = { id: String(Date.now()), role: 'user', content: value };
      setMessages(current => [...current, userGraphicRequest]);
      setText(''); setError(''); setBusy(true); setBusyLabel('Art-directing your graphic…');
      try {
        const imageUri = await generateCommunityImage(value, setBusyLabel);
        setMessages(current => [...current, { id: String(Date.now() + 1), role: 'assistant', content: 'Your graphic is ready. You can save it directly as a JPEG.', imageUri }]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Graphic generation failed. Please try again.');
      } finally {
        setBusy(false); setBusyLabel('NepGPT is thinking…');
      }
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
    setMessages(nextMessages); setText(''); setAttachment(null); setError(''); setVoiceError(''); setBusy(true);
    setBusyLabel(chatMode === 'online' ? 'Connecting to NepGPT…' : 'NepGPT is thinking…');
    try {
      if (chatMode === 'online') setBusyLabel('Connecting to NepGPT…');
      if (attachment && chatMode === 'offline') {
        let offlineReply = '';
        if (offlineVisionReady) {
          try {
            offlineReply = await answerPhotoWithOfflineVision(attachment.uri, value);
          } catch (visionError) {
            const recognizedText = await recognizePhotoOffline(attachment.uri);
            const basicAnswer = solveOfflinePhotoQuestion(recognizedText);
            offlineReply = `${basicAnswer}\n\nAdvanced offline vision could not run on this phone: ${visionError instanceof Error ? visionError.message : 'unknown model error'}`;
          }
        } else {
          const recognizedText = await recognizePhotoOffline(attachment.uri);
          offlineReply = `${solveOfflinePhotoQuestion(recognizedText)}\n\nFor complex photo questions, download the advanced offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) while online. This basic OCR/math fallback stays on your phone.`;
        }
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      if (chatMode === 'offline') {
        if (!attachment && isGraphicGenerationPrompt(value)) {
          const graphic = createLocalGraphic(value);
          await shareGeneratedText(graphic.svg, graphic.filename, 'image/svg+xml');
          const localGraphicReply = `Created a vector graphic locally and opened the share/save sheet: ${graphic.filename} (${graphic.width} × ${graphic.height}). This works without internet or AI credits. SVG is an editable vector file; raster JPEG export is not included in this first offline pass.`;
          setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: localGraphicReply }]);
          speakReply(localGraphicReply);
          return;
        }
        const basicLocalAnswer = solveOfflineTextQuestion(value);
        if (basicLocalAnswer) {
          setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: basicLocalAnswer }]);
          speakReply(basicLocalAnswer);
          return;
        }
        if (!offlineVisionReady) {
          const knowledgeReply = answerOfflineKnowledgeQuestion(value);
          if (knowledgeReply) {
            setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: knowledgeReply }]);
            speakReply(knowledgeReply);
            return;
          }
          throw new Error(`Basic arithmetic and the built-in knowledge library work offline. For broader questions, download the advanced offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) first.`);
        }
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
          const requestBody = JSON.stringify({ messages: nextMessages.map((message, index) => ({ role: message.role, content: message.content, ...(index === nextMessages.length - 1 && attachment ? { imageData: attachment.dataUrl } : {}) })), stream: true, conversationId });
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

  if (!authReady) return <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={{ flex: 1, backgroundColor: '#101014', justifyContent: 'center' }}><ActivityIndicator color="#ffffff" /></SafeAreaView>;

  if (!token) return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={{ flex: 1, backgroundColor: '#101014' }}>
      <StatusBar style="light" backgroundColor="#101014" translucent={false} />
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'center', padding: 26 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: '#25252b', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 18 }}>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '700' }}>✦</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center' }}>Welcome to NepGPT</Text>
        <Text style={{ color: '#a1a1aa', textAlign: 'center', marginTop: 10, marginBottom: 30, lineHeight: 21 }}>Sign in to continue your conversations and keep your chat history synced.</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#777780" autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={{ color: '#fff', backgroundColor: '#1c1c22', borderColor: '#34343c', borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 }} />
        <TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#777780" secureTextEntry autoComplete="password" style={{ color: '#fff', backgroundColor: '#1c1c22', borderColor: '#34343c', borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14 }} />
        {!!error && <Text style={{ color: '#ff9b9b', marginBottom: 12 }}>{error}</Text>}
        <Pressable onPress={signIn} disabled={signingIn} style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, alignItems: 'center', opacity: signingIn ? 0.65 : 1 }}>
          <Text style={{ color: '#111', fontWeight: '800' }}>{signingIn ? 'Signing in…' : 'Sign in'}</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(`${API_URL}/auth/sign-up`)} style={{ padding: 16, alignItems: 'center' }}>
          <Text style={{ color: '#e4e4e7', fontWeight: '600' }}>Create account</Text>
        </Pressable>
        <Text style={{ color: '#71717a', fontSize: 11, textAlign: 'center', lineHeight: 17 }}>Create and verify your account on the NepGPT website first, then return here to sign in.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  return (
    <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={{ flex: 1, backgroundColor: '#212121' }}>
      <StatusBar style="light" backgroundColor="#212121" translucent={false} />
      <KeyboardAvoidingView style={{ flex: 1, minHeight: 0 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={{ minHeight: 58, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#303030' }}>
          <Pressable onPress={() => setShowSidebar(true)} accessibilityRole="button" accessibilityLabel="Open chat history" style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21 }}>
            <Text style={{ color: '#f4f4f5', fontSize: 25 }}>☰</Text>
          </Pressable>
          <Pressable onPress={() => setChatMode(chatMode === 'online' ? 'offline' : 'online')} accessibilityRole="button" accessibilityLabel="Switch AI mode" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: '#303030' }}>
            <Text style={{ color: '#f4f4f5', fontSize: 15, fontWeight: '700' }}>NepGPT</Text>
            <Text style={{ color: '#a1a1aa', fontSize: 11 }}>{chatMode === 'online' ? 'Online ▾' : 'Offline ▾'}</Text>
          </Pressable>
          <Pressable onPress={newChat} accessibilityRole="button" accessibilityLabel="Start a new chat" style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21 }}>
            <Text style={{ color: '#f4f4f5', fontSize: 24 }}>＋</Text>
          </Pressable>
        </View>

        {messages.length === 0 ? (
          <View style={{ flex: 1, minHeight: 0, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 24 }}>
            <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: '#303030', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
              <Text style={{ color: '#fff', fontSize: 29 }}>✦</Text>
            </View>
            <Text style={{ fontSize: 27, color: '#f4f4f5', fontWeight: '700', textAlign: 'center' }}>What can I help with?</Text>
            <Text style={{ color: '#a1a1aa', marginTop: 11, textAlign: 'center', lineHeight: 21 }}>Ask anything, solve a problem, or add a photo. Your conversations stay saved to your account.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 9, marginTop: 25 }}>
              {['Explain a topic', 'Solve a question', 'Help me write'].map((suggestion) => (
                <Pressable key={suggestion} onPress={() => setText(suggestion)} style={{ borderWidth: 1, borderColor: '#454545', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 }}>
                  <Text style={{ color: '#d4d4d8', fontSize: 12 }}>{suggestion}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <FlatList
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 17, paddingTop: 18, paddingBottom: 22, gap: 23 }}
            keyboardShouldPersistTaps="handled"
            data={messages}
            keyExtractor={message => message.id}
            renderItem={({ item }) => (
              <View style={{ alignSelf: item.role === 'user' ? 'flex-end' : 'stretch', maxWidth: item.role === 'user' ? '88%' : '100%' }}>
                {item.role === 'user' ? (
                  <View style={{ backgroundColor: '#303030', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12 }}>
                    {!!item.imageUri && <Image source={{ uri: item.imageUri }} resizeMode="contain" style={{ width: 220, height: 160, borderRadius: 12, marginBottom: 9, backgroundColor: '#181818' }} />}
                    <Text selectable style={{ color: '#f4f4f5', lineHeight: 23 }}>{item.content}</Text>
                  </View>
                ) : (
                  <View style={{ paddingTop: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 9 }}>
                      <View style={{ width: 27, height: 27, borderRadius: 10, backgroundColor: '#343434', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 16 }}>✦</Text></View>
                      <Text style={{ color: '#f4f4f5', fontWeight: '700' }}>NepGPT</Text>
                    </View>
                    {!!item.imageUri && <Image source={{ uri: item.imageUri }} resizeMode="contain" style={{ width: '100%', height: 280, borderRadius: 14, marginBottom: 12, backgroundColor: '#181818' }} />}
                    <Text selectable style={{ color: '#e4e4e7', lineHeight: 24, fontSize: 15 }}>{item.content}</Text>
                    {!!item.imageUri && <Pressable onPress={() => void exportImage(item.imageUri!)} style={{ alignSelf: 'flex-start', paddingVertical: 7, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#303030', marginBottom: 8 }}><Text style={{ color: '#d4d4d8', fontSize: 11 }}>↓ Save JPEG to device</Text></Pressable>}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      <Pressable onPress={() => void exportPdf(item.content)} style={{ paddingVertical: 7, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#303030' }}><Text style={{ color: '#d4d4d8', fontSize: 11 }}>↓ PDF</Text></Pressable>
                      <Pressable onPress={() => void exportText(item.content)} style={{ paddingVertical: 7, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#303030' }}><Text style={{ color: '#d4d4d8', fontSize: 11 }}>↓ Text</Text></Pressable>
                    </View>
                    <Pressable onPress={() => speakReply(item.content)} disabled={!voicePreferenceReady || !voiceRepliesEnabled} accessibilityState={{ disabled: !voicePreferenceReady || !voiceRepliesEnabled }} style={{ alignSelf: 'flex-start', marginTop: 11, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 15, backgroundColor: '#303030', opacity: voiceRepliesEnabled && voicePreferenceReady ? 1 : 0.45 }}><Text style={{ color: '#d4d4d8', fontSize: 12 }}>▶ Listen</Text></Pressable>
                  </View>
                )}
              </View>
            )}
          />
        )}

        {busy && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 20, paddingVertical: 10 }}><ActivityIndicator color="#d4d4d8" /><Text style={{ color: '#a1a1aa', fontSize: 13 }}>{busyLabel}</Text></View>}
        {isListening && <Text style={{ color: '#d4d4d8', marginHorizontal: 18, marginBottom: 7 }}>● Listening… speak now, then tap Stop.</Text>}
        {!!voiceError && <Text style={{ color: '#fdba74', marginHorizontal: 18, marginBottom: 7, fontSize: 12 }}>{voiceError}</Text>}
        {!!error && <Text style={{ color: '#fca5a5', marginHorizontal: 18, marginBottom: 7, fontSize: 12 }}>{error}</Text>}

        {!!attachment && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginHorizontal: 13, marginBottom: 8, backgroundColor: '#303030', borderRadius: 15 }}>
          <Image source={{ uri: attachment.uri }} style={{ width: 54, height: 54, borderRadius: 9 }} />
          <View style={{ flex: 1 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Photo attached</Text><Text style={{ color: '#a1a1aa', fontSize: 11 }}>Ready to send with your question.</Text></View>
          <Pressable onPress={() => setAttachment(null)}><Text style={{ color: '#fca5a5', padding: 8 }}>Remove</Text></Pressable>
        </View>}

        {chatMode === 'offline' && !offlineVisionReady && (
          <Pressable onPress={() => void installOfflineVisionModel()} disabled={offlineVisionDownloading} style={{ paddingHorizontal: 18, paddingVertical: 7 }}>
            <Text style={{ color: '#d4d4d8', fontSize: 11 }}>{offlineVisionDownloading ? `Downloading offline model… ${offlineVisionProgress}% (keep app open)` : `↓ Download offline AI model · ${OFFLINE_VISION_MODEL_SIZE_LABEL}`}</Text>
            {offlineVisionDownloading && <View style={{ height: 3, backgroundColor: '#454545', borderRadius: 3, marginTop: 5, overflow: 'hidden' }}><View style={{ height: 3, width: `${offlineVisionProgress}%`, backgroundColor: '#fff' }} /></View>}
          </Pressable>
        )}

        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#303030', borderRadius: 27, paddingHorizontal: 8, paddingVertical: 7, borderWidth: 1, borderColor: '#454545' }}>
            <Pressable onPress={() => setShowCreateMenu(true)} accessibilityRole="button" accessibilityLabel="Open creation tools" style={{ width: 40, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#e4e4e7', fontSize: 20 }}>✦</Text></Pressable>
            <Pressable onPress={addPhoto} disabled={photoBusy} accessibilityRole="button" accessibilityLabel="Add photo" style={{ width: 40, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#e4e4e7', fontSize: 25 }}>{photoBusy ? '…' : '+'}</Text></Pressable>
            <TextInput value={text} onChangeText={setText} placeholder="Message NepGPT" placeholderTextColor="#a1a1aa" multiline textAlignVertical="center" scrollEnabled style={{ flex: 1, minHeight: 42, color: '#fff', paddingHorizontal: 3, paddingTop: 8, paddingBottom: 8, maxHeight: 120, fontSize: 15 }} />
            <Pressable onPress={isListening ? () => ExpoSpeechRecognitionModule.stop() : startListening} disabled={voiceStarting} accessibilityRole="button" accessibilityLabel="Voice input" style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: isListening ? '#6b2738' : 'transparent' }}><Text style={{ color: '#f4f4f5', fontSize: 19 }}>{voiceStarting ? '…' : isListening ? '■' : '🎙'}</Text></Pressable>
            <Pressable onPress={send} disabled={busy || (!text.trim() && !attachment)} accessibilityRole="button" accessibilityLabel="Send message" style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: busy || (!text.trim() && !attachment) ? '#55555b' : '#f4f4f5' }}>
              <Text style={{ color: '#171717', fontSize: 20, fontWeight: '900' }}>{busy ? '…' : '↑'}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 7 }}>
            <Pressable onPress={() => setChatMode(chatMode === 'online' ? 'offline' : 'online')}><Text style={{ color: '#a1a1aa', fontSize: 11 }}>{chatMode === 'online' ? '☁ Online mode' : '◉ Offline mode'} · tap to switch</Text></Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Pressable onPress={() => setShowVoiceLanguages(!showVoiceLanguages)} accessibilityRole="button" accessibilityLabel="Choose voice language"><Text style={{ color: '#a1a1aa', fontSize: 12 }}>文A {voiceLanguage}</Text></Pressable>
              <Pressable onPress={() => setVoiceRepliesPreference(!voiceRepliesEnabled)} accessibilityRole="switch" accessibilityState={{ checked: voiceRepliesEnabled, disabled: !voicePreferenceReady }} accessibilityLabel={voiceRepliesEnabled ? 'Speaker on. Turn spoken replies off' : 'Speaker off. Turn spoken replies on'} disabled={!voicePreferenceReady} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: voiceRepliesEnabled ? '#3a3a3a' : '#262626', opacity: voicePreferenceReady ? 1 : 0.55 }}><Text style={{ color: voiceRepliesEnabled ? '#f4f4f5' : '#a1a1aa', fontSize: 19 }}>{voiceRepliesEnabled ? '🔊' : '🔇'}</Text></Pressable>
            </View>
          </View>
          {showVoiceLanguages && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 7 }}>
            {voiceLanguages.map(language => (
              <Pressable key={language.code} onPress={() => { setVoiceLanguage(language.code); setVoiceError(''); setShowVoiceLanguages(false); void Speech.stop(); }} style={{ paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, marginRight: 6, backgroundColor: voiceLanguage === language.code ? '#52525b' : '#303030' }}>
                <Text style={{ color: '#fff', fontSize: 11 }}>{language.label}</Text>
              </Pressable>
            ))}
          </ScrollView>}
          <Text style={{ color: '#71717a', fontSize: 9, textAlign: 'center', marginTop: 6 }}>NepGPT can make mistakes. Check important information.</Text>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={showSidebar} animationType="slide" transparent onRequestClose={() => setShowSidebar(false)}>
        <View style={{ flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <View style={{ width: '82%', maxWidth: 340, backgroundColor: '#171717', paddingTop: 55, paddingHorizontal: 15, paddingBottom: 22 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800' }}>NepGPT</Text>
              <Pressable onPress={() => setShowSidebar(false)} accessibilityRole="button" accessibilityLabel="Close chat history"><Text style={{ color: '#d4d4d8', fontSize: 23 }}>×</Text></Pressable>
            </View>
            <Pressable onPress={() => { newChat(); setShowSidebar(false); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#303030', borderRadius: 13, padding: 14, marginBottom: 20 }}>
              <Text style={{ color: '#fff', fontSize: 20 }}>＋</Text><Text style={{ color: '#fff', fontWeight: '700' }}>New chat</Text>
            </Pressable>
            <Text style={{ color: '#a1a1aa', fontSize: 12, fontWeight: '700', marginBottom: 10 }}>Recent conversations</Text>
            <FlatList data={conversations} keyExtractor={c => c.id} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Text style={{ color: '#71717a', paddingVertical: 12 }}>Your saved chats will appear here.</Text>} renderItem={({ item }) => (
              <Pressable onPress={() => { setShowSidebar(false); void openConversation(item.id); }} style={{ paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10, backgroundColor: item.id === conversationId ? '#303030' : 'transparent' }}>
                <Text numberOfLines={1} style={{ color: '#e4e4e7', fontSize: 14 }}>{item.title}</Text>
              </Pressable>
            )} />
            <View style={{ borderTopWidth: 1, borderTopColor: '#343434', paddingTop: 13, gap: 12 }}>
              <Pressable onPress={() => { setShowSidebar(false); setShowPcPairing(true); setPcError(''); }}><Text style={{ color: '#d4d4d8' }}>{pcToken ? '🖥 Windows PC · Connected' : '🖥 Connect Windows PC'}</Text></Pressable>
              <Pressable onPress={() => { setShowSidebar(false); setShowVoiceLanguages(true); }}><Text style={{ color: '#d4d4d8' }}>Voice language · {voiceLanguage}</Text></Pressable>
              <Pressable onPress={() => void checkForUpdates(true)} disabled={updateCheckBusy}><Text style={{ color: '#d4d4d8' }}>{updateCheckBusy ? 'Checking for updates…' : '↻ Check for Updates'}</Text></Pressable>
              <Pressable onPress={() => { setShowSidebar(false); void signOut(); }}><Text style={{ color: '#fca5a5' }}>Sign out</Text></Pressable>
            </View>
          </View>
          <Pressable style={{ flex: 1 }} onPress={() => setShowSidebar(false)} accessibilityLabel="Close sidebar" />
        </View>
      </Modal>

      <Modal visible={showPcPairing} transparent animationType="fade" onRequestClose={() => setShowPcPairing(false)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.72)' }}>
          <View style={{ backgroundColor: '#202020', borderRadius: 18, padding: 20, borderWidth: 1, borderColor: '#454545' }}>
            <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800', marginBottom: 8 }}>Connect Windows PC</Text>
            <Text style={{ color: '#a1a1aa', fontSize: 13, lineHeight: 19, marginBottom: 14 }}>Run the NepGPT Windows Companion on your PC. Enter the local address and the one-time six-digit code shown in its PowerShell window. Both devices must use the same trusted private Wi-Fi network.</Text>
            <TextInput value={pcAddress} onChangeText={setPcAddress} autoCapitalize="none" autoCorrect={false} placeholder="192.168.1.20:8765" placeholderTextColor="#777" style={{ color: '#fff', backgroundColor: '#303030', borderRadius: 10, padding: 13, marginBottom: 9 }} />
            <TextInput value={pcPin} onChangeText={setPcPin} keyboardType="number-pad" maxLength={6} placeholder="6-digit pairing code" placeholderTextColor="#777" style={{ color: '#fff', backgroundColor: '#303030', borderRadius: 10, padding: 13, marginBottom: 9 }} />
            {!!pcError && <Text style={{ color: '#fca5a5', fontSize: 12, marginBottom: 10 }}>{pcError}</Text>}
            <Pressable onPress={() => void connectWindowsPc()} disabled={pcBusy} style={{ backgroundColor: '#52525b', padding: 13, borderRadius: 10, alignItems: 'center', marginBottom: 9 }}><Text style={{ color: '#fff', fontWeight: '700' }}>{pcBusy ? 'Connecting…' : 'Pair Windows PC'}</Text></Pressable>
            {pcToken ? <Pressable onPress={() => void disconnectWindowsPc()} style={{ padding: 10, alignItems: 'center' }}><Text style={{ color: '#fca5a5' }}>Disconnect this PC</Text></Pressable> : null}
            <Pressable onPress={() => setShowPcPairing(false)} style={{ padding: 10, alignItems: 'center' }}><Text style={{ color: '#d4d4d8' }}>Close</Text></Pressable>
            <Text style={{ color: '#777', fontSize: 11, lineHeight: 16, marginTop: 4 }}>Local-network HTTP pairing is for a trusted home network only. Never use public Wi-Fi or expose the companion port to the internet.</Text>
          </View>
        </View>
      </Modal>

      <Modal visible={showCreateMenu} transparent animationType="fade" onRequestClose={() => setShowCreateMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setShowCreateMenu(false)} accessibilityLabel="Close creation tools" />
          <View style={{ backgroundColor: '#202020', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, borderWidth: 1, borderColor: '#454545' }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Create with NepGPT</Text>
            <Text style={{ color: '#a1a1aa', fontSize: 13, marginBottom: 16 }}>Generate content in chat, then export it as a file.</Text>
            <Pressable onPress={() => { setShowCreateMenu(false); setShowImageGenerator(true); }} style={{ padding: 15, borderRadius: 13, backgroundColor: '#343434', marginBottom: 8 }}><Text style={{ color: '#fff', fontWeight: '700' }}>🎨 Create an image</Text></Pressable>
            {([
              ['document', '📄 Write a document'],
              ['code', '💻 Generate code'],
              ['presentation', '📊 Create a presentation'],
              ['spreadsheet', '▦ Create a spreadsheet (CSV)'],
              ['diagram', '◇ Create a diagram (Mermaid)'],
            ] as const).map(([kind, label]) => (
              <Pressable key={kind} onPress={() => startCreateAction(kind)} style={{ padding: 14, borderRadius: 12, backgroundColor: '#2b2b2b', marginBottom: 7 }}><Text style={{ color: '#e4e4e7', fontWeight: '600' }}>{label}</Text></Pressable>
            ))}
            <Pressable onPress={() => setShowCreateMenu(false)} style={{ padding: 12, alignItems: 'center' }}><Text style={{ color: '#d4d4d8', fontWeight: '700' }}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={showImageGenerator} transparent animationType="slide" onRequestClose={() => setShowImageGenerator(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.68)' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setShowImageGenerator(false)} accessibilityLabel="Close image generator" />
          <View style={{ backgroundColor: '#202020', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, borderWidth: 1, borderColor: '#454545' }}>
            <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800', marginBottom: 8 }}>Create an image</Text>
            <Text style={{ color: '#d4d4d8', fontSize: 12, lineHeight: 18, marginBottom: 12 }}>Free community-powered generation. Anonymous prompts and image metadata are shared with the service's research partner, LAION. Do not include private or identifying information. Queue times and availability vary.</Text>
            <TextInput value={imagePrompt} onChangeText={setImagePrompt} multiline placeholder="Describe the image you want…" placeholderTextColor="#888" textAlignVertical="top" style={{ minHeight: 110, maxHeight: 170, color: '#fff', backgroundColor: '#303030', borderRadius: 13, padding: 14, marginBottom: 12 }} />
            <Pressable onPress={() => void createImage()} disabled={!imagePrompt.trim() || busy} style={{ padding: 15, borderRadius: 14, backgroundColor: '#f4f4f5', alignItems: 'center', opacity: !imagePrompt.trim() || busy ? 0.5 : 1 }}><Text style={{ color: '#171717', fontWeight: '800' }}>Generate image</Text></Pressable>
            <Pressable onPress={() => setShowImageGenerator(false)} style={{ padding: 12, alignItems: 'center' }}><Text style={{ color: '#d4d4d8', fontWeight: '700' }}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={showAttachmentMenu} transparent animationType="fade" onRequestClose={() => setShowAttachmentMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setShowAttachmentMenu(false)} accessibilityLabel="Close photo options" />
          <View style={{ backgroundColor: '#202020', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, borderWidth: 1, borderColor: '#454545' }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Add a photo</Text>
            <Text style={{ color: '#a1a1aa', fontSize: 13, marginBottom: 16 }}>Choose how to add your question or task.</Text>
            <Pressable onPress={() => void pickPhoto('camera')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: '#343434', marginBottom: 9 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Take a photo</Text></Pressable>
            <Pressable onPress={() => void pickPhoto('library')} accessibilityRole="button" style={{ padding: 16, borderRadius: 13, backgroundColor: '#343434', marginBottom: 9 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Choose from gallery</Text></Pressable>
            <Pressable onPress={() => setShowAttachmentMenu(false)} accessibilityRole="button" style={{ padding: 13, alignItems: 'center' }}><Text style={{ color: '#d4d4d8', fontWeight: '700' }}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
