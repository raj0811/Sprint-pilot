import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { workspaceOwner, type AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { AllowProjectEdit, WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import type { UploadedImage } from '../image-uploads/image-uploads.service.js';
import { ImageUploadInterceptor } from '../image-uploads/image-upload.interceptor.js';
import { SprintsService } from './sprints.service.js';

@Controller('projects/:projectId/sprints')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class SprintsController {
  constructor(private readonly sprintsService: SprintsService) {}

  @Get()
  listSprints(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
  ) {
    return this.sprintsService.list(workspaceOwner(request), projectId);
  }

  @Post()
  @AllowProjectEdit()
  createSprint(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.sprintsService.create(workspaceOwner(request), projectId, body);
  }

  @Patch('order')
  @AllowProjectEdit()
  reorderSprints(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.sprintsService.reorder(workspaceOwner(request), projectId, body);
  }

  @Patch(':sprintId/leader')
  assignLeader(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('sprintId') sprintId: string, @Body() body: unknown) {
    return this.sprintsService.assignLeader(request.user.sub, projectId, sprintId, body);
  }

  @Patch(':sprintId')
  @AllowProjectEdit()
  updateSprint(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('sprintId') sprintId: string,
    @Body() body: unknown,
  ) {
    return this.sprintsService.update(
      workspaceOwner(request),
      projectId,
      sprintId,
      body,
    );
  }

  @Post(':sprintId/images')
  @AllowProjectEdit()
  @UseInterceptors(ImageUploadInterceptor)
  addImage(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('sprintId') sprintId: string,
    @UploadedFile() file?: UploadedImage,
  ) {
    return this.sprintsService.addImage(
      workspaceOwner(request),
      projectId,
      sprintId,
      file,
    );
  }
}
