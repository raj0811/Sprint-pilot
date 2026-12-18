import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import {
  objectBody,
  objectId,
  optionalText,
  requiredText,
} from '../../common/validation/request-fields.js';
import { DatabaseService } from '../../database/database.service.js';
import type {
  Sprint,
  SprintClosure,
} from '../../database/schema/sprint.schema.js';
import { assignableMembers } from '../workspaces/assignable-member.js';
import {
  blockerImpact,
  capacityCheck,
  scopeChanges,
  scopeOf,
  validateDependency,
  type PlanTask,
} from './sprint-plan.js';
import { lockPlanningProject } from './planning-lock.js';
import { recordScopeEvents, scopeEdits } from './sprint-scope-events.js';

type Scope = { ownerId: Types.ObjectId; projectId: Types.ObjectId };
type SprintRecord = Sprint & { _id: Types.ObjectId };

function hours(value: unknown, min = 0) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > 1000
  )
    throw new BadRequestException(`Enter hours between ${min} and 1,000.`);
  return value;
}

@Injectable()
export class SprintPlanService {
  constructor(private readonly database: DatabaseService) {}

  private scope(owner: string, project: string): Scope {
    return {
      ownerId: objectId(owner),
      projectId: objectId(project, 'projectId'),
    };
  }

  private project(scope: Scope) {
    return {
      _id: scope.projectId,
      ownerId: scope.ownerId,
      deletedAt: { $exists: false },
    };
  }

  private async write<T>(
    scope: Scope,
    execute: (session: ClientSession) => Promise<T>,
  ) {
    return this.database.ProjectSchema.db.transaction(async (session) => {
      await lockPlanningProject(
        this.database,
        scope.ownerId,
        scope.projectId,
        session,
      );
      return execute(session);
    });
  }

  private async sprint(
    scope: Scope,
    id: string,
    session?: ClientSession,
  ): Promise<SprintRecord> {
    const result = await this.database.SprintSchema.findOne({
      ...scope,
      _id: objectId(id, 'sprintId'),
    })
      .select('+baseline +closure +scopeEvents')
      .session(session ?? null)
      .lean();
    if (!result) throw new NotFoundException('Sprint not found.');
    return result;
  }

  private async tasks(
    scope: Scope,
    session?: ClientSession,
  ): Promise<PlanTask[]> {
    const records = await this.database.TaskSchema.find(scope)
      .select(
        'title status sprintId parentTaskId estimateHours commitment assigneeIds dependencies order',
      )
      .session(session ?? null)
      .sort({ order: 1, createdAt: 1, _id: 1 })
      .limit(5001)
      .lean();
    if (records.length > 5000)
      throw new BadRequestException(
        'Sprint planning supports up to 5,000 project tasks.',
      );
    return records.map((task) => ({
      id: String(task._id),
      title: task.title,
      status: task.status,
      sprintId: task.sprintId ? String(task.sprintId) : null,
      parentId: task.parentTaskId ? String(task.parentTaskId) : null,
      estimateHours: task.estimateHours ?? null,
      commitment: task.commitment ?? 'committed',
      assignees: (task.assigneeIds ?? []).map(String),
      order: task.order ?? 0,
      dependencies: (task.dependencies ?? []).map((edge) => ({
        taskId: String(edge.taskId),
        resolverId: String(edge.resolverId),
        nextAction: edge.nextAction,
      })),
    }));
  }

  private canManage(scope: Scope, sprint: SprintRecord, user: string) {
    return (
      String(scope.ownerId) === user || String(sprint.leaderId ?? '') === user
    );
  }

  async get(owner: string, project: string, id: string, user: string) {
    const scope = this.scope(owner, project);
    if (!(await this.database.ProjectSchema.exists(this.project(scope))))
      throw new NotFoundException('Project not found.');
    const [sprint, tasks] = await Promise.all([
      this.sprint(scope, id),
      this.tasks(scope),
    ]);
    const current = tasks.filter(
      (task) => task.sprintId === String(sprint._id),
    );
    const ids = new Set(current.map(({ id }) => id));
    const scopeNow = sprint.closure?.scope ?? scopeOf(current);
    return {
      canManage: this.canManage(scope, sprint, user),
      baseline: sprint.baseline ?? null,
      closure: sprint.closure ?? null,
      events: sprint.scopeEvents ?? [],
      changes: sprint.baseline
        ? scopeChanges(sprint.baseline.scope, scopeNow)
        : null,
      capacity: capacityCheck(current, this.availability(sprint)),
      blockers: blockerImpact(tasks).filter(({ impactedIds }) =>
        impactedIds.some((taskId) => ids.has(taskId)),
      ),
    };
  }

