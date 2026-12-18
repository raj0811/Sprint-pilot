import type { ClientSession, Types } from 'mongoose';
import type { DatabaseService } from '../../database/database.service.js';
import type { SprintScopeEvent } from '../../database/schema/sprint.schema.js';

type Scope = { ownerId: Types.ObjectId; projectId: Types.ObjectId };
type ScopeEvent = Omit<SprintScopeEvent, 'at'>;

export async function recordScopeEvents(
  database: DatabaseService,
  scope: Scope,
  sprintId: Types.ObjectId | undefined,
  events: ScopeEvent[],
  session: ClientSession,
) {
  if (!sprintId || !events.length) return;
  const at = new Date();
  await database.SprintSchema.updateOne(
    { ...scope, _id: sprintId, status: 'active', baseline: { $exists: true } },
    {
      $push: {
        scopeEvents: {
          $each: events.map((event) => ({ ...event, at })),
          $slice: -1000,
        },
      },
    },
    { session, timestamps: false },
  ).exec();
}

export function scopeEdits(
  item: {
    id: string;
    title: string;
    estimateHours?: number | null;
    commitment?: string;
  },
  estimate: number | null | undefined,
  commitment: string | undefined,
): ScopeEvent[] {
  const events: ScopeEvent[] = [];
  const beforeEstimate = item.estimateHours ?? null;
  const beforeCommitment = item.commitment ?? 'committed';
  if (estimate !== undefined && estimate !== beforeEstimate)
    events.push({
      taskId: item.id,
      title: item.title,
      kind: 'estimate',
      before: beforeEstimate,
      after: estimate,
    });
  if (commitment !== undefined && commitment !== beforeCommitment)
    events.push({
      taskId: item.id,
      title: item.title,
      kind: 'commitment',
      before: beforeCommitment,
      after: commitment,
    });
  return events;
}
