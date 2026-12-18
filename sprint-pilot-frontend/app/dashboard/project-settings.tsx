'use client';

import { type FormEvent, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { ImageAttachment } from './image-gallery';

type ProjectDetails = { name: string; description: string; logo?: ImageAttachment };

export function ProjectLogo({ project }: { project: ProjectDetails }) {
  const [failedUrl, setFailedUrl] = useState('');
  const url = project.logo?.url;
  return <span className="project-dot" aria-hidden="true">
    {url && failedUrl !== url
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />
      : project.name.slice(0, 1).toUpperCase()}
  </span>;
}

export function ProjectSettings({ project, onClose, onSave, onLogo, onDelete }: {
  project: ProjectDetails;
  onClose: () => void;
  onSave: (data: Record<string, FormDataEntryValue>) => Promise<void>;
  onLogo: (file: File) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState({ name: project.name, description: project.description });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the project.');
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => { await onSave(draft); onClose(); });
  }

  return <div className="modal-backdrop" onMouseDown={(event) => {
    if (!busy && event.target === event.currentTarget) onClose();
  }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="project-settings-title" onKeyDown={(event) => {
      if (!busy && event.key === 'Escape') onClose();
    }}>
      <button type="button" className="modal-close" disabled={busy} onClick={onClose} aria-label="Close project settings"><X size={16} /></button>
      <h2 id="project-settings-title">{confirmingDelete ? 'Delete project?' : 'Edit project'}</h2>
      {confirmingDelete ? <>
        <p className="modal-subtitle">Delete {project.name} from your workspace? Its sprints and tasks will also disappear from the dashboard.</p>
        <div className="project-settings-actions">
          <button type="button" className="button-secondary" disabled={busy} autoFocus onClick={() => { setError(''); setConfirmingDelete(false); }}>Cancel</button>
          <button type="button" className="button-secondary project-delete" disabled={busy} onClick={() => { if (onDelete) void run(onDelete); }}><Trash2 size={14} />{busy ? 'Deleting…' : 'Delete project'}</button>
        </div>
      </> : <>
        <div className="project-logo-settings">
          <ProjectLogo project={project} />
          <label className="button-secondary attachment-picker"><ImagePlus size={14} /> {project.logo ? 'Replace logo' : 'Add logo'}
            <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} aria-describedby="project-logo-help" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void run(() => onLogo(file));
            }} />
          </label>
        </div>
        <p className="attachment-note" id="project-logo-help">Hosted on ImgBB. Anyone with the image link can view it.</p>
        <form className="auth-form" onSubmit={save}>
          <label>Project name<input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={120} /></label>
          <label>Description<textarea rows={5} maxLength={2000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          <div className="project-settings-actions">
            {onDelete && <button type="button" className="button-secondary project-delete" disabled={busy} onClick={() => { setError(''); setConfirmingDelete(true); }}><Trash2 size={14} /> Delete project</button>}
            <button className="button-primary" disabled={busy}>Save changes</button>
          </div>
        </form>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  </div>;
}
