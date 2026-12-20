import { ConsoleLogger, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './config/env.schema.js';

/**
 * HTTP-level setup shared by main.ts and the e2e tests, so tests exercise the
 * same prefix, security headers and CORS policy as production.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.useLogger(
    new ConsoleLogger({
      json: config.get('LOG_FORMAT', { infer: true }) === 'json',
      // Never let credentials reach the logs, even as structured params.
      redact: ['password', 'authorization', 'token', 'secret', 'cookie'],
    }),
  );

  app.setGlobalPrefix('api');
  app.use(helmet());
  // Reads the httpOnly refresh-token cookie on /api/auth/*.
  app.use(cookieParser());
  // Lead imports send up to 10,000 parsed sheet rows as JSON in one request.
  app.useBodyParser('json', { limit: '12mb' });
  // Validates every @Body/@Query/@Param that declares a Zod `schema`.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({
    // Only the configured frontend origin may call the API from a browser.
    origin: config.get('FRONTEND_URL', { infer: true }),
    credentials: true,
  });
  // Trust X-Forwarded-For only from the configured number of proxies.
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));
  app.enableShutdownHooks();
}
