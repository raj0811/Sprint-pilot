'use client';

import { useState, type FormEvent } from 'react';
import { Copy, Plus, UserPlus, X } from 'lucide-react';
import type { AccessRole, WorkspaceMember, WorkspaceRoster } from './workspace-types';

type ProjectChoice = { _id: string; name: string };
type MemberUpdate = { action: 'project-access'; userId: string; projectAccess: Record<string, AccessRole> }
  | { action: 'access'; userId: string; projectId: string; access: AccessRole | null }
  | { action: 'team'; userId: string; teamId: string; add: boolean };

function MemberProjectAccess({ person, projects, busy, onSave }: {
  person: WorkspaceMember;
  projects: ProjectChoice[];
  busy: boolean;
  onSave: (update: MemberUpdate) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Record<string, AccessRole>>(() => Object.fromEntries(projects.flatMap(({ _id }) => {
    const direct = person.projectAccess?.[_id];
    if (person.role === 'project') return direct ? [[_id, direct]] : [];
    return [[_id, person.role === 'editor' || direct === 'editor' ? 'editor' : 'viewer']];
  })));
  const count = projects.filter(({ _id }) => draft[_id]).length;

  return <form className="auth-form" onSubmit={(event) => {
    event.preventDefault();
    const projectAccess = Object.fromEntries(projects.flatMap(({ _id }) => draft[_id] ? [[_id, draft[_id]]] : []));
    void onSave({ action: 'project-access', userId: person.id, projectAccess });
  }}>
    {person.role !== 'project' && <p className="attachment-note">Saving replaces workspace-wide access with the selected projects.</p>}
    <div className="workspace-project-choices">
      {projects.map(({ _id, name }) => <label key={_id}>{name}
        <select value={draft[_id] ?? ''} disabled={busy} onChange={(event) => {
          const value = event.target.value;
          setDraft((current) => {
            const next = { ...current };
            if (value === 'editor' || value === 'viewer') next[_id] = value;
            else delete next[_id];
            return next;
          });
        }}>
          <option value="">No access</option><option value="viewer">Viewer</option><option value="editor">Editor</option>
        </select>
      </label>)}
    </div>
    <div className="project-settings-actions">
      <button type="submit" className="button-secondary" disabled={busy}>Save access to {count} {count === 1 ? 'project' : 'projects'}</button>
      <button type="button" className="text-action" disabled={busy || count === 0} onClick={() => setDraft({})}>Clear selection</button>
    </div>
  </form>;
}

type WorkspaceApi = <T>(url: string, init?: RequestInit) => Promise<T>;

export function WorkspaceSettings({ roster, owner, api, onRefresh, onClose, project, projects = [] }: {
  roster: WorkspaceRoster;
  owner: boolean;
  api: WorkspaceApi;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  project?: ProjectChoice;
  projects?: ProjectChoice[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [inviteProjects, setInviteProjects] = useState<string[]>([]);
  const [editingMember, setEditingMember] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>, kind: 'teams' | 'invites') {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (kind === 'teams') {
        await api('/api/workspaces/teams', { method: 'POST', body: JSON.stringify(data) });
        form.reset();
        await onRefresh();
      } else {
        const { token } = await api<{ token: string }>('/api/workspaces/invites', {
          method: 'POST', body: JSON.stringify({ ...data, ...(project ? { projectId: project._id } : { projectIds: inviteProjects }) }),
        });
        setInviteLink(`${window.location.origin}/invite#${token}`);
        setCopied(false);
        setInviteProjects([]);
        form.reset();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function updateMember(data: MemberUpdate) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/api/workspaces/members', { method: 'POST', body: JSON.stringify(data) });
      await onRefresh();
      setEditingMember('');
      setNotice('Member access saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the member.');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
    } catch {
      setError('Select and copy the invitation link below.');
    }
  }

  return <div className="modal-backdrop">
    <section className="modal-card workspace-settings" role="dialog" aria-modal="true" aria-labelledby="workspace-team-title"
      onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose(); }}>
      <button type="button" className="modal-close" disabled={busy} onClick={onClose} aria-label="Close team settings"><X size={16} /></button>
      <h2 id="workspace-team-title">{project ? `Share ${project.name}` : 'Workspace members and teams'}</h2>
      {project && <p className="attachment-note">Project invitations grant access to this project. Workspace members keep the access they inherit from the workspace.</p>}
      {owner && <div className="workspace-team-forms">
        {!project && <form className="auth-form" onSubmit={(event) => void submit(event, 'teams')}>
          <label>Team name<input name="name" required maxLength={80} placeholder="Design, Engineering, QA…" /></label>
          <button className="button-secondary" disabled={busy}><Plus size={14} /> Create team</button>
        </form>}
        <form className="auth-form" onSubmit={(event) => void submit(event, 'invites')}>
          <label>Invite by email<input name="email" type="email" required maxLength={254} placeholder="teammate@example.com" /></label>
          <label>Access<select name="access" defaultValue="viewer"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>
          {!project && <fieldset className="workspace-project-picker">
            <legend>Projects to share</legend>
            {projects.length ? <div className="workspace-project-choices">
              {projects.map(({ _id, name }) => <label className="workspace-project-checkbox" key={_id}>
                <input type="checkbox" checked={inviteProjects.includes(_id)} disabled={busy} onChange={(event) => {
                  setInviteProjects(event.target.checked ? [...inviteProjects, _id] : inviteProjects.filter((id) => id !== _id));
                }} />{name}
              </label>)}
            </div> : <p className="attachment-note">Create a project before inviting a member.</p>}
          </fieldset>}
          <button className="button-primary" disabled={busy || (!project && !inviteProjects.length)}><UserPlus size={15} /> Create invite link</button>
        </form>
      </div>}
      {inviteLink && <div className="auth-form workspace-invite-result">
        <label>Invitation link<input readOnly value={inviteLink} onFocus={(event) => event.currentTarget.select()} /></label>
        <button type="button" className="button-secondary" onClick={() => void copyLink()}><Copy size={14} /> {copied ? 'Copied' : 'Copy link'}</button>
        <p className="attachment-note">Share this link with the invited teammate. It expires in seven days.</p>
      </div>}
      {notice && <p className="attachment-note" role="status">{notice}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!project && !!roster.teams.length && <div className="workspace-team-roster"><h3>Teams</h3><ul>{roster.teams.map((team) => <li key={team.id}>
        <strong>{team.name}</strong><span>{roster.members.filter((person) => person.teamIds.includes(team.id)).length} members</span>
      </li>)}</ul></div>}
      <div className="workspace-team-roster"><h3>{project ? 'Project access' : 'Members'}</h3><ul>{roster.members
        .filter((person) => owner || person.role !== 'project' || Object.keys(person.projectAccess ?? {}).length > 0)
        .map((person) => {
          const grant = project ? person.projectAccess?.[project._id] ?? '' : '';
          return <li key={person.id}>
            <strong>{person.name}</strong><span>{person.role === 'owner' ? 'Owner' : project && person.role !== 'project' ? `Workspace ${person.role}` : person.role === 'project' ? 'Project access only' : person.role}</span>
            <small>{person.email}</small>
            {owner && person.role !== 'owner' && <div className="auth-form basis-full">
              {project ? <label>Direct project access
                <select value={grant} disabled={busy} aria-label={`Access for ${person.name}`} onChange={(event) => {
                  const value = event.target.value;
                  if (value === 'viewer' || value === 'editor' || value === '') {
                    void updateMember({ action: 'access', userId: person.id, projectId: project._id, access: value || null });
                  }
                }}>
                  <option value="">None</option><option value="viewer">Viewer</option><option value="editor">Editor</option>
                </select>
              </label> : editingMember === person.id ? <>
                <MemberProjectAccess person={person} projects={projects} busy={busy} onSave={updateMember} />
                <button type="button" className="button-secondary" disabled={busy} onClick={() => setEditingMember('')}>Cancel</button>
              </> : <button type="button" className="button-secondary" disabled={busy}
                aria-label={`Manage project access for ${person.name}`} onClick={() => setEditingMember(person.id)}>Manage project access</button>}
              {!project && person.role !== 'project' && roster.teams.length > 0 && <details><summary>Manage teams</summary>
                {roster.teams.map((team) => <label className="flex items-center gap-2" key={team.id}>
                  <input type="checkbox" className="!size-4" checked={person.teamIds.includes(team.id)} disabled={busy} onChange={(event) => void updateMember({
                    action: 'team', userId: person.id, teamId: team.id, add: event.target.checked,
                  })} />{team.name}
                </label>)}
              </details>}
            </div>}
          </li>;
        })}</ul></div>
    </section>
  </div>;
}
