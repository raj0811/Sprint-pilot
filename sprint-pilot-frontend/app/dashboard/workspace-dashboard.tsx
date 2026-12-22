'use client';

import { backendFetch } from '@/lib/api/client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dashboard } from './dashboard';
import { ACTIVE_WORKSPACE, PENDING_INVITE, type Workspace } from './workspace-types';

async function workspaceRequest<T>(path: string, onUnauthorized: () => void, init?: RequestInit): Promise<T> {
  const token = window.localStorage.getItem('sprintpilot_access_token');
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await backendFetch(path, { ...init, headers });
  if (response.status === 401) {
    window.localStorage.removeItem('sprintpilot_access_token');
    onUnauthorized();
    throw new Error('Sign in to open your workspace.');
  }
  const data = await response.json() as { message?: string };
  if (!response.ok) throw new Error(data.message ?? 'Could not load the workspace.');
  return data as T;
}

export function WorkspaceDashboard() {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeId, setActiveId] = useState('');
  const [pendingInvite, setPendingInvite] = useState('');
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const goToLogin = useCallback(() => {
    const { pathname, search } = window.location;
    router.replace(search ? '/login?' + new URLSearchParams({ next: pathname + search }) : '/login');
  }, [router]);

  useEffect(() => {
    let active = true;
    void workspaceRequest<Workspace[]>('/workspaces', goToLogin).then((items) => {
      if (!active) return;
      const requested = new URLSearchParams(window.location.search).get('workspace');
      const preferred = items.some(({ id }) => id === requested) ? requested : window.sessionStorage.getItem(ACTIVE_WORKSPACE);
      setWorkspaces(items);
      setActiveId(items.find((item) => item.id === preferred)?.id ?? items[0]?.id ?? '');
      setPendingInvite(window.sessionStorage.getItem(PENDING_INVITE) ?? '');
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load workspaces.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt, goToLogin]);

  function select(id: string) {
    window.sessionStorage.setItem(ACTIVE_WORKSPACE, id);
    setActiveId(id);
  }

  function clearInvite() {
    window.sessionStorage.removeItem(PENDING_INVITE);
    setPendingInvite('');
    setInviteError('');
  }

  async function join() {
    if (joining) return;
    setJoining(true);
    setInviteError('');
    try {
      const workspace = await workspaceRequest<Workspace>('/workspaces/join', goToLogin, {
        method: 'POST', body: JSON.stringify({ token: pendingInvite }),
      });
      setWorkspaces((current) => [...current.filter((item) => item.id !== workspace.id), workspace]);
      clearInvite();
      select(workspace.id);
    } catch (cause) {
      setInviteError(cause instanceof Error ? cause.message : 'Could not accept the invitation.');
    } finally {
      setJoining(false);
    }
  }

  const workspace = workspaces.find((item) => item.id === activeId);
  if (loading) return <main className="dashboard-loading"><span className="loader" /> Loading workspaces</main>;
  if (!workspace) return <main className="dashboard-loading"><span>{error || 'No workspace found.'}</span><button className="button-secondary" onClick={() => { setLoading(true); setAttempt((value) => value + 1); }}>Retry</button></main>;

  return <Dashboard key={`${workspace.id}:${workspace.role}:${JSON.stringify(workspace.projectAccess ?? {})}`} workspace={workspace} workspaces={workspaces} onWorkspaceChange={select}
    invitation={pendingInvite ? <section className="board-panel workspace-join" aria-label="Workspace invitation">
      <div><strong>Workspace invitation</strong><p className="attachment-note">Join with the email address that received the invitation.</p></div>
      <button type="button" className="button-primary" disabled={joining} onClick={() => void join()}>{joining ? 'Joining…' : 'Accept invite'}</button>
      <button type="button" className="button-secondary" disabled={joining} onClick={clearInvite}>Dismiss</button>
      {inviteError && <p className="form-error" role="alert">{inviteError}</p>}
    </section> : undefined}
  />;
}
