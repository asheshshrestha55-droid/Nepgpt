import { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Linking, ScrollView, Image, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import * as Speech from 'expo-speech';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { recognizePhotoOffline, solveOfflinePhotoQuestion } from '../src/offlinePhoto';
import { answerPhotoWithOfflineVision, answerTextWithOfflineVision, downloadOfflineVisionModel, getOfflineVisionModelStatus, OFFLINE_VISION_MODEL_SIZE_LABEL } from '../src/offlineVision';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { withDeadline } from '../src/requestDeadline';

type Message = { id: string; role: 'user' | 'assistant'; content: string; imageUri?: string };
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
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [chatMode, setChatMode] = useState<'online' | 'offline'>('online');
  const [showVoiceLanguages, setShowVoiceLanguages] = useState(false);
  const [offlineVisionReady, setOfflineVisionReady] = useState(false);
  const [offlineVisionDownloading, setOfflineVisionDownloading] = useState(false);
  const [offlineVisionProgress, setOfflineVisionProgress] = useState(0);

  useSpeechRecognitionEvent('start', () => { setIsListening(true); setVoiceError(''); });
  useSpeechRecognitionEvent('end', () => setIsListening(false));
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (transcript) setText(transcript);
  });
  useSpeechRecognitionEvent('error', (event) => {
    setIsListening(false);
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
    void Speech.getAvailableVoicesAsync().then((voices) => {
      if (!active) return;
      const codes = Array.from(new Set(voices.map((voice) => voice.language).filter(Boolean)));
      const extras = codes
        .filter((code) => !REQUIRED_VOICE_LANGUAGES.some((required) => code.toLowerCase().startsWith(required.code.slice(0, 2).toLowerCase())))
        .map((code) => ({ code, label: code }));
      setVoiceLanguages([...REQUIRED_VOICE_LANGUAGES, ...extras]);
    }).catch(() => {});
    return () => { active = false; void Speech.stop(); };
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
    const timeout = setTimeout(() => controller.abort(), 20_000);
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
    setError('');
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
    }
  }

  function addPhoto() {
    Alert.alert('Add a photo', 'Take a new photo or choose one from your gallery.', [
      { text: 'Take photo', onPress: () => { void pickPhoto('camera'); } },
      { text: 'Choose from gallery', onPress: () => { void pickPhoto('library'); } },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function startListening() {
    if (isListening) return;
    setVoiceError('');
    setError('');
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setVoiceError('Speech recognition is not available. Enable Google Speech Services or another speech service on this phone.');
        return;
      }
      void Speech.stop().catch(() => {});
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setVoiceError('Microphone permission is required. Allow it in your phone settings to use voice input.');
        return;
      }
      ExpoSpeechRecognitionModule.start({
        lang: voiceLanguage,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        addsPunctuation: true,
      });
    } catch {
      setIsListening(false);
      setVoiceError('Could not access the microphone. Please check app permissions and try again.');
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
      if (chatMode === 'online') {
        // Render's free service may sleep while idle. Wake it with a lightweight
        // health request before starting the AI request's shorter timeout.
        const healthController = new AbortController();
        const healthTimeout = setTimeout(() => healthController.abort(), 90_000);
        try {
          const healthResponse = await withDeadline(
            fetch(`${API_URL}/api/health`, {
              method: 'GET',
              headers: { 'Cache-Control': 'no-cache' },
              signal: healthController.signal,
            }),
            95_000,
            'NepGPT server took too long to wake up. Please tap Send again in a minute.',
          );
          if (!healthResponse.ok) {
            throw new Error(`NepGPT server is temporarily unavailable (HTTP ${healthResponse.status}). Please try again shortly.`);
          }
        } catch (healthError) {
          if (healthError instanceof Error && healthError.name === 'AbortError') {
            throw new Error('NepGPT server took too long to wake up. Please tap Send again in a minute.');
          }
          if (healthError instanceof TypeError) {
            throw new Error('Could not connect to NepGPT server. Check your internet connection and try again.');
          }
          throw healthError;
        } finally {
          clearTimeout(healthTimeout);
        }
        setBusyLabel('NepGPT is thinking…');
  
      }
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
        if (!offlineVisionReady) throw new Error(`Download the offline model (${OFFLINE_VISION_MODEL_SIZE_LABEL}) first. Select Online to use cloud AI now.`);
        const offlineReply = await answerTextWithOfflineVision(value);
        setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: offlineReply }]);
        speakReply(offlineReply);
        return;
      }
      const accessToken = await withDeadline(refreshAccessToken(), 25_000, 'Signing in took too long. Please check your connection and try again.');
      if (!accessToken) { await signOut(); throw new Error('Your session expired. Please sign in again.'); }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 65_000);
      let response: Response;
      let data: any;
      try {
        await withDeadline((async () => {
          response = await fetch(`${API_URL}/api/chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
              Connection: 'close',
            },
            body: JSON.stringify({ messages: nextMessages.map((message, index) => ({ role: message.role, content: message.content, ...(index === nextMessages.length - 1 && attachment ? { imageData: attachment.dataUrl } : {}) })), stream: false, conversationId }),
            signal: controller.signal,
          });
          data = await response.json().catch(() => ({}));
        })(), 68_000, 'NepGPT did not return a reply in time. Please try again.');
      } finally {
        clearTimeout(timeout);
      }
      if (response.status === 401) { await signOut(); throw new Error('Your session expired. Please sign in again.'); }
      if (!response.ok) throw new Error(data.error || 'NepGPT could not answer. Please try again.');
      if (data.conversationId) setConversationId(data.conversationId);
      setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: data.message }]);
      speakReply(data.message);
      void loadConversations(accessToken);
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'AbortError' || /aborted|timeout/i.test(err.message));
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
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 9, borderRadius: 18, borderWidth: 1, borderColor: '#35415a', backgroundColor: '#111a2a' }}>
          <Pressable onPress={addPhoto} accessibilityRole="button" accessibilityLabel="Add photo" hitSlop={10} style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#282348' }}>
            <Text style={{ color: '#d8d0ff', fontSize: 25, lineHeight: 29 }}>＋</Text>
          </Pressable>
          <TextInput value={text} onChangeText={setText} placeholder="Message NepGPT..." placeholderTextColor="#77839a" multiline style={{ flex: 1, color: '#fff', paddingHorizontal: 5, paddingVertical: 8, maxHeight: 110, minHeight: 42 }} />
          <Pressable onPress={isListening ? () => ExpoSpeechRecognitionModule.stop() : startListening} accessibilityRole="button" accessibilityLabel={isListening ? 'Stop voice input' : 'Start voice input'} accessibilityState={{ selected: isListening }} hitSlop={10} style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isListening ? '#633044' : '#282348', borderWidth: 1, borderColor: isListening ? '#ff9bb0' : '#51448e' }}>
            <Text style={{ color: isListening ? '#ffb4c4' : '#d8d0ff', fontSize: 19 }}>🎙</Text>
          </Pressable>
          <Pressable onPress={send} disabled={busy || (!text.trim() && !attachment)} accessibilityRole="button" accessibilityLabel="Send message" hitSlop={6} style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: busy || (!text.trim() && !attachment) ? '#514b78' : '#8a79ff' }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{busy ? '…' : '↑'}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 18, paddingTop: 7 }}>
          <Pressable onPress={() => setShowVoiceLanguages(!showVoiceLanguages)} accessibilityRole="button" accessibilityLabel="Choose voice language" hitSlop={8}><Text style={{ color: '#b9adff', fontSize: 13 }}>文A · {voiceLanguage}</Text></Pressable>
          <Pressable onPress={() => { setVoiceRepliesEnabled(!voiceRepliesEnabled); if (voiceRepliesEnabled) void Speech.stop(); }} accessibilityRole="button" accessibilityLabel="Toggle spoken replies" hitSlop={8}><Text style={{ color: '#b9adff', fontSize: 17 }}>{voiceRepliesEnabled ? '🔊' : '🔇'}</Text></Pressable>
        </View>
        {showVoiceLanguages && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 7 }}>
          {voiceLanguages.map(language => (
            <Pressable key={language.code} onPress={() => { setVoiceLanguage(language.code); setVoiceError(''); setShowVoiceLanguages(false); void Speech.stop(); }} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, marginRight: 6, backgroundColor: voiceLanguage === language.code ? '#51448e' : '#111a2b' }}>
              <Text style={{ color: '#fff', fontSize: 11 }}>{language.label}</Text>
            </Pressable>
          ))}
        </ScrollView>}
        <Text style={{ color: '#68758c', fontSize: 9, textAlign: 'center', marginTop: 5 }}>{chatMode === 'online' ? 'Online uses internet and your AI usage allowance.' : 'Offline stays on your phone; advanced answers need the one-time model download.'}</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
