import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export const USER_MODEL = 'User';
export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, versionKey: false })
export class User {
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  name!: string;

  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
  })
  email!: string;

  @Prop({ select: false })
  passwordHash?: string;

  @Prop({ unique: true, sparse: true })
  googleSubject?: string;

  @Prop({ select: false })
  googleRefreshToken?: string;

  @Prop({ type: [String], default: undefined })
  googleScopes?: string[];

  @Prop({ type: Date, select: false })
  googleRevokingUntil?: Date;
}

export const UserSchemaDefinition = SchemaFactory.createForClass(User);
