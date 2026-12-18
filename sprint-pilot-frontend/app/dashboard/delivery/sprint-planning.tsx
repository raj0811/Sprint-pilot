'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Task } from '../task-board';
import { json, rankedBacklog, type Api, type Member } from './project-planning';

type Sprint = { _id: string; name: string; goal: string; status: 'planned' | 'active' | 'completed'; leaderId?: string };
type Capacity = {
  people: { userId: string; hours: number | null; role?: string; committed: number; stretch: number }[];
  roles: { name: string; hours: number; committed: number; stretch: number }[];
  unestimated: string[]; unassigned: string[]; overloaded: string[]; stretchOverload: string[]; missingAvailability: string[];
};
type ScopeItem = Pick<Task, 'title' | 'status'> & { id: string; estimateHours: number | null; commitment: string };
type Plan = {
  canManage: boolean;
  baseline: { at: string; goal: string; startDate?: string; endDate?: string; scope: ScopeItem[] } | null;
  closure: { at: string; outcome: string; notes: string; destinationId: string | null; scope: ScopeItem[] } | null;
  events: { at: string; kind: 'added' | 'removed' | 'estimate' | 'commitment'; taskId: string; title: string; before?: string | number | null; after?: string | number | null }[];
  changes: { added: ScopeItem[]; removed: ScopeItem[]; estimates: { id: string; title: string; before: number | null; after: number | null }[];
    commitments: { id: string; title: string; before: string; after: string }[] } | null;
  capacity: Capacity;
  blockers: { taskId: string; resolverId: string; nextAction: string; dependentId: string; impactedIds: string[] }[];
};
type Scenario = { kind: 'defer' | 'split' | 'reassign'; taskId: string; retainedTitle?: string; deferredTitle?: string; retainedHours?: number; userId?: string };
type Preview = {
  revision: string; goal: string; taskTitle: string; assumption: string; impactedIds: string[];
  before: Capacity; after: Capacity;
};
const optionLabel = { defer: 'Defer stretch work', split: 'Split deliverable', reassign: 'Reassign review' };
const estimateLabel = (value?: number | null) => value == null ? 'Unestimated' : `${Number(value.toFixed(2))} h`;

