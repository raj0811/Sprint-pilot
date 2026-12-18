import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';

const objectId = MongoSchema.Types.ObjectId;

@Schema({ versionKey: false })
export class SlackInstallation {
  @Prop({ type: objectId, required: true, unique: true })
  ownerId!: Types.ObjectId;
  @Prop({ required: true }) teamId!: string;
  @Prop({ required: true }) teamName!: string;
  @Prop({ required: true, select: false }) encryptedToken!: string;
}
export const SlackInstallationSchema =
  SchemaFactory.createForClass(SlackInstallation);

@Schema({ versionKey: false })
export class SlackOAuthState {
  @Prop({ required: true, unique: true }) digest!: string;
  @Prop({ type: objectId, required: true }) ownerId!: Types.ObjectId;
  @Prop({ type: objectId, required: true }) projectId!: Types.ObjectId;
  @Prop({ required: true, type: Date, expires: 0 }) expiresAt!: Date;
}
export const SlackOAuthStateSchema =
  SchemaFactory.createForClass(SlackOAuthState);

@Schema({ _id: false })
export class SlackProjectSettings {
  @Prop({ required: true }) teamId!: string;
  @Prop({ required: true }) channelId!: string;
  @Prop({ required: true }) channelName!: string;
  @Prop({ required: true }) announceSprints!: boolean;
  @Prop({ required: true }) announceTasks!: boolean;
  @Prop({ required: true }) notifyAssignees!: boolean;
  @Prop({ type: Boolean, default: false }) mentionAssignees?: boolean;
}
export const SlackProjectSettingsSchema =
  SchemaFactory.createForClass(SlackProjectSettings);

export type SlackEventKind =
  'sprint' | 'task' | 'assignment' | 'assignment_channel';

@Schema({ versionKey: false })
export class SlackNotification {
  @Prop({ required: true, unique: true }) key!: string;
  @Prop({ required: true, type: objectId }) ownerId!: Types.ObjectId;
  @Prop({ required: true, type: objectId }) projectId!: Types.ObjectId;
  @Prop({ required: true, type: objectId }) itemId!: Types.ObjectId;
  @Prop({ type: objectId }) assigneeId?: Types.ObjectId;
  @Prop({
    type: String,
    required: true,
    enum: ['sprint', 'task', 'assignment', 'assignment_channel'],
  })
  kind!: SlackEventKind;
  @Prop({ required: true }) teamId!: string;
  @Prop({ required: true }) channelId!: string;
  @Prop({ required: true, default: 0 }) attempts!: number;
  @Prop({
    type: String,
    required: true,
    default: 'pending',
    enum: ['pending', 'sent', 'skipped', 'failed'],
  })
  status!: 'pending' | 'sent' | 'skipped' | 'failed';
  @Prop({ required: true, type: Date }) nextAttemptAt!: Date;
  @Prop({ type: Date, expires: 0 }) expiresAt?: Date;
}
export const SlackNotificationSchema =
  SchemaFactory.createForClass(SlackNotification);
SlackNotificationSchema.index({ status: 1, nextAttemptAt: 1 });
