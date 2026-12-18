import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import {
  objectBody,
  objectId,
  requiredText,
} from '../../common/validation/request-fields.js';
import { ProjectsService } from '../projects/projects.service.js';
import { canvasElements } from './canvas-elements.js';
import { excalidrawScene } from './excalidraw-scene.js';

@Injectable()
export class CanvasesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly projects: ProjectsService,
  ) {}

  private async parent(
    userId: string,
    project: string,
    scope: string,
    id: string,
  ) {
    if (scope !== 'project' && scope !== 'sprint' && scope !== 'task') {
      throw new NotFoundException('Canvas parent not found.');
    }
    const projectId = await this.projects.requireProject(userId, project);
    const ownerId = objectId(userId);
    const scopeId = objectId(id, 'scopeId');
    const filter = { _id: scopeId, ownerId, projectId };
    const exists =
      scope === 'project'
        ? projectId.equals(scopeId)
        : scope === 'sprint'
          ? await this.database.SprintSchema.exists(filter)
          : await this.database.TaskSchema.exists(filter);
    if (!exists) throw new NotFoundException('Canvas parent not found.');
    return { ownerId, scope, scopeId } as const;
  }

  async list(userId: string, project: string, scope: string, id: string) {
    const parent = await this.parent(userId, project, scope, id);
    return this.database.CanvasSchema.find(parent)
      .select('title updatedAt revision previewSvg')
      .sort({ updatedAt: -1, _id: -1 })
      .lean()
      .exec();
  }

  async create(
    userId: string,
    project: string,
    scope: string,
    id: string,
    body: unknown,
  ) {
    const parent = await this.parent(userId, project, scope, id);
    const title = requiredText(objectBody(body).title, 'Title', 100);
    const created = await this.database.CanvasSchema.create({
      ...parent,
      title,
      elements: [],
      revision: 0,
    });
    return {
      _id: created._id,
      title: created.title,
      elements: created.elements,
      revision: created.revision,
    };
  }

  async get(
    userId: string,
    project: string,
    scope: string,
    id: string,
    canvasId: string,
  ) {
    const parent = await this.parent(userId, project, scope, id);
    const canvas = await this.database.CanvasSchema.findOne({
      ...parent,
      _id: objectId(canvasId, 'canvasId'),
    })
      .lean()
      .exec();
    if (!canvas) throw new NotFoundException('Canvas not found.');
    return canvas;
  }

  async save(
    userId: string,
    project: string,
    scope: string,
    id: string,
    canvasId: string,
    body: unknown,
  ) {
    const parent = await this.parent(userId, project, scope, id);
    const { title, elements, revision, scene, previewSvg } = objectBody(body);
    if (
      typeof revision !== 'number' ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    ) {
      throw new BadRequestException('A valid canvas revision is required.');
    }
    const filter = { ...parent, _id: objectId(canvasId, 'canvasId') };
    const drawing =
      scene === undefined
        ? { elements: canvasElements(elements) }
        : {
            scene: excalidrawScene(scene),
            previewSvg:
              typeof previewSvg === 'string' &&
              previewSvg.length <= 400_000 &&
              /^<svg[\s>]/.test(previewSvg)
                ? previewSvg
                : '',
          };
    const canvas = await this.database.CanvasSchema.findOneAndUpdate(
      { ...filter, revision },
      {
        $set: {
          title: requiredText(title, 'Title', 100),
          ...drawing,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean()
      .exec();
    if (canvas) return canvas;
    if (!(await this.database.CanvasSchema.exists(filter)))
      throw new NotFoundException('Canvas not found.');
    throw new ConflictException(
      'This canvas changed in another session. Reopen it to see the latest version.',
    );
  }

  async remove(
    userId: string,
    project: string,
    scope: string,
    id: string,
    canvasId: string,
  ) {
    const parent = await this.parent(userId, project, scope, id);
    const result = await this.database.CanvasSchema.deleteOne({
      ...parent,
      _id: objectId(canvasId, 'canvasId'),
    }).exec();
    if (!result.deletedCount) throw new NotFoundException('Canvas not found.');
  }
}
