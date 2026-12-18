import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { ImageAttachment, ImageAttachmentSchema } from './attachment.schema.js';

export type SprintScopeRecord = {
  id: string; title: string; status: string; estimateHours: number | null; commitment: 'committed' | 'stretch';
};

export type SprintBaseline = {
  at: Date; goal: string; startDate?: Date; endDate?: Date; scope: SprintScopeRecord[];
};

export type SprintClosure = {
  at: Date; outcome: 'met' | 'partially-met' | 'missed'; notes: string;
  scope: SprintScopeRecord[]; destinationId: string | null;
};

export type SprintScopeEvent = {
  at: Date;
  kind: 'added' | 'removed' | 'estimate' | 'commitment';
  taskId: string;
  title: string;
  before?: string | number | null;
  after?: string | number | null;
};

@Schema({ _id: false })
export class SprintCapacity {
  @Prop({ type: Types.ObjectId, required: true }) userId!: Types.ObjectId;
  @Prop({ type: Number, required: true, min: 0, max: 1000 }) hours!: number;
  @Prop({ trim: true, maxlength: 60 }) role?: string;
}
const SprintCapacitySchema = SchemaFactory.createForClass(SprintCapacity);

@Schema({ timestamps: true, versionKey: false })
export class Sprint {
  @Prop({ required: true, index: true, select: false }) ownerId!: Types.ObjectId;
  @Prop({ required: true, index: true }) projectId!: Types.ObjectId;
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 120 }) name!: string;
  @Prop({ trim: true, maxlength: 2000, default: '' }) goal!: string;
  @Prop({ enum: ['planned', 'active', 'completed'], default: 'planned' }) status!: string;
  @Prop({ type: Date }) startDate?: Date;
  @Prop({ type: Date }) endDate?: Date;
  @Prop({ type: Types.ObjectId }) leaderId?: Types.ObjectId;
  @Prop({ type: [ImageAttachmentSchema], default: [] }) images!: ImageAttachment[];
  @Prop({ type: [SprintCapacitySchema], default: undefined }) capacity?: SprintCapacity[];
  @Prop({ type: MongooseSchema.Types.Mixed, select: false }) baseline?: SprintBaseline;
  @Prop({ type: MongooseSchema.Types.Mixed, select: false }) closure?: SprintClosure;
  @Prop({ type: [MongooseSchema.Types.Mixed], default: undefined, select: false }) scopeEvents?: SprintScopeEvent[];
}

export const SprintSchemaDefinition = SchemaFactory.createForClass(Sprint);
