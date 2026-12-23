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
  const [otp, setOtp] = useState('');
  const [verificationPending, setVerificationPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });
      if (result.error) throw new Error(result.error.message || 'Unable to create account.');
      setVerificationPending(true);
      setMessage('We sent a 6-digit verification code to your email address.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create account.');
    } finally { setBusy(false); }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await authClient.emailOtp.verifyEmail({ email: email.trim(), otp: otp.trim() });
      if (result.error) throw new Error(result.error.message || 'Verification failed.');
      router.replace('/auth/sign-in');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That verification code could not be accepted.');
    } finally { setBusy(false); }
  }

  return <main className="auth-shell"><form className="auth-card" onSubmit={verificationPending ? verify : submit}>
    <h1>{verificationPending ? 'Verify your email' : 'Create your account'}</h1>
    <p>{verificationPending ? 'Enter the 6-digit code we emailed you.' : 'Keep your chats saved across sessions.'}</p>
    {!verificationPending ? <>
      <label>Name<input autoComplete="name" required value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
    </> : <>
      <label>Email<input type="email" value={email} readOnly/></label>
      <label>6-digit verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}/></label>
    </>}
    {error && <p className="auth-error">{error}</p>}
    {message && <p className="auth-success">{message}</p>}
    <button disabled={busy}>{busy ? 'Please wait…' : verificationPending ? 'Verify email' : 'Create account'}</button>
    <small>{verificationPending ? 'Already verified? ' : 'Already registered? '}<Link href="/auth/sign-in">Sign in</Link></small>
  </form></main>;
}
