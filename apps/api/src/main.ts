import { existsSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { createApp } from './app.js';
import type { Env } from './config/env.js';

const ENV_FILE = '../../.env';
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const app = await createApp();
await app.listen(app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true }));
