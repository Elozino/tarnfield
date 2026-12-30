import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['eval/**/*.eval.ts'], testTimeout: 300_000 } });
