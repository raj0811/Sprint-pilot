import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import {
  ImageUploadsService,
  type UploadedImage,
} from '../image-uploads/image-uploads.service.js';
import type { ClientSession, Types } from 'mongoose';
import { TASK_STATUSES } from '../../database/schema/task.schema.js';
import { assignableMembers } from '../workspaces/assignable-member.js';
import {
  objectBody,
  objectId,
  optionalChoice,
  optionalDate,
  optionalText,
  requiredText,
  validateDateOrder,
} from '../../common/validation/request-fields.js';

import { SlackNotificationsService } from '../slack/slack-notifications.service.js';
import { lockPlanningProject, requireOpenSprint } from '../sprints/planning-lock.js';
import { recordScopeEvents, scopeEdits } from '../sprints/sprint-scope-events.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly projectsService: ProjectsService,
    private readonly imageUploads: ImageUploadsService,
    private readonly slack: SlackNotificationsService,
  ) {}

  async list(ownerId: string, projectId: string) {
    await this.projectsService.requireProject(ownerId, projectId);
    return this.databaseService.TaskSchema.find({
      ownerId: objectId(ownerId),
      projectId: objectId(projectId, 'projectId'),
    })
      .sort({ sprintId: 1, parentTaskId: 1, order: 1, createdAt: 1 })
      .lean()
      .exec();
  }

  async create(ownerId: string, projectId: string, body: unknown) {
    await this.projectsService.requireProject(ownerId, projectId);
    const owner = objectId(ownerId);
    const project = objectId(projectId);
    const created = await this.databaseService.TaskSchema.db.transaction(async (session) => {
      await lockPlanningProject(this.databaseService, owner, project, session);
      return this.createTask(owner, project, body, session);
    });
    await this.slack.enqueue(owner, project, [{ kind: 'task', itemId: created._id }]);
    return created;
  }

  private async createTask(ownerId: Types.ObjectId, projectId: Types.ObjectId, body: unknown, session: ClientSession) {
    const input = objectBody(body);
    const startDate = optionalDate(input.startDate, 'startDate');
    const endDate = optionalDate(input.endDate, 'endDate');
    validateDateOrder(startDate, endDate);
    let sprintId: Types.ObjectId | undefined;
    let parentTaskId: Types.ObjectId | undefined;
    let parentSprintId: Types.ObjectId | undefined;
    if (
      input.parentTaskId !== undefined &&
      input.parentTaskId !== null &&
      input.parentTaskId !== ''
    ) {
      parentTaskId = objectId(input.parentTaskId, 'parentTaskId');
      const parent = await this.databaseService.TaskSchema.findOne({
        _id: parentTaskId,
        ownerId,
        projectId,
        parentTaskId: { $exists: false },
      })
        .select('sprintId')
        .session(session)
        .exec();
      if (!parent)
        throw new BadRequestException(
          'parentTaskId must refer to a task in this project.',
        );
      parentSprintId = parent.sprintId;
    }
    if (
      input.sprintId !== undefined &&
      input.sprintId !== null &&
      input.sprintId !== ''
    ) {
      sprintId = objectId(input.sprintId, 'sprintId');
      if (parentTaskId && !parentSprintId?.equals(sprintId)) {
        throw new BadRequestException(
          'A subtask must stay in its parent task sprint.',
        );
      }
    } else if (parentSprintId) {
      sprintId = parentSprintId;
    } else if (!parentTaskId && input.sprintId !== null) {
      throw new BadRequestException(
        'sprintId is required for tasks and is inherited by subtasks.',
      );
    }
    if (sprintId) await requireOpenSprint(this.databaseService, ownerId, projectId, sprintId, session);
    const status = optionalChoice(
      input.status,
      'status',
      TASK_STATUSES,
      'todo',
    );
    const priority = optionalChoice(
      input.priority,
      'priority',
      ['low', 'medium', 'high'] as const,
      'medium',
    );
    const siblings = await this.databaseService.TaskSchema.findOne({
      ownerId,
      projectId,
      sprintId: sprintId ?? null,
      ...(parentTaskId
        ? { parentTaskId }
        : { parentTaskId: { $exists: false } }),
    })
      .sort({ order: -1, createdAt: -1 })
      .select('order')
      .session(session)
      .lean()
      .exec();
    const [created] = await this.databaseService.TaskSchema.create([{
      ownerId,
      projectId,
      ...(sprintId ? { sprintId } : {}),
      ...(parentTaskId ? { parentTaskId } : {}),
      title: requiredText(input.title, 'title', 160),
      description: optionalText(input.description, 'description', 4000),
      status,
      priority,
      ...(startDate && { startDate }),
      ...(endDate && { endDate, dueDate: endDate }),
      order: (siblings?.order ?? -1) + 1,
    }], { session });
    if (sprintId && !parentTaskId) await recordScopeEvents(this.databaseService, { ownerId, projectId }, sprintId, [
      { kind: 'added', taskId: String(created._id), title: created.title },
    ], session);
    return created;
  }

  async update(
    ownerId: string,
    projectId: string,
    taskId: string,
    body: unknown,
  ) {
    const sourceProjectId = await this.projectsService.requireProject(
      ownerId,
      projectId,
    );
    const input = objectBody(body);
    const ownerObjectId = objectId(ownerId, 'ownerId');
    const taskObjectId = objectId(taskId, 'taskId');
    const sourceTask = await this.databaseService.TaskSchema.findOne({
      _id: taskObjectId,
      ownerId: ownerObjectId,
      projectId: sourceProjectId,
    })
      .lean()
      .exec();
    if (!sourceTask) throw new NotFoundException('Task not found.');

    const update: {
      startDate?: Date;
      endDate?: Date;
      dueDate?: Date;
      status?: (typeof TASK_STATUSES)[number];
      description?: string;
      order?: number;
      projectId?: Types.ObjectId;
      sprintId?: Types.ObjectId;
      parentTaskId?: Types.ObjectId;
      estimateHours?: number;
      commitment?: 'committed' | 'stretch';
    } = {};
    if (input.status !== undefined)
      update.status = optionalChoice(
        input.status,
        'status',
        TASK_STATUSES,
        'todo',
      );
    if (input.description !== undefined)
      update.description = optionalText(input.description, 'description', 4000);
    if (input.commitment !== undefined)
      update.commitment = optionalChoice(input.commitment, 'commitment', ['committed', 'stretch'] as const, 'committed');
    if (input.order !== undefined) {
      if (
        typeof input.order !== 'number' ||
        !Number.isSafeInteger(input.order) ||
        input.order < 0
      ) {
        throw new BadRequestException('order must be a non-negative integer.');
      }
      update.order = input.order;
    }

    const unset: { startDate?: 1; endDate?: 1; dueDate?: 1; parentTaskId?: 1; sprintId?: 1; estimateHours?: 1 } =
      {};
    if (input.estimateHours === null) unset.estimateHours = 1;
    else if (input.estimateHours !== undefined) {
      const hours = input.estimateHours;
      if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0.25 || hours > 1000)
        throw new BadRequestException('Estimate must be between 0.25 and 1,000 hours.');
      update.estimateHours = hours;
    }
    if (input.startDate !== undefined || input.endDate !== undefined) {
      const startDate =
        input.startDate === undefined
          ? sourceTask.startDate
          : optionalDate(input.startDate, 'startDate');
      const endDate =
        input.endDate === undefined
          ? (sourceTask.endDate ?? sourceTask.dueDate)
          : optionalDate(input.endDate, 'endDate');
      validateDateOrder(startDate, endDate);
      if (input.startDate !== undefined) {
        if (startDate) update.startDate = startDate;
        else unset.startDate = 1;
      }
      if (input.endDate !== undefined) {
        if (endDate) {
          update.endDate = endDate;
          update.dueDate = endDate;
        } else {
          unset.endDate = 1;
          unset.dueDate = 1;
        }
      }
    }

    const hasProjectChange = input.projectId !== undefined;
    const hasSprintChange = input.sprintId !== undefined;
    const hasParentChange = Object.prototype.hasOwnProperty.call(
      input,
      'parentTaskId',
    );
    const placementChanged =
      hasProjectChange || hasSprintChange || hasParentChange;
    const destinationProjectId = hasProjectChange
      ? objectId(input.projectId, 'projectId')
      : sourceProjectId;
    if (!destinationProjectId.equals(sourceProjectId)) {
      await this.projectsService.requireProject(
        ownerId,
        destinationProjectId.toString(),
      );
    }

    let destinationParentId: Types.ObjectId | undefined;
    if (
      hasParentChange &&
      input.parentTaskId !== null &&
      input.parentTaskId !== ''
    ) {
      destinationParentId = objectId(input.parentTaskId, 'parentTaskId');
    } else if (
      !hasParentChange &&
      destinationProjectId.equals(sourceProjectId)
    ) {
      destinationParentId = sourceTask.parentTaskId;
    }

    let destinationSprintId = sourceTask.sprintId;
    if (destinationParentId) {
      if (destinationParentId.equals(taskObjectId)) {
        throw new BadRequestException('A task cannot be its own parent.');
      }
      const parent = await this.databaseService.TaskSchema.findOne({
        _id: destinationParentId,
        ownerId: ownerObjectId,
        projectId: destinationProjectId,
        parentTaskId: { $exists: false },
      })
        .select('sprintId')
        .lean()
        .exec();
      if (!parent)
        throw new BadRequestException(
          'parentTaskId must refer to a top-level task in the destination project.',
        );
      if (
        input.sprintId !== undefined &&
        (input.sprintId === null ? Boolean(parent.sprintId) : !objectId(input.sprintId, 'sprintId').equals(parent.sprintId))
      ) {
        throw new BadRequestException(
          'A subtask must stay in its parent task sprint.',
        );
      }
      const children = await this.databaseService.TaskSchema.exists({
        parentTaskId: taskObjectId,
        ownerId: ownerObjectId,
        projectId: sourceProjectId,
      });
      if (children)
        throw new BadRequestException(
          'Move the subtasks before making this task a subtask.',
        );
      destinationSprintId = parent.sprintId;
    } else if (placementChanged) {
      if (input.sprintId !== undefined) {
        destinationSprintId = input.sprintId === null ? undefined : objectId(input.sprintId, 'sprintId');
      } else if (!destinationProjectId.equals(sourceProjectId)) {
        throw new BadRequestException(
          'sprintId is required when moving a task to another project.',
        );
      }
      const sprint = !destinationSprintId || await this.databaseService.SprintSchema.exists({
        _id: destinationSprintId,
        ownerId: ownerObjectId,
        projectId: destinationProjectId,
      });
      if (!sprint)
        throw new BadRequestException(
          'sprintId must belong to the destination project.',
        );
    }

    if (placementChanged) {
      update.projectId = destinationProjectId;
      if (destinationSprintId) update.sprintId = destinationSprintId;
      else if (sourceTask.sprintId) unset.sprintId = 1;
      if (destinationParentId) update.parentTaskId = destinationParentId;
    }
    if (!Object.keys(update).length && !Object.keys(unset).length)
      throw new BadRequestException(
        'Provide a task field or placement to update.',
      );

    const clearParent =
      placementChanged &&
      !destinationParentId &&
      Boolean(sourceTask.parentTaskId);
    if (clearParent) unset.parentTaskId = 1;
    const mongoUpdate = {
      $set: update,
      ...(Object.keys(unset).length && { $unset: unset }),
    };
    const model = this.databaseService.TaskSchema;
    const persist = async (session?: ClientSession) => {
      const task = await model
        .findOneAndUpdate(
          {
            _id: taskObjectId,
            ownerId: ownerObjectId,
            projectId: sourceProjectId,
            ...(input.startDate !== undefined &&
              input.endDate === undefined && {
                endDate: sourceTask.endDate ?? null,
                dueDate: sourceTask.dueDate ?? null,
              }),
            ...(input.endDate !== undefined &&
              input.startDate === undefined && {
                startDate: sourceTask.startDate ?? null,
              }),
            ...(session && {
              parentTaskId: sourceTask.parentTaskId ?? { $exists: false },
              sprintId: sourceTask.sprintId ?? { $exists: false },
            }),
          },
          mongoUpdate,
          { returnDocument: 'after', runValidators: true, ...(session && { session }) },
        )
        .lean()
        .exec();
      if (!task) throw new NotFoundException('Task not found.');
      if (session && moveChildren) {
        await model
          .updateMany(
            {
              parentTaskId: taskObjectId,
              ownerId: ownerObjectId,
              projectId: sourceProjectId,
            },
            {
              $set: {
                projectId: destinationProjectId,
                ...(destinationSprintId && { sprintId: destinationSprintId }),
              },
              ...(!destinationSprintId && { $unset: { sprintId: 1 } }),
            },
            { session, runValidators: true },
          )
          .exec();
      }
      return task;
    };
    const moveChildren =
      !sourceTask.parentTaskId &&
      placementChanged &&
      (!destinationProjectId.equals(sourceProjectId) ||
        String(destinationSprintId ?? '') !== String(sourceTask.sprintId ?? ''));
    const scopeEdited = input.estimateHours !== undefined || input.commitment !== undefined;
    if (!placementChanged && !scopeEdited) return persist();
    return model.db.transaction(async (session) => {
      await lockPlanningProject(this.databaseService, ownerObjectId, sourceProjectId, session);
      if (!destinationProjectId.equals(sourceProjectId)) {
        await lockPlanningProject(this.databaseService, ownerObjectId, destinationProjectId, session);
        const scope = { ownerId: ownerObjectId, projectId: sourceProjectId };
        const children = await model.find({ ...scope, parentTaskId: taskObjectId }).select('_id').session(session).lean();
        const movedIds = [taskObjectId, ...children.map(({ _id }) => _id)];
        const linked = await model.exists({ ...scope, $or: [
          { _id: { $in: movedIds }, 'dependencies.0': { $exists: true } },
          { 'dependencies.taskId': { $in: movedIds } },
        ] }).session(session).exec();
        if (linked) throw new ConflictException('Remove task dependencies before moving linked work to another project.');
      }
      if (destinationSprintId)
        await requireOpenSprint(this.databaseService, ownerObjectId, destinationProjectId, destinationSprintId, session);
      if (destinationParentId) {
        const parent = await model.exists({ _id: destinationParentId, ownerId: ownerObjectId, projectId: destinationProjectId,
          sprintId: destinationSprintId ?? null, parentTaskId: null }).session(session).exec();
        if (!parent) throw new ConflictException('The parent task moved. Reload and try again.');
      }
      if (scopeEdited && !await model.exists({
        _id: taskObjectId, ownerId: ownerObjectId, projectId: sourceProjectId,
        estimateHours: sourceTask.estimateHours ?? null, commitment: sourceTask.commitment ?? null,
      }).session(session).exec()) throw new ConflictException('The task plan changed. Reload and try again.');
      const saved = await persist(session);
      const sameScope = !sourceTask.parentTaskId && !destinationParentId && destinationProjectId.equals(sourceProjectId) &&
        String(sourceTask.sprintId ?? '') === String(destinationSprintId ?? '');
      const identity = { taskId: taskId.toLowerCase(), title: saved.title };
      if (sameScope) {
        await recordScopeEvents(this.databaseService, { ownerId: ownerObjectId, projectId: sourceProjectId }, sourceTask.sprintId,
          scopeEdits({ id: identity.taskId, title: identity.title, estimateHours: sourceTask.estimateHours, commitment: sourceTask.commitment },
            unset.estimateHours ? null : update.estimateHours, update.commitment), session);
      } else {
        if (!sourceTask.parentTaskId) await recordScopeEvents(this.databaseService, { ownerId: ownerObjectId, projectId: sourceProjectId }, sourceTask.sprintId,
          [{ ...identity, kind: 'removed' }], session);
        if (!destinationParentId) await recordScopeEvents(this.databaseService, { ownerId: ownerObjectId, projectId: destinationProjectId }, destinationSprintId,
          [{ ...identity, kind: 'added' }], session);
      }
      return saved;
    });
  }

  async assign(owner: string, project: string, task: string, value: unknown) {
    const projectId = await this.projectsService.requireProject(owner, project);
    const ownerId = objectId(owner);
    const assigneeIds = await assignableMembers(
      this.databaseService,
      owner,
      String(projectId),
      objectBody(value).assigneeIds,
    );
    const updatedAt = new Date();
    const previous = await this.databaseService.TaskSchema.findOneAndUpdate(
      { _id: objectId(task, 'taskId'), ownerId, projectId },
      { $set: { assigneeIds, updatedAt } },
      { returnDocument: 'before', runValidators: true, timestamps: false },
    )
      .lean()
      .exec();
    if (!previous) throw new NotFoundException('Task not found.');
    const prior = new Set(previous.assigneeIds?.map(String));
    const added = assigneeIds.filter((id) => !prior.has(String(id)));
    if (added.length) {
      await this.slack.enqueue(ownerId, projectId, [
        { kind: 'assignment', itemId: previous._id, assigneeIds: added },
      ]);
    }
    return { ...previous, assigneeIds, updatedAt };
  }

  async updateMemberStatus(
    owner: string,
    actor: string,
    project: string,
    task: string,
    body: unknown,
  ) {
    const input = objectBody(body);
    if (typeof input.status !== 'string' || Object.keys(input).length !== 1) {
      throw new ForbiddenException('Members can only change task status.');
    }
    const status = optionalChoice(
      input.status,
      'status',
      TASK_STATUSES,
      'todo',
    );
    const projectId = await this.projectsService.requireProject(owner, project);
    const actorId = objectId(actor);
    const scope = {
      _id: objectId(task, 'taskId'),
      ownerId: objectId(owner),
      projectId,
    };
    const model = this.databaseService.TaskSchema;
    const current = await model
      .findOne(scope)
      .select('assigneeIds sprintId')
      .lean()
      .exec();
    if (!current) throw new NotFoundException('Task not found.');
    const assigned = current.assigneeIds?.some((assignee) =>
      assignee.equals(actorId),
    );
    if (
      !assigned &&
      !(
        current.sprintId &&
        (await this.databaseService.SprintSchema.exists({
          _id: current.sprintId,
          ownerId: scope.ownerId,
          projectId,
          leaderId: actorId,
        }))
      )
    )
      throw new ForbiddenException(
        'Only the assignee or sprint leader can update this task.',
      );
    const updated = await model
      .findOneAndUpdate(
        {
          ...scope,
          ...(assigned
            ? { assigneeIds: actorId }
            : { sprintId: current.sprintId }),
        },
        { $set: { status } },
        { returnDocument: 'after', runValidators: true },
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Task not found.');
    return updated;
  }

  async addComment(
    ownerId: string,
    projectId: string,
    taskId: string,
    body: unknown,
    actorId = ownerId,
  ) {
    await this.projectsService.requireProject(ownerId, projectId);
    const input = objectBody(body);
    const text = requiredText(input.body, 'body', 2000);
    const userObjectId = objectId(actorId, 'userId');
    const user = await this.databaseService.UserSchema.findById(userObjectId)
      .select('name email')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found.');
    const task = await this.databaseService.TaskSchema.findOneAndUpdate(
      {
        _id: objectId(taskId, 'taskId'),
        ownerId: objectId(ownerId),
        projectId: objectId(projectId, 'projectId'),
      },
      {
        $push: {
          comments: {
            userId: userObjectId,
            authorName: user.name || user.email,
            body: text,
            createdAt: new Date(),
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();
    if (!task) throw new NotFoundException('Task not found.');
    return task.comments.at(-1);
  }

  async addImage(
    ownerId: string,
    projectId: string,
    taskId: string,
    file?: UploadedImage,
  ) {
    const scope = {
      _id: objectId(taskId, 'itemId'),
      ownerId: objectId(ownerId),
      projectId: await this.projectsService.requireProject(ownerId, projectId),
    };
    const model = this.databaseService.TaskSchema;
    const target = await model.findOne(scope).select('images').lean().exec();
    return this.imageUploads.attach(file, target, (image, limit) =>
      model
        .updateOne(
          { ...scope, [`images.${limit - 1}`]: { $exists: false } },
          { $push: { images: image } },
        )
        .exec(),
    );
  }
}
