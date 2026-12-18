import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { PlanningController } from './planning.controller.js';
import { PlanningService } from './planning.service.js';

import { SlackModule } from '../slack/slack.module.js';

@Module({
  imports: [SlackModule, AuthModule, DatabaseModule],
  providers: [PlanningService],
  controllers: [PlanningController],
})
export class PlanningModule {}
