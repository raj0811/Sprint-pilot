import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { DatabaseModule } from '../database/database.module.js';
import { WorkspaceAccessGuard } from './workspace-access.guard.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, WorkspaceAccessGuard],
  exports: [AuthService, JwtAuthGuard, WorkspaceAccessGuard],
})
export class AuthModule {}
