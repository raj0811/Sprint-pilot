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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import {
  workspaceOwner,
  type AuthenticatedRequest,
} from '../../auth/authenticated-request.js';
import {
  AllowProjectEdit,
  WorkspaceAccessGuard,
} from '../../auth/workspace-access.guard.js';
import type { UploadedImage } from '../image-uploads/image-uploads.service.js';
import { ImageUploadInterceptor } from '../image-uploads/image-upload.interceptor.js';
import { ProjectsService } from './projects.service.js';

@Controller('projects')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return request.workspace?.projectIds
      ? this.projectsService.list(
          workspaceOwner(request),
          request.workspace.projectIds,
        )
      : this.projectsService.list(workspaceOwner(request));
  }

  @Get(':projectId')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.get(workspaceOwner(request), projectId);
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.projectsService.create(request.user.sub, body);
  }

  @Patch(':projectId')
  @AllowProjectEdit()
  update(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.update(
      workspaceOwner(request),
      projectId,
      body,
    );
  }

  @Delete(':projectId')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
  ) {
    return this.projectsService.remove(request.user.sub, projectId);
  }

  @Post(':projectId/logo')
  @AllowProjectEdit()
  @UseInterceptors(ImageUploadInterceptor)
  uploadLogo(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @UploadedFile() file?: UploadedImage,
  ) {
    return this.projectsService.uploadLogo(
      workspaceOwner(request),
      projectId,
      file,
    );
  }

  @Post(':projectId/links')
  @AllowProjectEdit()
  addLink(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.addLink(
      workspaceOwner(request),
      projectId,
      body,
    );
  }

  @Patch(':projectId/links/:linkId')
  @AllowProjectEdit()
  updateLink(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('linkId') linkId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.updateLink(
      workspaceOwner(request),
      projectId,
      linkId,
      body,
    );
  }

  @Delete(':projectId/links/:linkId')
  @AllowProjectEdit()
  @HttpCode(204)
  removeLink(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('linkId') linkId: string,
  ) {
    return this.projectsService.removeLink(
      workspaceOwner(request),
      projectId,
      linkId,
    );
  }

  @Post(':projectId/features')
  @AllowProjectEdit()
  addFeature(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.addFeature(
      workspaceOwner(request),
      projectId,
      body,
    );
  }

  @Patch(':projectId/features/:featureId')
  @AllowProjectEdit()
  updateFeature(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('featureId') featureId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.updateFeature(
      workspaceOwner(request),
      projectId,
      featureId,
      body,
    );
  }

  @Post(':projectId/features/:featureId/comments')
  @AllowProjectEdit()
  addFeatureComment(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('featureId') featureId: string,
    @Body() body: unknown,
  ) {
    return this.projectsService.addFeatureComment(
      workspaceOwner(request),
      projectId,
      featureId,
      body,
      ...(request.workspace?.role === 'editor'
        ? ([request.user.sub] as const)
        : []),
    );
  }
}
