import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import {
  objectBody,
  objectId,
  requiredText,
} from '../../common/validation/request-fields.js';
import type { AccessRole } from '../../database/schema/workspace.schema.js';

function accessRole(value: unknown): AccessRole {
  if (value === 'viewer' || value === 'editor') return value;
  throw new BadRequestException('Choose Viewer or Editor.');
}

const MAX_SELECTED_PROJECTS = 100;

function selectedProjectIds(value: unknown, allowEmpty: boolean) {
  if (
    !Array.isArray(value) ||
    value.length > MAX_SELECTED_PROJECTS ||
    (!allowEmpty && !value.length)
  ) {
    throw new BadRequestException(
      'Choose up to 100 projects, with at least one project for an invite.',
    );
  }
  return [
    ...new Map(
      value.map((entry: unknown) => {
        const id = objectId(entry, 'projectId');
        return [String(id), id] as const;
      }),
    ).values(),
  ];
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class WorkspacesService {
  constructor(private readonly db: DatabaseService) {}

  async list(actor: string) {
    const userId = objectId(actor);
    const memberships = await this.db.WorkspaceMemberSchema.find({ userId })
      .lean()
      .exec();
    const ids = memberships.map(({ ownerId }) => ownerId);
    const accounts = await this.db.UserSchema.find({
      _id: { $in: [userId, ...ids] },
    })
      .select('name')
      .lean()
      .exec();
    const names = new Map(accounts.map(({ _id, name }) => [String(_id), name]));
    return [
      {
        id: String(userId),
        name: names.get(String(userId)) ?? 'My workspace',
        role: 'owner',
      },
      ...memberships
        .filter(
          ({ ownerId, access, projectAccess }) =>
            names.has(String(ownerId)) &&
            (access !== 'project' ||
              Object.keys(projectAccess ?? {}).length > 0),
        )
        .map(({ ownerId, access, projectAccess }) => ({
          id: String(ownerId),
          name: names.get(String(ownerId)),
          role: access ?? 'member',
          projectAccess,
        })),
    ];
  }

  async roster(owner: string, includeProjectOnly: boolean) {
    const ownerId = objectId(owner);
    const [memberships, teams] = await Promise.all([
      this.db.WorkspaceMemberSchema.find({
        ownerId,
        ...(!includeProjectOnly && { access: { $ne: 'project' } }),
      })
        .lean()
        .exec(),
      this.db.WorkspaceTeamSchema.find({ ownerId })
        .select('name')
        .sort({ name: 1 })
        .lean()
        .exec(),
    ]);
    const membership = new Map(
      memberships.map((entry) => [String(entry.userId), entry]),
    );
    const people = await this.db.UserSchema.find({
      _id: { $in: [ownerId, ...memberships.map((entry) => entry.userId)] },
    })
      .select('name email')
      .sort({ name: 1 })
      .lean()
      .exec();
    return {
      teams: teams.map(({ _id, name }) => ({ id: String(_id), name })),
      members: people.map(({ _id, name, email }) => ({
        id: String(_id),
        name,
        email,
        role: _id.equals(ownerId)
          ? 'owner'
          : (membership.get(String(_id))?.access ?? 'member'),
        teamIds: membership.get(String(_id))?.teamIds.map(String) ?? [],
        projectAccess: membership.get(String(_id))?.projectAccess,
      })),
    };
  }

  async team(owner: string, input: unknown) {
    const name = requiredText(objectBody(input).name, 'Team name', 80);
    try {
      const team = await this.db.WorkspaceTeamSchema.create({
        ownerId: objectId(owner),
        name,
        nameKey: name.toLowerCase(),
      });
      return { id: String(team._id), name: team.name };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException('A team with that name already exists.');
      }
      throw error;
    }
  }

  async invite(owner: string, input: unknown) {
    const ownerId = objectId(owner);
    const body = objectBody(input);
    const email = requiredText(body.email, 'Email', 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new BadRequestException('Enter a valid email address.');
    const account = await this.db.UserSchema.findById(ownerId)
      .select('email')
      .lean()
      .exec();
    if (account?.email === email)
      throw new BadRequestException('You already own this workspace.');
    const teamId = body.teamId ? objectId(body.teamId, 'teamId') : undefined;
    const projectId = body.projectId
      ? await this.project(owner, body.projectId)
      : undefined;
    const projectIds =
      body.projectIds === undefined
        ? undefined
        : selectedProjectIds(body.projectIds, false);
    const access = accessRole(body.access ?? 'viewer');
    if (projectId && projectIds)
      throw new BadRequestException('Choose either projectId or projectIds.');
    if (teamId && (projectId || projectIds))
      throw new BadRequestException('Team invites require workspace access.');
    if (projectIds) await this.requireProjects(ownerId, projectIds);
    if (
      teamId &&
      !(await this.db.WorkspaceTeamSchema.exists({ _id: teamId, ownerId }))
    ) {
      throw new NotFoundException('Team not found.');
    }
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.db.WorkspaceInviteSchema.create({
      ownerId,
      email,
      teamId,
      projectId,
      projectIds,
      access,
      tokenHash: hashToken(token),
      expiresAt,
    });
    return { token, expiresAt };
  }

  async join(actor: string, value: unknown) {
    const userId = objectId(actor);
    const { token } = objectBody(value);
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      throw new BadRequestException('Invalid invitation link.');
    const account = await this.db.UserSchema.findById(userId)
      .select('email')
      .lean()
      .exec();
    if (!account)
      throw new ForbiddenException('Sign in to accept this invitation.');
    return this.db.WorkspaceInviteSchema.db.transaction(async (session) => {
      const invite = await this.db.WorkspaceInviteSchema.findOne({
        tokenHash: hashToken(token),
        expiresAt: { $gt: new Date() },
      })
        .session(session)
        .lean()
        .exec();
      if (!invite)
        throw new BadRequestException(
          'This invitation is invalid or has expired.',
        );
      if (
        invite.email !== account.email.toLowerCase() ||
        (invite.acceptedBy && !invite.acceptedBy.equals(userId))
      ) {
        throw new ForbiddenException(
          'Sign in with the email address that was invited.',
        );
      }
      if (!invite.acceptedBy) {
        const { ownerId, teamId, projectId, projectIds } = invite;
        const access = invite.access ?? 'viewer';
        const member = await this.db.WorkspaceMemberSchema.findOne({
          ownerId,
          userId,
        })
          .select('+projectScopeUpdatedAt')
          .session(session)
          .lean()
          .exec();
        if (
          member?.projectScopeUpdatedAt &&
          (!invite.createdAt ||
            invite.createdAt <= member.projectScopeUpdatedAt)
        ) {
          throw new BadRequestException(
            'This invitation was replaced by newer project access settings.',
          );
        }
        if (!projectId && !projectIds && member?.access === 'project') {
          throw new ForbiddenException(
            'Ask the workspace owner to edit your project access.',
          );
        }
        if (projectIds || projectId)
          await this.requireProjects(
            ownerId,
            projectIds ?? [projectId!],
            session,
          );

        await this.db.WorkspaceMemberSchema.updateOne(
          { ownerId, userId },
          projectIds
            ? {
                $setOnInsert: { ownerId, userId },
                $set: {
                  access: 'project',
                  projectAccess: Object.fromEntries(
                    projectIds.map((id) => [String(id), access]),
                  ),
                  projectScopeUpdatedAt: new Date(),
                },
              }
            : projectId
              ? {
                  $setOnInsert: { ownerId, userId, access: 'project' },
                  $set: { [`projectAccess.${projectId}`]: access },
                }
              : {
                  $setOnInsert: { ownerId, userId },
                  $set: { access },
                  ...(teamId && { $addToSet: { teamIds: teamId } }),
                },
          { upsert: true, session },
        ).exec();
        await this.db.WorkspaceInviteSchema.updateOne(
          { _id: invite._id },
          { $set: { acceptedBy: userId } },
          { session },
        ).exec();
      }
      const owner = await this.db.UserSchema.findById(invite.ownerId)
        .select('name')
        .session(session)
        .lean()
        .exec();
      if (!owner) throw new NotFoundException('Workspace not found.');
      const member = await this.db.WorkspaceMemberSchema.findOne({
        ownerId: invite.ownerId,
        userId,
      })
        .session(session)
        .lean()
        .exec();
      return {
        id: String(invite.ownerId),
        name: owner.name,
        role: member?.access ?? 'member',
        projectAccess: member?.projectAccess,
      };
    });
  }

  private async requireProjects(
    ownerId: Types.ObjectId,
    ids: Types.ObjectId[],
    session?: ClientSession,
  ) {
    if (!ids.length) return;
    const count = await this.db.ProjectSchema.countDocuments({
      _id: { $in: ids },
      ownerId,
      deletedAt: { $exists: false },
    })
      .session(session ?? null)
      .exec();
    if (count !== ids.length)
      throw new NotFoundException(
        'One or more selected projects are unavailable.',
      );
  }

  private async project(owner: string, value: unknown) {
    const projectId = objectId(value, 'projectId');
    if (
      !(await this.db.ProjectSchema.exists({
        _id: projectId,
        ownerId: objectId(owner),
        deletedAt: { $exists: false },
      }))
    ) {
      throw new NotFoundException('Project not found.');
    }
    return projectId;
  }

  async updateMember(owner: string, value: unknown) {
    const body = objectBody(value);
    const ownerId = objectId(owner);
    const userId = objectId(body.userId, 'userId');
    const scope = { ownerId, userId };
    if (body.action === 'project-access') {
      const grants = objectBody(body.projectAccess);
      const projects = selectedProjectIds(Object.keys(grants), true);
      const projectAccess = Object.fromEntries(
        Object.entries(grants).map(([key, value]) => [
          String(objectId(key, 'projectId')),
          accessRole(value),
        ]),
      );
      await this.requireProjects(ownerId, projects);
      const result = await this.db.WorkspaceMemberSchema.updateOne(scope, {
        $set: {
          access: 'project',
          projectScopeUpdatedAt: new Date(),
          ...(projects.length && { projectAccess }),
        },
        ...(!projects.length && { $unset: { projectAccess: 1 } }),
      }).exec();
      if (!result.matchedCount)
        throw new NotFoundException('Member not found.');
      return { updated: true };
    }
    const projectId = body.projectId
      ? await this.project(owner, body.projectId)
      : undefined;
    if (body.action === 'access') {
      const access = body.access === null ? null : accessRole(body.access);
      const result = await this.db.WorkspaceMemberSchema.updateOne(
        scope,
        projectId
          ? access === null
            ? { $unset: { [`projectAccess.${projectId}`]: 1 } }
            : { $set: { [`projectAccess.${projectId}`]: access } }
          : access === null
            ? { $set: { access: 'project', teamIds: [] } }
            : { $set: { access } },
      );
      if (!result.matchedCount)
        throw new NotFoundException('Member not found.');
    } else if (body.action === 'team' && typeof body.add === 'boolean') {
      const teamId = objectId(body.teamId, 'teamId');
      if (!(await this.db.WorkspaceTeamSchema.exists({ _id: teamId, ownerId })))
        throw new NotFoundException('Team not found.');
      const result = await this.db.WorkspaceMemberSchema.updateOne(
        { ...scope, access: { $ne: 'project' } },
        body.add
          ? { $addToSet: { teamIds: teamId } }
          : { $pull: { teamIds: teamId } },
      );
      if (!result.matchedCount)
        throw new NotFoundException('Workspace member not found.');
    } else {
      throw new BadRequestException('Invalid member update.');
    }
    return { updated: true };
  }
}
