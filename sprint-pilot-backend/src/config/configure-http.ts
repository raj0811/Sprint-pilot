import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { MAX_SCENE_BYTES } from '../modules/canvases/excalidraw-scene.js';

export function configureHttp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  const logger = new Logger('HttpRequest');

  app.disable('x-powered-by');
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const start = performance.now();
    response.set({
      'X-Request-Id': requestId,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    });
    response.once('finish', () => {
      // Allowlist log fields so URLs, headers and payloads cannot enter logs.
      logger.log({
        requestId,
        method: request.method,
        status: response.statusCode,
        durationMs: Math.round(performance.now() - start),
      });
    });
    next();
  });

  app.enableCors({
    origin: config.getOrThrow<string[]>('CORS_ORIGINS'),
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Workspace-Id'],
    exposedHeaders: ['X-Request-Id'],
  });

  const parseCanvas = json({ limit: MAX_SCENE_BYTES + 512 * 1024 });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (
      request.method === 'PATCH' &&
      /^\/projects\/[\da-f]{24}\/canvases\/(project|sprint|task)\/[\da-f]{24}\/[\da-f]{24}\/?$/i.test(
        request.path,
      )
    ) {
      parseCanvas(request, response, next);
      return;
    }
    next();
  });
}
