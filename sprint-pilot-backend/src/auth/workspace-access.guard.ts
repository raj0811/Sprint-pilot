import { ForbiddenException, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../database/database.service.js';
import { objectId } from '../common/validation/request-fields.js';
import type { AuthenticatedRequest } from './authenticated-request.js';

const MEMBER_WRITE = Symbol('workspaceMemberWrite');
export const AllowMemberWrite = () => SetMetadata(MEMBER_WRITE, true);
const PROJECT_EDIT = Symbol('projectEdit');
export const AllowProjectEdit = () => SetMetadata(PROJECT_EDIT, true);
const SPRINT_LEAD = Symbol('sprintLead');
export const AllowSprintLead = () => SetMetadata(SPRINT_LEAD, true);

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(private readonly database: DatabaseService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = request.user.sub;
    const ownerId = (request.get('X-Workspace-Id') ?? userId).toLowerCase();
    if (ownerId === userId.toLowerCase()) {
      request.workspace = { ownerId, role: 'owner' };
      return true;
    }
    if (!/^[\da-f]{24}$/.test(ownerId)) throw new ForbiddenException('Invalid workspace.');
    const membership = await this.database.WorkspaceMemberSchema.findOne({
      ownerId: objectId(ownerId), userId: objectId(userId),
    }).lean().exec();
    if (!membership) throw new ForbiddenException('You do not have access to this workspace.');
    const projectId = typeof request.params.projectId === 'string' ? request.params.projectId.toLowerCase() : undefined;
    const grants = membership.projectAccess ?? {};
    const access = membership.access ?? 'member';
    const projectRole = projectId && Object.hasOwn(grants, projectId) ? grants[projectId] : undefined;
    const role = access === 'editor' || projectRole === 'editor' ? 'editor' : access === 'project' ? projectRole ?? 'project' : access;
    const list = request.route.path === '/projects';
    const roster = request.route.path === '/workspaces/current';
    if (access === 'project' && ((!projectId && !list && !roster) || (projectId && !projectRole))) {
      throw new ForbiddenException('You do not have access to this project.');
    }
    const read = request.method === 'GET' || request.method === 'HEAD';
    const handler = context.getHandler();
    const edit = projectId && role === 'editor' && this.reflector.get<boolean>(PROJECT_EDIT, handler);
    const legacyWrite = role === 'member' && this.reflector.get<boolean>(MEMBER_WRITE, handler);
    const sprintLead = this.reflector.get<boolean>(SPRINT_LEAD, handler);
    if (!read && !edit && !legacyWrite && !sprintLead) {
      throw new ForbiddenException('Only the workspace owner can make this change.');
    }
    request.workspace = { ownerId, role, projectIds: access === 'project' ? Object.keys(grants) : undefined };
    return true;
  }
}
