import type { z } from 'zod';

export const MODEL_PROVIDER = Symbol('MODEL_PROVIDER');

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}
export interface ModelAnswer<T> {
  data: T;
  model: string;
  usage: Usage;
  steps: unknown[];
}
export interface AgentTool {
  name: string;
  description: string;
  input: z.ZodObject;
  run(input: never): Promise<string>;
}
export interface ModelRequest<T> {
  agent: string;
  system: string;
  user: string;
  /** A file for the model to look at, page by page. Only for an agent without tools. */
  pdf?: Buffer;
  schema: z.ZodType<T>;
  tools?: AgentTool[];
}

/** One seam for the model, so tests can stand in for it. */
export interface ModelProvider {
  readonly name: string;
  ask<T>(call: ModelRequest<T>): Promise<ModelAnswer<T>>;
}

export class ModelError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