export function SprintPlanning({ projectId, sprint, sprints, tasks, members, api, refresh }: {
  projectId: string; sprint: Sprint; sprints: Sprint[]; tasks: Task[]; members: Member[]; api: Api; refresh: () => Promise<void>;
}) {
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [kind, setKind] = useState<Scenario['kind']>('defer');
  const [options, setOptions] = useState<{ scenario: Scenario; preview: Preview }[]>([]);
  const endpoint = `/api/projects/${projectId}/sprints/${sprint._id}/plan`;
  const team = new Map(members.map(({ id, name }) => [id, name]));
  const taskNames = new Map(tasks.map(({ _id, title }) => [_id, title]));
  const member = (id: string) => team.get(id) ?? 'Former or unavailable member';
  const taskName = (id: string) => taskNames.get(id) ?? 'Unavailable task';
  const current = tasks.filter((task) => task.sprintId === sprint._id && !task.parentTaskId);
  const backlog = rankedBacklog(tasks);

  useEffect(() => {
    let active = true;
    void api<Plan>(endpoint).then((next) => {
      if (active) setPlan(next);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load sprint planning.');
    });
    return () => { active = false; };
  }, [api, endpoint, tasks, sprint.goal, sprint.status, retry]);

  async function change(data: Record<string, unknown>, message = 'Sprint plan updated.') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await api<Plan>(endpoint, json('POST', data));
      setPlan(next);
      setOptions([]);
      setNotice(message);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this sprint.');
    } finally {
      setBusy(false);
    }
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const scenario = { ...fields, kind, taskId: String(fields.taskId), ...(kind === 'split' && { retainedHours: Number(fields.retainedHours) }) } as Scenario;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await api<Preview>(endpoint, json('POST', { action: 'preview', scenario }));
      setOptions((previous) => [...previous.filter((item) => item.preview.revision !== result.revision), { scenario, preview: result }].slice(-6));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not preview this recovery option.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, action: string, transform?: (fields: FormData) => object, message?: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void change({ action, ...(transform ? transform(fields) : Object.fromEntries(fields)) }, message);
  }

  if (!plan) return <section className="board-panel delivery-panel" aria-label="Sprint planning">
    {error ? <><p role="alert">{error}</p><button className="button-secondary" onClick={() => { setError(''); setRetry((value) => value + 1); }}>Retry</button></> : <p role="status">Loading sprint planning…</p>}
  </section>;

  const { capacity } = plan;
  const editable = plan.canManage && sprint.status !== 'completed';
  const riskCount = capacity.unestimated.length + capacity.unassigned.length + capacity.overloaded.length + capacity.stretchOverload.length + capacity.missingAvailability.length;
  const goal = plan.baseline?.goal || sprint.goal;
  return <section className="board-panel delivery-panel" aria-label="Sprint planning">
    <h3>Sprint planning</h3>
    {error && <p className="form-error" role="alert">{error} <button className="text-action" onClick={() => { setError(''); setRetry((value) => value + 1); }}>Refresh plan</button></p>}
    {notice && <p role="status">{notice}</p>}
    {sprint.status !== 'completed' && <details className="board-disclosure" open={sprint.status === 'planned' || undefined}>
      <summary>Sprint scope and capacity <span>{riskCount ? `${riskCount} planning warnings` : 'No capacity warnings'}</span></summary>
      {editable && sprint.status === 'planned' && backlog.length > 0 && <form className="delivery-form" onSubmit={(event) => submit(event, 'pull')}>
        <label>Backlog task<select name="taskId" required defaultValue=""><option value="">Choose ranked task</option>
          {backlog.map((task, index) => <option value={task._id} key={task._id}>{index + 1}. {task.title}</option>)}
        </select></label>
        <label>Commitment<select name="commitment"><option value="committed">Committed</option><option value="stretch">Stretch</option></select></label>
        <button className="button-primary" disabled={busy}>Pull into sprint</button>
      </form>}
      <ul className="delivery-list">{current.map((task) => <li key={task._id}>
        <div><strong>{task.title}</strong><p>{estimateLabel(task.estimateHours)} · {task.commitment ?? 'committed'} · {(task.assigneeIds ?? []).map(member).join(', ') || 'Unassigned'}</p></div>
        {editable && <details className="delivery-task-edit"><summary>Edit plan for {task.title}</summary>
          <form key={JSON.stringify([task.estimateHours, task.commitment, task.assigneeIds])} className="delivery-form" onSubmit={(event) => submit(event, 'task', (fields) => ({
            taskId: task._id, commitment: fields.get('commitment'), estimateHours: fields.get('estimateHours') === '' ? null : Number(fields.get('estimateHours')), assigneeIds: fields.getAll('assigneeIds'),
          }))}>
            <label>Estimated hours<input name="estimateHours" type="number" min="0.25" max="1000" step="any" defaultValue={task.estimateHours} /></label>
            <label>Commitment<select name="commitment" defaultValue={task.commitment ?? 'committed'}><option value="committed">Committed</option><option value="stretch">Stretch</option></select></label>
            <fieldset><legend>Assignees</legend>{members.map(({ id, name }) => <label className="delivery-checkbox" key={id}><input type="checkbox" name="assigneeIds" value={id} defaultChecked={task.assigneeIds?.includes(id)} />{name}</label>)}</fieldset>
            <button className="button-secondary" disabled={busy}>Save task plan</button>
            {sprint.status === 'planned' && <button type="button" className="button-secondary" disabled={busy} onClick={() => void change({ action: 'return', taskId: task._id }, 'Task returned to backlog.')}>Return to backlog</button>}
          </form>
        </details>}
      </li>)}</ul>
      {!current.length && <p>No sprint tasks yet.</p>}
      <p>Capacity is entered per person for the whole sprint. Shared task estimates are divided evenly. Top-level estimates include their subtasks.</p>
      <ul className="delivery-list">{capacity.people.map(({ userId, committed, stretch, hours }) => <li key={userId}>
        <strong>{member(userId)}</strong><span>{estimateLabel(committed)} committed + {estimateLabel(stretch)} stretch / {hours === null ? 'availability missing' : estimateLabel(hours)}</span>
        {capacity.overloaded.includes(userId) && <strong>Over capacity</strong>}
        {capacity.stretchOverload.includes(userId) && <strong>Stretch exceeds capacity</strong>}
      </li>)}</ul>
      {capacity.roles.length > 0 && <ul className="delivery-list" aria-label="Capacity by role">{capacity.roles.map(({ name, committed, stretch, hours }) => <li key={name}>
        <strong>{name}</strong><span>{estimateLabel(committed)} committed + {estimateLabel(stretch)} stretch / {estimateLabel(hours)}</span>
        {committed > hours ? <strong>Role over capacity</strong> : committed + stretch > hours && <strong>Stretch exceeds role capacity</strong>}
      </li>)}</ul>}
      {capacity.unestimated.length > 0 && <p>Missing estimates: {capacity.unestimated.map(taskName).join(', ')}</p>}
      {capacity.unassigned.length > 0 && <p>Missing assignees: {capacity.unassigned.map(taskName).join(', ')}</p>}
      {editable && members.length > 0 && <details className="delivery-capacity"><summary>Set member availability</summary>
        <form key={JSON.stringify(capacity.people.map(({ userId, hours, role }) => [userId, hours, role]))} className="delivery-form" onSubmit={(event) => submit(event, 'capacity', (fields) => ({
          people: members.flatMap(({ id }) => fields.get(id) === '' ? [] : [{ userId: id, hours: Number(fields.get(id)), role: fields.get(`role-${id}`) }]),
        }))}>
          {members.map(({ id, name }) => <fieldset key={id}><legend>{name}</legend>
            <label>Available hours<input name={id} type="number" min="0" max="1000" step="any" defaultValue={capacity.people.find(({ userId }) => userId === id)?.hours ?? ''} /></label>
            <label>Sprint role<input name={`role-${id}`} maxLength={60} placeholder="e.g. QA" defaultValue={capacity.people.find(({ userId }) => userId === id)?.role} /></label>
          </fieldset>)}
          <button className="button-secondary" disabled={busy}>Save availability</button>
        </form>
      </details>}
    </details>}

    <details className="board-disclosure">
      <summary>Goal and scope history</summary>
      {plan.baseline ? <><p><strong>Starting goal</strong> {plan.baseline.goal}</p>
        <p>{plan.baseline.startDate?.slice(0, 10)} to {plan.baseline.endDate?.slice(0, 10)} · {plan.baseline.scope.filter((item) => item.commitment === 'committed').length} committed</p>
        <details><summary>Starting scope</summary><ul>{plan.baseline.scope.map((item) => <li key={item.id}>{item.title} · {item.commitment} · {estimateLabel(item.estimateHours)}</li>)}</ul></details>
      </> : <p>No starting snapshot has been recorded.</p>}
      {plan.changes && <ul className="delivery-list">
        {plan.changes.added.map((item) => <li key={item.id}>Added · {item.title}</li>)}
        {plan.changes.removed.map((item) => <li key={item.id}>Removed · {item.title}</li>)}
        {plan.changes.estimates.map((item) => <li key={item.id}>Estimate changed · {item.title} · {estimateLabel(item.before)} → {estimateLabel(item.after)}</li>)}
        {plan.changes.commitments.map((item) => <li key={item.id + '-commitment'}>Commitment changed · {item.title} · {item.before} → {item.after}</li>)}
        {!plan.changes.added.length && !plan.changes.removed.length && !plan.changes.estimates.length && !plan.changes.commitments.length && <li>Scope and estimates match the starting snapshot.</li>}
      </ul>}
      {plan.closure && <div>
        <p>Goal {plan.closure.outcome.replaceAll('-', ' ')} on {plan.closure.at.slice(0, 10)} · {plan.closure.scope.filter((task) => task.status === 'done').length} of {plan.closure.scope.length} done</p>
        <p>Unfinished work moved to {plan.closure.destinationId ? sprints.find(({ _id }) => _id === plan.closure?.destinationId)?.name ?? 'another sprint' : 'the backlog'}.</p>
        {plan.closure.notes && <p>{plan.closure.notes}</p>}
      </div>}
      {plan.events.length > 0 && <details><summary>Scope change log</summary><ol className="delivery-list">
        {[...plan.events].reverse().map((event, index) => <li key={event.at + event.taskId + index}>
          <span>{event.at.slice(0, 10)} · {event.title}</span>
          <span>{event.kind === 'added' ? 'Added to sprint' : event.kind === 'removed' ? 'Removed from sprint'
            : event.kind === 'estimate' ? `Estimate: ${estimateLabel(typeof event.before === 'number' ? event.before : null)} → ${estimateLabel(typeof event.after === 'number' ? event.after : null)}`
              : `Commitment: ${event.before} → ${event.after}`}</span>
        </li>)}
      </ol></details>}
    </details>

    {sprint.status !== 'completed' && <details className="board-disclosure" open={plan.blockers.length > 0 || undefined}>
      <summary>Active blockers <span>{plan.blockers.length}</span></summary>
      {plan.blockers.length ? <ul className="delivery-list">{plan.blockers.map((blocker) => <li key={blocker.taskId + blocker.dependentId}>
        <div><strong>{taskName(blocker.taskId)} blocks {taskName(blocker.dependentId)}</strong>
          <p>{member(blocker.resolverId)} · {blocker.nextAction}</p>
          <p>Affects {blocker.impactedIds.map(taskName).join(', ')}{goal && ` · Sprint goal: ${goal}`}</p></div>
      </li>)}</ul> : <p>No unresolved dependencies affect this sprint.</p>}
    </details>}

    {editable && !plan.baseline && <form className="delivery-form" onSubmit={(event) => submit(event, 'start', (fields) => ({ acceptWarnings: fields.has('warnings') }), 'Starting snapshot recorded.')}>
      {riskCount > 0 && <label className="delivery-checkbox"><input type="checkbox" name="warnings" required />I reviewed the planning warnings.</label>}
      <button className="button-primary" disabled={busy}>{sprint.status === 'active' ? 'Record starting snapshot' : 'Start sprint'}</button>
    </form>}
    {editable && sprint.status === 'active' && <>
      <details className="board-disclosure">
        <summary>Compare recovery options</summary>
        <form className="delivery-form" onSubmit={(event) => void preview(event)}>
          <label>Option<select value={kind} onChange={(event) => setKind(event.target.value as Scenario['kind'])}>
            {Object.entries(optionLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
          <label>Sprint task<select name="taskId" key={kind} required defaultValue=""><option value="">Choose a task</option>
            {current.filter((task) => task.status !== 'done' && (kind === 'defer' ? task.commitment === 'stretch' : kind === 'reassign' ? task.status === 'review' : task.estimateHours != null)).map((task) => <option key={task._id} value={task._id}>{task.title}</option>)}
          </select></label>
          {kind === 'split' && <>
            <label>Retained deliverable<input name="retainedTitle" required maxLength={160} /></label>
            <label>Retained hours<input name="retainedHours" required type="number" min="0.25" max="1000" step="any" /></label>
            <label>Deferred deliverable<input name="deferredTitle" required maxLength={160} /></label>
          </>}
          {kind === 'reassign' && <label>New reviewer<select name="userId" required defaultValue=""><option value="">Choose reviewer</option>
            {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
          <button className="button-secondary" disabled={busy}>Preview option</button>
        </form>
        <div className="delivery-options">{options.map(({ scenario, preview }) => <article key={preview.revision}>
          <h4>{optionLabel[scenario.kind]} · {preview.taskTitle}</h4>
          <p>{preview.assumption}</p>
          {preview.goal && <p>Goal to protect: {preview.goal}</p>}
          {scenario.kind === 'split' && <p>Keep {scenario.retainedTitle} ({estimateLabel(scenario.retainedHours)}). Defer {scenario.deferredTitle}.</p>}
          {scenario.kind === 'reassign' && scenario.userId && <p>Move review to {member(scenario.userId)}.</p>}
          <p>People over committed capacity: {preview.before.overloaded.length} → {preview.after.overloaded.length}. With stretch: {preview.before.overloaded.length + preview.before.stretchOverload.length} → {preview.after.overloaded.length + preview.after.stretchOverload.length}.</p>
          {[...new Set([...preview.before.people, ...preview.after.people].map(({ userId }) => userId))].map((userId) => {
            const after = preview.after.people.find((person) => person.userId === userId);
            const before = preview.before.people.find((person) => person.userId === userId);
            const beforeHours = (before?.committed ?? 0) + (before?.stretch ?? 0);
            const afterHours = (after?.committed ?? 0) + (after?.stretch ?? 0);
            if (beforeHours === afterHours) return null;
            return <p key={userId}>{member(userId)} · {estimateLabel(beforeHours)} → {estimateLabel(afterHours)} / {after?.hours == null ? 'unknown capacity' : estimateLabel(after.hours)}</p>;
          })}
          {preview.impactedIds.length > 0 && <p>Downstream tasks: {preview.impactedIds.map(taskName).join(', ')}</p>}
          <button className="button-primary" disabled={busy} onClick={() => void change({ action: 'apply', scenario, revision: preview.revision }, 'Recovery option applied.')}>Approve and apply</button>
        </article>)}</div>
      </details>
      <details className="board-disclosure">
        <summary>Close sprint</summary>
        <form className="delivery-form" onSubmit={(event) => submit(event, 'close', (fields) => ({ ...Object.fromEntries(fields), destinationId: fields.get('destinationId') || null }), 'Sprint closed and unfinished work moved.')}>
          <label>Goal outcome<select name="outcome" required defaultValue=""><option value="">Choose outcome</option><option value="met">Met</option><option value="partially-met">Partially met</option><option value="missed">Missed</option></select></label>
          <label>Move unfinished work to<select name="destinationId"><option value="">Backlog</option>
            {sprints.filter((item) => item._id !== sprint._id && item.status === 'planned').map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select></label>
          <label>Close notes<textarea name="notes" maxLength={2000} /></label>
          <button className="button-primary" disabled={busy}>Close sprint and move work</button>
        </form>
      </details>
    </>}
  </section>;
}
