'use client';

import { type FormEvent, useState } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink, Link2, Pencil, Plus, Trash2 } from 'lucide-react';

const ProjectLinkIconPicker = dynamic(() => import('./project-link-icon').then((module) => module.ProjectLinkIconPicker));
const ProjectLinkIcon = dynamic(() => import('./project-link-icon').then((module) => module.ProjectLinkIcon), {
  loading: () => <Link2 size={15} aria-hidden="true" />,
});

export type ProjectLink = { _id: string; label: string; url: string; icon?: string; iconColor?: string };

export function ProjectLinks({ links, canEdit, onAdd, onUpdate, onRemove }: {
  links: ProjectLink[];
  canEdit: boolean;
  onAdd: (link: Omit<ProjectLink, '_id'>) => Promise<void>;
  onUpdate: (id: string, link: Omit<ProjectLink, '_id'>) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [form, setForm] = useState<'new' | ProjectLink | null>(null);
  const [iconColor, setIconColor] = useState('');
  const editing = form && form !== 'new' ? form : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update project links.');
    } finally {
      setBusy(false);
    }
  }

  function open(link?: ProjectLink) {
    setError('');
    setIconColor(link?.iconColor ?? '');
    setForm(link ?? 'new');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const selectedIcon = fields.get('icon');
      const icon = typeof selectedIcon === 'string' ? selectedIcon : editing?.icon;
      const link = {
        label: String(fields.get('label')),
        url: String(fields.get('url')),
        ...(icon && icon !== 'link-2' && { icon }),
        ...(iconColor && { iconColor }),
      };
      if (editing) await onUpdate(editing._id, link);
      else await onAdd(link);
      setForm(null);
    });
  }

  if (!canEdit && links.length === 0) return null;

  return <section className="board-panel project-links" aria-labelledby="project-links-heading">
    <div className="board-panel-heading">
      <h2 id="project-links-heading"><Link2 size={16} /> Project links</h2>
      {canEdit && !form && <button type="button" className="button-secondary" disabled={busy} onClick={() => open()}><Plus size={14} /> Add link</button>}
    </div>
    {links.length > 0 && <ul className="project-link-list">
      {links.map((link) => <li key={link._id}>
        <a href={link.url} target="_blank" rel="noopener noreferrer">
          <span className="project-link-glyph" style={{ color: link.iconColor }}>
            {link.icon ? <ProjectLinkIcon name={link.icon} /> : <Link2 size={15} aria-hidden="true" />}
          </span>
          <span>{link.label}</span><ExternalLink size={13} aria-label="Opens in a new tab" />
        </a>
        {canEdit && <button type="button" className="icon-button" disabled={busy || !!form} aria-label={`Edit ${link.label} link`} title={`Edit ${link.label} link`} onClick={() => open(link)}><Pencil size={14} /></button>}
        {canEdit && <button type="button" className="icon-button" disabled={busy || !!form} aria-label={`Remove ${link.label} link`} title={`Remove ${link.label} link`} onClick={() => void run(() => onRemove(link._id))}><Trash2 size={14} /></button>}
      </li>)}
    </ul>}
    {form && canEdit && <form className="auth-form" onSubmit={save} aria-label={editing ? 'Edit project link' : 'Add project link'}>
      <h3>{editing ? `Edit ${editing.label}` : 'Add link'}</h3>
      <div className="form-two">
        <label>Label<input name="label" defaultValue={editing?.label} placeholder="GitHub, LinkedIn, live site…" autoFocus required maxLength={80} disabled={busy} /></label>
        <label>URL<input name="url" defaultValue={editing?.url} type="url" placeholder="https://example.com" required maxLength={2048} disabled={busy} /></label>
      </div>
      <ProjectLinkIconPicker disabled={busy} initialIcon={editing?.icon} color={iconColor || undefined} />
      <div className="project-link-color">
        <label>Icon color<input type="color" value={iconColor || '#7c3aed'} disabled={busy} onChange={(event) => setIconColor(event.target.value)} /></label>
        {iconColor && <button type="button" className="button-secondary" disabled={busy} onClick={() => setIconColor('')}>Use default color</button>}
      </div>
      <div className="project-settings-actions">
        <button className="button-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save link'}</button>
        <button type="button" className="button-secondary" disabled={busy} onClick={() => { setForm(null); setError(''); }}>Cancel</button>
      </div>
    </form>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
