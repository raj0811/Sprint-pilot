import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { ImageAttachment, ImageAttachmentSchema } from './attachment.schema.js';

export const TASK_STATUSES = [
  'todo', 'progress', 'done', 'blocked', 'hold', 'qa', 'review', 'rollbacked',
  'in-progress',
] as const;

@Schema({ _id: false })
export class TaskComment {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId }) userId!: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 100 }) authorName!: string;
  @Prop({ required: true, trim: true, maxlength: 2000 }) body!: string;
  @Prop({ required: true, default: Date.now }) createdAt!: Date;
}

export const TaskCommentSchema = SchemaFactory.createForClass(TaskComment);

@Schema({ _id: false })
export class TaskDependency {
  @Prop({ type: Types.ObjectId, required: true }) taskId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) resolverId!: Types.ObjectId;
  @Prop({ required: true, maxlength: 400 }) nextAction!: string;
}
const TaskDependencySchema = SchemaFactory.createForClass(TaskDependency);

@Schema({ timestamps: true, versionKey: false })
export class Task {
  @Prop({ required: true, index: true, select: false }) ownerId!: Types.ObjectId;
  @Prop({ required: true, index: true }) projectId!: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, index: true }) sprintId?: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, index: true }) parentTaskId?: Types.ObjectId;
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 160 }) title!: string;
  @Prop({ trim: true, maxlength: 4000, default: '' }) description!: string;
  @Prop({ enum: TASK_STATUSES, default: 'todo' }) status!: string;
  @Prop({ enum: ['low', 'medium', 'high'], default: 'medium' }) priority!: string;
  @Prop({ type: Number, min: 0, default: 0 }) order!: number;
  @Prop({ type: [TaskCommentSchema], default: [] }) comments!: TaskComment[];
  @Prop({ type: [ImageAttachmentSchema], default: [] }) images!: ImageAttachment[];
  @Prop({ type: Date }) startDate?: Date;
  @Prop({ type: Date }) endDate?: Date;
  @Prop({ type: Date }) dueDate?: Date;
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] }) assigneeIds!: Types.ObjectId[];
  @Prop({ type: Number, min: 0.25, max: 1000 }) estimateHours?: number;
  @Prop({ enum: ['committed', 'stretch'] }) commitment?: 'committed' | 'stretch';
  @Prop({ type: [TaskDependencySchema], default: undefined }) dependencies?: TaskDependency[];
}

export const TaskSchemaDefinition = SchemaFactory.createForClass(Task);
TaskSchemaDefinition.index({ ownerId: 1, projectId: 1, sprintId: 1, order: 1 });
