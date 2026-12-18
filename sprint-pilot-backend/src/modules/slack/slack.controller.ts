import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import { SlackService } from './slack.service.js';

@Controller('projects/:projectId/slack')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class ProjectSlackController {
  constructor(private readonly slack: SlackService) {}

  @Get()
  status(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
  ) {
    this.requireOwner(req);
    return this.slack.status(req.user.sub, project);
  }

  @Get('channels')
  channels(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Query('cursor') cursor: unknown,
  ) {
    this.requireOwner(req);
    return this.slack.channels(req.user.sub, project, cursor);
  }

  @Post('test')
  @HttpCode(200)
  testDelivery(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
  ) {
    this.requireOwner(req);
    const requestId = req.res?.getHeader('X-Request-Id');
    return this.slack.testDelivery(
      req.user.sub,
      project,
      typeof requestId === 'string' ? requestId : undefined,
    );
  }

  @Post('authorize')
  authorize(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
  ) {
    return this.slack.authorize(req.user.sub, project);
  }

  @Patch()
  save(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
    @Body() body: unknown,
  ) {
    return this.slack.save(req.user.sub, project, body);
  }

  @Delete()
  @HttpCode(204)
  disconnect(
    @Req() req: AuthenticatedRequest,
    @Param('projectId') project: string,
  ) {
    return this.slack.disconnect(req.user.sub, project);
  }

  private requireOwner(req: AuthenticatedRequest) {
    if (req.workspace?.ownerId !== req.user.sub)
      throw new ForbiddenException(
        'Only the workspace owner can manage Slack.',
      );
  }
}

@Controller('slack')
@UseGuards(JwtAuthGuard)
export class SlackOAuthController {
  constructor(private readonly slack: SlackService) {}

  @Post('callback')
  @HttpCode(200)
  complete(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.slack.complete(req.user.sub, body);
  }
}
