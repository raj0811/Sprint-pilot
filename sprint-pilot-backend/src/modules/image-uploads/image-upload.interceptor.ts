import { FileInterceptor } from '@nestjs/platform-express';
import { IMAGE_UPLOAD_LIMIT } from './image-uploads.service.js';

export const ImageUploadInterceptor = FileInterceptor('image', {
  limits: { fileSize: IMAGE_UPLOAD_LIMIT + 1, files: 1, fields: 0, parts: 2 },
});
