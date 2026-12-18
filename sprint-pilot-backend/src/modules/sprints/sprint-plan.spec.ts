import {
  blockerImpact,
  capacityCheck,
  scopeChanges,
  scopeOf,
  validateDependency,
  type PlanTask,
} from './sprint-plan.js';
import { scopeEdits } from './sprint-scope-events.js';

function task(id: string, fields: Partial<PlanTask> = {}): PlanTask {
  return {
    id,
    title: id,
    status: 'todo',
    sprintId: 'sprint',
    parentId: null,
    estimateHours: 8,
    commitment: 'committed',
    assignees: ['a'],
    order: 0,
    dependencies: [],
    ...fields,
  };
}

const edge = (taskId: string) => ({
  taskId,
  resolverId: 'a',
  nextAction: 'Request review',
});

describe('sprint planning calculations', () => {
  it('records each estimate edit even if the final estimate matches the original', () => {
    const original = task('checkout');
    const edited = { ...original, estimateHours: 5 };
    expect(scopeEdits(original, 5, undefined)).toEqual([
      {
        taskId: 'checkout',
        title: 'checkout',
        kind: 'estimate',
        before: 8,
        after: 5,
      },
    ]);
    expect(scopeEdits(edited, 8, undefined)).toEqual([
      {
        taskId: 'checkout',
        title: 'checkout',
        kind: 'estimate',
        before: 5,
        after: 8,
      },
    ]);
  });
  it('allocates shared work, flags individual and role load, and counts a parent estimate once', () => {
    const result = capacityCheck(
      [
        task('checkout', { assignees: ['a', 'b'] }),
        task('qa', {
          assignees: ['a'],
          estimateHours: 3,
          commitment: 'stretch',
        }),
        task('child', { parentId: 'checkout', estimateHours: 20 }),
        task('new', { assignees: [], estimateHours: null }),
        task('unknown', { assignees: ['c'], estimateHours: 1 }),
      ],
      [
        { userId: 'a', hours: 3, role: 'QA' },
        { userId: 'b', hours: 4, role: 'qa' },
      ],
    );
    expect(result.overloaded).toEqual(['a']);
    expect(result.missingAvailability).toEqual(['c']);
    expect(result.unestimated).toEqual(['new']);
    expect(result.unassigned).toEqual(['new']);
    expect(result.roles).toEqual([
      { name: 'QA', hours: 7, committed: 8, stretch: 3 },
    ]);
  });

  it('identifies scope additions, removals and changes relative to the immutable start', () => {
    const start = scopeOf([task('removed'), task('changed')]);
    const actual = scopeOf([
      task('added'),
      task('changed', { estimateHours: null, commitment: 'stretch' }),
    ]);
    const changes = scopeChanges(start, actual);
    expect(changes.added.map(({ id }) => id)).toEqual(['added']);
    expect(changes.removed.map(({ id }) => id)).toEqual(['removed']);
    expect(changes.estimates).toEqual([
      { id: 'changed', title: 'changed', before: 8, after: null },
    ]);
    expect(changes.commitments).toEqual([
      {
        id: 'changed',
        title: 'changed',
        before: 'committed',
        after: 'stretch',
      },
    ]);
  });

  it('rejects cycles and references that are absent from the project', () => {
    const tasks = [
      task('a'),
      task('b', { dependencies: [edge('a')] }),
      task('c', { dependencies: [edge('b')] }),
    ];
    expect(() => validateDependency(tasks, 'a', 'c')).toThrow('cycle');
    expect(() => validateDependency(tasks, 'a', 'other-tenant')).toThrow(
      'belong to this project',
    );
    expect(() => validateDependency(tasks, 'c', 'a')).not.toThrow();
  });

  it('traces unfinished downstream tasks and clears completed prerequisites', () => {
    const tasks = [
      task('a'),
      task('b', { dependencies: [edge('a')] }),
      task('c', { dependencies: [edge('b')] }),
      task('done', { status: 'done', dependencies: [edge('b')] }),
    ];
    expect(
      blockerImpact(tasks).find((item) => item.taskId === 'a')?.impactedIds,
    ).toEqual(['b', 'c']);
    tasks[0].status = 'done';
    expect(blockerImpact(tasks).map(({ taskId }) => taskId)).toEqual(['b']);
  });
});
