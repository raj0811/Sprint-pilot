import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnvironment } from './config/environment.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';

import { HealthModule } from './modules/health/health.module.js';
import { HttpErrorFilter } from './common/http/http-error.filter.js';
import { JsonObjectBodyPipe } from './common/http/json-object-body.pipe.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { SprintsModule } from './modules/sprints/sprints.module.js';
import { TasksModule } from './modules/tasks/tasks.module.js';
import { CanvasesModule } from './modules/canvases/canvases.module.js';
import { PlanningModule } from './modules/planning/planning.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';
import { GoogleModule } from './modules/google/google.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    ProjectsModule,
    SprintsModule,
    TasksModule,
    CanvasesModule,
    PlanningModule,
    WorkspacesModule,
    GoogleModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    { provide: APP_PIPE, useClass: JsonObjectBodyPipe },
  ],
})
export class AppModule {}
