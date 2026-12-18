import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { ImageUploadsService } from '../image-uploads/image-uploads.service.js';
import { SprintsService } from './sprints.service.js';

import { SlackNotificationsService } from '../slack/slack-notifications.service.js';

describe('SprintsService', () => {
  const ownerId = new Types.ObjectId();
  const projectId = new Types.ObjectId();
  const sprintId = new Types.ObjectId();
  const secondId = new Types.ObjectId();
  const newestId = new Types.ObjectId();
  const query = (value: unknown) => ({
    sort: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  });
  const projects = {
    findOne: vi.fn(),
    updateOne: vi.fn(),
  };
  const sprints = {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    countDocuments: vi.fn(),
    updateOne: vi.fn(),
  };
  const details = { name: 'Sprint planning', status: 'active' };
  let service: SprintsService;

  beforeEach(async () => {
    vi.resetAllMocks();
    projects.findOne.mockReturnValue(query({ _id: projectId }));
    const module = await Test.createTestingModule({
      providers: [
        SprintsService,
        { provide: SlackNotificationsService, useValue: { enqueue: vi.fn() } },
        ProjectsService,
        ImageUploadsService,
        {
          provide: DatabaseService,
          useValue: { ProjectSchema: projects, SprintSchema: sprints },
        },
      ],
    }).compile();
    service = module.get(SprintsService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('edits the scoped sprint and clears a blank date', async () => {
    const saved = { _id: sprintId, ...details };
    sprints.findOneAndUpdate.mockReturnValue(query(saved));
    await expect(
      service.update(String(ownerId), String(projectId), String(sprintId), {
        ...details,
        startDate: '2026-12-07',
        endDate: '',
      }),
    ).resolves.toEqual(saved);
    expect(sprints.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: sprintId, ownerId, projectId, status: 'active' },
      {
        $set: { name: details.name, goal: '', startDate: new Date('2026-12-07') },
        $unset: { endDate: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    );
  });

  it('rejects an end date earlier than its start date', async () => {
    await expect(
      service.update(String(ownerId), String(projectId), String(sprintId), {
        ...details,
        startDate: '2026-12-08',
        endDate: '2026-12-07',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(sprints.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects sprint updates outside the owned project', async () => {
    sprints.findOneAndUpdate.mockReturnValue(query(null));
    await expect(
      service.update(
        String(ownerId),
        String(projectId),
        String(sprintId),
        details,
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a reordered sprint ID outside the owned project', async () => {
    sprints.countDocuments.mockReturnValue(query(1));
    await expect(
      service.reorder(String(ownerId), String(projectId), {
        sprintIds: [String(secondId), String(sprintId)],
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(sprints.countDocuments).toHaveBeenCalledWith({
      _id: { $in: [secondId, sprintId] },
      ownerId,
      projectId,
    });
    expect(projects.updateOne).not.toHaveBeenCalled();
  });

  it('saves an order in one scoped update and keeps new sprints ahead of it', async () => {
    sprints.countDocuments.mockReturnValue(query(2));
    projects.updateOne.mockReturnValue(query({ matchedCount: 1 }));
    projects.findOne.mockReturnValue(
      query({ sprintOrder: [secondId, sprintId] }),
    );
    sprints.find.mockReturnValue(
      query([{ _id: newestId }, { _id: sprintId }, { _id: secondId }]),
    );

    const result = await service.reorder(String(ownerId), String(projectId), {
      sprintIds: [String(secondId), String(sprintId)],
    });
    expect(result.map(({ _id }) => String(_id))).toEqual([
      String(newestId),
      String(secondId),
      String(sprintId),
    ]);
    expect(projects.updateOne).toHaveBeenCalledExactlyOnceWith(
      { _id: projectId, ownerId, deletedAt: { $exists: false } },
      { $set: { sprintOrder: [secondId, sprintId] } },
      { timestamps: false },
    );
  });

  it('rejects an image attachment outside the owned sprint before calling ImgBB', async () => {
    const upload = vi.fn();
    vi.stubGlobal('fetch', upload);
    sprints.findOne.mockReturnValue(query(null));
    await expect(
      service.addImage(String(ownerId), String(projectId), String(sprintId)),
    ).rejects.toMatchObject({ status: 404 });
    expect(sprints.findOne).toHaveBeenCalledWith({
      _id: sprintId,
      ownerId,
      projectId,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('stores only safe image metadata from ImgBB', async () => {
    vi.stubEnv('IMGBB_API_KEY', 'test-only');
    const upload = vi.fn().mockResolvedValue(
      Response.json({
        success: true,
        data: {
          url: 'https://i.ibb.co/a/screenshot.png',
          delete_url: 'https://ibb.co/private-delete-link',
        },
      }),
    );
    vi.stubGlobal('fetch', upload);
    sprints.findOne.mockReturnValue(query({ images: [] }));
    sprints.updateOne.mockReturnValue(query({ matchedCount: 1 }));
    const image = await service.addImage(
      String(ownerId),
      String(projectId),
      String(sprintId),
      {
        buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
        originalname: 'screenshot.png',
      },
    );
    expect(image).toEqual({
      url: 'https://i.ibb.co/a/screenshot.png',
      name: 'screenshot.png',
      createdAt: expect.any(Date),
    });
    expect(upload).toHaveBeenCalledWith(
      'https://api.imgbb.com/1/upload',
      expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
    );
    expect(sprints.updateOne).toHaveBeenCalledWith(
      { _id: sprintId, ownerId, projectId, 'images.19': { $exists: false } },
      { $push: { images: image } },
    );
  });

  it('denies nested sprint edits when their project is unavailable', async () => {
    projects.findOne.mockReturnValue(query(null));
    await expect(
      service.update(
        String(ownerId),
        String(projectId),
        String(sprintId),
        details,
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(projects.findOne).toHaveBeenCalledWith({
      _id: projectId,
      ownerId,
      deletedAt: { $exists: false },
    });
    expect(sprints.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
