"use client";

import { type DragEvent, type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plug } from 'lucide-react';
import { GoogleSprintExport } from './google-sprint-export';
import { ProjectPlanning } from './delivery/project-planning';
import { SprintPlanning } from './delivery/sprint-planning';
import { Bell, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronRight, Clock3, CornerUpLeft, GripVertical, LayoutDashboard, ListChecks, LogOut, MessageCircle, Moon, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Search, Send, Sparkles, Sun, Users, X } from 'lucide-react';
import { ImageGallery, type ImageAttachment } from './image-gallery';
import { ProjectSlackSettings } from './project-slack-settings';
import { ProjectLinks, type ProjectLink } from './project-links';
import { ProjectLogo, ProjectSettings } from './project-settings';
import { CanvasSection } from './canvases/canvas-section';
import { PlanningPanel, type PlanTarget, type PlanningResult } from './planning-panel';
import { WorkspaceSettings } from './workspace-settings';
import type { Workspace, WorkspaceRoster } from './workspace-types';
import type { ReactNode } from 'react';
import { TaskBoard, TaskStatusOptions, taskLane, TASK_DRAG_TYPE, type BoardWidths, type Task, type TaskComment } from './task-board';

type User = { id: string; email: string };
type FeatureComment = { authorName: string; body: string; createdAt: string };
type ProjectFeature = { _id: string; title: string; description: string; completed: boolean; comments: FeatureComment[] };
type Project = { _id: string; name: string; description: string; createdAt: string; features?: ProjectFeature[]; links?: ProjectLink[]; logo?: ImageAttachment };
type Sprint = { _id: string; projectId: string; name: string; goal: string; status: 'planned' | 'active' | 'completed'; startDate?: string; endDate?: string; images?: ImageAttachment[]; leaderId?: string };
type TaskPlacement = { projectId?: string; sprintId?: string; parentTaskId?: string | null; order?: number };
type Kind = 'project' | 'sprint' | 'edit-sprint' | 'edit-task-dates' | 'task' | 'subtask' | 'feature';

const THEME_KEY = 'sprintpilot-theme';
const THEME_EVENT = 'sprintpilot-theme-change';
const PROJECT_DRAG_TYPE = 'application/x-sprintpilot-project';
const SPRINT_DRAG_TYPE = 'application/x-sprintpilot-sprint';

function startDrag(event: DragEvent<HTMLElement>, type: string, id: string) {
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData(type, id);
  const row = event.currentTarget.closest('[data-drag-row]');
  if (row) {
    const bounds = row.getBoundingClientRect();
    event.dataTransfer.setDragImage(row, event.clientX - bounds.left, event.clientY - bounds.top);
  }
}

function leftDropTarget(event: DragEvent<HTMLElement>) {
  return !(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget);
}

function moveItem<T>(items: T[], from: number, to: number) {
  const ordered = [...items];
  ordered.splice(from, 1);
  ordered.splice(to, 0, items[from]);
  return ordered;
}

function projectOrderKey(userId: string) {
  return `sprintpilot-project-order:${userId}`;
}

