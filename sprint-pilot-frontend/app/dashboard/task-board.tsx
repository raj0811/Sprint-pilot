'use client';

import { type DragEvent, Fragment, type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, ListTodo, MessageCircle, Plus } from 'lucide-react';
import type { ImageAttachment } from './image-gallery';

export type TaskComment = { authorName: string; body: string; createdAt: string };
export type Task = {
  assigneeIds?: string[];
  startDate?: string;
  endDate?: string;
  dueDate?: string;
  _id: string; title: string; description: string; status: string; priority: string;
  sprintId?: string; parentTaskId?: string; order?: number; createdAt?: string;
  estimateHours?: number;
  commitment?: 'committed' | 'stretch';
  dependencies?: { taskId: string; resolverId: string; nextAction: string }[];
  comments: TaskComment[]; images?: ImageAttachment[];
};

export const TASK_DRAG_TYPE = 'application/x-sprintpilot-task';
const LANES = [
  { status: 'todo', name: 'To do' },
  { status: 'progress', name: 'In progress' },
  { status: 'done', name: 'Done' },
] as const;
const STATUS_OPTIONS = [
  ...LANES,
  { status: 'blocked', name: 'Blocked' },
  { status: 'hold', name: 'Hold' },
  { status: 'review', name: 'Review' },
  { status: 'qa', name: 'QA' },
] as const;
const PROGRESS_FILTER_OPTIONS = STATUS_OPTIONS.filter(({ status }) => status !== 'todo' && status !== 'done');

export function TaskStatusOptions({ current }: { current?: string }) {
  const legacyLabel = current === 'in-progress' ? 'In progress (legacy)'
    : current === 'rollbacked' ? 'Rolled back' : current;

  return <>
    {STATUS_OPTIONS.map(({ status, name }) => <option key={status} value={status}>{name}</option>)}
    {current && !STATUS_OPTIONS.some(({ status }) => status === current) && <option value={current}>{legacyLabel}</option>}
  </>;
}
const MIN_LANE_WIDTH = 208;
const RESIZE_KEYS: Partial<Record<string, number>> = { ArrowLeft: -24, ArrowRight: 24, Home: -Infinity, End: Infinity };
export type BoardWidths = [number, number, number];

function resizeLanes(widths: BoardWidths, divider: 0 | 1, delta: number): BoardWidths {
  const next: BoardWidths = [...widths];
  const left = widths[divider];
  const right = widths[divider + 1];
  const change = Math.max(MIN_LANE_WIDTH - left, Math.min(delta, right - MIN_LANE_WIDTH));
  next[divider] = left + change;
  next[divider + 1] = right - change;
  return next;
}

export function taskLane(status: string) {
  if (status === 'todo' || status === 'done') return status;
  return 'progress';
}

