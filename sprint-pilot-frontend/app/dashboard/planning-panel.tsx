'use client';

import { useState, type FormEvent } from 'react';
import { Sparkles, X } from 'lucide-react';

export type PlanTarget = { level: 'project' | 'sprint' | 'task'; projectId?: string; sprintId?: string; taskId?: string };
export type PlanningResult = { projectId: string; sprintId?: string; taskId?: string };
type Node = {
  name?: string; title?: string; goal?: string; description?: string;
  startDate?: string; endDate?: string; dueDate?: string;
  scheduleUpdates?: { taskId: string; title: string; startDate: string; endDate: string }[];
  steps?: string[]; sprints?: Node[]; tasks?: Node[]; subtasks?: Node[];
};

function ReviewNode({ node, onChange }: { node: Node; onChange: (node: Node) => void }) {
  const titleField = node.title === undefined ? 'name' : 'title';
  const descriptionField = node.goal === undefined ? 'description' : 'goal';
  const children = node.sprints !== undefined ? 'sprints' : node.tasks !== undefined ? 'tasks' : 'subtasks';
  return <div className="planning-node">
    <label>{titleField === 'name' ? 'Name' : 'Task title'}<input required maxLength={titleField === 'name' ? 120 : 160} value={node[titleField] ?? ''} onChange={(event) => onChange({ ...node, [titleField]: event.target.value })} /></label>
    <label>{descriptionField === 'goal' ? 'Sprint goal' : 'Description'}<textarea rows={2} maxLength={titleField === 'name' ? 2000 : 4000} value={node[descriptionField] ?? ''} onChange={(event) => onChange({ ...node, [descriptionField]: event.target.value })} /></label>
    {(node.title !== undefined || node.goal !== undefined) && <div className="planning-dates">
      <label>Start date<input type="date" required={node.goal !== undefined} value={node.startDate ?? ''} onChange={(event) => onChange({ ...node, startDate: event.target.value })} /></label>
      <label>End date<input type="date" required={node.goal !== undefined} min={node.startDate || undefined} value={node.endDate ?? node.dueDate ?? ''} onChange={(event) => onChange({ ...node, endDate: event.target.value })} /></label>
    </div>}
    {!!node.scheduleUpdates?.length && <fieldset>
      <legend>Existing task and subtask dates</legend>
      {node.scheduleUpdates.map((update, index) => {
        function change(fields: Partial<typeof update>) {
          onChange({ ...node, scheduleUpdates: node.scheduleUpdates?.map((item, i) => i === index ? { ...item, ...fields } : item) });
        }
        return <div key={update.taskId} className="planning-node">
          <strong>{update.title}</strong>
          <div className="planning-dates">
            <label>Start date<input type="date" value={update.startDate} onChange={(event) => change({ startDate: event.target.value })} /></label>
            <label>End date<input type="date" min={update.startDate || undefined} value={update.endDate} onChange={(event) => change({ endDate: event.target.value })} /></label>
          </div>
          <button type="button" className="text-action" onClick={() => onChange({ ...node, scheduleUpdates: node.scheduleUpdates?.filter((item) => item.taskId !== update.taskId) })}>Remove update</button>
        </div>;
      })}
    </fieldset>}
    {!!node.steps?.length && <label>Canvas workflow, one step per line
      <textarea rows={3} defaultValue={node.steps.join('\n')} onBlur={(event) => onChange({ ...node, steps: event.target.value.split('\n').map((step) => step.trim()).filter(Boolean) })} />
    </label>}
    {node[children]?.map((child, index) => <details className="planning-child" key={index}>
      <summary>{child.name || child.title || 'Untitled'}{(child.endDate || child.dueDate) ? ` · ${child.endDate || child.dueDate}` : ''}</summary>
      <ReviewNode node={child} onChange={(next) => onChange({ ...node, [children]: node[children]?.map((entry, i) => i === index ? next : entry) })} />
    </details>)}
  </div>;
}

export function PlanningPanel({ target, api, onClose, onApplied }: {
  target: PlanTarget;
  api: <T>(url: string, init?: RequestInit) => Promise<T>;
  onClose: () => void;
  onApplied: (result: PlanningResult) => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [draft, setDraft] = useState<{ requestId: string; plan: Node } | null>(null);
  const [busy, setBusy] = useState<'draft' | 'apply' | null>(null);
  const [error, setError] = useState('');
  const existing = Boolean(target.level === 'project' ? target.projectId : target.level === 'sprint' ? target.sprintId : target.taskId);
  const heading = existing ? `Edit ${target.level} with AI` : `Plan ${target.level} with AI`;

  async function generate(event: FormEvent) {
    event.preventDefault();
    setBusy('draft');
    setError('');
    try {
      setDraft(await api<{ requestId: string; plan: Node }>('/api/planning/draft', { method: 'POST', body: JSON.stringify({ target, prompt }) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not draft the plan.');
    } finally {
      setBusy(null);
    }
  }

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy('apply');
    setError('');
    try {
      const result = await api<PlanningResult>('/api/planning/apply', { method: 'POST', body: JSON.stringify({ target, ...draft }) });
      onApplied(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not apply the plan.');
    } finally {
      setBusy(null);
    }
  }

  return <div className="modal-backdrop">
    <section className="modal-card planning-dialog" role="dialog" aria-modal="true" aria-labelledby="planning-title" onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose(); }}>
      <button type="button" className="modal-close" disabled={Boolean(busy)} aria-label="Close AI planning" onClick={onClose}><X size={15} /></button>
      <h2 id="planning-title"><Sparkles size={20} /> {heading}</h2>
      {draft ? <form className="auth-form" onSubmit={(event) => void apply(event)}>
        <p className="attachment-note">Review and edit the plan before saving. Expand each item to see its details and workflow.</p>
        <ReviewNode node={draft.plan} onChange={(plan) => setDraft({ ...draft, plan })} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="project-settings-actions">
          <button type="button" className="button-secondary" disabled={Boolean(busy)} onClick={() => { setDraft(null); setError(''); }}>Revise prompt</button>
          <button className="button-primary" disabled={Boolean(busy)}>{busy ? 'Applying…' : 'Apply plan'}</button>
        </div>
      </form> : <form className="auth-form" onSubmit={(event) => void generate(event)}>
        <label>{existing ? 'What should change?' : 'Describe what you’re building'}<textarea autoFocus rows={5} maxLength={4000} required value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe the goal, how it should work, and any dates you already know." /></label>
        <p className="attachment-note">Your prompt and the selected work context are sent to OpenAI to draft the plan.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button-primary" disabled={Boolean(busy) || !prompt.trim()}>{busy ? 'Drafting…' : 'Draft plan'}</button>
      </form>}
    </section>
  </div>;
}
