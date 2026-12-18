import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { ImageUploadsModule } from '../image-uploads/image-uploads.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SprintsController } from './sprints.controller.js';
import { SprintsService } from './sprints.service.js';
import { SprintPlanController } from './sprint-plan.controller.js';
import { SprintPlanService } from './sprint-plan.service.js';

import { SlackModule } from '../slack/slack.module.js';

@Module({
  imports: [SlackModule, AuthModule, DatabaseModule, ImageUploadsModule, ProjectsModule],
  controllers: [SprintsController, SprintPlanController],
  providers: [SprintsService, SprintPlanService],
})
export class SprintsModule {}
