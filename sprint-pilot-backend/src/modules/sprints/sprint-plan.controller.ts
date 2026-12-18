import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  workspaceOwner,
  type AuthenticatedRequest,
} from '../../auth/authenticated-request.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import {
  AllowProjectEdit,
  AllowSprintLead,
  WorkspaceAccessGuard,
} from '../../auth/workspace-access.guard.js';
import { SprintPlanService } from './sprint-plan.service.js';

@Controller('projects/:projectId')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class SprintPlanController {
  constructor(private readonly plan: SprintPlanService) {}

  @Get('sprints/:sprintId/plan')
  get(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Param('sprintId') sprint: string,
  ) {
    return this.plan.get(workspaceOwner(req), project, sprint, req.user.sub);
  }

  @Post('sprints/:sprintId/plan')
  @AllowSprintLead()
  change(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Param('sprintId') sprint: string,
    @Body() body: unknown,
  ) {
    return this.plan.change(
      workspaceOwner(req),
      project,
      sprint,
      req.user.sub,
      body,
    );
  }

  @Post('backlog/rank')
  @AllowProjectEdit()
  rank(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Body() body: unknown,
  ) {
    return this.plan.rank(workspaceOwner(req), project, body);
  }

  @Patch('tasks/:taskId/dependency')
  @AllowProjectEdit()
  dependency(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Param('taskId') task: string,
    @Body() body: unknown,
  ) {
    return this.plan.dependency(workspaceOwner(req), project, task, body);
  }
}
