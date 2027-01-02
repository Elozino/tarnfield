import Anthropic, { APIConnectionError, APIError } from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import {
  type ModelAnswer,
  ModelError,
  type ModelProvider,
  type ModelRequest,
  type Usage,
} from './model-provider.js';

const StopReason = { maxTokens: 'max_tokens', refusal: 'refusal' } as const;
const BlockType = { text: 'text', toolUse: 'tool_use' } as const;
/** A timeout, a clash and too many requests: worth another try. */
const PASSING = [408, 409, 429];
const MAX_TURNS = 8;
const FINISH = 'finish';

export class ClaudeProvider implements ModelProvider {
  private readonly client: Anthropic | null;
  constructor(
    apiKey: string | undefined,
    readonly name: string,
  ) {
    this.client = apiKey ? new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 }) : null;
  }

  async ask<T>(call: ModelRequest<T>): Promise<ModelAnswer<T>> {
    if (!this.client)
      throw new ModelError('No Claude API key is set, so the agents cannot run.', false);
    try {
      return call.tools?.length
        ? await this.loop(this.client, call)
        : await this.once(this.client, call);
    } catch (error) {
      if (error instanceof ModelError) throw error;
      // Error bodies can repeat the request, so only the status is kept.
      if (error instanceof APIConnectionError)
        throw new ModelError('Claude could not be reached.', true);
      if (error instanceof APIError) {
        const status = error.status ?? 0;
        throw new ModelError(
          `Claude returned an error (${status}).`,
          PASSING.includes(status) || status >= 500,
        );
      }
      throw error;
    }
  }

  private async once<T>(client: Anthropic, call: ModelRequest<T>): Promise<ModelAnswer<T>> {
    const message = await client.messages.create({
      model: this.name,
      max_tokens: 16_000,
      system: call.system,
      messages: [{ role: 'user', content: contentOf(call) }],
      output_config: { format: zodOutputFormat(call.schema) },
    });
    this.assertFinished(message.stop_reason);
    const text = message.content.find((b) => b.type === BlockType.text)?.text ?? '';
    return {
      data: this.parse(call.schema, text),
      model: message.model,
      usage: this.usage(message.usage),
      steps: [],
    };
  }

  /** The agent chooses which tools to use and when it is done. It can only finish through `finish`. */
  private async loop<T>(client: Anthropic, call: ModelRequest<T>): Promise<ModelAnswer<T>> {
    const tools = call.tools!;
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: call.user }];
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    const steps: unknown[] = [];
    const definitions: Anthropic.Tool[] = [
      ...tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: toSchema(t.input),
      })),
      {
        name: FINISH,
        description: 'Give your final answer. Call this once, when you are done.',
        input_schema: toSchema(call.schema),
      },
    ];
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const message = await client.messages.create({
        model: this.name,
        max_tokens: 8_000,
        system: call.system,
        messages,
        tools: definitions,
      });
      const u = this.usage(message.usage);
      usage.inputTokens += u.inputTokens;
      usage.outputTokens += u.outputTokens;
      this.assertFinished(message.stop_reason);
      messages.push({ role: 'assistant', content: message.content });

      const calls = message.content.filter((b) => b.type === BlockType.toolUse);
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of calls) {
        if (block.name === FINISH) {
          const done = call.schema.safeParse(block.input);
          if (done.success) return { data: done.data, model: message.model, usage, steps };
          results.push({
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content: z.prettifyError(done.error),
          });
          continue;
        }
        const tool = tools.find((t) => t.name === block.name);
        const input = tool?.input.safeParse(block.input);
        const ok = tool && input?.success;
        const content = ok
          ? await tool.run(input.data as never)
          : 'That tool or input is not valid.';
        steps.push({ tool: block.name, input: block.input });
        results.push({ type: 'tool_result', tool_use_id: block.id, content, is_error: !ok });
      }
      messages.push({
        role: 'user',
        content: results.length ? results : `Call the ${FINISH} tool with your final answer.`,
      });
    }
    throw new ModelError(`${call.agent} did not finish in ${MAX_TURNS} turns.`, true);
  }

  private assertFinished(reason: string | null) {
    if (reason === StopReason.refusal)
      throw new ModelError('Claude declined to read this submission.', false);
    if (reason === StopReason.maxTokens) throw new ModelError('The answer was cut off.', true);
  }
  private parse<T>(schema: z.ZodType<T>, text: string): T {
    try {
      return schema.parse(JSON.parse(text));
    } catch {
      throw new ModelError('The answer was not in the expected form.', true);
    }
  }
  private usage(u: Anthropic.Usage): Usage {
    return {
      inputTokens:
        u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens,
    };
  }
}

/** The file goes before the words about it. */
function contentOf({ pdf, user }: ModelRequest<unknown>): Anthropic.MessageParam['content'] {
  if (!pdf) return user;
  const source = {
    type: 'base64',
    media_type: 'application/pdf',
    data: pdf.toString('base64'),
  } as const;
  return [
    { type: 'document', source },
    { type: 'text', text: user },
  ];
}
const toSchema = (schema: z.ZodType) => z.toJSONSchema(schema) as Anthropic.Tool.InputSchema;
