import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ _id: true, id: false })
export class ProjectFeatureComment {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId }) userId!: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 100 }) authorName!: string;
  @Prop({ required: true, trim: true, maxlength: 2000 }) body!: string;
  @Prop({ required: true, default: Date.now }) createdAt!: Date;
}

export const ProjectFeatureCommentSchema = SchemaFactory.createForClass(ProjectFeatureComment);

@Schema({ _id: true, id: false })
export class ProjectFeature {
  declare _id: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 160 }) title!: string;
  @Prop({ trim: true, maxlength: 2000, default: '' }) description!: string;
  @Prop({ type: Boolean, default: false }) completed!: boolean;
  @Prop({ type: [ProjectFeatureCommentSchema], default: [] }) comments!: ProjectFeatureComment[];
}

export const ProjectFeatureSchema = SchemaFactory.createForClass(ProjectFeature);
