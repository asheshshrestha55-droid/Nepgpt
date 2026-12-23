import { useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';

type Message = { id: string; role: 'user' | 'assistant'; content: string };

const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');

export default function Home() {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    const value = text.trim();
    if (!value || busy) return;
    if (!API_URL) {
      setError('Set EXPO_PUBLIC_API_URL to your deployed NepGPT website URL.');
      return;
    }

    const nextMessages: Message[] = [...messages, { id: String(Date.now()), role: 'user', content: value }];
    setMessages(nextMessages);
    setText('');
    setError('');
    setBusy(true);

    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages.map(({ role, content }) => ({ role, content })), stream: false }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'NepGPT could not answer. Please try again.');
      setMessages([...nextMessages, { id: String(Date.now() + 1), role: 'assistant', content: data.message }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex:  1, backgroundColor: '#090d18' }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1, padding: 20 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: '#202a3d' }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>✦ NepGPT</Text>
          <Text style={{ color: '#8d9ab1', marginTop: 5 }}>Your everyday AI assistant</Text>
        </View>
        {messages.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ fontSize: 32, color: '#f3f6ff', fontWeight: '800', textAlign: 'center' }}>What can I help you with?</Text>
            <Text style={{ color: '#9ba7bb', marginTop: 12 }}>Your ideas start here.</Text>
          </View>
        ) : (
          <FlatList
            style={{ flex: 1, marginTop: 18 }}
            data={messages}
            keyExtractor={(message) => message.id}
            renderItem={({ item }) => (
              <View style={{ padding: 14, marginBottom: 10, borderRadius: 12, backgroundColor: '#111a2b' }}>
                <Text style={{ color: '#a99aff', fontWeight: '700', marginBottom: 6 }}>{item.role === 'user' ? 'You' : 'NepGPT'}</Text>
                <Text style={{ color: '#f3f6ff', lineHeight: 22 }}>{item.content}</Text>
              </View>
            )}
          />
        )}
        {busy && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 }}><ActivityIndicator color="#a99aff" /><Text style={{ color: '#9ba7bb' }}>NepGPT is thinking…</Text></View>}
        {!!error && <Text style={{ color: '#ff9b9b', marginVertical: 8 }}>{error}</Text>}
        <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center', padding: 10, borderRadius: 15, borderWidth: 1, borderColor: '#2b3850', backgroundColor: '#111a2a' }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message NepGPT..." placeholderTextColor="#77839a" multiline style={{ flex: 1, color: '#fff', padding: 8, maxHeight: 110 }} />
          <Pressable onPress={send} disabled={busy || !text.trim()} style={{ backgroundColor: busy ? '#514b78' : '#8a79ff', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{busy ? '...' : 'Send'}</Text>
          </Pressable>
        </View>
        <Text style={{ color: '#68758c', fontSize: 10, textAlign: 'center', marginTop: 10 }}>AI replies use Groq. Free usage limits apply.</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