function readProjectOrder(userId: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(projectOrderKey(userId)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function subscribeTheme(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

function getThemeSnapshot(): 'light' | 'dark' {
  return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
}

function getServerThemeSnapshot(): 'light' | 'dark' { return 'dark'; }

function compareTaskOrder(left: Task, right: Task) {
  return (left.order ?? 0) - (right.order ?? 0)
    || (left.createdAt ?? '').localeCompare(right.createdAt ?? '')
    || left.title.localeCompare(right.title);
}

function saveTheme(theme: 'light' | 'dark') {
  window.localStorage.setItem(THEME_KEY, theme);
  window.dispatchEvent(new Event(THEME_EVENT));
}

function TaskDiscussion({ task, onComment, readOnly = false }: { task: Task; readOnly?: boolean; onComment: (task: Task, body: string) => Promise<void> }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) return;
    setBusy(true); setError('');
    try {
      await onComment(task, draft.trim());
      setDraft('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add comment.');
    } finally { setBusy(false); }
  }

  return <section className="comments-panel" aria-label={`Comments for ${task.title}`}>
      <span className="comments-title">DISCUSSION <span>{task.comments?.length ?? 0}</span></span>
      {task.comments?.map((comment, index) => <article className="comment-item" key={`${comment.createdAt}-${index}`}><span className="comment-avatar">{comment.authorName.slice(0, 1).toUpperCase()}</span><div><strong>{comment.authorName}</strong><time>{new Date(comment.createdAt).toLocaleString()}</time><p>{comment.body}</p></div></article>)}
      {(!task.comments || task.comments.length === 0) && <p className="no-comments">No comments yet. Start the conversation.</p>}
      {!readOnly && <form className="comment-form" onSubmit={(event) => void submitComment(event)}><input aria-label="Write a comment" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Add a comment" maxLength={2000} required /><button className="comment-send" disabled={busy || !draft.trim()} aria-label="Send comment"><Send size={14} /></button></form>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>;
}

function TaskItem({
  task, subtasks, siblings, draggedTaskId, dropTarget, setDropTarget, onStatusChange, onComment, onAddSubtask, onDragTask, onDropTask, onShiftTask, onPromoteTask, onEditDates, canManage = true, statusAllowed = true, assignment, canComment = true,
}: {
  task: Task;
  canManage?: boolean;
  canComment?: boolean;
  statusAllowed?: boolean;
  assignment?: ReactNode;
  subtasks: Task[];
  siblings: Task[];
  draggedTaskId?: string;
  dropTarget: string;
  setDropTarget: (target: string) => void;
  onStatusChange: (task: Task, status: string) => Promise<void>;
  onComment: (task: Task, body: string) => Promise<void>;
  onAddSubtask?: (task: Task) => void;
  onDragTask: (task: Task | null) => void;
  onDropTask: (target: Task) => void;
  onShiftTask: (task: Task, siblings: Task[], delta: number) => void;
  onPromoteTask: (task: Task) => void;
  onEditDates?: (task: Task) => void;
}) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [error, setError] = useState('');

  return <div className="task-entry">
    <div
      data-drag-row
      className={`task-row ${draggedTaskId === task._id ? 'drag-source' : ''} ${dropTarget === `task:${task._id}` ? 'drag-target' : ''}`}
      onDragOver={(event) => {
        if (!draggedTaskId || draggedTaskId === task._id || !event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTarget(`task:${task._id}`);
      }}
      onDragLeave={(event) => { if (leftDropTarget(event)) setDropTarget(''); }}
      onDrop={(event) => {
        if (!draggedTaskId || event.dataTransfer.getData(TASK_DRAG_TYPE) !== draggedTaskId) return;
        event.preventDefault();
        event.stopPropagation();
        onDropTask(task);
      }}
    >
      {canManage && <button className="task-drag-handle" draggable onDragStart={(event) => { startDrag(event, TASK_DRAG_TYPE, task._id); onDragTask(task); }} onDragEnd={() => { onDragTask(null); setDropTarget(''); }} title={`Drag ${task.title}`} aria-label={`Drag ${task.title}`}><GripVertical size={15} /></button>}
      <span className={`task-check ${task.status === 'done' ? 'task-done' : ''}`}>{task.status === 'done' && <Check size={11} />}</span>
      <div className="task-info"><strong>{task.title}</strong><span>{task.description || 'No description added.'}</span>
        {(task.startDate || task.endDate || task.dueDate) && <span>{task.startDate?.slice(0, 10) ?? 'Start unset'} to {(task.endDate ?? task.dueDate)?.slice(0, 10) ?? 'End unset'}</span>}
        {canManage && onEditDates && <button type="button" className="text-action" onClick={() => onEditDates(task)} aria-label={`Edit dates for ${task.title}`}>Edit dates</button>}
      </div>
      <select disabled={!statusAllowed} className={`task-status-select status-value-${task.status}`} aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => void onStatusChange(task, event.target.value).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not update status.'))}><TaskStatusOptions current={task.status} /></select>
      {assignment}
      <span className={`priority priority-${task.priority}`}>{task.priority}</span>
      {onAddSubtask && <button className="icon-button add-subtask" title={`Add subtask to ${task.title}`} aria-label={`Add subtask to ${task.title}`} onClick={() => onAddSubtask(task)}><Plus size={14} /></button>}
      {canManage && <div className="task-order-controls" aria-label={`Reorder ${task.title}`}>
        <button className="icon-button" title="Move up" aria-label={`Move ${task.title} up`} disabled={siblings.findIndex((sibling) => sibling._id === task._id) <= 0} onClick={() => onShiftTask(task, siblings, -1)}><ArrowUp size={13} /></button>
        <button className="icon-button" title="Move down" aria-label={`Move ${task.title} down`} disabled={siblings.findIndex((sibling) => sibling._id === task._id) === siblings.length - 1} onClick={() => onShiftTask(task, siblings, 1)}><ArrowDown size={13} /></button>
        {task.parentTaskId && <button className="icon-button" title="Move out of parent task" aria-label={`Promote ${task.title} to a task`} onClick={() => onPromoteTask(task)}><CornerUpLeft size={13} /></button>}
      </div>}
      <button className={`icon-button comment-toggle ${commentsOpen ? 'comment-open' : ''}`} title={`Comments for ${task.title}`} aria-label={`Comments for ${task.title}`} onClick={() => setCommentsOpen((open) => !open)}><MessageCircle size={15} /><span>{task.comments?.length ?? 0}</span></button>
    </div>
    {subtasks.length > 0 && <div className="subtask-list">{subtasks.map((subtask) => <TaskItem key={subtask._id} task={subtask} subtasks={[]} siblings={subtasks} draggedTaskId={draggedTaskId} dropTarget={dropTarget} setDropTarget={setDropTarget} onStatusChange={onStatusChange} onComment={onComment} onDragTask={onDragTask} onDropTask={onDropTask} onShiftTask={onShiftTask} onPromoteTask={onPromoteTask} />)}</div>}
    {error && <p className="task-action-error" role="alert">{error}</p>}
    {commentsOpen && <TaskDiscussion readOnly={!canComment} task={task} onComment={onComment} />}
  </div>;
}

function TaskDescription({ description, onSave, readOnly = false }: { description: string; onSave: (value: string) => Promise<void>; readOnly?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(String(new FormData(event.currentTarget).get('description') ?? ''));
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the description.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="board-panel task-description">
    <div className="board-panel-heading"><h2>Description</h2>
      {!editing && !readOnly && <button type="button" className="button-secondary" onClick={() => setEditing(true)}><Pencil size={14} /> {description ? 'Edit' : 'Add description'}</button>}
    </div>
    {editing ? <form className="auth-form" onSubmit={(event) => void save(event)}>
      <textarea name="description" aria-label="Task description" defaultValue={description} maxLength={4000} rows={5} autoFocus />
      <div className="task-detail-actions">
        <button type="button" className="button-secondary" disabled={saving} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
        <button className="button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save description'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form> : <p>{description || 'No description yet.'}</p>}
  </section>;
}

function FeatureItem({ feature, onToggle, onComment, readOnly }: {
  readOnly: boolean;
  feature: ProjectFeature;
  onToggle: (feature: ProjectFeature, completed: boolean) => Promise<void>;
  onComment: (feature: ProjectFeature, body: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) return;
    setBusy(true); setError('');
    try {
      await onComment(feature, draft.trim());
      setDraft('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add feature comment.');
    } finally { setBusy(false); }
  }

  return <article className={`feature-item ${feature.completed ? 'feature-complete' : ''}`}>
    <label className="feature-main"><input type="checkbox" checked={feature.completed} disabled={readOnly} onChange={(event) => void onToggle(feature, event.target.checked).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not update feature.'))} /><span className="feature-copy"><strong>{feature.title}</strong>{feature.description && <span>{feature.description}</span>}</span></label>
    <button className={`feature-comments-button ${open ? 'is-open' : ''}`} onClick={() => setOpen((current) => !current)} aria-label={`Comments on ${feature.title}`}><MessageCircle size={14} /><span>{feature.comments?.length ?? 0}</span></button>
    {error && !open && <p className="feature-error" role="alert">{error}</p>}
    {open && <div className="feature-discussion">
      {(feature.comments ?? []).map((comment, index) => <div className="feature-comment" key={`${comment.createdAt}-${index}`}><strong>{comment.authorName}</strong><time>{new Date(comment.createdAt).toLocaleString()}</time><p>{comment.body}</p></div>)}
      {(!feature.comments || feature.comments.length === 0) && <p className="no-comments">No feature comments yet.</p>}
      {!readOnly && <form className="comment-form" onSubmit={(event) => void submit(event)}><input value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`Add comment to ${feature.title}`} placeholder="Discuss this feature" maxLength={2000} required /><button className="comment-send" disabled={busy || !draft.trim()} aria-label="Send feature comment"><Send size={14} /></button></form>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>}
  </article>;
}

export function Dashboard({ workspace, workspaces, onWorkspaceChange, invitation }: {
  workspace: Workspace;
  workspaces: Workspace[];
  onWorkspaceChange: (id: string) => void;
  invitation?: ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const isOwner = workspace.role === 'owner';
  const [roster, setRoster] = useState<WorkspaceRoster>({ teams: [], members: [] });
  const [showTeams, setShowTeams] = useState(false);
  const [slackPanel, setSlackPanel] = useState<{ projectId: string; feedback: string } | null>(null);
  const [slackReturnError, setSlackReturnError] = useState(false);
  const [showSharing, setShowSharing] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectOrder, setProjectOrder] = useState<string[]>([]);
  const [draggedProjectId, setDraggedProjectId] = useState('');
  const [projectOrderStatus, setProjectOrderStatus] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  const [canvasVersion, setCanvasVersion] = useState(0);
  const [movingTask, setMovingTask] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [view, setView] = useState<'overview' | 'project'>('overview');
  const [loadedSprints, setSprints] = useState<Sprint[]>([]);
  const [draggedSprintId, setDraggedSprintId] = useState('');
  const [savingSprintOrder, setSavingSprintOrder] = useState(false);
  const [editingTaskDates, setEditingTaskDates] = useState<Task | null>(null);
  const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
  const [allSprints, setAllSprints] = useState<Sprint[]>([]);
  const [selectedSprintId, setSelectedSprintId] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [focusedTaskId, setFocusedTaskId] = useState('');
  const taskSearchRef = useRef<HTMLInputElement>(null);
  const [newTaskStatus, setNewTaskStatus] = useState<ReturnType<typeof taskLane>>('todo');
  const [taskSearch, setTaskSearch] = useState({ sprintId: '', value: '' });
  const [boardWidths, setBoardWidths] = useState<BoardWidths>([1, 1, 1]);
  const statusSaves = useRef(new Set<string>());
  const [draggedTask, setDraggedTask] = useState<Task | null>(null);
  const [dropTarget, setDropTarget] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [parentTaskId, setParentTaskId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dashboardRef = useRef<HTMLElement>(null);
  const dragPositions = useRef(new WeakMap<HTMLElement, { left: number; top: number }>());
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
  const sprints = useMemo(() => loadedSprints.filter((sprint) => sprint.projectId === selectedId), [loadedSprints, selectedId]);

  useLayoutEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const positions = dragPositions.current;
    dashboardRef.current?.querySelectorAll<HTMLElement>('[data-drag-row]').forEach((row) => {
      const next = { left: row.offsetLeft, top: row.offsetTop };
      const previous = positions.get(row);
      positions.set(row, next);
      if (!previous || reducedMotion) return;
      const x = previous.left - next.left;
      const y = previous.top - next.top;
      if (x || y) row.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], {
        duration: 190, easing: 'cubic-bezier(.2,.75,.25,1)',
      });
    });
  }, [projectOrder, loadedSprints, tasks, selectedId, selectedSprintId, view, loading]);

  const orderedProjects = useMemo(() => {
    const positions = new Map(projectOrder.map((id, index) => [id, index]));
    return [...projects].sort((left, right) =>
      (positions.get(left._id) ?? projectOrder.length) - (positions.get(right._id) ?? projectOrder.length),
    );
  }, [projectOrder, projects]);

  function reorderProject(sourceId: string, targetIndex: number) {
    const ids = orderedProjects.map((project) => project._id);
    const sourceIndex = ids.indexOf(sourceId);
    if (!user || sourceIndex < 0 || targetIndex < 0 || targetIndex >= ids.length || sourceIndex === targetIndex) return;
    const orderedIds = moveItem(ids, sourceIndex, targetIndex);
    setProjectOrder(orderedIds);
    const message = `${orderedProjects[sourceIndex].name} moved to position ${targetIndex + 1} of ${ids.length}.`;
    try {
      window.localStorage.setItem(projectOrderKey(isOwner ? user.id : `${user.id}:${workspace.id}`), JSON.stringify(orderedIds));
      setProjectOrderStatus(message);
    } catch {
      setProjectOrderStatus(`${message} The order could not be saved in this browser.`);
    }
  }

  const selected = projects.find((project) => project._id === selectedId);
  const canManage = isOwner || workspace.role === 'editor' || Boolean(selected && workspace.projectAccess?.[selected._id] === 'editor');
  const canComment = canManage || workspace.role === 'member';
  const listedProjectMembers = roster.members.filter((member) => member.role !== 'project' || (selected && member.projectAccess?.[selected._id]));
  const self = user && { id: user.id, name: 'You' };
  const projectMembers = isOwner && self
    ? [self, ...listedProjectMembers.filter((member) => member.id !== self.id)]
    : listedProjectMembers;
  const planningMembers = projectMembers.some((member) => member.id === workspace.id)
    ? projectMembers : [{ id: workspace.id, name: workspace.name }, ...projectMembers];
  const editingProject = projects.find((project) => project._id === editingProjectId);
  const projectFeatures = selected?.features ?? [];
  const completedFeatures = projectFeatures.filter((feature) => feature.completed).length;
  const selectedSprint = sprints.find((sprint) => sprint._id === selectedSprintId);
  const memberName = (id?: string) => id && id === user?.id ? 'You' : roster.members.find((member) => member.id === id)?.name;
  const statusAllowed = (task: Task) => canManage || Boolean(workspace.role === 'member' && user && (task.assigneeIds?.includes(user.id) || user.id === selectedSprint?.leaderId));
  const completedSprintCount = allSprints.filter((sprint) => sprint.status === 'completed').length;
  const completedFeatureCount = projects.reduce((total, project) =>
    total + (project.features?.filter((feature) => feature.completed).length ?? 0), 0);
  const totalFeatures = projects.reduce((total, project) => total + (project.features?.length ?? 0), 0);
  const visibleTasks = useMemo(() => tasks.filter((task) => task.sprintId === selectedSprintId).sort(compareTaskOrder), [tasks, selectedSprintId]);
  const roots = useMemo(() => visibleTasks.filter((task) => !task.parentTaskId), [visibleTasks]);
  const focusedTask = roots.find((task) => task._id === focusedTaskId);
  const focusedSubtasks = focusedTask ? visibleTasks.filter((task) => task.parentTaskId === focusedTask._id) : [];
  const doneCount = roots.filter((task) => taskLane(task.status) === 'done').length;
  const inProgressCount = roots.filter((task) => taskLane(task.status) === 'progress').length;
  const donePercent = roots.length ? Math.round(doneCount / roots.length * 100) : 0;
  const startedPercent = roots.length ? Math.round((doneCount + inProgressCount) / roots.length * 100) : 0;

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && taskSearchRef.current) {
        event.preventDefault();
        taskSearchRef.current.focus();
      }
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const sprintQuery = selectedSprint && taskSearch.sprintId === selectedSprint._id ? taskSearch.value : '';
  function searchSprint(value: string) {
    if (selectedSprint) setTaskSearch({ sprintId: selectedSprint._id, value });
  }

  const sprintSearch = view === 'project' && selectedSprint && !focusedTask && (
    <label className="kanban-search sidebar-task-search">
      <Search size={16} aria-hidden="true" /><span className="sr-only">Search sprint tasks</span>
      <input ref={taskSearchRef} type="search" value={sprintQuery} placeholder="Search sprint tasks" onChange={(event) => searchSprint(event.target.value)} />
      <kbd aria-hidden="true">Ctrl K</kbd>
    </label>
  );

  const api = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const headers = new Headers(init?.headers);
    headers.set('X-Workspace-Id', workspace.id);
    if (!(init?.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const accessToken = window.localStorage.getItem('sprintpilot_access_token');
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const response = await fetch(url, { ...init, headers });
    const body = await response.json().catch(() => ({})) as { message?: string | string[] };
    if (!response.ok) {
      if (response.status === 401) {
        window.localStorage.removeItem('sprintpilot_access_token');
        router.replace('/login');
      }
      throw new Error(Array.isArray(body.message) ? body.message.join(', ') : body.message ?? 'Something went wrong.');
    }
    return body as T;
  }, [router, workspace.id]);

  const refreshRoster = useCallback(async () => {
    setRoster(await api<WorkspaceRoster>('/api/workspaces/current'));
  }, [api]);

  const deliveryProject = useRef(selectedId);
  useLayoutEffect(() => { deliveryProject.current = selectedId; }, [selectedId]);

  async function refreshDelivery() {
    const [nextTasks, nextSprints] = await Promise.all([
      api<Task[]>(`/api/projects/${selectedId}/tasks`),
      api<Sprint[]>(`/api/projects/${selectedId}/sprints`),
    ]);
    if (deliveryProject.current !== selectedId) return;
    setTasks(nextTasks);
    setSprints(nextSprints);
    setAllSprints((current) => [...current.filter((item) => item.projectId !== selectedId), ...nextSprints]);
  }

  async function assignTask(task: Task, assigneeIds: string[]) {
    setError('');
    setSavingAssignment(true);
    try {
      const updated = await api<Task>(`/api/projects/${selectedId}/tasks/${task._id}/assignee`, {
        method: 'PATCH', body: JSON.stringify({ assigneeIds }),
      });
      setTasks((current) => current.map((item) => item._id === task._id ? { ...item, assigneeIds: updated.assigneeIds } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not assign the task.');
    } finally {
      setSavingAssignment(false);
    }
  }

  async function assignLeader(sprint: Sprint, leaderId: string) {
    setError('');
    setSavingAssignment(true);
    try {
      const updated = await api<Sprint>(`/api/projects/${sprint.projectId}/sprints/${sprint._id}/leader`, {
        method: 'PATCH', body: JSON.stringify({ leaderId: leaderId || null }),
      });
      setSprints((current) => current.map((item) => item._id === sprint._id ? { ...item, leaderId: updated.leaderId } : item));
      setAllSprints((current) => current.map((item) => item._id === sprint._id ? { ...item, leaderId: updated.leaderId } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not assign the sprint leader.');
    } finally {
      setSavingAssignment(false);
    }
  }

  function openTaskDates(task: Task) {
    setError('');
    setEditingTaskDates(task);
    setKind('edit-task-dates');
  }

  function assignmentSelect(task: Task) {
    const selected = task.assigneeIds ?? [];
    const names = selected.map(memberName).filter(Boolean).join(', ');
    if (!isOwner) return <span className="attachment-note">{names || 'Unassigned'}</span>;
    return <details className="workspace-assignment">
      <summary title={names || undefined} aria-label={names ? `Assignees for ${task.title}: ${names}` : `Assign ${task.title}`}>{names || 'Assign task'}</summary>
      <div className="workspace-assignment-options" role="group" aria-label={`Assignees for ${task.title}`}>
        <button type="button" className="text-action" disabled={savingAssignment || !projectMembers.length} onClick={() => void assignTask(task, projectMembers.map((member) => member.id))}>Assign everyone</button>
        {selected.length > 0 && <button type="button" className="text-action" disabled={savingAssignment} onClick={() => void assignTask(task, [])}>Clear</button>}
        {projectMembers.map((member) => <label key={member.id}>
          <input type="checkbox" checked={selected.includes(member.id)} disabled={savingAssignment} onChange={(event) => {
            const eligible = projectMembers.filter(({ id }) => selected.includes(id) && id !== member.id).map(({ id }) => id);
            const ids = event.target.checked ? [...eligible, member.id] : eligible;
            void assignTask(task, ids);
          }} /> {member.name}
        </label>)}
      </div>
    </details>;
  }

  async function reorderSprints(sourceId: string, targetIndex: number) {
    const from = sprints.findIndex((sprint) => sprint._id === sourceId);
    if (savingSprintOrder || from < 0 || targetIndex < 0 || targetIndex >= sprints.length || from === targetIndex) return;
    const projectId = selectedId;
    const ordered = moveItem(sprints, from, targetIndex);
    setSavingSprintOrder(true);
    setError('');
    setSprints(ordered);
    try {
      const saved = await api<Sprint[]>(`/api/projects/${projectId}/sprints/order`, {
        method: 'PATCH',
        body: JSON.stringify({ sprintIds: ordered.map((sprint) => sprint._id) }),
      });
      setSprints((current) => current[0]?.projectId === projectId ? saved : current);
      setProjectOrderStatus(`${sprints[from].name} moved to position ${targetIndex + 1} of ${sprints.length}.`);
    } catch (cause) {
      setSprints((current) => current === ordered ? sprints : current);
      setError(cause instanceof Error ? cause.message : 'Could not reorder sprints.');
    } finally {
      setSavingSprintOrder(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const identity = await api<User>('/api/auth/me');
        if (cancelled) return;
        setUser(identity);
        setProjectOrder(readProjectOrder(isOwner ? identity.id : `${identity.id}:${workspace.id}`));
        const [projectList] = await Promise.all([api<Project[]>('/api/projects'), refreshRoster()]);
        if (cancelled) return;
        setProjects(projectList);
        const route = new URL(window.location.href);
        const requested = projectList.find((project) => project._id === route.searchParams.get('project'));
        if (requested) {
          setSelectedId(requested._id);
          setSelectedSprintId(route.searchParams.get('sprint') ?? '');
          setFocusedTaskId(route.searchParams.get('task') ?? '');
          setView('project');
          const feedback = route.searchParams.get('slack');
          if (feedback && isOwner) setSlackPanel({ projectId: requested._id, feedback });
        } else {
          setSelectedId((current) => projectList.some((project) => project._id === current) ? current : projectList[0]?._id ?? '');
          if (route.searchParams.has('slack')) setSlackReturnError(true);
        }
        for (const key of ['workspace', 'project', 'sprint', 'task', 'slack']) route.searchParams.delete(key);
        if (route.href !== window.location.href) window.history.replaceState(window.history.state, '', route);

        const sprintGroups = await Promise.all(projectList.map(async (project) => {
          const projectSprints = await api<Sprint[]>(`/api/projects/${project._id}/sprints`);
          return projectSprints.map((sprint) => ({ ...sprint, projectId: project._id }));
        }));
        if (!cancelled) setAllSprints(sprintGroups.flat());
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load your workspace.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [api, refreshRoster, isOwner, workspace.id]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    Promise.all([
      api<Sprint[]>(`/api/projects/${selectedId}/sprints`),
      api<Task[]>(`/api/projects/${selectedId}/tasks`),
    ]).then(([nextSprints, nextTasks]) => {
      if (!cancelled) {
        setError('');
        setSprints(nextSprints);
        setSelectedSprintId((current) => nextSprints.some((sprint) => sprint._id === current) ? current : nextSprints.find((sprint) => sprint.status === 'active')?._id ?? nextSprints[0]?._id ?? '');
        setTasks(nextTasks);
      }
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load project details.');
    });
    return () => { cancelled = true; };
  }, [selectedId, api]);

  async function logout() {
    window.localStorage.removeItem('sprintpilot_access_token');
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  function planApplied(result: PlanningResult) {
    setPlanning(null);
    setKind(null);
    setEditingSprint(null);
    setError('');
    void Promise.all([
      api<Project[]>('/api/projects'),
      api<Sprint[]>(`/api/projects/${result.projectId}/sprints`),
      api<Task[]>(`/api/projects/${result.projectId}/tasks`),
    ]).then(([nextProjects, nextSprints, nextTasks]) => {
      setProjects(nextProjects);
      setAllSprints((current) => [
        ...current.filter((sprint) => sprint.projectId !== result.projectId),
        ...nextSprints,
      ]);
      setSprints(nextSprints);
      setTasks(nextTasks);
      setSelectedId(result.projectId);
      setSelectedSprintId(result.sprintId ?? nextSprints[0]?._id ?? '');
      setFocusedTaskId(result.taskId ?? '');
      setView('project');
      setCanvasVersion((version) => version + 1);
    }).catch(() => setError('The plan was saved, but the dashboard could not refresh. Reload to see the changes.'));
  }

  async function createItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      if (kind === 'project') {
        const created = await api<Project>('/api/projects', { method: 'POST', body: JSON.stringify(data) });
        if (!created || typeof created._id !== 'string' || !created._id) {
          throw new Error('The backend created the project but did not return its identifier.');
        }
        setProjects((current) => [created, ...current.filter((project) => project._id !== created._id)]);
        setSelectedId(created._id);
        setView('project');
        setSprints([]);
        setSelectedSprintId('');
        setTasks([]);
      } else if (kind === 'edit-sprint' && editingSprint) {
        const updated = await api<Sprint>(`/api/projects/${editingSprint.projectId}/sprints/${editingSprint._id}`, {
          method: 'PATCH', body: JSON.stringify(data),
        });
        setSprints((current) => current.map((sprint) => sprint._id === updated._id ? updated : sprint));
        setAllSprints((current) => current.map((sprint) => sprint._id === updated._id ? { ...sprint, ...updated } : sprint));
        setEditingSprint(null);
      } else if (selectedId && kind === 'sprint') {
        const created = await api<Sprint>(`/api/projects/${selectedId}/sprints`, { method: 'POST', body: JSON.stringify(data) });
        if (!created || typeof created._id !== 'string' || !created._id) {
          throw new Error('The backend did not return the saved sprint.');
        }
        setSprints((current) => [created, ...current.filter((sprint) => sprint._id !== created._id)]);
        setSelectedSprintId(created._id);
        if (selected) setAllSprints((current) => [{ ...created, projectId: selected._id }, ...current.filter((sprint) => sprint._id !== created._id)]);
      } else if (kind === 'edit-task-dates' && editingTaskDates) {
        const updated = await api<Task>(`/api/projects/${selectedId}/tasks/${editingTaskDates._id}`, {
          method: 'PATCH', body: JSON.stringify(data),
        });
        setTasks((current) => current.map((task) => task._id === updated._id ? updated : task));
        setEditingTaskDates(null);
      } else if (selectedId && (kind === 'task' || kind === 'subtask')) {
        const placement = kind === 'subtask' ? { parentTaskId } : selectedSprint && { sprintId: selectedSprint._id };
        if (!placement) throw new Error('Open a sprint to create a task.');
        const payload = { ...data, ...placement };
        await api<Task>(`/api/projects/${selectedId}/tasks`, { method: 'POST', body: JSON.stringify(payload) });
        setTasks(await api<Task[]>(`/api/projects/${selectedId}/tasks`));
      } else if (selectedId && kind === 'feature') {
        const feature = await api<ProjectFeature>(`/api/projects/${selectedId}/features`, { method: 'POST', body: JSON.stringify(data) });
        setProjects((current) => current.map((project) => project._id === selectedId ? { ...project, features: [feature, ...(project.features ?? [])] } : project));
      }
      setKind(null); setParentTaskId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save item.');
    } finally { setBusy(false); }
  }

  async function changeTaskStatus(task: Task, status: string) {
    if (status === task.status || statusSaves.current.has(task._id)) return;
    statusSaves.current.add(task._id);
    setTasks((current) => current.map((item) => item._id === task._id ? { ...item, status } : item));
    try {
      const updated = await api<Task>(`/api/projects/${selectedId}/tasks/${task._id}`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      setTasks((current) => current.map((item) => item._id === task._id ? { ...item, status: updated.status } : item));
    } catch (cause) {
      setTasks((current) => current.map((item) => item._id === task._id ? { ...item, status: task.status } : item));
      throw cause;
    } finally {
      statusSaves.current.delete(task._id);
    }
  }

  function updateBoardStatus(task: Task, status: string) {
    setError('');
    void changeTaskStatus(task, status).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Could not change task status.');
    });
  }

  async function saveTaskDescription(task: Task, description: string) {
    const updated = await api<Task>(`/api/projects/${selectedId}/tasks/${task._id}`, {
      method: 'PATCH', body: JSON.stringify({ description }),
    });
    setTasks((current) => current.map((item) => item._id === task._id ? { ...item, description: updated.description } : item));
  }

  async function addProjectLink(projectId: string, link: Omit<ProjectLink, '_id'>) {
    const saved = await api<ProjectLink>(`/api/projects/${projectId}/links`, {
      method: 'POST', body: JSON.stringify(link),
    });
    setProjects((current) => current.map((project) => project._id === projectId
      ? { ...project, links: [...(project.links ?? []), saved] }
      : project));
  }

  async function updateProjectLink(projectId: string, linkId: string, link: Omit<ProjectLink, '_id'>) {
    const saved = await api<ProjectLink>(`/api/projects/${projectId}/links/${linkId}`, {
      method: 'PATCH', body: JSON.stringify(link),
    });
    setProjects((current) => current.map((project) => project._id === projectId
      ? { ...project, links: project.links?.map((item) => item._id === saved._id ? saved : item) }
      : project));
  }

  async function removeProjectLink(projectId: string, linkId: string) {
    await api<void>(`/api/projects/${projectId}/links/${linkId}`, { method: 'DELETE' });
    setProjects((current) => current.map((project) => project._id === projectId
      ? { ...project, links: project.links?.filter((link) => link._id !== linkId) }
      : project));
  }

  async function saveProjectSettings(id: string, data: Record<string, FormDataEntryValue>) {
    const { name, description } = await api<Project>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
    setProjects((current) => current.map((project) => project._id === id ? { ...project, name, description } : project));
  }

  async function saveProjectLogo(id: string, file: File) {
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image up to 5 MB.');
    const form = new FormData();
    form.set('image', file);
    const logo = await api<ImageAttachment>(`/api/projects/${id}/logo`, { method: 'POST', body: form });
    setProjects((current) => current.map((project) => project._id === id ? { ...project, logo } : project));
  }

  async function deleteProject(id: string) {
    await api<void>(`/api/projects/${id}`, { method: 'DELETE' });
    setProjects((current) => current.filter((project) => project._id !== id));
    setSprints((current) => current.filter((sprint) => sprint.projectId !== id));
    setAllSprints((current) => current.filter((sprint) => sprint.projectId !== id));
    if (selectedId === id) {
      setSelectedId('');
      setSelectedSprintId('');
      setFocusedTaskId('');
      setTasks([]);
      setView('overview');
    }
    setEditingProjectId('');
  }

  async function attachImage(collection: 'sprints' | 'tasks', id: string, file: File) {
    const form = new FormData();
    form.append('image', file);
    const image = await api<ImageAttachment>(`/api/projects/${selectedId}/${collection}/${id}/images`, { method: 'POST', body: form });
    function append<T extends { _id: string; images?: ImageAttachment[] }>(item: T): T {
      return item._id === id ? { ...item, images: [...(item.images ?? []), image] } : item;
    }
    if (collection === 'tasks') setTasks((current) => current.map(append));
    else {
      setSprints((current) => current.map(append));
      setAllSprints((current) => current.map(append));
    }
  }

  async function moveTaskPlacement(task: Task, placement: TaskPlacement) {
    setError('');
    const updated = await api<Task>(`/api/projects/${selectedId}/tasks/${task._id}`, {
      method: 'PATCH', body: JSON.stringify(placement),
    });
    if (placement.projectId && placement.projectId !== selectedId) {
      setTasks([]);
      setSelectedId(placement.projectId);
      setSelectedSprintId(placement.sprintId ?? '');
      setView('project');
      setDraggedTask(null);
      return;
    }
    setTasks((current) => current.map((item) => item._id === updated._id ? updated :
      item.parentTaskId === updated._id ? { ...item, sprintId: updated.sprintId } : item));
    try {
      setTasks(await api<Task[]>(`/api/projects/${selectedId}/tasks`));
    } catch {
      setError('The task moved, but the dashboard could not refresh.');
    }
    setDraggedTask(null);
  }

  async function moveFocusedTask(task: Task, sprintId: string) {
    if (movingTask || sprintId === task.sprintId) return;
    setMovingTask(true);
    try {
      await moveTaskPlacement(task, { sprintId });
      setSelectedSprintId(sprintId);
      setProjectOrderStatus('Task and its subtasks moved to the selected sprint.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move the task.');
    } finally {
      setMovingTask(false);
    }
  }

  async function shiftTask(task: Task, siblings: Task[], delta: number) {
    const ordered = [...siblings].sort(compareTaskOrder);
    const currentIndex = ordered.findIndex((sibling) => sibling._id === task._id);
    const targetIndex = currentIndex + delta;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= ordered.length) return;
    const [moving] = ordered.splice(currentIndex, 1);
    ordered.splice(targetIndex, 0, moving!);
    setError('');
    try {
      await Promise.all(ordered.map((item, index) => api<Task>(`/api/projects/${selectedId}/tasks/${item._id}`, {
        method: 'PATCH', body: JSON.stringify({ order: index }),
      })));
      setTasks(await api<Task[]>(`/api/projects/${selectedId}/tasks`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reorder tasks.');
    }
  }

  async function dropTaskOnTask(target: Task) {
    const source = draggedTask;
    setDraggedTask(null);
    setDropTarget('');
    if (!source || source._id === target._id) return;

    if (source.sprintId === target.sprintId && source.parentTaskId === target.parentTaskId) {
      const siblings = source.parentTaskId
        ? visibleTasks.filter((task) => task.parentTaskId === source.parentTaskId)
        : roots;
      const ordered = [...siblings].sort(compareTaskOrder);
      const from = ordered.findIndex((task) => task._id === source._id);
      const to = ordered.findIndex((task) => task._id === target._id);
      if (from < 0 || to < 0) return;
      const [moving] = ordered.splice(from, 1);
      ordered.splice(to, 0, moving!);
      try {
        await Promise.all(ordered.map((task, index) => api<Task>(`/api/projects/${selectedId}/tasks/${task._id}`, {
          method: 'PATCH', body: JSON.stringify({ order: index }),
        })));
        setTasks(await api<Task[]>(`/api/projects/${selectedId}/tasks`));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not reorder tasks.');
      }
      return;
    }

    if (target.parentTaskId) {
      setError('Drop a task on a top-level task to make it a subtask.');
      return;
    }
    try {
      await moveTaskPlacement(source, { sprintId: target.sprintId, parentTaskId: target._id });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move task.');
    }
  }

  async function moveTaskToSprint(task: Task, sprint: Sprint) {
    try {
      await moveTaskPlacement(task, {
        sprintId: sprint._id,
        ...(task.parentTaskId ? { parentTaskId: null } : {}),
      });
      setDraggedTask(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move task to sprint.');
    }
  }

  async function moveTaskToProject(task: Task, project: Project) {
    if (project._id === selectedId) return;
    const destinationSprint = allSprints
      .filter((sprint) => sprint.projectId === project._id)
      .sort((left, right) => Number(right.status === 'active') - Number(left.status === 'active'))[0];
    if (!destinationSprint) {
      setDraggedTask(null);
      setError(`${project.name} needs a sprint before tasks can be moved there.`);
      return;
    }
    try {
      await moveTaskPlacement(task, {
        projectId: project._id,
        sprintId: destinationSprint._id,
        parentTaskId: null,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move task to project.');
    }
  }

  async function promoteTask(task: Task) {
    try {
      await moveTaskPlacement(task, { sprintId: task.sprintId, parentTaskId: null });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move subtask.');
    }
  }

  async function addTaskComment(task: Task, body: string) {
    await api<TaskComment>(`/api/projects/${selectedId}/tasks/${task._id}/comments`, {
      method: 'POST', body: JSON.stringify({ body }),
    });
    setTasks(await api<Task[]>(`/api/projects/${selectedId}/tasks`));
  }

  async function toggleFeature(feature: ProjectFeature, completed: boolean) {
    const updated = await api<ProjectFeature>(`/api/projects/${selectedId}/features/${feature._id}`, {
      method: 'PATCH', body: JSON.stringify({ completed }),
    });
    setProjects((current) => current.map((project) => project._id === selectedId
      ? { ...project, features: (project.features ?? []).map((item) => item._id === updated._id ? updated : item) }
      : project));
  }

  async function addFeatureComment(feature: ProjectFeature, body: string) {
    const comment = await api<FeatureComment>(`/api/projects/${selectedId}/features/${feature._id}/comments`, {
      method: 'POST', body: JSON.stringify({ body }),
    });
    setProjects((current) => current.map((project) => project._id === selectedId
      ? { ...project, features: (project.features ?? []).map((item) => item._id === feature._id ? { ...item, comments: [...(item.comments ?? []), comment] } : item) }
      : project));
  }

  if (loading) return <main className="dashboard-loading"><span className="loader" /> Loading your workspace</main>;

  return (
    <main ref={dashboardRef} className={`workspace ${theme === 'dark' ? 'theme-dark' : ''} ${sidebarCollapsed ? 'workspace-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-heading">
          <a href="/dashboard" className="brand-mark" aria-label="SprintPilot AI">
            <span className="brand-icon"><Sparkles size={16} /></span><span className="sidebar-brand-name">SprintPilot</span>
          </a>
          <button type="button" className="icon-button sidebar-toggle" aria-controls="sidebar-navigation"
            aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
        {!sidebarCollapsed && sprintSearch}
        <div id="sidebar-navigation" className="sidebar-navigation">
          <button className={`side-link ${view === 'overview' ? 'side-link-active' : ''}`} aria-current={view === 'overview' ? 'page' : undefined} aria-label="Overview" title="Overview" onClick={() => setView('overview')}>
            <LayoutDashboard size={16} /><span>Overview</span>
          </button>
          <div className="side-section-head"><span className="side-label">PROJECTS</span>{isOwner && <button className="icon-button" onClick={() => setKind('project')} aria-label="Create project" title="Create project"><Plus size={16} /></button>}</div>
          <nav className="project-nav" aria-label="Projects">
          {orderedProjects.map((project, index) => (
            <div
              key={project._id}
              data-drag-row
              className={`project-nav-row ${draggedProjectId === project._id ? 'drag-source' : ''} ${dropTarget === `project:${project._id}` ? 'drag-target' : ''}`}
              onDragOver={(event) => {
                const projectDrag = draggedProjectId && draggedProjectId !== project._id && event.dataTransfer.types.includes(PROJECT_DRAG_TYPE);
                const taskDrag = isOwner && draggedTask && event.dataTransfer.types.includes(TASK_DRAG_TYPE);
                if (!projectDrag && !taskDrag) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDropTarget(`project:${project._id}`);
              }}
              onDragLeave={(event) => { if (leftDropTarget(event)) setDropTarget(''); }}
              onDrop={(event) => {
                event.preventDefault();
                const sourceId = event.dataTransfer.getData(PROJECT_DRAG_TYPE);
                if (sourceId && sourceId === draggedProjectId) reorderProject(sourceId, index);
                else if (isOwner && draggedTask && event.dataTransfer.getData(TASK_DRAG_TYPE) === draggedTask._id) void moveTaskToProject(draggedTask, project);
                setDraggedProjectId('');
                setDropTarget('');
              }}
            >
              <button
                className={`project-link ${view === 'project' && selectedId === project._id ? 'project-link-active' : ''}`}
                aria-current={view === 'project' && selectedId === project._id ? 'page' : undefined}
                aria-label={project.name}
                title={project.name}
                onClick={() => { setFocusedTaskId(''); setSelectedId(project._id); setView('project'); }}
              >
                <ProjectLogo project={project} />
                <span className="truncate">{project.name}</span>
              </button>
              {orderedProjects.length > 1 && <>
                <span
                  className="project-drag-handle"
                  draggable
                  title="Drag to reorder"
                  aria-hidden="true"
                  onDragStart={(event) => {
                    startDrag(event, PROJECT_DRAG_TYPE, project._id);
                    setDraggedProjectId(project._id);
                  }}
                  onDragEnd={() => { setDraggedProjectId(''); setDropTarget(''); }}
                ><GripVertical size={15} /></span>
                <button type="button" className="icon-button project-order-button" aria-label={`Move ${project.name} earlier`} title="Move earlier" aria-disabled={index === 0} onClick={() => reorderProject(project._id, index - 1)}><ArrowUp size={13} /></button>
                <button type="button" className="icon-button project-order-button" aria-label={`Move ${project.name} later`} title="Move later" aria-disabled={index === orderedProjects.length - 1} onClick={() => reorderProject(project._id, index + 1)}><ArrowDown size={13} /></button>
              </>}
            </div>
          ))}
          {projects.length === 0 && <p className="sidebar-empty">Your projects will appear here.</p>}
          </nav>
        </div>
        <Link className="side-link" href="/dashboard/connections"><Plug size={16} aria-hidden="true" /> Connected apps</Link>
        <div className="sidebar-bottom"><div className="avatar">{user?.email.slice(0, 1).toUpperCase() ?? 'S'}</div><div className="user-summary"><strong>{user?.email.split('@')[0]}</strong><span>{user?.email}</span></div><button className="logout-button" onClick={() => void logout()} title="Sign out" aria-label="Sign out"><LogOut size={16} aria-hidden="true" /></button></div>
      </aside>

      <section className="dashboard-main">
        <header className="topbar">
          <div className="breadcrumb">{view === 'project' && selected ? <><button onClick={() => setView('overview')}>Projects</button><ChevronRight size={14} /><span className="truncate">{selected.name}</span>{selectedSprint && <><ChevronRight size={14} /><span className="truncate">{selectedSprint.name}</span></>}</> : 'Overview'}</div>
          <div className="topbar-right">
            <div className="workspace-switch">
              <select aria-label="Workspace" value={workspace.id} onChange={(event) => onWorkspaceChange(event.target.value)}>
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.role === 'owner' ? 'My workspace' : item.name}</option>)}
              </select>
            </div>
            {workspace.role !== 'project' && <button type="button" className="button-secondary topbar-team" aria-label="Manage team" title="Manage team" onClick={() => setShowTeams(true)}><Users size={16} /><span>Manage team</span></button>}
            <button type="button" className="icon-button topbar-theme" onClick={() => saveTheme(theme === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}>
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>
        <div className="dashboard-content">
          {invitation}
          {slackReturnError && <p className="workspace-error" role="alert">Slack authorization failed or expired. Open your project to try again.</p>}
          {error && <p className="workspace-error" role="alert">{error}</p>}
          {view === 'overview' ? <>
            <div className="welcome-row">
              <div><h1>Project overview</h1></div>
              {isOwner && <button className="button-primary" onClick={() => setKind('project')}><Plus size={15} /> New project</button>}
            </div>
            <div className="metric-grid">
              <article className="metric-card metric-highlight"><div className="metric-top"><span>PROJECTS</span><LayoutDashboard size={16} /></div><strong className="metric-main">{projects.length}</strong></article>
              <article className="metric-card"><div className="metric-top"><span>COMPLETED SPRINTS</span><Clock3 size={16} /></div><strong className="metric-main">{completedSprintCount} / {allSprints.length}</strong></article>
              <article className="metric-card"><div className="metric-top"><span>COMPLETED FEATURES</span><Check size={16} /></div><strong className="metric-main">{completedFeatureCount} / {totalFeatures}</strong></article>
            </div>
            <section className="overview-projects">
              <div className="overview-section-heading"><h2>All projects</h2></div>
              {orderedProjects.length ? <div className="overview-project-grid">
                {orderedProjects.map((project) => {
                  const projectSprints = allSprints.filter((sprint) => sprint.projectId === project._id);
                  const sprintsDone = projectSprints.filter((sprint) => sprint.status === 'completed').length;
                  const features = project.features ?? [];
                  const featuresDone = features.filter((feature) => feature.completed).length;
                  return (
                    <button type="button" className="overview-project-card" key={project._id}
                      onClick={() => { setFocusedTaskId(''); setSelectedId(project._id); setView('project'); }}>
                      <span className="overview-card-heading"><ProjectLogo project={project} /><strong>{project.name}</strong><ArrowUpRight size={16} /></span>
                      {project.description && <span className="overview-project-description">{project.description}</span>}
                      <span className="overview-card-stats">
                        <span>Sprints completed <strong>{sprintsDone} / {projectSprints.length}</strong></span>
                        <span>Features completed <strong>{featuresDone} / {features.length}</strong></span>
                      </span>
                      {features.length > 0 && <progress aria-label="Feature completion" value={featuresDone} max={features.length} />}
                    </button>
                  );
                })}
              </div> : <div className="overview-empty"><span className="overview-empty-icon"><LayoutDashboard size={21} /></span><h3>No projects yet</h3></div>}
            </section>
          </> : selected && focusedTask && selectedSprint ? (
            <section className="task-detail" key={focusedTask._id} aria-label="Task details">
              <header className="task-detail-header">
                <button type="button" className="text-action" onClick={() => { setFocusedTaskId(''); setError(''); }}><ArrowLeft size={16} /> Back to board</button>
                <span>{selected.name} <ChevronRight size={13} /> {selectedSprint.name}</span>
              </header>
              <h1>{focusedTask.title}</h1>
              <div className="task-detail-grid">
                <div className="task-detail-content">
                  <TaskDescription readOnly={!canManage} description={focusedTask.description} onSave={(description) => saveTaskDescription(focusedTask, description)} />
                  <section className="board-panel task-detail-subtasks" aria-label="Subtasks">
                    <div className="board-panel-heading">
                      <h2><ListChecks size={17} /> Subtasks <span>{focusedSubtasks.filter((task) => task.status === 'done').length}/{focusedSubtasks.length}</span></h2>
                      {canManage && <button type="button" className="button-secondary" onClick={() => { setError(''); setParentTaskId(focusedTask._id); setKind('subtask'); }}><Plus size={15} /> Add subtask</button>}
                    </div>
                    {focusedSubtasks.length === 0 && <p className="attachment-note">No subtasks yet.</p>}
                    {focusedSubtasks.map((task) => <TaskItem key={task._id} canManage={canManage} canComment={canComment} statusAllowed={statusAllowed(task)} assignment={assignmentSelect(task)} task={task} subtasks={[]} siblings={focusedSubtasks} draggedTaskId={draggedTask?._id} dropTarget={dropTarget} setDropTarget={setDropTarget} onStatusChange={changeTaskStatus} onComment={addTaskComment} onDragTask={setDraggedTask} onDropTask={dropTaskOnTask} onShiftTask={shiftTask} onPromoteTask={promoteTask} onEditDates={openTaskDates} />)}
                  </section>
                  <ImageGallery readOnly={!canManage} images={focusedTask.images} onUpload={(file) => attachImage('tasks', focusedTask._id, file)} />
                  <CanvasSection key={`canvas:${focusedTask._id}:${canvasVersion}`} projectId={selected._id} scope="task" scopeId={focusedTask._id} backLabel={focusedTask.title} dark={theme === 'dark'} readOnly={!canManage} canDelete={isOwner} api={api} />
                  <TaskDiscussion readOnly={!canComment} task={focusedTask} onComment={addTaskComment} />
                </div>
                <aside className="board-panel task-detail-properties" aria-label="Task properties">
                  <label>Status<select className="task-status-select" disabled={!statusAllowed(focusedTask)} value={focusedTask.status} onChange={(event) => updateBoardStatus(focusedTask, event.target.value)}>
                    <TaskStatusOptions current={focusedTask.status} />
                  </select></label>
                  <label>Sprint<select className="task-status-select" value={focusedTask.sprintId} disabled={movingTask || !canManage} onChange={(event) => void moveFocusedTask(focusedTask, event.target.value)}>
                    {sprints.map((sprint) => <option key={sprint._id} value={sprint._id}>{sprint.name}</option>)}
                  </select></label>
                  <dl><div><dt>Priority</dt><dd className={`priority priority-${focusedTask.priority}`}>{focusedTask.priority}</dd></div>
                    <div><dt>Start date</dt><dd>{focusedTask.startDate?.slice(0, 10) ?? 'Not set'}</dd></div>
                    <div><dt>End date</dt><dd>{(focusedTask.endDate ?? focusedTask.dueDate)?.slice(0, 10) ?? 'Not set'}</dd></div>
                  </dl>
                  {canManage && <button type="button" className="button-secondary" onClick={() => openTaskDates(focusedTask)}><Pencil size={14} /> Edit dates</button>}
                  <div className="workspace-assignees"><span>Assignees</span>{assignmentSelect(focusedTask)}</div>
                  {isOwner && <button type="button" className="button-secondary" onClick={() => setPlanning({ level: 'task', projectId: selected._id, sprintId: selectedSprint._id, taskId: focusedTask._id })}><Sparkles size={14} /> Edit task with AI</button>}
                </aside>
              </div>
            </section>
          ) : selected ? <>
            <div className="project-summary-grid">
              <div className="project-summary">
                <div className="project-identity">
                  <ProjectLogo project={selected} />
                  <div>
                    <div className="project-title-line"><h1>{selected.name}</h1>
                      {canManage && <button type="button" className="icon-button" title="Edit project" aria-label="Edit project" onClick={() => setEditingProjectId(selected._id)}><Pencil size={16} /></button>}
                    </div>
                    {selected.description && <p>{selected.description}</p>}
                  </div>
                </div>
                <div className="project-heading-actions">
                  {isOwner && <button type="button" className="button-secondary" onClick={() => setSlackPanel({ projectId: selected._id, feedback: '' })}><Bell size={15} /> Slack</button>}
                  {isOwner && <button type="button" className="button-secondary" onClick={() => setShowSharing(true)}><Users size={15} /> Invite</button>}
                  {isOwner && <button type="button" className="button-secondary" onClick={() => setPlanning({ level: 'project', projectId: selected._id })}><Sparkles size={14} /> Plan project with AI</button>}
                </div>
                <details className="board-disclosure" key={selected._id}>
                  <summary>Project links and canvases {Boolean(selected.links?.length) && <span>{selected.links?.length} links</span>}</summary>
                  <ProjectLinks key={selected._id} links={selected.links ?? []} canEdit={canManage}
                    onAdd={(link) => addProjectLink(selected._id, link)} onUpdate={(linkId, link) => updateProjectLink(selected._id, linkId, link)}
                    onRemove={(linkId) => removeProjectLink(selected._id, linkId)} />
                  <CanvasSection key={`canvas:${selected._id}:${canvasVersion}`} projectId={selected._id} scope="project" scopeId={selected._id} backLabel={selected.name} dark={theme === 'dark'} readOnly={!canManage} canDelete={isOwner} api={api} />
                </details>
              </div>
              <section className="feature-panel project-feature-summary" aria-label="Key features">
                <div className="board-panel-heading"><h2>Key features</h2>
                  <div className="project-feature-total"><span>{completedFeatures} of {projectFeatures.length} done</span>
                    {canManage && <button type="button" className="icon-button" aria-label="Add key feature" title="Add key feature" onClick={() => setKind('feature')}><Plus size={16} /></button>}
                  </div>
                </div>
                {projectFeatures.length > 0 && <>
                  <progress aria-label="Feature completion" max={projectFeatures.length} value={completedFeatures} />
                  <div className="feature-list">{projectFeatures.map((feature) => <FeatureItem key={feature._id} feature={feature} readOnly={!canManage} onToggle={toggleFeature} onComment={addFeatureComment} />)}</div>
                </>}
              </section>
            </div>
            <ProjectPlanning key={selected._id} projectId={selected._id} tasks={tasks} members={planningMembers} canEdit={canManage} api={api} refresh={refreshDelivery} />
            <div className="sprint-tabs-row">
              <div className="sprint-tabs sprint-scrollbar" aria-label="Project sprints" role="group" tabIndex={sprints.length ? 0 : undefined} aria-busy={savingSprintOrder}>
                {sprints.map((sprint, index) => {
                  const dragging = draggedSprintId === sprint._id;
                  const isTarget = dropTarget === `sprint:${sprint._id}`;
                  const insertion = draggedSprintId && (sprints.findIndex((item) => item._id === draggedSprintId) < index ? 'drag-insert-after' : 'drag-insert-before');
                  return (
                    <div
                      key={sprint._id}
                      data-drag-row
                      className={`sprint-tab-row ${selectedSprintId === sprint._id ? 'sprint-tab-active' : ''} ${dragging ? 'drag-source' : ''} ${isTarget ? `drag-target ${insertion}` : ''}`}
                      onDragOver={(event) => {
                        const sprintDrag = !savingSprintOrder && draggedSprintId && !dragging && event.dataTransfer.types.includes(SPRINT_DRAG_TYPE);
                        const taskDrag = isOwner && draggedTask && event.dataTransfer.types.includes(TASK_DRAG_TYPE);
                        if (!sprintDrag && !taskDrag) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setDropTarget(`sprint:${sprint._id}`);
                      }}
                      onDragLeave={(event) => { if (leftDropTarget(event)) setDropTarget(''); }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const sourceId = event.dataTransfer.getData(SPRINT_DRAG_TYPE);
                        if (sourceId && sourceId === draggedSprintId) void reorderSprints(sourceId, index);
                        else if (isOwner && draggedTask && event.dataTransfer.getData(TASK_DRAG_TYPE) === draggedTask._id) void moveTaskToSprint(draggedTask, sprint);
                        setDraggedSprintId('');
                        setDropTarget('');
                      }}
                    >
                      {canManage && sprints.length > 1 && <span
                        className="sprint-drag-handle"
                        title="Drag to reorder sprint"
                        aria-hidden="true"
                        draggable={!savingSprintOrder}
                        onDragStart={(event) => { startDrag(event, SPRINT_DRAG_TYPE, sprint._id); setDraggedSprintId(sprint._id); }}
                        onDragEnd={() => { setDraggedSprintId(''); setDropTarget(''); }}
                      ><GripVertical size={15} /></span>}
                      <button className="sprint-tab" aria-pressed={selectedSprintId === sprint._id} onClick={() => setSelectedSprintId(sprint._id)}>
                        <span>{index + 1}</span><span className="sprint-tab-name">{sprint.name}</span><span className={`sprint-status status-${sprint.status}`}>{sprint.status}</span>
                      </button>
                      {canManage && sprints.length > 1 && <div className="sprint-order-controls">
                        <button type="button" className="icon-button" title="Move earlier" aria-label={`Move sprint ${sprint.name} earlier`} aria-disabled={savingSprintOrder || index === 0} onClick={() => void reorderSprints(sprint._id, index - 1)}><ArrowLeft size={13} /></button>
                        <button type="button" className="icon-button" title="Move later" aria-label={`Move sprint ${sprint.name} later`} aria-disabled={savingSprintOrder || index === sprints.length - 1} onClick={() => void reorderSprints(sprint._id, index + 1)}><ArrowRight size={13} /></button>
                      </div>}
                    </div>
                  );
                })}
              </div>
              {canManage && <button className="button-secondary new-sprint-tab" disabled={savingSprintOrder} onClick={() => { setError(''); setKind('sprint'); }}><Plus size={14} /> Add sprint</button>}
            </div>
            {selectedSprint ? <section className="sprint-overview" aria-label="Selected sprint">
              <div className="sprint-overview-heading">
                <div><h2>{selectedSprint.name}</h2>{selectedSprint.goal && <p>{selectedSprint.goal}</p>}</div>
                <div className="project-heading-actions">
                  {isOwner && <button type="button" className="button-secondary" onClick={() => setPlanning({ level: 'sprint', projectId: selected._id, sprintId: selectedSprint._id })}><Sparkles size={14} /> Plan with AI</button>}
                  {canManage && <button type="button" className="button-secondary sprint-card-edit" disabled={savingSprintOrder} onClick={() => { setError(''); setEditingSprint(selectedSprint); setKind('edit-sprint'); }}><Pencil size={14} /> Edit sprint</button>}
                </div>
              </div>
              <div className="selected-sprint-progress">
                <span aria-hidden="true" style={{ background: `linear-gradient(90deg, var(--sprint-done) ${donePercent}%, var(--sprint-progress) ${donePercent}% ${startedPercent}%, var(--line) ${startedPercent}%)` }} />
                <b>{doneCount}/{roots.length} done ? {donePercent}%</b>
              </div>
              {isOwner && <GoogleSprintExport key={selectedSprint._id} projectId={selected._id} sprintId={selectedSprint._id} />}
              <SprintPlanning key={selectedSprint._id} projectId={selected._id} sprint={selectedSprint} sprints={sprints} tasks={tasks} members={planningMembers} api={api} refresh={refreshDelivery} />
              <details className="board-disclosure sprint-disclosure" key={selectedSprint._id}>
                <summary>Sprint details {(selectedSprint.images?.length ?? 0) > 0 && <span>{selectedSprint.images?.length} attachments</span>}</summary>
              {(selectedSprint.startDate || selectedSprint.endDate) && <div className="selected-sprint-dates"><Clock3 size={14} aria-hidden="true" /> {selectedSprint.startDate?.slice(0, 10) ?? 'Start date TBD'} to {selectedSprint.endDate?.slice(0, 10) ?? 'End date TBD'}</div>}
              <div className="sprint-leader">
                <label>Sprint leader {isOwner ? <select className="task-status-select" value={selectedSprint.leaderId ?? ''} disabled={savingAssignment} onChange={(event) => void assignLeader(selectedSprint, event.target.value)}>
                  <option value="">Unassigned</option>
                  {projectMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select> : <strong>{memberName(selectedSprint.leaderId) ?? 'Unassigned'}</strong>}</label>
              </div>
              <ImageGallery readOnly={!canManage} key={selectedSprint._id} compact images={selectedSprint.images} onUpload={(file) => attachImage('sprints', selectedSprint._id, file)} />
              <CanvasSection key={`canvas:${selectedSprint._id}:${canvasVersion}`} projectId={selected._id} scope="sprint" scopeId={selectedSprint._id} backLabel={selectedSprint.name} dark={theme === 'dark'} readOnly={!canManage} canDelete={isOwner} api={api} />
              </details>
            </section> : <div className="overview-empty detail-empty"><span className="overview-empty-icon"><Clock3 size={21} /></span><h3>No sprint selected</h3><p>Create a sprint for this project to organize its tasks.</p>{canManage && <button className="button-primary" disabled={savingSprintOrder} onClick={() => { setError(''); setKind('sprint'); }}><Plus size={14} /> Add sprint</button>}</div>}
            {selectedSprint && <TaskBoard key={selectedSprint._id}
              canManage={canManage} statusAllowed={statusAllowed} renderAssignment={assignmentSelect}
              tasks={roots} subtasks={visibleTasks.filter((task) => task.parentTaskId)}
              query={sprintQuery} onSearch={searchSprint}
              search={sidebarCollapsed ? sprintSearch : null}
              widths={boardWidths} onResize={setBoardWidths}
              draggedTask={draggedTask}
              onDragStart={(event, task) => { startDrag(event, TASK_DRAG_TYPE, task._id); setDraggedTask(task); }}
              onDragEnd={() => { setDraggedTask(null); setDropTarget(''); }}
              onReorder={(task) => void dropTaskOnTask(task)}
              onStatus={updateBoardStatus}
              onShift={(task, siblings, delta) => void shiftTask(task, siblings, delta)}
              onOpen={(task) => { setFocusedTaskId(task._id); setError(''); window.scrollTo(0, 0); }}
              onCreate={(status) => { setError(''); setNewTaskStatus(status); setKind('task'); }}
            />}
          </> : <div className="overview-empty"><span className="overview-empty-icon"><LayoutDashboard size={21} /></span><h3>Select a project</h3><p>Choose a project from the sidebar or create a new one.</p></div>}
          <footer className="dashboard-footer"><span>SPRINTPILOT AI</span><span>MAKE PROGRESS VISIBLE.</span></footer>
        </div>
        <p className="sr-only" role="status">{projectOrderStatus}</p>
      </section>

      {planning && <PlanningPanel target={planning} api={api} onClose={() => setPlanning(null)} onApplied={planApplied} />}
      {kind && !planning && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { if (!busy) { setKind(null); setParentTaskId(''); setEditingSprint(null); } } }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => { if (!busy) { setKind(null); setParentTaskId(''); setEditingSprint(null); } }} aria-label="Close"><X size={16} /></button><span className="auth-kicker">{kind === 'project' ? 'CREATE A SPACE' : (kind === 'sprint' || kind === 'edit-sprint') ? 'PLAN A CYCLE' : kind === 'feature' ? 'DEFINE THE OUTCOME' : kind === 'subtask' ? 'BREAK IT DOWN' : 'ADD TO THE BOARD'}</span><h2 id="modal-title">{kind === 'project' ? 'Create a project' : kind === 'edit-task-dates' ? `Edit dates for ${editingTaskDates?.title ?? 'task'}` : kind === 'edit-sprint' ? 'Edit sprint' : kind === 'sprint' ? 'Create a sprint' : kind === 'feature' ? 'Add a key feature' : kind === 'subtask' ? 'Create a subtask' : 'Create a task'}</h2><p className="modal-subtitle">{kind === 'subtask' ? `A smaller step under ${tasks.find((task) => task._id === parentTaskId)?.title}.` : kind === 'edit-sprint' ? 'Update this sprint’s details.' : kind === 'feature' ? 'Describe a key outcome for this project and track its completion.' : 'Keep the name clear so your team knows what comes next.'}</p>
        <form className="auth-form modal-form" onSubmit={(event) => void createItem(event)}>
          {isOwner && (kind === 'project' || kind === 'sprint' || (kind === 'task' && selectedSprint)) && <button type="button" className="button-secondary" disabled={busy}
            onClick={() => setPlanning(kind === 'project' ? { level: 'project' } : kind === 'sprint' ? { level: 'sprint', projectId: selectedId } : { level: 'task', projectId: selectedId, sprintId: selectedSprint?._id })}>
            <Sparkles size={15} /> Plan with AI
          </button>}
          {kind === 'project' && <><label>Project name<input name="name" placeholder="Website refresh" required maxLength={120} autoFocus /></label><label>Description <span className="optional-label">OPTIONAL</span><textarea name="description" placeholder="What are you building together?" rows={3} maxLength={2000} /></label></>}
          {kind === 'feature' && <><label>Feature title<input name="title" placeholder="Monthly spending dashboard" required maxLength={160} autoFocus /></label><label>Description <span className="optional-label">OPTIONAL</span><textarea name="description" placeholder="Describe what this feature should deliver" rows={3} maxLength={2000} /></label></>}
          {(kind === 'sprint' || kind === 'edit-sprint') && <>
            <label>Sprint name<input name="name" defaultValue={editingSprint?.name} placeholder="Sprint 01  Foundations" required maxLength={120} autoFocus /></label>
            <label>Sprint goal <span className="optional-label">OPTIONAL</span><textarea name="goal" defaultValue={editingSprint?.goal} placeholder="What should be true at the end?" rows={2} maxLength={2000} /></label>
            {kind === 'edit-sprint' && <input type="hidden" name="status" value={editingSprint?.status ?? 'planned'} />}
            <div className="form-two">
              <label>Start date<input name="startDate" type="date" defaultValue={editingSprint?.startDate?.slice(0, 10)} /></label>
              <label>End date<input name="endDate" type="date" defaultValue={editingSprint?.endDate?.slice(0, 10)} /></label>
            </div>
          </>}
          {(kind === 'task' || kind === 'subtask') && <>
            {kind === 'task' && selectedSprint && <p className="attachment-note">Sprint · {selectedSprint.name}</p>}
            <label>{kind === 'subtask' ? 'Subtask' : 'Task'} title<input name="title" placeholder={kind === 'subtask' ? 'Add a smaller step' : 'What needs to get done?'} required maxLength={160} autoFocus /></label>
            <label>Description <span className="optional-label">OPTIONAL</span><textarea name="description" placeholder="Add helpful context" rows={2} maxLength={4000} /></label>
            <div className="form-two">
              <label>Status<select name="status" defaultValue={kind === 'task' ? newTaskStatus : 'todo'}><TaskStatusOptions /></select></label>
              <label>Priority<select name="priority" defaultValue="medium"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
              {kind === 'subtask' && <label>Parent task<input value={tasks.find((task) => task._id === parentTaskId)?.title ?? ''} readOnly /></label>}
            </div>
          </>}
          {(kind === 'task' || kind === 'subtask' || kind === 'edit-task-dates') && <div className="form-two">
            <label>Start date<input name="startDate" type="date" defaultValue={kind === 'edit-task-dates' ? editingTaskDates?.startDate?.slice(0, 10) : undefined} /></label>
            <label>End date<input name="endDate" type="date" defaultValue={kind === 'edit-task-dates' ? (editingTaskDates?.endDate ?? editingTaskDates?.dueDate)?.slice(0, 10) : undefined} /></label>
          </div>}
          {error && <p className="form-error" role="alert">{error}</p>}<button className="button-primary auth-submit" disabled={busy}>{busy ? 'Saving' : (kind === 'edit-sprint' || kind === 'edit-task-dates') ? 'Save changes' : `Create ${kind}`} <ArrowUpRight size={15} /></button>
        </form></section></div>}
      {slackPanel && isOwner && <ProjectSlackSettings key={slackPanel.projectId} projectId={slackPanel.projectId} feedback={slackPanel.feedback} api={api} onClose={() => setSlackPanel(null)} />}
      {showSharing && selected && isOwner && <WorkspaceSettings project={selected} roster={roster} owner api={api} onRefresh={refreshRoster} onClose={() => setShowSharing(false)} />}
      {showTeams && <WorkspaceSettings projects={orderedProjects} roster={roster} owner={isOwner} api={api} onRefresh={refreshRoster} onClose={() => setShowTeams(false)} />}
      {editingProject && <ProjectSettings key={editingProject._id} project={editingProject}
        onClose={() => setEditingProjectId('')}
        onSave={(data) => saveProjectSettings(editingProject._id, data)}
        onLogo={(file) => saveProjectLogo(editingProject._id, file)}
        onDelete={isOwner ? () => deleteProject(editingProject._id) : undefined}
      />}
    </main>
  );
}
