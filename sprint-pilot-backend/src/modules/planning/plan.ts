import { BadRequestException } from '@nestjs/common';
import {
  objectBody,
  objectId,
  optionalDate,
  optionalText,
  requiredText,
  validateDateOrder,
} from '../../common/validation/request-fields.js';

export type PlanLevel = 'project' | 'sprint' | 'task';
export type PlanTarget = {
  level: PlanLevel;
  projectId?: string;
  sprintId?: string;
  taskId?: string;
};
type Diagram = { steps: string[] };
export type SubtaskPlan = {
  title: string;
  description: string;
  startDate?: Date | null;
  endDate?: Date | null;
};
export type TaskPlan = SubtaskPlan & Diagram & { subtasks: SubtaskPlan[] };
type ScheduleUpdate = {
  taskId: string;
  startDate: Date | null;
  endDate: Date | null;
};
export type SprintPlan = Diagram & {
  name: string;
  goal: string;
  startDate: Date;
  endDate: Date;
  tasks: TaskPlan[];
  scheduleUpdates: ScheduleUpdate[];
};
export type ProjectPlan = Diagram & {
  name: string;
  description: string;
  sprints: SprintPlan[];
};
export type Plan = ProjectPlan | SprintPlan | TaskPlan;

const text = { type: 'string' };
const record = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const array = (items: unknown) => ({ type: 'array', items });
const subtask = {
  title: text,
  description: text,
  startDate: text,
  endDate: text,
};
const task = {
  ...subtask,
  steps: array(text),
  subtasks: array(record(subtask)),
};
const sprint = {
  name: text,
  goal: text,
  startDate: text,
  endDate: text,
  steps: array(text),
  tasks: array(record(task)),
  scheduleUpdates: array(
    record({ taskId: text, startDate: text, endDate: text }),
  ),
};
export const PLAN_SCHEMAS = {
  project: record({
    name: text,
    description: text,
    steps: array(text),
    sprints: array(record(sprint)),
  }),
  sprint: record(sprint),
  task: record(task),
};

export function planningTarget(value: unknown): PlanTarget {
  const { level, projectId, sprintId, taskId } = objectBody(value);
  if (
    (level !== 'project' && level !== 'sprint' && level !== 'task') ||
    (projectId !== undefined && typeof projectId !== 'string') ||
    (sprintId !== undefined && typeof sprintId !== 'string') ||
    (taskId !== undefined && typeof taskId !== 'string')
  )
    throw new BadRequestException('Invalid planning target.');
  if (
    (level === 'project' && (sprintId || taskId)) ||
    (level === 'sprint' && (!projectId || taskId)) ||
    (level === 'task' && (!projectId || !sprintId))
  )
    throw new BadRequestException(
      'Select the parent project and sprint for this plan.',
    );
  return { level, projectId, sprintId, taskId };
}

function list<T>(
  value: unknown,
  max: number,
  name: string,
  read: (input: unknown) => T,
): T[] {
  if (!Array.isArray(value) || value.length > max)
    throw new BadRequestException(`Provide up to ${max} ${name}.`);
  return value.map(read);
}

function steps(value: unknown) {
  return list(value, 8, 'flow steps', (step) =>
    requiredText(step, 'Flow step', 100),
  );
}

function readSubtask(value: unknown): SubtaskPlan {
  const input = objectBody(value);
  const startDate =
    input.startDate === undefined
      ? undefined
      : (optionalDate(input.startDate, 'Start date') ?? null);
  const endInput = input.endDate === undefined ? input.dueDate : input.endDate;
  const endDate =
    endInput === undefined
      ? undefined
      : (optionalDate(endInput, 'End date') ?? null);
  validateDateOrder(startDate, endDate);
  return {
    title: requiredText(input.title, 'Task title', 160),
    description: optionalText(input.description, 'Description', 4000),
    startDate,
    endDate,
  };
}

function readTask(value: unknown): TaskPlan {
  const input = objectBody(value);
  const result = {
    ...readSubtask(input),
    steps: steps(input.steps),
    subtasks: list(input.subtasks, 4, 'subtasks', readSubtask),
  };
  checkTaskWindow(result);
  return result;
}

