"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Doc = { id: string; title: string; category: string; language: string; content: string; source_url: string | null; review_status: 'pending' | 'approved' | 'rejected' };

const categories = ['General knowledge','Nepal history and culture','Education and science','Technology and programming','Business and finance','Mathematics','News and current affairs'];
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: 12, border: '1px solid #cbd5e1', borderRadius: 9, font: 'inherit', background: 'white', color: '#172033' };
const panel: React.CSSProperties = { background: 'white', border: '1px solid #e2e8f0', borderRadius: 16, padding: 22, marginTop: 18 };
const primary: React.CSSProperties = { background: '#172033', color: 'white', border: 0, borderRadius: 9, padding: '11px 16px', fontWeight: 650, cursor: 'pointer' };

export default function TrainingPage() {
  const [token, setToken] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(categories[0]);
  const [language, setLanguage] = useState('English');
  const [content, setContent] = useState('');
  const [source, setSource] = useState('');
  const [license, setLicense] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(key: string) {
    if (!key) return;
    setBusy(true);
    try {
      const r = await fetch('/api/training', { headers: { Authorization: 'Bearer ' + key }, cache: 'no-store' });
      const data = await r.json();
      if (r.status === 401) {
        sessionStorage.removeItem('nepgpt-training-token');
        setToken(''); setDocs([]); setIsConnected(false);
        setNotice('Your saved admin token is no longer valid. Enter the current token to reconnect.');
        return;
      }
      if (!r.ok) throw new Error(data.error || 'Could not connect.');
      setDocs(data.documents || []); setIsConnected(true);
      sessionStorage.setItem('nepgpt-training-token', key);
      setNotice('Connected. Only approved documents are used in NepGPT answers.');
    } catch (e) { setIsConnected(false); setNotice(e instanceof Error ? e.message : 'Connection failed.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem('nepgpt-training-token');
    if (saved) { setToken(saved); void load(saved); }
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setNotice('');
    try {
      const r = await fetch('/api/training', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ title, category, language, content, source_url: source, license }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Could not save.');
      setTitle(''); setContent(''); setSource(''); setLicense('');
      setNotice('Saved as pending review. Approve it before it can be used.');
      await load(token);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not save document.'); }
    finally { setBusy(false); }
  }

  async function installTrainingPack(action: string, language: string) {
    if (busy) return;
    setBusy(true); setNotice('');
    try {
      const r = await fetch('/api/training', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Could not install the training pack.');
      setNotice(data.already_installed ? `${language} training pack is already in your library.` : `${language} training pack installed and approved.`);
      await load(token);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not install training pack.'); }
    finally { setBusy(false); }
  }

  async function review(id: string, review_status: 'approved' | 'rejected') {
    setBusy(true);
    try {
      const r = await fetch('/api/training', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ id, review_status }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Review failed.');
      await load(token);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Review failed.'); }
    finally { setBusy(false); }
  }

  function disconnect() { sessionStorage.removeItem('nepgpt-training-token'); setToken(''); setDocs([]); setIsConnected(false); setNotice('Disconnected.'); }

  async function connect() {
    const key = token.trim();
    if (!key || busy) return;
    await load(key);
  }

  return <main style={{ minHeight: '100vh', background: '#f5f7fb', color: '#172033', padding: '28px 18px' }}>
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <Link href="/" style={{ color: '#52617a', textDecoration: 'none' }}>← Back to NepGPT</Link>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', margin: '22px 0' }}>
        <div><small style={{ letterSpacing: 2, color: '#64748b', fontWeight: 700 }}>NEPGPT ADMIN</small><h1 style={{ fontSize: 32, margin: '5px 0' }}>Training Studio</h1><p style={{ color: '#64748b', margin: 0 }}>Build a reviewed knowledge library for better answers.</p></div>
        {isConnected && <button style={primary} onClick={disconnect}>Disconnect</button>}
      </header>

      {!isConnected ? <section style={panel}>
        <h2>Admin access</h2><p style={{ color: '#64748b' }}>Enter the training token you will add to Render. It stays in this browser session only.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input type="password" value={token} onChange={e => setToken(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void connect(); } }} placeholder="Training admin token" autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ ...field, flex: '1 1 250px' }} />
          <button type="button" disabled={busy || !token.trim()} onClick={() => void connect()} style={primary}>{busy ? 'Connecting…' : 'Connect'}</button>
        </div>
      </section> : <>
        <section style={panel}>
          <h2 style={{ marginTop: 0 }}>One-click training packs</h2>
          <p style={{ color: '#64748b' }}>Install fixed, reviewed language packs for stronger Nepali, Japanese, and English answers. They are checked for duplicates and approved automatically; user-submitted documents still require review.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => void installTrainingPack('install_nepali_accuracy_pack', 'Nepali')} style={primary}>Install Nepali pack</button>
            <button type="button" disabled={busy} onClick={() => void installTrainingPack('install_japanese_accuracy_pack', 'Japanese')} style={primary}>Install Japanese pack</button>
            <button type="button" disabled={busy} onClick={() => void installTrainingPack('install_english_quality_pack', 'English')} style={primary}>Install English pack</button>
          </div>
        </section>
        <section style={panel}>
          <h2 style={{ marginTop: 0 }}>Add knowledge document</h2>
          <p style={{ color: '#64748b' }}>New documents are pending until you review and approve them.</p>
          <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
            <input required maxLength={180} value={title} onChange={e => setTitle(e.target.value)} placeholder="Document title" style={field} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
              <select value={category} onChange={e => setCategory(e.target.value)} style={field}>{categories.map(x => <option key={x}>{x}</option>)}</select>
              <select value={language} onChange={e => setLanguage(e.target.value)} style={field}>{['English','Nepali','Hindi','Bengali','Chinese','Japanese'].map(x => <option key={x}>{x}</option>)}</select>
            </div>
            <textarea required maxLength={30000} rows={8} value={content} onChange={e => setContent(e.target.value)} placeholder="Paste knowledge text (maximum 30,000 characters)" style={{ ...field, resize: 'vertical' }} />
            <input value={source} onChange={e => setSource(e.target.value)} placeholder="Source URL (recommended)" style={field} />
            <input value={license} onChange={e => setLicense(e.target.value)} placeholder="License or permission (recommended)" style={field} />
            <button disabled={busy} style={primary}>{busy ? 'Saving…' : 'Save for review'}</button>
          </form>
        </section>
        <section style={panel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><div><h2 style={{ margin: 0 }}>Knowledge library</h2><p style={{ color: '#64748b', margin: '5px 0 0' }}>{docs.length} recent documents</p></div><button style={primary} disabled={busy} onClick={() => void load(token)}>Refresh</button></div>
          <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
            {docs.map(d => <article key={d.id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 15 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><div><b>{d.title}</b><p style={{ color: '#64748b', fontSize: 13, margin: '5px 0' }}>{d.category} · {d.language}</p></div><b style={{ fontSize: 12, color: d.review_status === 'approved' ? '#15803d' : d.review_status === 'rejected' ? '#b91c1c' : '#a16207' }}>{d.review_status.toUpperCase()}</b></div>
              <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5, color: '#475569' }}>{d.content.slice(0, 400)}{d.content.length > 400 ? '…' : ''}</p>
              {d.source_url && <a href={d.source_url} target="_blank" rel="noreferrer">Open source ↗</a>}
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button disabled={busy || d.review_status === 'approved'} style={primary} onClick={() => void review(d.id, 'approved')}>Approve</button><button disabled={busy || d.review_status === 'rejected'} style={{ ...primary, background: 'white', color: '#b91c1c', border: '1px solid #fecaca' }} onClick={() => void review(d.id, 'rejected')}>Reject</button></div>
            </article>)}
            {!docs.length && <p style={{ color: '#64748b' }}>No documents yet. Add your first reviewed source above.</p>}
          </div>
        </section>
      </>}
      {notice && <p role="status" style={{ marginTop: 16, color: '#475569' }}>{notice}</p>}
      <p style={{ color: '#94a3b8', fontSize: 12, marginTop: 24 }}>Use material you have permission to store. Verify facts and sources before approval.</p>
    </div>
  </main>;
}
