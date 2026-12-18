import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema, Types } from 'mongoose';

export const CANVAS_SCOPES = ['project', 'sprint', 'task'] as const;
export type CanvasScope = (typeof CANVAS_SCOPES)[number];
export type CanvasPoint = { x: number; y: number };
export type CanvasElement = CanvasPoint & {
  id: string;
  kind: 'rectangle' | 'ellipse' | 'arrow' | 'pen' | 'text';
  w: number;
  h: number;
  text?: string;
  points?: CanvasPoint[];
};

@Schema({ timestamps: true, versionKey: false })
export class Canvas {
  @Prop({ required: true, type: MongoSchema.Types.ObjectId, select: false })
  ownerId!: Types.ObjectId;

  @Prop({ required: true, enum: CANVAS_SCOPES, type: String })
  scope!: CanvasScope;

  @Prop({ required: true, type: MongoSchema.Types.ObjectId })
  scopeId!: Types.ObjectId;

  @Prop({ required: true, maxlength: 100 }) title!: string;
  @Prop({ type: [MongoSchema.Types.Mixed], default: [] })
  elements!: CanvasElement[];
  @Prop({ type: MongoSchema.Types.Mixed, default: undefined })
  scene?: Record<string, unknown>;
  @Prop({ type: String, default: '' })
  previewSvg!: string;
  @Prop({ required: true, default: 0 }) revision!: number;
}

export const CanvasSchemaDefinition = SchemaFactory.createForClass(Canvas);
CanvasSchemaDefinition.index({
  ownerId: 1,
  scope: 1,
  scopeId: 1,
  updatedAt: -1,
});
