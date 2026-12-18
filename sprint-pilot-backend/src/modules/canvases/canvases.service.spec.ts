import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { CanvasesService } from './canvases.service.js';
import { canvasElements } from './canvas-elements.js';

describe('CanvasesService', () => {
  const owner = new Types.ObjectId();
  const project = new Types.ObjectId();
  const item = new Types.ObjectId();
  const id = new Types.ObjectId();
  const task = { exists: vi.fn() };
  const canvas = {
    findOneAndUpdate: vi.fn(),
    exists: vi.fn(),
    create: vi.fn(),
  };
  const requireProject = vi.fn();
  const query = (value: unknown) => ({
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  });
  const shape = {
    id: 'rectangle-1',
    kind: 'rectangle',
    x: 1,
    y: 2,
    w: 40,
    h: 20,
  };
  let service: CanvasesService;

  beforeEach(async () => {
    vi.resetAllMocks();
    requireProject.mockResolvedValue(project);
    task.exists.mockResolvedValue({ _id: item });
    const module = await Test.createTestingModule({
      providers: [
        CanvasesService,
        { provide: ProjectsService, useValue: { requireProject } },
        {
          provide: DatabaseService,
          useValue: { TaskSchema: task, CanvasSchema: canvas },
        },
      ],
    }).compile();
    service = module.get(CanvasesService);
  });

  it('rejects a task belonging to a different project before writing', async () => {
    task.exists.mockResolvedValue(null);
    await expect(
      service.create(String(owner), String(project), 'task', String(item), {
        title: 'Flow',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(task.exists).toHaveBeenCalledWith({
      _id: item,
      ownerId: owner,
      projectId: project,
    });
    expect(canvas.create).not.toHaveBeenCalled();
  });

  it('saves canvas elements with an atomic revision check', async () => {
    const saved = { title: 'Flow', elements: [shape], revision: 2 };
    canvas.findOneAndUpdate.mockReturnValue(query(saved));
    await expect(
      service.save(
        String(owner),
        String(project),
        'task',
        String(item),
        String(id),
        { ...saved, revision: 1 },
      ),
    ).resolves.toEqual(saved);
    expect(canvas.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, ownerId: owner, scope: 'task', scopeId: item, revision: 1 },
      { $set: { title: 'Flow', elements: [shape] }, $inc: { revision: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
  });

  it('returns a conflict for a stale revision and hides canvases outside the parent scope', async () => {
    canvas.findOneAndUpdate.mockReturnValue(query(null));
    canvas.exists
      .mockResolvedValueOnce({ _id: id })
      .mockResolvedValueOnce(null);
    const save = () =>
      service.save(
        String(owner),
        String(project),
        'task',
        String(item),
        String(id),
        { title: 'Flow', elements: [], revision: 0 },
      );
    await expect(save()).rejects.toMatchObject({ status: 409 });
    await expect(save()).rejects.toMatchObject({ status: 404 });
    expect(canvas.exists).toHaveBeenCalledWith({
      _id: id,
      ownerId: owner,
      scope: 'task',
      scopeId: item,
    });
  });

  it('rejects invalid coordinates and duplicate element identifiers', () => {
    expect(() => canvasElements([{ ...shape, x: Infinity }])).toThrow(
      'Canvas coordinates',
    );
    expect(() => canvasElements([shape, shape])).toThrow('unique identifiers');
  });
});