  async change(
    owner: string,
    project: string,
    id: string,
    user: string,
    body: unknown,
  ) {
    const scope = this.scope(owner, project);
    const input = objectBody(body);
    if (input.action === 'preview') {
      if (!(await this.database.ProjectSchema.exists(this.project(scope))))
        throw new NotFoundException('Project not found.');
      const [sprint, tasks] = await Promise.all([
        this.sprint(scope, id),
        this.tasks(scope),
      ]);
      if (!this.canManage(scope, sprint, user))
        throw new ForbiddenException(
          'Only the sprint lead or workspace owner can manage this plan.',
        );
      return this.scenario(scope, sprint, tasks, input.scenario);
    }
    await this.write(scope, async (session) => {
      const sprint = await this.sprint(scope, id, session);
      if (!this.canManage(scope, sprint, user))
        throw new ForbiddenException(
          'Only the sprint lead or workspace owner can manage this plan.',
        );
      if (sprint.status === 'completed')
        throw new ConflictException('This sprint is closed.');
      const tasks = await this.tasks(scope, session);
      const current = tasks.filter(
        (task) => task.sprintId === String(sprint._id),
      );
      const model = this.database.SprintSchema;
      const target = { ...scope, _id: sprint._id };
      switch (input.action) {
        case 'capacity': {
          if (!Array.isArray(input.people) || input.people.length > 500)
            throw new BadRequestException(
              'Enter capacity for up to 500 members.',
            );
          const entries = input.people.map((value: unknown) => {
            const item = objectBody(value);
            return {
              userId: objectId(item.userId, 'userId'),
              hours: hours(item.hours),
              role: optionalText(item.role, 'Role', 60),
            };
          });
          if (
            new Set(entries.map(({ userId }) => String(userId))).size !==
            entries.length
          )
            throw new BadRequestException(
              'Enter only one capacity per person.',
            );
          await assignableMembers(
            this.database,
            owner,
            project,
            entries.map(({ userId }) => String(userId)),
          );
          await model.updateOne(
            target,
            { $set: { capacity: entries } },
            { session },
          );
          break;
        }
        case 'pull': {
          if (sprint.status !== 'planned')
            throw new ConflictException(
              'Pull backlog tasks into a draft sprint.',
            );
          const task = tasks.find(
            (task) =>
              task.id === String(objectId(input.taskId, 'taskId')) &&
              !task.parentId &&
              !task.sprintId,
          );
          if (!task)
            throw new BadRequestException('Choose a top-level backlog task.');
          await this.move(
            scope,
            [task.id],
            sprint._id,
            session,
            input.commitment === 'stretch' ? 'stretch' : 'committed',
          );
          break;
        }
        case 'return': {
          if (sprint.status !== 'planned')
            throw new ConflictException(
              'Use a recovery option to defer work from an active sprint.',
            );
          const taskId = String(objectId(input.taskId, 'taskId'));
          if (!current.some(({ id, parentId }) => id === taskId && !parentId))
            throw new NotFoundException('Top-level sprint task not found.');
          await this.move(scope, [taskId], null, session);
          break;
        }
        case 'task': {
          const taskId = String(objectId(input.taskId, 'taskId'));
          const task = current.find(
            ({ id, parentId }) => id === taskId && !parentId,
          );
          if (!task)
            throw new NotFoundException('Top-level sprint task not found.');
          if (
            input.commitment !== 'committed' &&
            input.commitment !== 'stretch'
          )
            throw new BadRequestException('Choose committed or stretch.');
          const estimate =
            input.estimateHours === null
              ? null
              : hours(input.estimateHours, 0.25);
          const assigneeIds = await assignableMembers(
            this.database,
            owner,
            project,
            input.assigneeIds,
          );
          const saved = await this.database.TaskSchema.updateOne(
            {
              ...scope,
              _id: objectId(taskId),
              sprintId: sprint._id,
              parentTaskId: null,
            },
            {
              $set: {
                commitment: input.commitment,
                assigneeIds,
                ...(estimate !== null && { estimateHours: estimate }),
              },
              ...(estimate === null && { $unset: { estimateHours: 1 } }),
            },
            { session },
          );
          if (!saved.matchedCount)
            throw new ConflictException('The task moved. Reload the plan.');
          await recordScopeEvents(
            this.database,
            scope,
            sprint._id,
            scopeEdits(task, estimate, input.commitment),
            session,
          );
          break;
        }
        case 'start': {
          if (sprint.baseline || !['planned', 'active'].includes(sprint.status))
            throw new ConflictException(
              'This sprint already has a starting snapshot.',
            );
          const scopeAtStart = scopeOf(current);
          if (
            !sprint.goal?.trim() ||
            !sprint.startDate ||
            !sprint.endDate ||
            !scopeAtStart.some((task) => task.commitment === 'committed')
          )
            throw new BadRequestException(
              'Set a goal, start and end dates, and commit at least one task.',
            );
          const check = capacityCheck(current, this.availability(sprint));
          if (
            input.acceptWarnings !== true &&
            [
              check.unestimated,
              check.unassigned,
              check.overloaded,
              check.stretchOverload,
              check.missingAvailability,
            ].some((items) => items.length)
          )
            throw new BadRequestException(
              'Review and acknowledge the planning warnings before starting.',
            );
          const baseline = {
            at: new Date(),
            goal: sprint.goal,
            startDate: sprint.startDate,
            endDate: sprint.endDate,
            scope: scopeAtStart,
          };
          await model.updateOne(
            target,
            { $set: { baseline, status: 'active' } },
            { session },
          );
          break;
        }
        case 'close': {
          if (sprint.status !== 'active')
            throw new ConflictException('Only an active sprint can be closed.');
          const outcome = input.outcome;
          if (
            outcome !== 'met' &&
            outcome !== 'partially-met' &&
            outcome !== 'missed'
          )
            throw new BadRequestException(
              'Record whether the sprint goal was met.',
            );
          const next =
            input.destinationId === null
              ? null
              : await this.sprint(
                  scope,
                  String(objectId(input.destinationId, 'destinationId')),
                  session,
                );
          if (
            next &&
            (next._id.equals(sprint._id) || next.status !== 'planned')
          )
            throw new BadRequestException(
              'Choose the backlog or a draft sprint in this project.',
            );
          const scopeAtClose = scopeOf(current);
          const closure: SprintClosure = {
            at: new Date(),
            outcome,
            notes: optionalText(input.notes, 'notes', 2000),
            scope: scopeAtClose,
            destinationId: next ? String(next._id) : null,
          };
          await this.move(
            scope,
            scopeAtClose
              .filter((task) => task.status !== 'done')
              .map(({ id }) => id),
            next?._id ?? null,
            session,
          );
          await model.updateOne(
            target,
            { $set: { closure, status: 'completed' } },
            { session },
          );
          break;
        }
        case 'apply': {
          const preview = await this.scenario(
            scope,
            sprint,
            tasks,
            input.scenario,
          );
          if (input.revision !== preview.revision)
            throw new ConflictException(
              'The sprint changed. Preview this option again.',
            );
          const { option } = preview;
          const taskFilter = {
            ...scope,
            _id: objectId(option.taskId),
            sprintId: sprint._id,
            status: option.status,
          };
          const taskModel = this.database.TaskSchema;
          if (option.kind === 'defer') {
            await this.move(scope, [option.taskId], null, session);
            await recordScopeEvents(
              this.database,
              scope,
              sprint._id,
              [
                {
                  taskId: option.taskId,
                  title: preview.taskTitle,
                  kind: 'removed',
                },
              ],
              session,
            );
          } else if (option.kind === 'reassign') {
            const saved = await taskModel.updateOne(
              taskFilter,
              { $set: { assigneeIds: [objectId(option.userId)] } },
              { session },
            );
            if (!saved.matchedCount)
              throw new ConflictException(
                'The review changed. Preview this option again.',
              );
          } else {
            const saved = await taskModel.updateOne(
              taskFilter,
              {
                $set: {
                  title: option.retainedTitle,
                  estimateHours: option.retainedHours,
                },
              },
              { session },
            );
            if (!saved.matchedCount)
              throw new ConflictException(
                'The task changed. Preview this option again.',
              );
            const original = current.find(({ id }) => id === option.taskId)!;
            await recordScopeEvents(
              this.database,
              scope,
              sprint._id,
              scopeEdits(original, option.retainedHours, undefined),
              session,
            );
            const order =
              Math.max(
                -1,
                ...tasks
                  .filter((task) => !task.sprintId && !task.parentId)
                  .map((task) => task.order),
              ) + 1;
            await taskModel.create(
              [
                {
                  ...scope,
                  title: option.deferredTitle,
                  estimateHours: option.deferredHours,
                  order,
                },
              ],
              { session },
            );
          }
          break;
        }
        default:
          throw new BadRequestException('Choose a supported planning action.');
      }
    });
    return this.get(owner, project, id, user);
  }

