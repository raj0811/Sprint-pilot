import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';

export type AccessRole = 'viewer' | 'editor';
export type WorkspaceRole = 'owner' | 'member' | AccessRole | 'project';

@Schema({ timestamps: true, versionKey: false })
export class WorkspaceMember {
  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  ownerId!: Types.ObjectId;
  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  userId!: Types.ObjectId;
  @Prop({ type: [MongoSchema.Types.ObjectId], default: [] })
  teamIds!: Types.ObjectId[];
  @Prop({ enum: ['viewer', 'editor', 'project'], type: String }) access?:
    AccessRole | 'project';
  @Prop({ type: MongoSchema.Types.Mixed }) projectAccess?: Record<
    string,
    AccessRole
  >;
  @Prop({ type: Date, select: false }) projectScopeUpdatedAt?: Date;
}
export const WorkspaceMemberSchema =
  SchemaFactory.createForClass(WorkspaceMember);
WorkspaceMemberSchema.index({ ownerId: 1, userId: 1 }, { unique: true });
WorkspaceMemberSchema.index({ userId: 1 });

@Schema({ timestamps: true, versionKey: false })
export class WorkspaceTeam {
  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  ownerId!: Types.ObjectId;
  @Prop({ required: true, maxlength: 80 }) name!: string;
  @Prop({ required: true, select: false }) nameKey!: string;
}
export const WorkspaceTeamSchema = SchemaFactory.createForClass(WorkspaceTeam);
WorkspaceTeamSchema.index({ ownerId: 1, nameKey: 1 }, { unique: true });

@Schema({ timestamps: true, versionKey: false })
export class WorkspaceInvite {
  createdAt?: Date;
  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  ownerId!: Types.ObjectId;
  @Prop({ required: true }) email!: string;
  @Prop({ required: true, unique: true, select: false }) tokenHash!: string;
  @Prop({ type: MongoSchema.Types.ObjectId }) teamId?: Types.ObjectId;
  @Prop({ type: MongoSchema.Types.ObjectId }) projectId?: Types.ObjectId;
  @Prop({ type: [MongoSchema.Types.ObjectId], default: undefined })
  projectIds?: Types.ObjectId[];
  @Prop({ enum: ['viewer', 'editor'], type: String }) access?: AccessRole;
  @Prop({ required: true, type: Date, expires: 0 }) expiresAt!: Date;
  @Prop({ type: MongoSchema.Types.ObjectId }) acceptedBy?: Types.ObjectId;
}
export const WorkspaceInviteSchema =
  SchemaFactory.createForClass(WorkspaceInvite);
