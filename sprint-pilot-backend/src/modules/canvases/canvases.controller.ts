import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { workspaceOwner, type AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { AllowProjectEdit, WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { CanvasesService } from './canvases.service.js';
import { CanvasDraftsService } from './canvas-drafts.service.js';

type CanvasParams = { projectId: string; scope: string; scopeId: string };

@Controller('projects/:projectId/canvases/:scope/:scopeId')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class CanvasesController {
  constructor(
    private readonly canvases: CanvasesService,
    private readonly drafts: CanvasDraftsService,
  ) {}

  @Post(':canvasId/draft')
  @AllowProjectEdit()
  @HttpCode(200)
  draft(
    @Req() req: AuthenticatedRequest,
    @Param() p: CanvasParams,
    @Param('canvasId') id: string,
    @Body() body: unknown,
  ) {
    return this.drafts.draft(
      workspaceOwner(req),
      p.projectId,
      p.scope,
      p.scopeId,
      id,
      body,
    );
  }

  @Delete(':canvasId')
  @HttpCode(204)
  remove(
    @Req() req: AuthenticatedRequest,
    @Param() p: CanvasParams,
    @Param('canvasId') id: string,
  ) {
    return this.canvases.remove(
      req.user.sub,
      p.projectId,
      p.scope,
      p.scopeId,
      id,
    );
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Param() p: CanvasParams) {
    return this.canvases.list(workspaceOwner(req), p.projectId, p.scope, p.scopeId);
  }

  @Post()
  @AllowProjectEdit()
  create(
    @Req() req: AuthenticatedRequest,
    @Param() p: CanvasParams,
    @Body() body: unknown,
  ) {
    return this.canvases.create(
      workspaceOwner(req),
      p.projectId,
      p.scope,
      p.scopeId,
      body,
    );
  }

  @Get(':canvasId')
  get(
    @Req() req: AuthenticatedRequest,
    @Param() p: CanvasParams,
    @Param('canvasId') id: string,
  ) {
    return this.canvases.get(workspaceOwner(req), p.projectId, p.scope, p.scopeId, id);
  }

  @Patch(':canvasId')
  @AllowProjectEdit()
  save(
    @Req() req: AuthenticatedRequest,
    @Param() p: CanvasParams,
    @Param('canvasId') id: string,
    @Body() body: unknown,
  ) {
    return this.canvases.save(
      workspaceOwner(req),
      p.projectId,
      p.scope,
      p.scopeId,
      id,
      body,
    );
  }
}
