import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { RecordsModule } from './records/records.module.js';
import { RulesModule } from './rules/rules.module.js';
import { SamplesModule } from './samples/samples.module.js';
import { SubmissionsModule } from './submissions/submissions.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate: validateEnv }),
    DatabaseModule,
    AuthModule,
    RulesModule,
    SubmissionsModule,
    RecordsModule,
    SamplesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
