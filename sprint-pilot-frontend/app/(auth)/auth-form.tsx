"use client";

import { backendFetch, establishSession } from '@/lib/api/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { startGoogle } from '@/lib/api/start-google';

export function AuthForm({ mode, registered = false, google }: { mode: 'login' | 'register'; registered?: boolean; google?: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';
  const googleError = google === 'link-required'
    ? 'An account already uses this email. Sign in with your password and connect Google from Connected apps.'
    : google === 'cancelled' ? 'Google sign-in was cancelled.'
      : google ? 'Google sign-in could not be completed. Try again.' : '';

  async function signInWithGoogle() {
    setBusy(true);
    setError('');
    try {
      await startGoogle('login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to start Google sign-in.');
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());
    try {
      const response = await backendFetch(`/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { message?: string | string[]; accessToken?: unknown };
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(', ') : result.message ?? 'Unable to sign in.');
      if (!registering) {
        if (typeof result.accessToken !== 'string' || !result.accessToken) {
          throw new Error('The server did not return an access token. Please try again.');
        }
        await establishSession(result.accessToken);
      }
      const next = new URLSearchParams(window.location.search).get('next');
      const dashboard = next?.startsWith('/dashboard?') ? next : '/dashboard';
      router.replace(registering ? '/login?registered=1' : dashboard);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-brand">
        <Link href="/login" className="brand-mark"><span className="brand-icon">S</span> SprintPilot <span className="brand-ai">AI</span></Link>
        <div className="auth-pitch">
          <div className="eyebrow"><span className="live-dot" /> BUILT FOR TEAMS THAT SHIP</div>
          <h1>Turn ambitious<br />plans into <em>shipped</em><br />software.</h1>
          <p>One clear view of your projects, sprints, and the work that moves them forward.</p>
          <div className="pitch-stats"><div><strong>Plan</strong><span>with confidence</span></div><div><strong>Build</strong><span>with focus</span></div><div><strong>Ship</strong><span>with clarity</span></div></div>
        </div>
        <span className="brand-foot">YOUR TEAM&apos;S NEXT CHAPTER STARTS HERE</span>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <span className="auth-kicker">{registering ? 'GET STARTED' : 'WELCOME BACK'}</span>
          <h2>{registering ? 'Create your account' : 'Sign in to SprintPilot'}</h2>
          <p className="auth-subtitle">{registering ? 'Set up your workspace and start making progress.' : 'Your team’s next milestone is waiting.'}</p>
          {!registering && registered && <p className="success-message" role="status">Account created. Sign in to open your dashboard.</p>}
          <form onSubmit={submit} className="auth-form">
            {registering && <label>Your name<input name="name" autoComplete="name" placeholder="Alex Morgan" required maxLength={100} /></label>}
            <label>Work email<input name="email" type="email" autoComplete="email" placeholder="you@company.com" required /></label>
            <label>Password<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} placeholder={registering ? 'At least 12 characters' : 'Enter your password'} required minLength={registering ? 12 : 1} maxLength={128} /></label>
            {(error || googleError) && <p className="form-error" role="alert">{error || googleError}</p>}
            <button className="button-primary auth-submit" disabled={busy}>{busy ? 'One moment…' : registering ? 'Create account' : 'Sign in'} <span aria-hidden="true">↗</span></button>
          </form>
          <button type="button" className="button-secondary auth-submit" disabled={busy} onClick={() => void signInWithGoogle()}>Continue with Google</button>
          <p className="auth-switch">{registering ? 'Already have an account?' : 'New to SprintPilot?'} <Link href={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link></p>
          <p className="auth-terms">By continuing, you agree to build great things together.</p>
        </div>
      </section>
    </main>
  );
}
