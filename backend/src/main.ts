import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import type { Env } from './config/env.schema.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  // Logs are held until configureApp() attaches the configured logger.
  bufferLogs: true,
});
configureApp(app);

const config = app.get<ConfigService<Env, true>>(ConfigService);
const port = config.get('PORT', { infer: true });
await app.listen(port);

Logger.log(
  `API listening on http://localhost:${port}/api (env: ${config.get('NODE_ENV', { infer: true })})`,
  'Bootstrap',
);
