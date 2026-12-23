'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authClient } from '../../../lib/auth/client';

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });
      setMessage('Account created. Check your email for a verification code, then sign in.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create account.');
    } finally { setBusy(false); }
  }

  return <main className="auth-shell"><form className="auth-card" onSubmit={submit}>
    <h1>Create your account</h1><p>Keep your chats saved across sessions.</p>
    <label>Name<input autoComplete="name" required value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {error && <p className="auth-error">{error}</p>}
    {message && <p className="auth-success">{message}</p>}
    <button disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
    <small>Already registered? <Link href="/auth/sign-in">Sign in</Link></small>
  </form></main>;
}
