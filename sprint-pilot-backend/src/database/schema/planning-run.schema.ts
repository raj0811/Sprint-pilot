import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';

export type PlanningResult = {
  projectId: string;
  sprintId?: string;
  taskId?: string;
};

@Schema({ timestamps: true, versionKey: false })
export class PlanningRun {
  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  ownerId!: Types.ObjectId;
  @Prop({ required: true, type: MongoSchema.Types.Mixed })
  result!: PlanningResult;
}

export const PlanningRunSchemaDefinition =
  SchemaFactory.createForClass(PlanningRun);
