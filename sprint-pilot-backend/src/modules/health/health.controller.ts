import { Controller, Get, Header } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get(['health', 'api/v1/health'])
  @Header('Cache-Control', 'no-store')
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
