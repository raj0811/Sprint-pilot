import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { UserSchemaDefinition, USER_MODEL } from './schema/user.schema.js';
import { DatabaseService } from './database.service.js';
import { Project } from './schema/project.schema.js';
import { ProjectSchemaDefinition } from './schema/project.schema.js';
import { Sprint } from './schema/sprint.schema.js';
import { SprintSchemaDefinition } from './schema/sprint.schema.js';
import { Task } from './schema/task.schema.js';
import { TaskSchemaDefinition } from './schema/task.schema.js';
import type { Connection } from 'mongoose';
import { Canvas, CanvasSchemaDefinition } from './schema/canvas.schema.js';
import { PlanningRun, PlanningRunSchemaDefinition } from './schema/planning-run.schema.js';
import { WorkspaceMember, WorkspaceMemberSchema, WorkspaceTeam, WorkspaceTeamSchema, WorkspaceInvite, WorkspaceInviteSchema } from './schema/workspace.schema.js';

import { SlackInstallation, SlackInstallationSchema, SlackNotification, SlackNotificationSchema, SlackOAuthState, SlackOAuthStateSchema } from './schema/slack.schema.js';

const logger = new Logger('Database');

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SlackInstallation.name, schema: SlackInstallationSchema },
      { name: SlackNotification.name, schema: SlackNotificationSchema },
      { name: SlackOAuthState.name, schema: SlackOAuthStateSchema },
      { name: USER_MODEL, schema: UserSchemaDefinition },
      { name: Project.name, schema: ProjectSchemaDefinition },
      { name: Sprint.name, schema: SprintSchemaDefinition },
      { name: Task.name, schema: TaskSchemaDefinition },
      { name: Canvas.name, schema: CanvasSchemaDefinition },
      { name: PlanningRun.name, schema: PlanningRunSchemaDefinition },
      { name: WorkspaceMember.name, schema: WorkspaceMemberSchema },
      { name: WorkspaceTeam.name, schema: WorkspaceTeamSchema },
      { name: WorkspaceInvite.name, schema: WorkspaceInviteSchema },
    ]),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        connectTimeoutMS: 5_000,
        serverSelectionTimeoutMS: 5_000,
        minPoolSize: 0,
        maxPoolSize: 10,
        retryAttempts: 3,
        retryDelay: 1_000,
        // Await here so Nest's retry logger receives only sanitized errors.
        lazyConnection: true,
        connectionFactory: async (connection: Connection) => {
          try {
            await connection.asPromise();
          } catch {
            await connection.destroy().catch(() => {
              logger.warn('Failed to dispose of a MongoDB connection attempt.');
            });
            throw new Error(
              'MongoDB connection failed. Check network access and database credentials.',
            );
          }

          logger.log('MongoDB connection established.');
          connection.on('error', () =>
            logger.error('MongoDB connection error.'),
          );
          return connection;
        },
      }),
    }),
  ],
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
