import { z } from 'zod';

export const NodeEnvSchema = z.enum(['development', 'test', 'production']);
export const NodeEnv = NodeEnvSchema.enum;
export const AgentModeSchema = z.enum(['claude', 'scripted']);
export const AgentMode = AgentModeSchema.enum;

const EnvSchema = z
  .object({
    NODE_ENV: NodeEnvSchema.default('development'),
    PORT: z.coerce.number().int().default(3000),
    DATABASE_URL: z.string().min(1),
    SESSION_SECRET: z.string().min(32),
    /** Shared by the seven demo accounts. */
    DEMO_PASSWORD: z.string().min(10),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-6'),
    /** "scripted" replaces Claude with a fixed stand-in, for tests and working on the screens. */
    AGENT_MODE: AgentModeSchema.default('claude'),
    /** Stops a public demo from running up a bill. */
    AGENT_RUNS_PER_DAY: z.coerce.number().int().positive().default(400),
    SEED_SAMPLES: z.stringbool().default(false),
    WORKER: z.stringbool().default(true),
  })
  .refine((e) => !(e.NODE_ENV === NodeEnv.production && e.AGENT_MODE === AgentMode.scripted), {
    message: 'AGENT_MODE=scripted is not allowed in production: the agents must be real.',
  });
export type Env = z.infer<typeof EnvSchema>;

/** An empty value in `.env` counts as not set. */
export function validateEnv(source: Record<string, unknown>): Env {
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = EnvSchema.safeParse(set);
  if (!result.success) throw new Error(`Check your settings:\n${z.prettifyError(result.error)}`);
  return result.data;
}
