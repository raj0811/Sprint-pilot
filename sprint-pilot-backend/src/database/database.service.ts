import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { User } from './schema/user.schema.js';
import { Project } from './schema/project.schema.js';
import { Sprint } from './schema/sprint.schema.js';
import { Task } from './schema/task.schema.js';
import { Canvas } from './schema/canvas.schema.js';
import { PlanningRun } from './schema/planning-run.schema.js';
import { WorkspaceMember, WorkspaceTeam, WorkspaceInvite } from './schema/workspace.schema.js';

import { SlackInstallation, SlackNotification, SlackOAuthState } from './schema/slack.schema.js';

@Injectable()
export class DatabaseService {
  constructor(
    @InjectModel(User.name) readonly UserSchema: Model<User>,
    @InjectModel(Project.name) readonly ProjectSchema: Model<Project>,
    @InjectModel(Sprint.name) readonly SprintSchema: Model<Sprint>,
    @InjectModel(Task.name) readonly TaskSchema: Model<Task>,
    @InjectModel(Canvas.name) readonly CanvasSchema: Model<Canvas>,
    @InjectModel(PlanningRun.name) readonly PlanningRunSchema: Model<PlanningRun>,
    @InjectModel(WorkspaceMember.name) readonly WorkspaceMemberSchema: Model<WorkspaceMember>,
    @InjectModel(WorkspaceTeam.name) readonly WorkspaceTeamSchema: Model<WorkspaceTeam>,
    @InjectModel(WorkspaceInvite.name) readonly WorkspaceInviteSchema: Model<WorkspaceInvite>,
    @InjectModel(SlackInstallation.name) readonly SlackInstallationSchema: Model<SlackInstallation>,
    @InjectModel(SlackNotification.name) readonly SlackNotificationSchema: Model<SlackNotification>,
    @InjectModel(SlackOAuthState.name) readonly SlackOAuthStateSchema: Model<SlackOAuthState>,
  ) {}
}
