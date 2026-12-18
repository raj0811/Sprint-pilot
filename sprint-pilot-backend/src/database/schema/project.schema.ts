import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import {
  ProjectFeature,
  ProjectFeatureSchema,
} from './project-feature.schema.js';
import { ImageAttachment, ImageAttachmentSchema } from './attachment.schema.js';

import {
  SlackProjectSettings,
  SlackProjectSettingsSchema,
} from './slack.schema.js';

@Schema({ versionKey: false })
export class ProjectLink {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 80 }) label!: string;
  @Prop({ required: true, maxlength: 2048 }) url!: string;
  @Prop({ maxlength: 80 }) icon?: string;
  @Prop({ match: /^#[\da-f]{6}$/i }) iconColor?: string;
}

const ProjectLinkSchema = SchemaFactory.createForClass(ProjectLink);

@Schema({ timestamps: true, versionKey: false })
export class Project {
  @Prop({ required: true, index: true, select: false })
  ownerId!: Types.ObjectId;
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 120 })
  name!: string;
  @Prop({ trim: true, maxlength: 2000, default: '' }) description!: string;
  @Prop({ type: [ProjectLinkSchema], default: [] }) links?: ProjectLink[];
  @Prop({ type: [ProjectFeatureSchema], default: [] })
  features!: ProjectFeature[];
  @Prop({ type: [Types.ObjectId], default: undefined, select: false })
  sprintOrder?: Types.ObjectId[];
  @Prop({ type: ImageAttachmentSchema }) logo?: ImageAttachment;
  @Prop({ type: SlackProjectSettingsSchema, select: false })
  slack?: SlackProjectSettings;
  @Prop({ type: Date, select: false }) deletedAt?: Date;
  @Prop({ type: Number, select: false }) planningRevision?: number;
}

export const ProjectSchemaDefinition = SchemaFactory.createForClass(Project);
