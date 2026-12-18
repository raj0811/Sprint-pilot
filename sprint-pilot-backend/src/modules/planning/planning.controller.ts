import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/authenticated-request.js';
import { WorkspaceAccessGuard } from '../../auth/workspace-access.guard.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { PlanningService } from './planning.service.js';

@Controller('planning')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  @Post('draft')
  @HttpCode(200)
  draft(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const requestId = request.res?.getHeader('X-Request-Id');
    return this.planning.draft(
      request.user.sub,
      body,
      typeof requestId === 'string' ? requestId : undefined,
    );
  }

  @Post('apply')
  @HttpCode(200)
  apply(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.planning.apply(request.user.sub, body);
  }
}