export function TaskBoard({ tasks, subtasks, query, onSearch, search, widths, onResize, draggedTask, onDragStart, onDragEnd, onReorder, onStatus, onShift, onOpen, onCreate, canManage, statusAllowed, renderAssignment }: {
  tasks: Task[];
  subtasks: Task[];
  query: string;
  onSearch: (query: string) => void;
  search?: ReactNode;
  widths: BoardWidths;
  onResize: (widths: BoardWidths) => void;
  draggedTask: Task | null;
  onDragStart: (event: DragEvent<HTMLElement>, task: Task) => void;
  onDragEnd: () => void;
  onReorder: (task: Task) => void;
  onStatus: (task: Task, status: string) => void;
  onShift: (task: Task, siblings: Task[], delta: number) => void;
  onOpen: (task: Task) => void;
  onCreate: (status: ReturnType<typeof taskLane>) => void;
  canManage: boolean;
  statusAllowed: (task: Task) => boolean;
  renderAssignment: (task: Task) => ReactNode;
}) {
  const [laneFilter, setLaneFilter] = useState<'all' | ReturnType<typeof taskLane>>('all');
  const [progressFilter, setProgressFilter] = useState('all');
  const [target, setTarget] = useState('');
  const [activeDivider, setActiveDivider] = useState<0 | 1 | null>(null);
  const resize = useRef<{ pointerId: number; startX: number; widths: BoardWidths } | null>(null);
  const children = new Map<string, Task[]>();
  for (const subtask of subtasks) {
    if (subtask.parentTaskId) children.set(subtask.parentTaskId, [...(children.get(subtask.parentTaskId) ?? []), subtask]);
  }
  const term = query.trim().toLowerCase();
  const matches = (task: Task) => `${task.title} ${task.description}`.toLowerCase().includes(term);
  const filtered = tasks.filter((task) => matches(task) || children.get(task._id)?.some(matches));

  function measureLanes(divider: HTMLElement): BoardWidths {
    const lanes = divider.parentElement?.querySelectorAll<HTMLElement>(':scope > .kanban-lane');
    if (!lanes || lanes.length !== 3) return widths;
    return [lanes[0].getBoundingClientRect().width, lanes[1].getBoundingClientRect().width, lanes[2].getBoundingClientRect().width];
  }

  function startResize(event: PointerEvent<HTMLDivElement>, divider: 0 | 1) {
    if (event.button !== 0 || resize.current) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = { pointerId: event.pointerId, startX: event.clientX, widths: measureLanes(event.currentTarget) };
    setActiveDivider(divider);
    event.preventDefault();
  }

  function endResize(event: PointerEvent<HTMLDivElement>) {
    if (resize.current?.pointerId !== event.pointerId) return;
    resize.current = null;
    setActiveDivider(null);
  }

  function resizeWithKeys(event: KeyboardEvent<HTMLDivElement>, divider: 0 | 1) {
    const delta = RESIZE_KEYS[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    onResize(resizeLanes(measureLanes(event.currentTarget), divider, delta));
  }

  function allowDrop(event: DragEvent<HTMLElement>, id: string) {
    if (!draggedTask || !event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setTarget(id);
  }

  function leave(event: DragEvent<HTMLElement>, id: string) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setTarget((current) => current === id ? '' : current);
  }

  function dropped(event: DragEvent<HTMLElement>) {
    if (!draggedTask || event.dataTransfer.getData(TASK_DRAG_TYPE) !== draggedTask._id) return null;
    event.preventDefault();
    event.stopPropagation();
    setTarget('');
    return draggedTask;
  }

  return (
    <section className="kanban" aria-label="Sprint tasks">
      <div className="kanban-toolbar">
        {search}
        <div className="kanban-filters" role="group" aria-label="Filter sprint tasks by status">
          <button type="button" aria-pressed={laneFilter === 'all'} onClick={() => setLaneFilter('all')}>All <span>{filtered.length}</span></button>
          {LANES.map((lane) => <button key={lane.status} type="button" aria-pressed={laneFilter === lane.status} onClick={() => setLaneFilter(lane.status)}>
            {lane.name} <span>{filtered.filter((task) => taskLane(task.status) === lane.status).length}</span>
          </button>)}
        </div>
        {canManage && <button type="button" className="button-primary" onClick={() => onCreate(laneFilter === 'all' ? 'todo' : laneFilter)}><Plus size={15} /> New task</button>}
      </div>
      {term && !filtered.length && <p className="kanban-no-results">No tasks match your search. <button type="button" className="text-action" onClick={() => onSearch('')}>Clear search</button></p>}
      <div className="kanban-viewport">
      <div className={`kanban-columns ${laneFilter !== 'all' ? 'kanban-single-lane' : ''} ${activeDivider !== null ? 'is-resizing' : ''}`} style={{
        gridTemplateColumns: laneFilter === 'all' ? widths.map((width) => `minmax(${MIN_LANE_WIDTH}px, ${width}fr)`).join(' 18px ') : 'minmax(0, 1fr)',
      }}>
        {LANES.map((lane, index) => {
          if (laneFilter !== 'all' && lane.status !== laneFilter) return null;
          const filterProgress = lane.status === 'progress' && progressFilter !== 'all';
          const cards = filtered.filter((task) => {
            const status = task.status === 'in-progress' ? 'progress' : task.status;
            return taskLane(status) === lane.status && (!filterProgress || status === progressFilter);
          });
          const siblings = tasks.filter((task) => taskLane(task.status) === lane.status);
          const divider = index === 0 ? 0 : 1;
          return (
            <Fragment key={lane.status}>
            <section className={`kanban-lane ${draggedTask && target === lane.status ? 'kanban-lane-target' : ''}`}
              onDragOver={(event) => allowDrop(event, lane.status)}
              onDragLeave={(event) => leave(event, lane.status)}
              onDrop={(event) => {
                const task = dropped(event);
                if (task && taskLane(task.status) !== lane.status) onStatus(task, lane.status);
                onDragEnd();
              }}
            >
              <div className="kanban-lane-heading">
                <h2><i className={`kanban-dot kanban-dot-${lane.status}`} />{lane.name}<span>{cards.length}</span></h2>
                {canManage && <button type="button" className="icon-button" aria-label={`Add task to ${lane.name}`} title={`Add task to ${lane.name}`} onClick={() => onCreate(lane.status)}><Plus size={15} /></button>}
              </div>
              {lane.status === 'progress' && <label className="kanban-progress-filter">
                <span className="sr-only">Filter In progress tasks</span>
                <select className="task-status-select" value={progressFilter} onChange={(event) => setProgressFilter(event.target.value)}>
                  <option value="all">All statuses</option>
                  {PROGRESS_FILTER_OPTIONS.map(({ status, name }) => <option key={status} value={status}>{name}</option>)}
                </select>
              </label>}
              {!cards.length && <p className="kanban-empty">{term || filterProgress ? 'No matching tasks' : 'No tasks yet'}</p>}
              {cards.map((task) => {
                const childTasks = children.get(task._id) ?? [];
                const position = siblings.indexOf(task);
                return (
                  <article key={task._id} data-drag-row
                    className={`kanban-card ${draggedTask?._id === task._id ? 'drag-source' : ''} ${draggedTask && target === task._id ? 'drag-target' : ''}`}
                    onDragOver={(event) => {
                      if (draggedTask?._id !== task._id) allowDrop(event, task._id);
                    }}
                    onDragLeave={(event) => leave(event, task._id)}
                    onDrop={(event) => {
                      const source = dropped(event);
                      if (source && source._id !== task._id) {
                        if (taskLane(source.status) === lane.status) onReorder(task);
                        else onStatus(source, lane.status);
                      }
                      onDragEnd();
                    }}
                  >
                    <div className="kanban-card-title">
                      {canManage && <span className="task-drag-handle" draggable aria-hidden="true" title="Drag task" onDragStart={(event) => onDragStart(event, task)} onDragEnd={() => { setTarget(''); onDragEnd(); }}><GripVertical size={15} /></span>}
                      <button type="button" onClick={() => onOpen(task)}>{task.title}</button>
                    </div>
                    {task.description && <p>{task.description}</p>}
                    <div className="kanban-card-footer">
                    <div className="kanban-card-meta">
                      <span className={`priority priority-${task.priority}`}>{task.priority}</span>
                      {task.startDate && <span>Starts {task.startDate.slice(0, 10)}</span>}
                      {(task.endDate || task.dueDate) && <span>Ends {(task.endDate ?? task.dueDate)?.slice(0, 10)}</span>}
                      {!!childTasks.length && <span><ListTodo size={14} aria-hidden="true" />{childTasks.filter((child) => child.status === 'done').length}/{childTasks.length}</span>}
                      {!!task.comments?.length && <span><MessageCircle size={13} aria-hidden="true" />{task.comments.length}</span>}
                      {canManage && siblings.length > 1 && <div className="task-order-controls kanban-card-order">
                        <button type="button" className="icon-button" aria-label={`Move ${task.title} up`} disabled={position === 0} onClick={() => onShift(task, siblings, -1)}><ArrowUp size={13} /></button>
                        <button type="button" className="icon-button" aria-label={`Move ${task.title} down`} disabled={position === siblings.length - 1} onClick={() => onShift(task, siblings, 1)}><ArrowDown size={13} /></button>
                      </div>}
                    </div>
                      <div className="kanban-status">
                        <select className={`status-value-${task.status}`} disabled={!statusAllowed(task)} aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => onStatus(task, event.target.value)}>
                          <TaskStatusOptions current={task.status} />
                        </select>
                        <ChevronDown size={14} aria-hidden="true" />
                      </div>
                    </div>
                    {renderAssignment(task)}
                  </article>
                );
              })}
            </section>
            {laneFilter === 'all' && index < LANES.length - 1 && <div
              className={`kanban-divider ${activeDivider === divider ? 'kanban-divider-active' : ''}`}
              role="separator"
              aria-label={`Resize ${lane.name} and ${LANES[index + 1].name} columns`}
              aria-orientation="vertical"
              aria-valuenow={Math.round(100 * widths[divider] / (widths[divider] + widths[divider + 1]))}
              tabIndex={0}
              title="Drag to resize columns"
              onPointerDown={(event) => startResize(event, divider)}
              onPointerMove={(event) => {
                const drag = resize.current;
                if (drag?.pointerId === event.pointerId) onResize(resizeLanes(drag.widths, divider, event.clientX - drag.startX));
              }}
              onPointerUp={endResize}
              onPointerCancel={endResize}
              onLostPointerCapture={endResize}
              onKeyDown={(event) => resizeWithKeys(event, divider)}
            ><GripVertical size={13} aria-hidden="true" /></div>}
            </Fragment>
          );
        })}
      </div>
      </div>
    </section>
  );
}
