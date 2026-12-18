import { Types } from 'mongoose';
import type { DatabaseService } from '../../database/database.service.js';
import { SprintPlanService } from './sprint-plan.service.js';

const oid = () => new Types.ObjectId();
const owner = oid();
const project = oid();
const sprintId = oid();
const taskId = oid();

function fixture() {
  const sprint = {
    _id: sprintId,
    status: 'planned',
    goal: 'Checkout works',
    startDate: new Date('2026-12-09'),
    endDate: new Date('2026-12-18'),
    capacity: [{ userId: owner, hours: 8 }],
  };
  const task = {
    _id: taskId,
    title: 'Checkout',
    sprintId,
    status: 'todo',
    commitment: 'committed',
    estimateHours: 4,
    assigneeIds: [owner],
  };
  function query(value: unknown) {
    return {
      select: vi.fn().mockReturnThis(),
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      session: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(value),
    };
  }
  const sprintWrite = vi.fn(
    async (_filter: unknown, update: { $set: object }) => {
      Object.assign(sprint, update.$set);
      return { matchedCount: 1 };
    },
  );
  const moveChildren = vi.fn();
  const moveRoots = vi.fn();
  const transaction = vi.fn(
    async (run: (session: object) => Promise<unknown>) => run({}),
  );
  const db = {
    ProjectSchema: {
      exists: vi.fn().mockResolvedValue(true),
      db: { transaction },
      updateOne: () => ({ exec: async () => ({ matchedCount: 1 }) }),
    },
    SprintSchema: { findOne: () => query(sprint), updateOne: sprintWrite },
    TaskSchema: {
      find: () => query([task]),
      findOne: () => query(null),
      updateMany: moveChildren,
      bulkWrite: moveRoots,
    },
  } as unknown as DatabaseService;
  const service = new SprintPlanService(db);
  return {
    sprint,
    task,
    sprintWrite,
    moveRoots,
    moveChildren,
    transaction,
    change: (body: object, user = String(owner)) =>
      service.change(
        String(owner),
        String(project),
        String(sprintId),
        user,
        body,
      ),
  };
}

describe('sprint plan writes', () => {
  it('records the starting scope and archives unfinished work before moving it', async () => {
    const { change, moveRoots, moveChildren } = fixture();
    const started = await change({ action: 'start' });
    expect(started).toMatchObject({
      baseline: {
        goal: 'Checkout works',
        scope: [
          { id: String(taskId), commitment: 'committed', estimateHours: 4 },
        ],
      },
    });
    const closed = await change({
      action: 'close',
      outcome: 'missed',
      destinationId: null,
    });
    expect(closed).toMatchObject({
      closure: {
        outcome: 'missed',
        scope: [{ id: String(taskId), status: 'todo' }],
      },
    });
    expect(moveRoots).toHaveBeenCalledWith(
      [
        {
          updateOne: {
            filter: { ownerId: owner, projectId: project, _id: taskId },
            update: { $unset: { sprintId: 1 }, $set: { order: 0 } },
          },
        },
      ],
      { session: expect.anything() },
    );
    expect(moveChildren).toHaveBeenCalledWith(
      { ownerId: owner, projectId: project, parentTaskId: { $in: [taskId] } },
      { $unset: { sprintId: 1 } },
      { session: expect.anything() },
    );
  });

  it('rejects stale recovery approval and denies access to users other than the owner or assigned lead', async () => {
    const { change, sprint, task, moveRoots, transaction } = fixture();
    sprint.status = 'active';
    task.commitment = 'stretch';
    const scenario = { kind: 'defer', taskId: String(taskId) };
    await expect(
      change({ action: 'preview', scenario }, String(oid())),
    ).rejects.toMatchObject({ status: 403 });
    const result = await change({ action: 'preview', scenario });
    expect(transaction).not.toHaveBeenCalled();
    expect(result).toHaveProperty('revision');
    if (!('revision' in result)) throw new Error('No preview was generated.');
    task.estimateHours = 5;
    await expect(
      change({ action: 'apply', scenario, revision: result.revision }),
    ).rejects.toMatchObject({ status: 409 });
    expect(moveRoots).not.toHaveBeenCalled();
  });
});
