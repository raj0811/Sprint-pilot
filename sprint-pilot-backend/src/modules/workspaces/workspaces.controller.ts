import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { workspaceOwner, type AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import { WorkspacesService } from './workspaces.service.js';

@Controller('workspaces')
@UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) { return this.workspaces.list(req.user.sub); }

  @Get('current')
  @UseGuards(WorkspaceAccessGuard)
  roster(@Req() req: AuthenticatedRequest) { return req.workspace?.role === 'project' ? { members: [], teams: [] } : this.workspaces.roster(workspaceOwner(req), req.workspace?.role === 'owner'); }

  @Post('teams')
  @UseGuards(WorkspaceAccessGuard)
  team(@Req() req: AuthenticatedRequest, @Body() body: unknown) { return this.workspaces.team(req.user.sub, body); }

  @Post('invites')
  @UseGuards(WorkspaceAccessGuard)
  invite(@Req() req: AuthenticatedRequest, @Body() body: unknown) { return this.workspaces.invite(req.user.sub, body); }

  @Post('members')
  @UseGuards(WorkspaceAccessGuard)
  member(@Req() req: AuthenticatedRequest, @Body() body: unknown) { return this.workspaces.updateMember(req.user.sub, body); }

  @Post('join')
  join(@Req() req: AuthenticatedRequest, @Body() body: unknown) { return this.workspaces.join(req.user.sub, body); }
}
