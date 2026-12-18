import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { ImageUploadsModule } from '../image-uploads/image-uploads.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

import { SlackModule } from '../slack/slack.module.js';

@Module({
  imports: [SlackModule, AuthModule, DatabaseModule, ImageUploadsModule, ProjectsModule],
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
