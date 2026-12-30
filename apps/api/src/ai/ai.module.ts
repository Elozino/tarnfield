import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentMode, type Env } from '../config/env.js';
import { ClaudeProvider } from './claude.provider.js';
import { MODEL_PROVIDER, type ModelProvider } from './model-provider.js';
import { ScriptedProvider } from './scripted.provider.js';

@Module({
  providers: [
    {
      provide: MODEL_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ModelProvider =>
        config.get('AGENT_MODE', { infer: true }) === AgentMode.scripted
          ? new ScriptedProvider()
          : new ClaudeProvider(
              config.get('ANTHROPIC_API_KEY', { infer: true }),
              config.get('ANTHROPIC_MODEL', { infer: true }),
            ),
    },
  ],
  exports: [MODEL_PROVIDER],
})
export class AiModule {}
