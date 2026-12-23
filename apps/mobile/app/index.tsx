import { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, Linking, ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';

type Message = { id: string; role: 'user' | 'assistant'; content: string };
type Conversation = { id: string; title: string };
const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://nepgpt.onrender.com').replace(/\/$/, '');
const TOKEN_KEY = 'nepgpt_session_token';
const COOKIE_KEY = 'nepgpt_session_cookie';
function createConversationId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export default function Home() {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState(createConversationId);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [token, setToken] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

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
    const response = await fetch(`${API_URL}/api/mobile/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionCookie: cookie }) });
    const data = await response.json();
    if (!response.ok || typeof data.token !== 'string') return '';
    await SecureStore.setItemAsync(TOKEN_KEY, data.token);
    setToken(data.token);
    return data.token as string;
  }

  async function signOut() {
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(COOKIE_KEY).catch(() => {});
    setToken(''); setMessages([]); setConversations([]); setPassword('');
  }

  async function openConversation(id: string) {
    if (!token) return;
    const response = await fetch(`${API_URL}/api/conversations/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) { setError('Could not load that conversation.'); return; }
    const data = await response.json();
    setConversationId(id);
    setMessages((data.messages || []).map((m: any) => ({ id: String(m.id), role: m.role, content: m.content })));
  }

  async function send() {
    const value = text.trim();
    if (!value || busy || !token) return;
    const nextMessages: Message[] = [...messages, { id: String(Date.now()), role: 'user', content: value }];
    setMessages(nextMessages); setText(''); setError(''); setBusy(true);
    try {
      const accessToken = await refreshAccessToken();
      if (!accessToken) { await signOut(); throw new Error('Your session expired. Please sign in again.'); }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 65_000);
      let response: Response;
      let data: any;
      try {
        response = await fetch(`${API_URL}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            Connection: 'close',
          },
          body: JSON.stringify({ messages: nextMessages.map(({ role, content }) => ({ role, content })), stream: false, conversationId }),
          signal: controller.signal,
        });
        data = await response.json().catch(() => ({}));
      } finally {
        clearTimeout(timeout);
      }
      if (response.status === 401) { await signOut(); throw new Error('Your session expired. Please sign in again.'); }
      if (!response.ok) throw new Error(data.error || 'NepGPT could not answer. Please try again.');
      if (data.conversationId) setConversationId(data.conversationId);
      setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: data.message }]);
      void loadConversations(token);
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'AbortError' || /aborted|timeout/i.test(err.message));
      setError(timedOut
        ? 'NepGPT took too long to respond. Please check your internet and try again.'
        : err instanceof Error ? err.message : 'Connection failed. Please try again.');
    } finally { setBusy(false); }
  }

  function newChat() {
    setConversationId(createConversationId());
    setMessages([]); setError('');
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
          </View>
        ) : (
          <FlatList style={{ flex: 1, marginTop: 12 }} data={messages} keyExtractor={message => message.id} renderItem={({ item }) => (
            <View style={{ padding: 14, marginBottom: 10, borderRadius: 12, backgroundColor: '#111a2b' }}>
              <Text style={{ color: '#a99aff', fontWeight: '700', marginBottom: 6 }}>{item.role === 'user' ? 'You' : 'NepGPT'}</Text>
              <Text style={{ color: '#f3f6ff', lineHeight: 22 }}>{item.content}</Text>
            </View>
          )} />
        )}
        {busy && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }}><ActivityIndicator color="#a99aff" /><Text style={{ color: '#9ba7bb' }}>NepGPT is thinking…</Text></View>}
        {!!error && <Text style={{ color: '#ff9b9b', marginVertical: 8 }}>{error}</Text>}
        <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center', padding: 10, borderRadius: 15, borderWidth: 1, borderColor: '#2b3850', backgroundColor: '#111a2a' }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message NepGPT..." placeholderTextColor="#77839a" multiline style={{ flex: 1, color: '#fff', padding: 8, maxHeight: 110 }} />
          <Pressable onPress={send} disabled={busy || !text.trim()} style={{ backgroundColor: busy ? '#514b78' : '#8a79ff', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{busy ? '...' : 'Send'}</Text>
          </Pressable>
        </View>
        <Text style={{ color: '#68758c', fontSize: 10, textAlign: 'center', marginTop: 10 }}>AI responses use the configured provider. Account limits are set by NepGPT admins.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
