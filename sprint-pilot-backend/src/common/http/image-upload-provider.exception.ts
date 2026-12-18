import { BadGatewayException } from '@nestjs/common';

const messages = {
  forbidden:
    'ImgBB blocked the upload (code 103). Check your ImgBB account or contact ImgBB support.',
  rejected: 'ImgBB could not save the image. Try again.',
} as const;

export class ImageUploadProviderException extends BadGatewayException {
  readonly publicMessage: (typeof messages)[keyof typeof messages];

  constructor(reason: keyof typeof messages = 'rejected') {
    super(messages[reason]);
    this.publicMessage = messages[reason];
  }
}
