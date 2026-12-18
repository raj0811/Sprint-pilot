import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false })
export class ImageAttachment {
  @Prop({ required: true }) url!: string;
  @Prop({ required: true, maxlength: 160 }) name!: string;
  @Prop({ required: true }) createdAt!: Date;
}

export const ImageAttachmentSchema = SchemaFactory.createForClass(ImageAttachment);
