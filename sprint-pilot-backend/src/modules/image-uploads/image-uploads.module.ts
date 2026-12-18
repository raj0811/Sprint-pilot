import { Module } from '@nestjs/common';
import { ImageUploadsService } from './image-uploads.service.js';

@Module({
  providers: [ImageUploadsService],
  exports: [ImageUploadsService],
})
export class ImageUploadsModule {}
