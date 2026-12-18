import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import { GoogleService } from './google.service.js';

type AuthorizationStart = { state?: unknown; challenge?: unknown };
type AuthorizationFinish = { code?: unknown; verifier?: unknown };

@Controller('google/login')
export class GoogleController {
  constructor(private readonly google: GoogleService) {}

  @Post('start')
  start(@Body() body: AuthorizationStart) {
    return this.google.authorize(body.state, body.challenge, false);
  }

  @Post('finish')
  finish(@Body() body: AuthorizationFinish) {
    return this.google.signIn(body.code, body.verifier);
  }
}

@Controller('google/apps')
@UseGuards(JwtAuthGuard)
export class GoogleAppsController {
  constructor(private readonly google: GoogleService) {}

  @Get()
  status(@Req() request: AuthenticatedRequest) {
    return this.google.status(request.user.sub);
  }

  @Post('start')
  start(@Body() body: AuthorizationStart) {
    return this.google.authorize(body.state, body.challenge, true);
  }

  @Post('finish')
  finish(
    @Req() request: AuthenticatedRequest,
    @Body() body: AuthorizationFinish,
  ) {
    return this.google.connect(request.user.sub, body.code, body.verifier);
  }

  @Delete()
  disconnect(@Req() request: AuthenticatedRequest) {
    return this.google.disconnect(request.user.sub);
  }

  @Get('files')
  files(@Req() request: AuthenticatedRequest) {
    return this.google.files(request.user.sub);
  }

  @Get('availability')
  availability(@Req() request: AuthenticatedRequest) {
    return this.google.availability(request.user.sub);
  }
}

@Controller('projects/:projectId/sprints/:sprintId/google-export')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class GoogleSprintExportController {
  constructor(private readonly google: GoogleService) {}

  @Post()
  export(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('sprintId') sprintId: string,
    @Body() body: { format?: unknown },
  ) {
    return this.google.exportSprint(
      request.user.sub,
      projectId,
      sprintId,
      body.format,
    );
  }
}
