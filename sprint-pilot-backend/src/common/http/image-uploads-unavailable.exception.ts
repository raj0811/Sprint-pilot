import { ServiceUnavailableException } from '@nestjs/common';

export class ImageUploadsUnavailableException extends ServiceUnavailableException {
  static readonly publicMessage = 'Image uploads are unavailable. Set IMGBB_API_KEY in the backend environment and restart the backend.';

  constructor() {
    super(ImageUploadsUnavailableException.publicMessage);
  }
}
