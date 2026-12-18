import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { CanvasesController } from './canvases.controller.js';
import { CanvasesService } from './canvases.service.js';
import { CanvasDraftsService } from './canvas-drafts.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, ProjectsModule],
  controllers: [CanvasesController],
  providers: [CanvasesService, CanvasDraftsService],
})
export class CanvasesModule {}
