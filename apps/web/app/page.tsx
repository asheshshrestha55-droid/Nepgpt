"use client";
import { useChat } from 'ai/react';
import { useState } from 'react';
import { ArrowUp, Bot, Plus, Sparkles } from 'lucide-react';

export default function Home() {
  const [draft, setDraft] = useState('');
  const { messages, append, isLoading, error, setMessages } = useChat({ api: '/api/chat' });
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || isLoading) return;
    setDraft('');
    await append({ role: 'user', content: text });
  }
  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Sparkles size={19}/></span><span>NepGPT</span></div>
      <button className="new-chat" onClick={() => setMessages([])}><Plus size={17}/> New chat</button>
      <div className="side-note">YOUR AI SPACE</div>
      <div className="side-empty">Your conversations will appear here.</div>
      <div className="side-bottom"><span className="avatar">N</span><div><b>NepGPT</b><small>AI assistant</small></div></div>
    </aside>
    <section className="chat-area">
      <header className="topbar"><div className="mobile-brand"><Sparkles size={18}/> NepGPT</div><span className="model-pill"><span/> NepGPT · AI assistant</span><div style={{display:"flex",gap:12,alignItems:"center"}}><a href="/training" className="top-action" style={{textDecoration:"none"}}>Training Studio</a><button className="top-action" onClick={() => setMessages([])}>New chat</button></div></header>
      <div className="conversation">
        {messages.length === 0 ? <div className="welcome"><div className="welcome-icon"><Bot size={30}/></div><p className="eyebrow">YOUR EVERYDAY AI</p><h1>What can I help<br/>you with today?</h1><p className="subhead">Ask a question, explore an idea, or get something done.</p><div className="suggestions">{['Explain a difficult topic simply','Help me write something','Give me ideas for a project','Write or debug some code'].map(x=><button key={x} onClick={()=>setDraft(x)}>{x}<span>↗</span></button>)}</div></div> : <div className="messages">{messages.map(m=><div className={'message '+m.role} key={m.id}><div className="message-avatar">{m.role==='user'?'Y':<Sparkles size={16}/>}</div><div className="message-content"><b>{m.role==='user'?'You':'NepGPT'}</b><p>{m.content}</p></div></div>)}{isLoading&&<div className="typing"><span/><span/><span/> NepGPT is thinking</div>}{error&&<p className="error">Something went wrong. Please try again.</p>}</div>}
      </div>
      <div className="composer-wrap"><form className="composer" onSubmit={send}><textarea value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send(e);}}} placeholder="Message NepGPT..." rows={1}/><button aria-label="Send message" disabled={!draft.trim()||isLoading}><ArrowUp size={19}/></button></form><p className="disclaimer">NepGPT can make mistakes. Check important information.</p></div>
    </section>
  </main>;
}