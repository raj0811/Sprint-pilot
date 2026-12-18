import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { SlackNotificationsService } from './slack-notifications.service.js';
import {
  ProjectSlackController,
  SlackOAuthController,
} from './slack.controller.js';
import { SlackService } from './slack.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ProjectSlackController, SlackOAuthController],
  providers: [SlackService, SlackNotificationsService],
  exports: [SlackNotificationsService],
})
export class SlackModule {}
