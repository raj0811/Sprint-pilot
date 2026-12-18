'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';

type Channel = { id: string; name: string };
type Preferences = { channelId: string; announceSprints: boolean; announceTasks: boolean; notifyAssignees: boolean; mentionAssignees: boolean };
type Status = {
  configured: boolean;
  workspace?: { id: string; name: string } | null;
  settings?: (Preferences & { channelName: string }) | null;
};
const defaults = { channelId: '', announceSprints: true, announceTasks: true, notifyAssignees: true, mentionAssignees: false };
const notices: Record<string, string> = {
  connected: 'Slack authorized. Choose a channel to finish setup.',
  cancelled: 'Slack authorization was cancelled.',
  error: 'Slack authorization failed or expired. Try connecting again.',
  'session-expired': 'Your SprintPilot session expired during Slack authorization. Try connecting again.',
  'workspace-mismatch': 'This SprintPilot workspace is already connected to a different Slack workspace.',
  unsupported: 'This Slack installation is unsupported. Use a workspace-level installation with the required permissions.',
};

export function ProjectSlackSettings({ projectId, feedback, api, onClose }: {
  projectId: string;
  feedback: string;
  api: <T>(url: string, init?: RequestInit) => Promise<T>;
  onClose: () => void;
}) {
  const path = `/api/projects/${projectId}/slack`;
  const [status, setStatus] = useState<Status>();
  const [form, setForm] = useState<Preferences>(defaults);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [cursor, setCursor] = useState('');
  const [pending, setPending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => Object.hasOwn(notices, feedback) ? notices[feedback] : '');

  const channelPage = useCallback((next = '') =>
    api<{ channels: Channel[]; nextCursor: string }>(`${path}/channels${next ? '?' + new URLSearchParams({ cursor: next }) : ''}`),
    [api, path]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api<Status>(path);
        if (!active) return;
        setStatus(data);
        setForm({ ...defaults, ...data.settings });
        if (data.configured && data.workspace) {
          const page = await channelPage();
          if (active) {
            setChannels(page.channels);
            setCursor(page.nextCursor);
          }
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load Slack settings.');
      } finally {
        if (active) setPending(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [api, path, channelPage]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update Slack settings.');
    } finally {
      setBusy(false);
    }
  }

  function connect() {
    return run(async () => {
      const { url } = await api<{ url: string }>(`${path}/authorize`, { method: 'POST', body: '{}' });
      const target = new URL(url);
      if (target.origin !== 'https://slack.com' || target.pathname !== '/oauth/v2/authorize') throw new Error('Slack returned an invalid authorization link.');
      window.location.assign(target.href);
    });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const settings = await api<NonNullable<Status['settings']>>(path, { method: 'PATCH', body: JSON.stringify(form) });
      setStatus((current) => current && { ...current, settings });
      setNotice('Slack notifications saved.');
    });
  }

  function loadChannels(next = '') {
    return run(async () => {
      const page = await channelPage(next);
      setChannels((current) => next ? [...new Map([...current, ...page.channels].map((item) => [item.id, item])).values()] : page.channels);
      setCursor(page.nextCursor);
    });
  }

  const fields = [
    { key: 'announceSprints', label: 'New sprints' },
    { key: 'announceTasks', label: 'New tasks and subtasks' },
    { key: 'notifyAssignees', label: 'Private messages to new assignees' },
    { key: 'mentionAssignees', label: 'Mention new assignees in the update channel' },
  ] as const;

  return <div className="modal-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="project-slack-title"
      onKeyDown={(event) => { if (!busy && event.key === 'Escape') onClose(); }}>
      <button type="button" className="modal-close" aria-label="Close Slack settings" autoFocus disabled={busy} onClick={onClose}><X size={16} /></button>
      <h2 id="project-slack-title">Slack notifications</h2>
      {notice && <p className="attachment-note" role="status">{notice}</p>}
      {pending && <p className="attachment-note" role="status">Loading Slack settings…</p>}
      {status && !status.configured && <p className="attachment-note">Slack has yet to be enabled on this SprintPilot server.</p>}
      {status?.configured && !status.workspace && <div className="auth-form">
        <p className="attachment-note">Authorize SprintPilot in your Slack workspace to send project updates.</p>
        <button type="button" className="button-primary" disabled={busy} onClick={() => void connect()}><Bell size={15} /> Connect to Slack</button>
      </div>}
      {status?.configured && status.workspace && <form className="auth-form" onSubmit={save}>
        <p className="attachment-note">Connected to <strong>{status.workspace.name}</strong>. Invite the SprintPilot bot to a channel before selecting it.</p>
        <label>Update channel<select value={form.channelId} required disabled={pending || busy} onChange={(event) => setForm({ ...form, channelId: event.target.value })}>
          <option value="">Choose a channel</option>
          {status.settings && !channels.some(({ id }) => id === status.settings?.channelId) &&
            <option value={status.settings.channelId}>#{status.settings.channelName}</option>}
          {channels.map(({ id, name }) => <option key={id} value={id}>#{name}</option>)}
        </select></label>
        <div className="project-settings-actions">
          <button type="button" className="button-secondary" disabled={pending || busy} onClick={() => void loadChannels()}>Refresh channels</button>
          {cursor && <button type="button" className="button-secondary" disabled={pending || busy} onClick={() => void loadChannels(cursor)}>Load more</button>}
        </div>
        <fieldset className="slack-notification-options" disabled={pending || busy}>
          <legend>Notify on</legend>
          {fields.map(({ key, label }) => <label key={key}>
            <input type="checkbox" checked={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.checked })} />{label}
          </label>)}
        </fieldset>
        <p className="attachment-note">Assignment messages and mentions use matching work email addresses in this Slack workspace.</p>
        <div className="project-settings-actions">
          <button className="button-primary" disabled={pending || busy || !form.channelId}>Save notifications</button>
          <button type="button" className="button-secondary" disabled={busy} onClick={() => void connect()}>Reauthorize Slack</button>
          {status.settings && <button type="button" className="button-secondary" disabled={busy} onClick={() => void run(async () => {
            await api(path, { method: 'DELETE' });
            setStatus((current) => current && { ...current, settings: null });
            setForm(defaults);
            setNotice('Slack notifications disabled for this project.');
          })}>Disable for project</button>}
        </div>
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  </div>;
}
