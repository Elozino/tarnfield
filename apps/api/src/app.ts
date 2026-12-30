import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { TestingModule } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { refuseOtherSites, securityHeaders } from './common/web-security.js';
import { NodeEnv } from './config/env.js';

const API = 'api';
const WEB = fileURLToPath(new URL('../../web/dist', import.meta.url));

/** One service serves the screens and the API, so there is one link and no cross-site setup. */
function serveWeb(app: NestExpressApplication) {
  if (!existsSync(WEB)) return;
  app.useStaticAssets(WEB, {
    index: false,
    setHeaders: (response, path) => {
      // Built files carry a hash in their name, so they never change.
      if (path.includes('/assets/')) {
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.path.startsWith(`/${API}`)) next();
    else response.sendFile(join(WEB, 'index.html'));
  });
}

/**
 * Builds a fully configured app. Shared by `main.ts` and the e2e tests so they never drift; tests
 * pass a compiled testing module to swap the model.
 */
export async function createApp(testingModule?: TestingModule): Promise<NestExpressApplication> {
  const app = testingModule
    ? testingModule.createNestApplication<NestExpressApplication>()
    : await NestFactory.create<NestExpressApplication>(AppModule);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '12mb' });
  app.setGlobalPrefix(API);
  app.use(securityHeaders);
  // The Vite dev server is another origin, so this is for production, where there is only one.
  if (process.env.NODE_ENV === NodeEnv.production) app.use(refuseOtherSites);
  serveWeb(app);
  app.enableShutdownHooks();
  return app;
}
