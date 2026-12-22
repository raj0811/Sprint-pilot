'use client';

import { backendFetch } from '@/lib/api/client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startGoogle } from '@/lib/api/start-google';

type Status = { enabled: boolean; email: string; drive: boolean; calendar: boolean };
type DriveFile = { id: string; name: string; url: string };
type BusyPeriod = { start: string; end: string };
type State = { status: Status; files: DriveFile[]; busy: BusyPeriod[]; warnings: string[] };

const feedbackText: Record<string, string> = {
  connected: 'Google authorization saved.',
  cancelled: 'Google authorization was cancelled.',
  expired: 'The authorization request expired. Start again from this page.',
  denied: 'Connect using the Google account that matches your SprintPilot email and approve access.',
  error: 'Google authorization could not be saved. Try connecting again.',
};

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await backendFetch('/google/apps' + path, options);
  const data = await response.json() as { message?: string };
  if (response.status === 401) throw new Error('session-expired');
  if (!response.ok) throw new Error(data.message ?? 'Google apps are unavailable.');
  return data as T;
}

export function GoogleConnections({ feedback }: { feedback?: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(feedback && Object.hasOwn(feedbackText, feedback) ? feedbackText[feedback] : '');
  const [action, setAction] = useState<'connect' | 'disconnect'>();
  const [attempt, setAttempt] = useState(0);
  const [needsRevocation, setNeedsRevocation] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const status = await request<Status>('');
        const [drive, calendar] = await Promise.allSettled([
          status.enabled && status.drive ? request<DriveFile[]>('/files') : Promise.resolve([]),
          status.enabled && status.calendar ? request<BusyPeriod[]>('/availability') : Promise.resolve([]),
        ]);
        if (!active) return;
        setState({
          status, files: drive.status === 'fulfilled' ? drive.value : [],
          busy: calendar.status === 'fulfilled' ? calendar.value : [],
          warnings: [
            ...(drive.status === 'rejected' ? ['Drive files could not be loaded. Reconnect Google if access was revoked.'] : []),
            ...(calendar.status === 'rejected' ? ['Calendar availability could not be loaded. Reconnect Google if access was revoked.'] : []),
          ],
        });
      } catch (cause) {
        if (!active) return;
        if (cause instanceof Error && cause.message === 'session-expired') router.replace('/login');
        else setError(cause instanceof Error ? cause.message : 'Could not load connected apps.');
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt, router]);

  async function connect() {
    setAction('connect');
    setError('');
    setNotice('');
    try {
      await startGoogle('apps');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not connect Google.');
      setAction(undefined);
    }
  }

  async function disconnect() {
    setAction('disconnect');
    setError('');
    setNotice('');
    try {
      const result = await request<{ revoked: boolean }>('', { method: 'DELETE' });
      setNeedsRevocation(!result.revoked);
      setNotice('Google app access removed from SprintPilot.');
      setState(undefined);
      setAttempt((value) => value + 1);
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'session-expired') router.replace('/login');
      else setError(cause instanceof Error ? cause.message : 'Could not disconnect Google.');
    } finally {
      setAction(undefined);
    }
  }

  const status = state?.status;
  const connected = status?.drive || status?.calendar;
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  return <main className="connections-page">
    <Link href="/dashboard" className="button-secondary">Back to dashboard</Link>
    <h1>Connected apps</h1>
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!status && (error
      ? <button className="button-secondary" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Retry</button>
      : <p role="status">Loading connections…</p>)}
    {status && <section className="board-panel connections-panel">
      <h2>Google Workspace</h2>
      <p>Connect {status.email} to see your Calendar availability and export sprint tasks to Google Docs or Sheets.</p>
      {!status.enabled && <p>Google integration setup is required.</p>}
      <div className="project-heading-actions">
        {status.enabled && <button className="button-primary" disabled={Boolean(action)} onClick={() => void connect()}>
          {action === 'connect' ? 'Opening Google…' : connected ? 'Update Google access' : 'Connect Google apps'}
        </button>}
        {connected && <button className="button-secondary" disabled={Boolean(action)} onClick={() => void disconnect()}>
          {action === 'disconnect' ? 'Disconnecting…' : 'Disconnect apps'}
        </button>}
      </div>
      {needsRevocation && <p>To revoke the remaining grant, remove SprintPilot in <a href="https://myaccount.google.com/connections">your Google Account</a>.</p>}
      <div className="connections-grid">
        <section>
          <h3>Calendar</h3>
          <p>{status.calendar ? 'Connected · Next 7 days on your primary calendar' : 'Access needed'}</p>
          {status.calendar && status.enabled && state && !state.warnings.some((warning) => warning.startsWith('Calendar')) &&
            (state.busy.length ? <ul>{state.busy.map(({ start, end }) =>
              <li key={start + end}>{date.formatRange(new Date(start), new Date(end))}</li>)}</ul> : <p>No upcoming busy periods.</p>)}
        </section>
        <section>
          <h3>Drive, Docs and Sheets</h3>
          <p>{status.drive ? 'Connected · Files available to SprintPilot' : 'Access needed'}</p>
          {status.drive && status.enabled && state && !state.warnings.some((warning) => warning.startsWith('Drive')) &&
            (state.files.length ? <ul>{state.files.map(({ id, name, url }) =>
              <li key={id}><a href={url} target="_blank" rel="noreferrer">{name}</a></li>)}</ul> : <p>Export a sprint from the dashboard to create your first file.</p>)}
        </section>
      </div>
      {state?.warnings.map((warning) => <p className="form-error" role="alert" key={warning}>{warning}</p>)}
    </section>}
  </main>;
}
