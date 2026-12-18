import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { assignableMember } from '../workspaces/assignable-member.js';
import {
  ImageUploadsService,
  type UploadedImage,
} from '../image-uploads/image-uploads.service.js';
import {
  objectBody,
  objectId,
  optionalDate,
  optionalText,
  requiredText,
} from '../../common/validation/request-fields.js';

import { SlackNotificationsService } from '../slack/slack-notifications.service.js';

@Injectable()
export class SprintsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly projectsService: ProjectsService,
    private readonly imageUploads: ImageUploadsService,
    private readonly slack: SlackNotificationsService,
  ) {}

  async list(ownerId: string, projectId: string) {
    const scope = {
      ownerId: objectId(ownerId),
      projectId: objectId(projectId, 'projectId'),
    };
    const order = await this.projectsService.getSprintOrder(
      scope.ownerId,
      scope.projectId,
    );
    const sprints = await this.databaseService.SprintSchema.find(scope)
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();
    const positions = new Map(
      order?.map((id, index) => [id.toString(), index]),
    );
    return sprints.sort(
      (left, right) =>
        (positions.get(left._id.toString()) ?? -1) -
        (positions.get(right._id.toString()) ?? -1),
    );
  }

  async create(ownerId: string, projectId: string, body: unknown) {
    await this.projectsService.requireProject(ownerId, projectId);
    const input = objectBody(body);
    const startDate = optionalDate(input.startDate, 'startDate');
    const endDate = optionalDate(input.endDate, 'endDate');
    if (startDate && endDate && startDate > endDate)
      throw new BadRequestException('endDate must be on or after startDate.');
    const created = await this.databaseService.SprintSchema.create({
      ownerId: objectId(ownerId),
      projectId: objectId(projectId),
      name: requiredText(input.name, 'name', 120),
      goal: optionalText(input.goal, 'goal', 2000),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    });
    await this.slack.enqueue(objectId(ownerId), objectId(projectId), [
      { kind: 'sprint', itemId: created._id },
    ]);
    return created;
  }

  async update(
    ownerId: string,
    projectId: string,
    sprintId: string,
    body: unknown,
  ) {
    const projectObjectId = await this.projectsService.requireProject(
      ownerId,
      projectId,
    );
    const input = objectBody(body);
    const startDate = optionalDate(input.startDate, 'startDate');
    const endDate = optionalDate(input.endDate, 'endDate');
    if (startDate && endDate && startDate > endDate)
      throw new BadRequestException('endDate must be on or after startDate.');
    const status = requiredText(input.status, 'status', 20);
    if (!['planned', 'active', 'completed'].includes(status))
      throw new BadRequestException(
        'status must be planned, active, or completed.',
      );

    const updated = await this.databaseService.SprintSchema.findOneAndUpdate(
      {
        _id: objectId(sprintId, 'sprintId'),
        ownerId: objectId(ownerId),
        projectId: projectObjectId,
        status,
      },
      {
        $set: {
          name: requiredText(input.name, 'name', 120),
          goal: optionalText(input.goal, 'goal', 2000),
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        },
        $unset: {
          ...(startDate ? {} : { startDate: 1 }),
          ...(endDate ? {} : { endDate: 1 }),
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Sprint not found.');
    return updated;
  }

  async reorder(ownerId: string, projectId: string, body: unknown) {
    const projectObjectId = await this.projectsService.requireProject(
      ownerId,
      projectId,
    );
    const ownerObjectId = objectId(ownerId);
    const { sprintIds } = objectBody(body);
    if (!Array.isArray(sprintIds) || sprintIds.length === 0)
      throw new BadRequestException('sprintIds must be a non-empty array.');
    const order = sprintIds.map((id) => objectId(id, 'sprintIds'));
    if (new Set(order.map(String)).size !== order.length)
      throw new BadRequestException('sprintIds must be unique.');
    const count = await this.databaseService.SprintSchema.countDocuments({
      _id: { $in: order },
      ownerId: ownerObjectId,
      projectId: projectObjectId,
    }).exec();
    if (count !== order.length)
      throw new BadRequestException('sprintIds must belong to this project.');
    await this.projectsService.saveSprintOrder(
      ownerObjectId,
      projectObjectId,
      order,
    );
    return this.list(ownerId, projectId);
  }

  async assignLeader(
    owner: string,
    project: string,
    sprint: string,
    body: unknown,
  ) {
    const projectId = await this.projectsService.requireProject(owner, project);
    const leaderId = await assignableMember(
      this.databaseService,
      owner,
      String(projectId),
      objectBody(body).leaderId,
    );
    const saved = await this.databaseService.SprintSchema.findOneAndUpdate(
      {
        _id: objectId(sprint, 'sprintId'),
        ownerId: objectId(owner),
        projectId,
      },
      leaderId ? { $set: { leaderId } } : { $unset: { leaderId: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();
    if (!saved) throw new NotFoundException('Sprint not found.');
    return saved;
  }

  async addImage(
    ownerId: string,
    projectId: string,
    sprintId: string,
    file?: UploadedImage,
  ) {
    const scope = {
      _id: objectId(sprintId, 'itemId'),
      ownerId: objectId(ownerId),
      projectId: await this.projectsService.requireProject(ownerId, projectId),
    };
    const model = this.databaseService.SprintSchema;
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
