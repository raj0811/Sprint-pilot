import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import {
  GoogleController,
  GoogleAppsController,
  GoogleSprintExportController,
} from './google.controller.js';
import { GoogleService } from './google.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    GoogleController,
    GoogleAppsController,
    GoogleSprintExportController,
  ],
  providers: [GoogleService],
})
export class GoogleModule {}
