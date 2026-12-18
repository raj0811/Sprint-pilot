'use client';

import { useState, type FormEvent } from 'react';
import type { Task } from '../task-board';

export type Member = { id: string; name: string };
export type Api = <T>(url: string, init?: RequestInit) => Promise<T>;

export function json(method: 'POST' | 'PATCH', data: unknown): RequestInit {
  return { method, body: JSON.stringify(data) };
}

export function rankedBacklog(tasks: Task[]) {
  return tasks.filter((task) => !task.sprintId && !task.parentTaskId).sort((a, b) =>
    (a.order ?? 0) - (b.order ?? 0) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a._id.localeCompare(b._id));
}

export function ProjectPlanning({ projectId, tasks, members, canEdit, api, refresh }: {
  projectId: string; tasks: Task[]; members: Member[]; canEdit: boolean; api: Api; refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dependent, setDependent] = useState('');
  const backlog = rankedBacklog(tasks);
  const projectPath = `/api/projects/${projectId}`;
  const names = new Map(tasks.map((task) => [task._id, task.title]));
  const selectedTask = tasks.find(({ _id }) => _id === dependent);

  async function save(path: string, method: 'POST' | 'PATCH', data: unknown, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(path, json(method, data));
      setNotice(message);
      await refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the change.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    if (await save(projectPath + '/tasks', 'POST', { title: values.get('title'), description: values.get('description'), sprintId: null }, 'Task added to backlog.')) form.reset();
  }

  function dependency(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void save(`${projectPath}/tasks/${dependent}/dependency`, 'PATCH', Object.fromEntries(values), 'Dependency saved.');
  }

  return <section className="board-panel delivery-panel" aria-label="Project planning">
    <details className="board-disclosure">
      <summary>Ranked backlog <span>{backlog.length} tasks</span></summary>
      {canEdit && <form className="delivery-form" onSubmit={(event) => void create(event)}>
        <label>Task title<input name="title" required maxLength={160} /></label>
        <label>Description<input name="description" maxLength={4000} /></label>
        <button className="button-primary" disabled={busy}>Add backlog task</button>
      </form>}
      {backlog.length ? <ol className="delivery-list">{backlog.map((task, index) => <li key={task._id}>
        <div><strong>{index + 1}. {task.title}</strong>{task.description && <p>{task.description}</p>}</div>
        {canEdit && <div className="project-heading-actions">
          <button className="button-secondary" disabled={busy || index === 0} aria-label={`Rank ${task.title} higher`} onClick={() => void save(projectPath + '/backlog/rank', 'POST', { taskId: task._id, direction: 'up' }, 'Backlog order saved.')}>Move up</button>
          <button className="button-secondary" disabled={busy || index === backlog.length - 1} aria-label={`Rank ${task.title} lower`} onClick={() => void save(projectPath + '/backlog/rank', 'POST', { taskId: task._id, direction: 'down' }, 'Backlog order saved.')}>Move down</button>
        </div>}
      </li>)}</ol> : <p>The backlog is empty.</p>}
    </details>
    <details className="board-disclosure">
      <summary>Task dependencies</summary>
      {tasks.length < 2 ? <p>Add at least two project tasks to link dependencies.</p> : <>
        <label className="delivery-field">Blocked task<select value={dependent} onChange={(event) => setDependent(event.target.value)}>
          <option value="">Choose a task</option>{tasks.map((task) => <option value={task._id} key={task._id}>{task.title}</option>)}
        </select></label>
        {selectedTask && <>
          <ul className="delivery-list">{(selectedTask.dependencies ?? []).map((edge) => <li key={edge.taskId}>
            <div><strong>{names.get(edge.taskId) ?? 'Unavailable task'}</strong><p>{members.find(({ id }) => id === edge.resolverId)?.name ?? 'Unavailable member'} · {edge.nextAction}</p></div>
            {canEdit && <button className="button-secondary" disabled={busy} onClick={() => void save(`${projectPath}/tasks/${dependent}/dependency`, 'PATCH', { taskId: edge.taskId, remove: true }, 'Dependency removed.')}>Remove link</button>}
          </li>)}</ul>
          <p>{tasks.filter((task) => task.dependencies?.some((edge) => edge.taskId === dependent)).map(({ title }) => title).join(', ') || 'No dependent tasks'} {tasks.some((task) => task.dependencies?.some((edge) => edge.taskId === dependent)) && 'depend on this task.'}</p>
          {canEdit && <form className="delivery-form" key={dependent} onSubmit={dependency}>
            <label>Blocked by<select name="taskId" required defaultValue=""><option value="">Choose prerequisite</option>
              {tasks.filter((task) => task._id !== dependent).map((task) => <option key={task._id} value={task._id}>{task.title}</option>)}
            </select></label>
            <label>Responsible for unblocking<select name="resolverId" required defaultValue=""><option value="">Choose a person</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></label>
            <label>Next action<input name="nextAction" required maxLength={400} /></label>
            <button className="button-primary" disabled={busy}>Save dependency</button>
          </form>}
        </>}
      </>}
    </details>
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
