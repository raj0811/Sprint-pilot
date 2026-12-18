'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { PencilRuler, Plus, Trash2 } from 'lucide-react';
import type { CanvasDocument, CanvasSummary, CanvasUpdate } from './canvas-types';

const CanvasEditor = dynamic(() => import('./canvas-editor'), {
  ssr: false,
  loading: () => <p role="status" className="drawing-loading">Loading canvas editor…</p>,
});

export function CanvasSection({ projectId, scope, scopeId, backLabel, dark, api, readOnly = false, canDelete = true }: {
  projectId: string;
  scope: 'project' | 'sprint' | 'task';
  scopeId: string;
  backLabel: string;
  dark: boolean;
  readOnly?: boolean;
  canDelete?: boolean;
  api: <T>(url: string, init?: RequestInit) => Promise<T>;
}) {
  const path = `/api/projects/${projectId}/canvases/${scope}/${scopeId}`;
  const [list, setList] = useState<CanvasSummary[]>([]);
  const [canvas, setCanvas] = useState<CanvasDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void api<CanvasSummary[]>(path).then((result) => {
      if (active) setList(result);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load canvases.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [api, path, attempt]);

  async function open(id: string) {
    setBusy(true);
    setError('');
    try {
      setCanvas(await api<CanvasDocument>(`${path}/${id}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the canvas.');
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const title = `Canvas ${list.length + 1}`;
    setBusy(true);
    setError('');
    try {
      const created = await api<CanvasDocument>(path, { method: 'POST', body: JSON.stringify({ title }) });
      setList((current) => [created, ...current]);
      setCanvas(created);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the canvas.');
    } finally {
      setBusy(false);
    }
  }

  async function save({ _id, ...data }: CanvasUpdate) {
    const next = await api<CanvasDocument>(`${path}/${_id}`, { method: 'PATCH', body: JSON.stringify(data) });
    const { title, revision, previewSvg, updatedAt } = next;
    setList((current) => [{ _id, title, revision, previewSvg, updatedAt }, ...current.filter((item) => item._id !== _id)]);
    return next;
  }

  async function remove(item: CanvasSummary) {
    if (!window.confirm(`Delete “${item.title}”? This cannot be undone.`)) return;
    setBusy(true);
    setError('');
    try {
      await api<void>(`${path}/${item._id}`, { method: 'DELETE' });
      setList((current) => current.filter((entry) => entry._id !== item._id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the canvas.');
    } finally {
      setBusy(false);
    }
  }

  return <section className={`canvas-section canvas-section-${scope}`} aria-label={`${scope} canvases`}>
    <div className="board-panel-heading">
      <h2><PencilRuler size={16} /> {scope === 'project' ? 'Project canvases' : scope === 'sprint' ? 'Sprint canvases' : 'Task canvases'}</h2>
      {!readOnly && <button type="button" className="button-secondary" disabled={busy || loading} onClick={() => void create()}><Plus size={15} /> New canvas</button>}
    </div>
    {loading && <p className="attachment-note" role="status">Loading canvases…</p>}
    {!readOnly && !loading && !error && !list.length && <button type="button" className="canvas-empty-action" disabled={busy} onClick={() => void create()}>
      <PencilRuler size={21} /> Draw a flowchart, wireframe or architecture diagram
    </button>}
    {list.length > 0 && <ul className="canvas-list">{list.map((item) => <li key={item._id}>
      <button type="button" className="canvas-card" disabled={busy} onClick={() => void open(item._id)}>
        <span className="canvas-preview">
          {item.previewSvg
            // The SVG is loaded as an image, never inserted into the document.
            // eslint-disable-next-line @next/next/no-img-element
            ? <img alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.previewSvg)}`} />
            : <PencilRuler size={23} />}
        </span>
        <strong>{item.title}</strong>
      </button>
      {!readOnly && canDelete && <button type="button" className="icon-button canvas-delete" disabled={busy} aria-label={`Delete ${item.title}`} onClick={() => void remove(item)}><Trash2 size={15} /></button>}
    </li>)}</ul>}
    {error && <p className="form-error" role="alert">{error} <button type="button" className="text-action" onClick={() => { setError(''); setLoading(true); setAttempt((value) => value + 1); }}>Refresh list</button></p>}
    {canvas && <CanvasEditor key={canvas._id} canvas={canvas} backLabel={backLabel} dark={dark} readOnly={readOnly} onSave={save}
      onDraft={(data) => api(`${path}/${canvas._id}/draft`, { method: 'POST', body: JSON.stringify(data) })}
      onClose={() => setCanvas(null)} />}
  </section>;
}