function readSprint(value: unknown): SprintPlan {
  const input = objectBody(value);
  const startDate = optionalDate(input.startDate, 'Sprint start date');
  const endDate = optionalDate(input.endDate, 'Sprint deadline');
  if (!startDate || !endDate || startDate > endDate)
    throw new BadRequestException(
      'Provide a sprint start and deadline in date order.',
    );
  const tasks = list(input.tasks, 5, 'tasks per sprint', readTask);
  const scheduleUpdates = list(
    input.scheduleUpdates ?? [],
    10,
    'schedule updates',
    (value) => {
      const update = objectBody(value);
      const taskId = String(objectId(update.taskId, 'taskId'));
      if (
        typeof update.startDate !== 'string' ||
        typeof update.endDate !== 'string'
      ) {
        throw new BadRequestException(
          'Provide both date fields for each schedule update.',
        );
      }
      const startDate = optionalDate(update.startDate, 'Start date') ?? null;
      const endDate = optionalDate(update.endDate, 'End date') ?? null;
      validateDateOrder(startDate, endDate);
      return { taskId, startDate, endDate };
    },
  );
  if (
    new Set(scheduleUpdates.map(({ taskId }) => taskId)).size !==
    scheduleUpdates.length
  ) {
    throw new BadRequestException(
      'Provide only one schedule update per task or subtask.',
    );
  }
  if (hasDateOutside(scheduleUpdates, startDate, endDate)) {
    throw new BadRequestException(
      'Schedule updates must fall within the sprint dates.',
    );
  }
  checkDeadlineWindow(
    tasks.flatMap((task) => [task, ...task.subtasks]),
    startDate,
    endDate,
  );
  return {
    name: requiredText(input.name, 'Sprint name', 120),
    goal: optionalText(input.goal, 'Sprint goal', 2000),
    startDate,
    endDate,
    steps: steps(input.steps),
    tasks,
    scheduleUpdates,
  };
}

export function checkTaskWindow(task: TaskPlan) {
  validateDateOrder(task.startDate, task.endDate);
  if (hasDateOutside(task.subtasks, task.startDate, task.endDate)) {
    throw new BadRequestException(
      'Subtask dates must fall within the parent task dates.',
    );
  }
}

function hasDateOutside(
  tasks: Pick<SubtaskPlan, 'startDate' | 'endDate'>[],
  start?: Date | null,
  end?: Date | null,
) {
  return tasks.some(({ startDate, endDate }) =>
    [startDate, endDate].some(
      (date) => date && ((start && date < start) || (end && date > end)),
    ),
  );
}

export function checkDeadlineWindow(
  tasks: SubtaskPlan[],
  start?: Date,
  end?: Date,
) {
  if (hasDateOutside(tasks, start, end)) {
    throw new BadRequestException(
      'Task deadlines must fall within the sprint dates. This applies to start and end dates.',
    );
  }
}

export function readPlan(target: PlanTarget, input: unknown): Plan {
  if (target.level === 'task') return readTask(input);
  if (target.level === 'sprint') {
    const sprint = readSprint(input);
    if (!target.sprintId && sprint.scheduleUpdates.length) {
      throw new BadRequestException(
        'Select an existing sprint to update task schedules.',
      );
    }
    return sprint;
  }
  const value = objectBody(input);
  const sprints = list(value.sprints, 4, 'sprints', readSprint);
  if (sprints.some((sprint) => sprint.scheduleUpdates.length)) {
    throw new BadRequestException(
      'Use the existing sprint planner to update task schedules.',
    );
  }
  if (
    !target.projectId &&
    (!sprints.length || sprints.some((sprint) => !sprint.tasks.length))
  ) {
    throw new BadRequestException(
      'A new project plan needs at least one sprint with tasks in each sprint.',
    );
  }
  return {
    name: requiredText(value.name, 'Project name', 120),
    description: optionalText(value.description, 'Project description', 2000),
    steps: steps(value.steps),
    sprints,
  };
}
