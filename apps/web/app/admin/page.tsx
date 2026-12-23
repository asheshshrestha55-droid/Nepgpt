'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type Account = { id: string; name: string; email: string; is_unlimited: boolean; is_admin: boolean; daily_message_limit: number };
export default function AdminPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [email, setEmail] = useState('');
  const [unlimited, setUnlimited] = useState(true);
  const [limit, setLimit] = useState('25');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch('/api/admin/accounts');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load accounts.');
    setAccounts(data.accounts);
  }
  useEffect(() => { void load().catch(e=>setError(e.message)); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setStatus('');
    try {
      const response = await fetch('/api/admin/accounts', { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({email, isUnlimited: unlimited, dailyMessageLimit: Number(limit)}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to update account.');
      setStatus(unlimited ? 'Unlimited account access enabled.' : 'Account limit updated.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Update failed.'); }
    finally { setBusy(false); }
  }

  return <main className="admin-shell">
    <header><Link href="/">← Back to NepGPT</Link><h1>Account access</h1><p>Manage who can bypass NepGPT’s daily message limit.</p></header>
    <form className="admin-form" onSubmit={save}>
      <label>Account email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="person@example.com"/></label>
      <label className="admin-toggle"><input type="checkbox" checked={unlimited} onChange={e=>setUnlimited(e.target.checked)}/> Unlimited NepGPT message allowance</label>
      <label>Daily limit for standard access<input type="number" min="0" max="10000" value={limit} onChange={e=>setLimit(e.target.value)}/></label>
      <button disabled={busy}>{busy ? 'Saving…' : 'Save account access'}</button>
      {error && <p className="auth-error">{error}</p>}{status && <p className="auth-success">{status}</p>}
    </form>
    <section className="admin-list"><h2>Registered accounts</h2>{accounts.map(a=><article key={a.id}><div><b>{a.name}</b><small>{a.email}</small></div><span>{a.is_admin ? 'Admin' : a.is_unlimited ? 'Unlimited' : `${a.daily_message_limit}/day`}</span></article>)}</section>
  </main>;
}
