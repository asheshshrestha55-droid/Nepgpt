"use client";
import { useChat } from 'ai/react';
import { useEffect, useState } from 'react';
import { ArrowUp, Bot, Plus, Sparkles, LogOut } from 'lucide-react';
import Link from 'next/link';
import { authClient } from '../lib/auth/client';

type Conversation = { id: string; title: string; updated_at: string };
export default function Home() {
  const [draft, setDraft] = useState('');
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [email, setEmail] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const { messages, append, isLoading, error, setMessages } = useChat({ api: '/api/chat', body: { conversationId } });

  async function loadConversations() {
    const response = await fetch('/api/conversations');
    if (!response.ok) return;
    const data = await response.json();
    setConversations(data.conversations || []);
  }
  useEffect(() => {
    authClient.getSession().then(({ data }) => {
      if (data?.user) { setSignedIn(true); setEmail(data.user.email); void loadConversations(); }
    }).catch(() => {}).finally(() => setAuthReady(true));
  }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || isLoading) return;
    setDraft('');
    await append({ role: 'user', content: text });
    void loadConversations();
  }
  async function openConversation(id: string) {
    const response = await fetch('/api/conversations/' + id);
    if (!response.ok) return;
    const data = await response.json();
    setConversationId(id);
    setMessages((data.messages || []).map((m: any) => ({ id: String(m.id), role: m.role, content: m.content })));
  }
  function newChat() { setConversationId(crypto.randomUUID()); setMessages([]); }
  async function signOut() { await authClient.signOut(); window.location.href = '/auth/sign-in'; }

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Sparkles size={19}/></span><span>NepGPT</span></div>
      <button className="new-chat" onClick={newChat}><Plus size={17}/> New chat</button>
      <div className="side-note">YOUR CONVERSATIONS</div>
      <div className="conversation-list">{conversations.map(c=><button key={c.id} onClick={()=>void openConversation(c.id)}>{c.title}</button>)}</div>
      <div className="side-bottom"><span className="avatar">N</span><div className="account-summary"><b>{email || 'NepGPT account'}</b><small>{signedIn ? 'Signed in' : 'Sign in required'}</small></div>{signedIn&&<button className="signout" onClick={()=>void signOut()} aria-label="Sign out"><LogOut size={15}/></button>}</div>
    </aside>
    <section className="chat-area">
      <header className="topbar"><div className="mobile-brand"><Sparkles size={18}/> NepGPT</div><span className="model-pill"><span/> NepGPT · AI assistant</span><div style={{display:"flex",gap:12,alignItems:"center"}}>{signedIn ? <><Link href="/admin" className="top-action" style={{textDecoration:"none"}}>Account access</Link><button className="top-action" onClick={()=>void signOut()}>Sign out</button></> : <><Link href="/auth/sign-in" className="top-action">Sign in</Link><Link href="/auth/sign-up" className="top-action">Create account</Link></>}<Link href="/training" className="top-action" style={{textDecoration:"none"}}>Training Studio</Link><button className="top-action" onClick={newChat}>New chat</button></div></header>
      <div className="conversation">
        {messages.length === 0 ? <div className="welcome"><div className="welcome-icon"><Bot size={30}/></div><p className="eyebrow">YOUR EVERYDAY AI</p><h1>What can I help<br/>you with today?</h1><p className="subhead">{signedIn ? 'Your conversations are saved to your account.' : 'Sign in or create an account to start chatting and save your history.'}</p><div className="suggestions">{['Explain a difficult topic simply','Help me write something','Give me ideas for a project','Write or debug some code'].map(x=><button key={x} onClick={()=>setDraft(x)}>{x}<span>↗</span></button>)}</div></div> : <div className="messages">{messages.map(m=><div className={'message '+m.role} key={m.id}><div className="message-avatar">{m.role==='user'?'Y':<Sparkles size={16}/>}</div><div className="message-content"><b>{m.role==='user'?'You':'NepGPT'}</b><p>{m.content}</p></div></div>)}{isLoading&&<div className="typing"><span/><span/><span/> NepGPT is thinking</div>}{error&&<p className="error">{error.message || 'Something went wrong. Please try again.'}</p>}</div>}
      </div>
      <div className="composer-wrap"><form className="composer" onSubmit={send}><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send(e);}}} placeholder={signedIn ? 'Message NepGPT...' : 'Sign in to start chatting'} rows={1}/><button aria-label="Send message" disabled={!draft.trim()||isLoading||!signedIn}><ArrowUp size={19}/></button></form><p className="disclaimer">{!authReady ? 'Checking account…' : signedIn ? 'NepGPT can make mistakes. Check important information.' : 'Create a free account to use NepGPT.'}</p></div>
    </section>
  </main>;
}