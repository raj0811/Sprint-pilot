import {
  Body,
  Controller,
  ForbiddenException,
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
import { AllowMemberWrite, AllowProjectEdit, WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import type { UploadedImage } from '../image-uploads/image-uploads.service.js';
import { ImageUploadInterceptor } from '../image-uploads/image-upload.interceptor.js';
import { TasksService } from './tasks.service.js';

@Controller('projects/:projectId/tasks')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  listTasks(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
  ) {
    return this.tasksService.list(workspaceOwner(request), projectId);
  }

  @Post()
  @AllowProjectEdit()
  createTask(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    return this.tasksService.create(workspaceOwner(request), projectId, body);
  }

  @Patch(':taskId/assignee')
  assign(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() body: unknown) {
    return this.tasksService.assign(request.user.sub, projectId, taskId, body);
  }

  @Patch(':taskId')
  @AllowProjectEdit()
  @AllowMemberWrite()
  updateTask(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    if (request.workspace?.role === 'member') {
      return this.tasksService.updateMemberStatus(workspaceOwner(request), request.user.sub, projectId, taskId, body);
    }
    if (request.workspace?.role === 'editor' && typeof body === 'object' && body !== null &&
      'projectId' in body && body.projectId !== projectId) {
      throw new ForbiddenException('Only the workspace owner can move tasks between projects.');
    }
    return this.tasksService.update(workspaceOwner(request), projectId, taskId, body);
  }

  @Post(':taskId/comments')
  @AllowProjectEdit()
  @AllowMemberWrite()
  addComment(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    return this.tasksService.addComment(workspaceOwner(request), projectId, taskId, body, request.user.sub);
  }

  @Post(':taskId/images')
  @AllowProjectEdit()
  @UseInterceptors(ImageUploadInterceptor)
  addImage(
    @Req() request: AuthenticatedRequest,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @UploadedFile() file?: UploadedImage,
  ) {
    return this.tasksService.addImage(
      workspaceOwner(request),
      projectId,
      taskId,
      file,
    );
  }
}