  private async move(
    scope: Scope,
    ids: string[],
    sprintId: Types.ObjectId | null,
    session: ClientSession,
    commitment?: 'committed' | 'stretch',
  ) {
    if (!ids.length) return;
    const roots = ids.map((id) => objectId(id));
    const model = this.database.TaskSchema;
    const last = await model
      .findOne({ ...scope, sprintId, parentTaskId: null })
      .sort({ order: -1 })
      .select('order')
      .session(session)
      .lean();
    const base = (last?.order ?? -1) + 1;
    const placement = sprintId
      ? { $set: { sprintId } }
      : { $unset: { sprintId: 1 } };
    await model.updateMany(
      { ...scope, parentTaskId: { $in: roots } },
      placement,
      { session },
    );
    await model.bulkWrite(
      roots.map((_id, index) => ({
        updateOne: {
          filter: { ...scope, _id },
          update: {
            ...placement,
            $set: {
              ...(sprintId && { sprintId }),
              ...(commitment && { commitment }),
              order: base + index,
            },
          },
        },
      })),
      { session },
    );
  }

  private async scenario(
    scope: Scope,
    sprint: SprintRecord,
    tasks: PlanTask[],
    raw: unknown,
  ) {
    if (sprint.status !== 'active')
      throw new ConflictException(
        'Recovery options are available for active sprints.',
      );
    const input = objectBody(raw);
    const taskId = String(objectId(input.taskId, 'taskId'));
    const current = tasks.filter(
      (item) => item.sprintId === String(sprint._id),
    );
    const task = current.find(
      (item) => item.id === taskId && !item.parentId && item.status !== 'done',
    );
    if (!task)
      throw new BadRequestException(
        'Choose an unfinished top-level sprint task.',
      );
    const status = task.status;
    const kind = input.kind;
    const availability = this.availability(sprint);
    const moving = new Set([
      taskId,
      ...current.filter((item) => item.parentId === taskId).map(({ id }) => id),
    ]);
    const downstream = blockerImpact(tasks)
      .filter((blocker) => moving.has(blocker.taskId))
      .flatMap(({ impactedIds }) => impactedIds);
    let option;
    let next: PlanTask[];
    let assumption: string;
    switch (kind) {
      case 'defer':
        if (
          task.commitment !== 'stretch' ||
          downstream.some((id) =>
            current.some(
              (item) =>
                item.id === id &&
                !moving.has(id) &&
                (item.parentId
                  ? current.find((parent) => parent.id === item.parentId)
                      ?.commitment
                  : item.commitment) === 'committed',
            ),
          )
        )
          throw new BadRequestException(
            'Choose stretch work that does not block committed sprint work.',
          );
        option = { kind, taskId, status } as const;
        next = current.filter(
          (item) => item.id !== taskId && item.parentId !== taskId,
        );
        assumption = 'Moves this stretch task and its subtasks to the backlog.';
        break;
      case 'split': {
        if (
          task.estimateHours === null ||
          tasks.some(
            (item) =>
              item.parentId === taskId ||
              item.dependencies.some((edge) => edge.taskId === taskId),
          ) ||
          task.dependencies.length
        )
          throw new BadRequestException(
            'Choose estimated work without subtasks or dependencies to split.',
          );
        const retainedHours = hours(input.retainedHours, 0.25);
        if (task.estimateHours - retainedHours < 0.25)
          throw new BadRequestException(
            'Leave at least 0.25 hours for the deferred portion.',
          );
        const retainedTitle = requiredText(
          input.retainedTitle,
          'Retained title',
          160,
        );
        const deferredTitle = requiredText(
          input.deferredTitle,
          'Deferred title',
          160,
        );
        option = {
          kind,
          taskId,
          status,
          retainedHours,
          retainedTitle,
          deferredTitle,
          deferredHours: task.estimateHours - retainedHours,
        } as const;
        next = current.map((item) =>
          item.id === taskId
            ? { ...item, title: retainedTitle, estimateHours: retainedHours }
            : item,
        );
        assumption =
          'The retained deliverable can ship independently. The deferred portion becomes a new backlog task.';
        break;
      }
      case 'reassign': {
        if (status !== 'review')
          throw new BadRequestException('Choose a task currently in review.');
        const userId = String(objectId(input.userId, 'Reviewer'));
        await assignableMembers(
          this.database,
          String(scope.ownerId),
          String(scope.projectId),
          [userId],
        );
        if (task.assignees.length === 1 && task.assignees[0] === userId)
          throw new BadRequestException('Choose a different reviewer.');
        option = { kind, taskId, status, userId } as const;
        next = current.map((item) =>
          item.id === taskId ? { ...item, assignees: [userId] } : item,
        );
        assumption =
          'The new reviewer replaces the current assignees and takes the full task estimate. Confirm reviewer skills and availability.';
        break;
      }
      default:
        throw new BadRequestException('Choose defer, split, or reassign.');
    }
    const goal = sprint.baseline?.goal ?? sprint.goal;
    const revision = createHash('sha256')
      .update(
        JSON.stringify([
          String(sprint._id),
          goal,
          sprint.status,
          tasks,
          availability,
          option,
        ]),
      )
      .digest('hex');
    return {
      option,
      revision,
      goal,
      taskTitle: task.title,
      assumption,
      impactedIds: [...new Set(downstream)],
      before: capacityCheck(current, availability),
      after: capacityCheck(next, availability),
    };
  }

