import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import {
  objectBody,
  objectId,
  optionalText,
  requiredText,
} from '../../common/validation/request-fields.js';
import {
  ImageUploadsService,
  type UploadedImage,
} from '../image-uploads/image-uploads.service.js';

const ACTIVE_PROJECT = { deletedAt: { $exists: false } };

@Injectable()
export class ProjectsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly imageUploads: ImageUploadsService,
  ) {}

  list(ownerId: string, projectIds?: string[]) {
    return this.databaseService.ProjectSchema.find({
      ownerId: objectId(ownerId),
      ...(projectIds && { _id: { $in: projectIds.map((id) => objectId(id)) } }),
      ...ACTIVE_PROJECT,
    })
      .sort({ updatedAt: -1 })
      .lean()
      .exec();
  }

  async get(ownerId: string, projectId: string) {
    const project = await this.databaseService.ProjectSchema.findOne({
      _id: objectId(projectId, 'projectId'),
      ownerId: objectId(ownerId),
      ...ACTIVE_PROJECT,
    })
      .lean()
      .exec();
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  async create(ownerId: string, body: unknown) {
    const input = objectBody(body);
    return this.databaseService.ProjectSchema.create({
      ownerId: objectId(ownerId),
      name: requiredText(input.name, 'name', 120),
      description: optionalText(input.description, 'description', 2000),
    });
  }

  async update(ownerId: string, projectId: string, body: unknown) {
    const input = objectBody(body);
    const project = await this.databaseService.ProjectSchema.findOneAndUpdate(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        ...ACTIVE_PROJECT,
      },
      {
        $set: {
          name: requiredText(input.name, 'name', 120),
          description: optionalText(input.description, 'description', 2000),
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  async remove(ownerId: string, projectId: string) {
    const result = await this.databaseService.ProjectSchema.updateOne(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        ...ACTIVE_PROJECT,
      },
      { $set: { deletedAt: new Date() } },
    ).exec();
    if (!result.matchedCount) throw new NotFoundException('Project not found.');
  }

  async uploadLogo(ownerId: string, projectId: string, file?: UploadedImage) {
    const scope = {
      _id: await this.requireProject(ownerId, projectId),
      ownerId: objectId(ownerId),
      ...ACTIVE_PROJECT,
    };
    const logo = await this.imageUploads.upload(file);
    const result = await this.databaseService.ProjectSchema.updateOne(scope, {
      $set: { logo },
    }).exec();
    if (!result.matchedCount) throw new NotFoundException('Project not found.');
    return logo;
  }

  private linkFields(body: unknown) {
    const input = objectBody(body);
    const label = requiredText(input.label, 'label', 80);
    const url = requiredText(input.url, 'url', 2048);
    const icon = optionalText(input.icon, 'icon', 80);
    if (icon && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(icon)) {
      throw new BadRequestException('Use a lowercase Lucide icon name.');
    }
    const iconColor = optionalText(
      input.iconColor,
      'iconColor',
      7,
    ).toLowerCase();
    if (iconColor && !/^#[\da-f]{6}$/.test(iconColor)) {
      throw new BadRequestException(
        'Use a six-digit hex icon color, like #7c3aed.',
      );
    }
    const parsed = URL.parse(url);
    if (
      !/^https?:\/\//i.test(url) ||
      !parsed ||
      parsed.username ||
      parsed.password ||
      parsed.href.length > 2048
    ) {
      throw new BadRequestException(
        'Enter an HTTP or HTTPS URL without credentials.',
      );
    }

    return {
      label,
      url: parsed.href,
      ...(icon && { icon }),
      ...(iconColor && { iconColor }),
    };
  }

  async addLink(ownerId: string, projectId: string, body: unknown) {
    const scope = {
      _id: objectId(projectId, 'projectId'),
      ownerId: objectId(ownerId),
      ...ACTIVE_PROJECT,
    };
    const link = { _id: new Types.ObjectId(), ...this.linkFields(body) };
    const model = this.databaseService.ProjectSchema;
    const result = await model
      .updateOne(
        { ...scope, 'links.29': { $exists: false } },
        { $push: { links: link } },
        { runValidators: true },
      )
      .exec();
    if (result.matchedCount) return link;
    if (!(await model.exists(scope)))
      throw new NotFoundException('Project not found.');
    throw new ConflictException('A project can have up to 30 links.');
  }

  async updateLink(
    ownerId: string,
    projectId: string,
    linkId: string,
    body: unknown,
  ) {
    const link = { _id: objectId(linkId, 'linkId'), ...this.linkFields(body) };
    const result = await this.databaseService.ProjectSchema.updateOne(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        ...ACTIVE_PROJECT,
        'links._id': link._id,
      },
      { $set: { 'links.$': link } },
      { runValidators: true },
    ).exec();
    if (!result.matchedCount)
      throw new NotFoundException('Project link not found.');
    return link;
  }

  async removeLink(ownerId: string, projectId: string, linkId: string) {
    const result = await this.databaseService.ProjectSchema.updateOne(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        ...ACTIVE_PROJECT,
      },
      { $pull: { links: { _id: objectId(linkId, 'linkId') } } },
    ).exec();
    if (!result.matchedCount) throw new NotFoundException('Project not found.');
  }

  async addFeature(ownerId: string, projectId: string, body: unknown) {
    await this.requireProject(ownerId, projectId);
    const input = objectBody(body);
    const title = requiredText(input.title, 'title', 160);
    const description = optionalText(input.description, 'description', 2000);
    const project = await this.databaseService.ProjectSchema.findOneAndUpdate(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        ...ACTIVE_PROJECT,
      },
      {
        $push: {
          features: { title, description, completed: false, comments: [] },
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .select('features')
      .lean()
      .exec();
    if (!project) throw new NotFoundException('Project not found.');
    return project.features.at(-1);
  }

  async updateFeature(
    ownerId: string,
    projectId: string,
    featureId: string,
    body: unknown,
  ) {
    await this.requireProject(ownerId, projectId);
    const input = objectBody(body);
    if (typeof input.completed !== 'boolean')
      throw new BadRequestException('completed must be a boolean.');
    const project = await this.databaseService.ProjectSchema.findOneAndUpdate(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        'features._id': objectId(featureId, 'featureId'),
        ...ACTIVE_PROJECT,
      },
      { $set: { 'features.$.completed': input.completed } },
      { returnDocument: 'after', runValidators: true },
    )
      .select('features')
      .lean()
      .exec();
    const feature = project?.features.find(
      (item) => item._id.toString() === featureId,
    );
    if (!feature) throw new NotFoundException('Project feature not found.');
    return feature;
  }

  async addFeatureComment(
    ownerId: string,
    projectId: string,
    featureId: string,
    body: unknown,
    actorId = ownerId,
  ) {
    await this.requireProject(ownerId, projectId);
    const input = objectBody(body);
    const text = requiredText(input.body, 'body', 2000);
    const userObjectId = objectId(actorId, 'userId');
    const user = await this.databaseService.UserSchema.findById(userObjectId)
      .select('name email')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found.');
    const project = await this.databaseService.ProjectSchema.findOneAndUpdate(
      {
        _id: objectId(projectId, 'projectId'),
        ownerId: objectId(ownerId),
        'features._id': objectId(featureId, 'featureId'),
        ...ACTIVE_PROJECT,
      },
      {
        $push: {
          'features.$.comments': {
            userId: userObjectId,
            authorName: user.name || user.email,
            body: text,
            createdAt: new Date(),
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .select('features')
      .lean()
      .exec();
    const feature = project?.features.find(
      (item) => item._id.toString() === featureId,
    );
    if (!feature) throw new NotFoundException('Project feature not found.');
    return feature.comments.at(-1);
  }

  async getSprintOrder(ownerId: Types.ObjectId, projectId: Types.ObjectId) {
    const project = await this.databaseService.ProjectSchema.findOne({
      _id: projectId,
      ownerId,
      ...ACTIVE_PROJECT,
    })
      .select('sprintOrder')
      .lean()
      .exec();
    if (!project) throw new NotFoundException('Project not found.');
    return project.sprintOrder;
  }

  async saveSprintOrder(
    ownerId: Types.ObjectId,
    projectId: Types.ObjectId,
    order: Types.ObjectId[],
  ) {
    const result = await this.databaseService.ProjectSchema.updateOne(
      { _id: projectId, ownerId, ...ACTIVE_PROJECT },
      { $set: { sprintOrder: order } },
      { timestamps: false },
    ).exec();
    if (!result.matchedCount) throw new NotFoundException('Project not found.');
  }

  async requireProject(ownerId: string, projectId: string) {
    const projectObjectId = objectId(projectId, 'projectId');
    const project = await this.databaseService.ProjectSchema.findOne({
      _id: projectObjectId,
      ownerId: objectId(ownerId),
      ...ACTIVE_PROJECT,
    })
      .select('_id')
      .lean()
      .exec();
    if (!project) {
      throw new NotFoundException('Project not found.');
    }
    return projectObjectId;
  }
}
