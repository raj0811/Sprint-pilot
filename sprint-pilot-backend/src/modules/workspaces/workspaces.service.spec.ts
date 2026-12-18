import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { WorkspacesService } from './workspaces.service.js';

const owner = new Types.ObjectId();
const member = new Types.ObjectId();
const first = new Types.ObjectId();
const second = new Types.ObjectId();
const email = 'member@example.test';
const session = {};

function query<T>(value: T) {
  return {
    select: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  };
}

describe('workspace project access', () => {
  const count = vi.fn();
  const createInvite = vi.fn();
  const findInvite = vi.fn();
  const accept = vi.fn();
  const findMember = vi.fn();
  const updateMember = vi.fn();
  let service: WorkspacesService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new WorkspacesService({
      UserSchema: {
        findById: (id: Types.ObjectId) =>
          query(
            id.equals(owner)
              ? { email: 'owner@example.test', name: 'Owner' }
              : { email },
          ),
      },
      ProjectSchema: { countDocuments: count },
      WorkspaceInviteSchema: {
        create: createInvite,
        findOne: findInvite,
        updateOne: accept,
        db: {
          transaction: (run: (value: unknown) => Promise<unknown>) =>
            run(session),
        },
      },
      WorkspaceMemberSchema: { findOne: findMember, updateOne: updateMember },
    } as unknown as DatabaseService);
  });

  it('creates one invitation for the distinct selected projects in the owner workspace', async () => {
    count.mockReturnValue(query(2));
    const invitation = await service.invite(String(owner), {
      email,
      access: 'viewer',
      projectIds: [String(first), String(second), String(first)],
    });
    expect(count).toHaveBeenCalledWith({
      _id: { $in: [first, second] },
      ownerId: owner,
      deletedAt: { $exists: false },
    });
    expect(createInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: owner,
        email,
        projectIds: [first, second],
        access: 'viewer',
        tokenHash: expect.any(String),
      }),
    );
    expect(createInvite.mock.calls[0][0].tokenHash).not.toBe(invitation.token);
  });

  it('rejects a project from another workspace before issuing an invite or updating access', async () => {
    count.mockReturnValue(query(1));
    await expect(
      service.invite(String(owner), {
        email,
        projectIds: [String(first), String(second)],
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.updateMember(String(owner), {
        userId: String(member),
        action: 'project-access',
        projectAccess: {
          [String(first)]: 'editor',
          [String(second)]: 'viewer',
        },
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(createInvite).not.toHaveBeenCalled();
    expect(updateMember).not.toHaveBeenCalled();
  });

  it('accepts a selected-project invite with exactly those grants, even for a prior workspace editor', async () => {
    const projectAccess = {
      [String(first)]: 'viewer',
      [String(second)]: 'viewer',
    };
    findInvite.mockReturnValue(
      query({
        _id: new Types.ObjectId(),
        ownerId: owner,
        email,
        access: 'viewer',
        projectIds: [first, second],
      }),
    );
    count.mockReturnValue(query(2));
    findMember
      .mockReturnValueOnce(query({ access: 'editor' }))
      .mockReturnValueOnce(query({ access: 'project', projectAccess }));
    updateMember.mockReturnValue(query({ matchedCount: 1 }));
    accept.mockReturnValue(query({ matchedCount: 1 }));
    await expect(
      service.join(String(member), { token: 'a'.repeat(64) }),
    ).resolves.toMatchObject({ role: 'project', projectAccess });
    expect(updateMember).toHaveBeenCalledWith(
      { ownerId: owner, userId: member },
      {
        $setOnInsert: { ownerId: owner, userId: member },
        $set: {
          access: 'project',
          projectAccess,
          projectScopeUpdatedAt: expect.any(Date),
        },
      },
      { upsert: true, session },
    );
  });

  it('replaces existing workspace access and can revoke all project grants', async () => {
    count.mockReturnValue(query(1));
    updateMember.mockReturnValue(query({ matchedCount: 1 }));
    const projectAccess = { [String(first)]: 'editor' };
    await service.updateMember(String(owner), {
      userId: String(member),
      action: 'project-access',
      projectAccess,
    });
    expect(updateMember).toHaveBeenLastCalledWith(
      { ownerId: owner, userId: member },
      {
        $set: {
          access: 'project',
          projectAccess,
          projectScopeUpdatedAt: expect.any(Date),
        },
      },
    );
    await service.updateMember(String(owner), {
      userId: String(member),
      action: 'project-access',
      projectAccess: {},
    });
    expect(updateMember).toHaveBeenLastCalledWith(
      { ownerId: owner, userId: member },
      {
        $set: { access: 'project', projectScopeUpdatedAt: expect.any(Date) },
        $unset: { projectAccess: 1 },
      },
    );
  });

  it('rejects a pending invitation issued before the owner changed the member scope', async () => {
    findInvite.mockReturnValue(
      query({
        _id: new Types.ObjectId(),
        ownerId: owner,
        email,
        projectId: first,
        createdAt: new Date(0),
      }),
    );
    findMember.mockReturnValue(
      query({ access: 'project', projectScopeUpdatedAt: new Date(10) }),
    );
    await expect(
      service.join(String(member), { token: 'a'.repeat(64) }),
    ).rejects.toMatchObject({ status: 400 });
    expect(updateMember).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });
});