  private availability(sprint: SprintRecord) {
    return (sprint.capacity ?? []).map(({ userId, hours, role }) => ({
      userId: String(userId),
      hours,
      role,
    }));
  }

  async rank(owner: string, project: string, body: unknown) {
    const scope = this.scope(owner, project);
    const { taskId, direction } = objectBody(body);
    const id = String(objectId(taskId, 'taskId'));
    if (direction !== 'up' && direction !== 'down')
      throw new BadRequestException('Choose up or down.');
    return this.write(scope, async (session) => {
      const backlog = (await this.tasks(scope, session)).filter(
        (task) => !task.sprintId && !task.parentId,
      );
      const index = backlog.findIndex((task) => task.id === id);
      if (index < 0) throw new NotFoundException('Backlog task not found.');
      const next = index + (direction === 'up' ? -1 : 1);
      if (next < 0 || next >= backlog.length) return { ranked: false };
      [backlog[index], backlog[next]] = [backlog[next]!, backlog[index]!];
      await this.database.TaskSchema.bulkWrite(
        backlog.flatMap((task, order) =>
          task.order === order
            ? []
            : [
                {
                  updateOne: {
                    filter: {
                      ...scope,
                      _id: objectId(task.id),
                      sprintId: null,
                      parentTaskId: null,
                    },
                    update: { $set: { order } },
                  },
                },
              ],
        ),
        { session },
      );
      return { ranked: true };
    });
  }

