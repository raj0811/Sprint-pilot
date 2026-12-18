import { ConflictException, NotFoundException } from '@nestjs/common';
import type { ClientSession, Types } from 'mongoose';
import type { DatabaseService } from '../../database/database.service.js';

export async function lockPlanningProject(
  database: DatabaseService,
  ownerId: Types.ObjectId,
  projectId: Types.ObjectId,
  session: ClientSession,
) {
  const result = await database.ProjectSchema.updateOne(
    { _id: projectId, ownerId, deletedAt: { $exists: false } },
    { $inc: { planningRevision: 1 } },
    { session, timestamps: false },
  ).exec();
  if (!result.matchedCount) throw new NotFoundException('Project not found.');
}

export async function requireOpenSprint(
  database: DatabaseService,
  ownerId: Types.ObjectId,
  projectId: Types.ObjectId,
  sprintId: Types.ObjectId,
  session: ClientSession,
) {
  const sprint = await database.SprintSchema.exists({
    ownerId,
    projectId,
    _id: sprintId,
    status: { $ne: 'completed' },
  })
    .session(session)
    .exec();
  if (!sprint)
    throw new ConflictException(
      'The destination sprint is closed or unavailable.',
    );
}
