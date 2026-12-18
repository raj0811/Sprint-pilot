import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { ImageUploadsService } from '../image-uploads/image-uploads.service.js';
import { ProjectsService } from './projects.service.js';

describe('ProjectsService', () => {
  const ownerId = new Types.ObjectId();
  const projectId = new Types.ObjectId();
  const secondId = new Types.ObjectId();
  const query = (value: unknown) => ({
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  });
  const projects = { findOneAndUpdate: vi.fn(), updateOne: vi.fn() };
  let service: ProjectsService;

  beforeEach(async () => {
    vi.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProjectsService,
        ImageUploadsService,
        { provide: DatabaseService, useValue: { ProjectSchema: projects } },
      ],
    }).compile();
    service = module.get(ProjectsService);
  });

  it('preserves internal line breaks when editing an owned project', async () => {
    const details = {
      name: 'Roadmap',
      description: 'First paragraph.\n\nSecond paragraph.',
    };
    projects.findOneAndUpdate.mockReturnValue(query(details));
    await expect(
      service.update(String(ownerId), String(projectId), details),
    ).resolves.toEqual(details);
    expect(projects.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: projectId, ownerId, deletedAt: { $exists: false } },
      { $set: details },
      { returnDocument: 'after', runValidators: true },
    );
  });

  it('appends labeled links and removes only the requested link in the owned project', async () => {
    projects.updateOne.mockReturnValue(query({ matchedCount: 1 }));
    const link = await service.addLink(String(ownerId), String(projectId), {
      label: ' GitHub ',
      icon: 'git-fork',
      url: 'https://github.example.test/team/project',
    });
    expect(link).toMatchObject({
      label: 'GitHub',
      icon: 'git-fork',
      url: 'https://github.example.test/team/project',
    });
    const scope = { _id: projectId, ownerId, deletedAt: { $exists: false } };
    expect(projects.updateOne).toHaveBeenCalledWith(
      { ...scope, 'links.29': { $exists: false } },
      { $push: { links: link } },
      { runValidators: true },
    );
    await service.removeLink(
      String(ownerId),
      String(projectId),
      String(link._id),
    );
    expect(projects.updateOne).toHaveBeenLastCalledWith(scope, {
      $pull: { links: { _id: link._id } },
    });
  });

  it.each([
    'javascript:alert(1)',
    'https://name:password@example.test',
    'example.test',
  ])('rejects unsafe or incomplete URLs before persistence', async (url) => {
    await expect(
      service.addLink(String(ownerId), String(projectId), {
        label: 'Link',
        url,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(projects.updateOne).not.toHaveBeenCalled();
  });

  it('rejects icon values that cannot be Lucide names', async () => {
    await expect(
      service.addLink(String(ownerId), String(projectId), {
        label: 'Link',
        url: 'https://example.test',
        icon: '../custom.svg',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(projects.updateOne).not.toHaveBeenCalled();
  });

  it('updates the selected link and normalizes its icon color', async () => {
    const linkId = new Types.ObjectId();
    projects.updateOne.mockReturnValue(query({ matchedCount: 1 }));
    const fields = {
      label: 'Live',
      url: 'https://example.test/',
      icon: 'globe',
      iconColor: '#AABBCC',
    };
    const link = { _id: linkId, ...fields, iconColor: '#aabbcc' };
    await expect(
      service.updateLink(
        String(ownerId),
        String(projectId),
        String(linkId),
        fields,
      ),
    ).resolves.toEqual(link);
    expect(projects.updateOne).toHaveBeenCalledWith(
      {
        _id: projectId,
        ownerId,
        deletedAt: { $exists: false },
        'links._id': linkId,
      },
      { $set: { 'links.$': link } },
      { runValidators: true },
    );
    await expect(
      service.updateLink(String(ownerId), String(projectId), String(linkId), {
        label: fields.label,
        url: fields.url,
      }),
    ).resolves.toEqual({ _id: linkId, label: fields.label, url: fields.url });
  });

  it('rejects invalid icon colors and missing links', async () => {
    const fields = { label: 'Live', url: 'https://example.test/' };
    await expect(
      service.addLink(String(ownerId), String(projectId), {
        ...fields,
        iconColor: 'red',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(projects.updateOne).not.toHaveBeenCalled();
    projects.updateOne.mockReturnValue(query({ matchedCount: 0 }));
    await expect(
      service.updateLink(
        String(ownerId),
        String(projectId),
        String(secondId),
        fields,
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('marks only an owned, active project as deleted', async () => {
    projects.updateOne
      .mockReturnValueOnce(query({ matchedCount: 1 }))
      .mockReturnValueOnce(query({ matchedCount: 0 }));
    await expect(
      service.remove(String(ownerId), String(projectId)),
    ).resolves.toBeUndefined();
    expect(projects.updateOne).toHaveBeenCalledWith(
      { _id: projectId, ownerId, deletedAt: { $exists: false } },
      { $set: { deletedAt: expect.any(Date) } },
    );
    await expect(
      service.remove(String(ownerId), String(secondId)),
    ).rejects.toMatchObject({ status: 404 });
  });
});