  async dependency(
    owner: string,
    project: string,
    dependent: string,
    body: unknown,
  ) {
    const scope = this.scope(owner, project);
    const { taskId, resolverId, nextAction, remove } = objectBody(body);
    const prerequisite = objectId(taskId, 'Prerequisite task');
    return this.write(scope, async (session) => {
      const tasks = await this.tasks(scope, session);
      const task = tasks.find(({ id }) => id === dependent.toLowerCase());
      if (!task) throw new NotFoundException('Task not found.');
      const dependencies = task.dependencies.filter(
        ({ taskId }) => taskId !== String(prerequisite),
      );
      if (remove !== true) {
        validateDependency(tasks, task.id, String(prerequisite));
        if (dependencies.length >= 50)
          throw new BadRequestException(
            'A task can have up to 50 prerequisites.',
          );
        const [resolver] = await assignableMembers(
          this.database,
          owner,
          project,
          [resolverId],
        );
        dependencies.push({
          taskId: String(prerequisite),
          resolverId: String(resolver),
          nextAction: requiredText(nextAction, 'Next action', 400),
        });
      }
      await this.database.TaskSchema.updateOne(
        { ...scope, _id: objectId(task.id) },
        { $set: { dependencies } },
        { session },
      );
      return { dependencies };
    });
  }
}
