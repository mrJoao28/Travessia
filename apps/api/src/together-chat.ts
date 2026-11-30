import Together from 'together-ai';
import type { ChatCompletion, ChatCompletionUserMessageParam, CompletionCreateParamsNonStreaming } from 'together-ai/resources/chat/completions';
import { z, type ZodType } from 'zod';
import type { Config } from './config.js';

export type AiLlmConfig = Pick<Config, 'togetherApiKey' | 'model'>;

type JsonChatOptions = {
  system: string;
  user: ChatCompletionUserMessageParam['content'];
  schema: ZodType;
  maxTokens: number;
  temperature?: number;
  signal: AbortSignal;
  timeoutMs: number;
  maxTextLength: number;
};

function client(config: AiLlmConfig) {
  const apiKey = config.togetherApiKey?.trim();
  return apiKey ? new Together({ apiKey }) : new Together();
}

/** Todas as chamadas de IA usam exclusivamente a API de chat (`chat.completions`). */
async function togetherChatCreate(config: AiLlmConfig, body: CompletionCreateParamsNonStreaming, options: { signal: AbortSignal; timeoutMs: number }): Promise<ChatCompletion> {
  return client(config).chat.completions.create({ ...body, stream: false }, { signal: options.signal, timeout: options.timeoutMs, maxRetries: 0 });
}

function extractJsonText(response: ChatCompletion, maxTextLength: number) {
  const choice = response.choices[0];
  const finish = choice?.finish_reason;
  const text = choice?.message?.content ?? choice?.text ?? null;
  if (!text || text.length > maxTextLength) return null;
  if (finish !== 'stop' && finish !== 'eos' && finish !== 'length') return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
}

export async function togetherJsonChat(config: AiLlmConfig, opts: JsonChatOptions) {
  const messages: CompletionCreateParamsNonStreaming['messages'] = [
    { role: 'system', content: opts.system },
    { role: 'user', content: opts.user },
  ];
  const common = { model: config.model, messages, max_tokens: opts.maxTokens, temperature: opts.temperature ?? 0.1 };
  const attempts: CompletionCreateParamsNonStreaming[] = [
    { ...common, response_format: { type: 'json_schema', json_schema: { name: 'travessia_response', schema: z.toJSONSchema(opts.schema) } } },
    { ...common, response_format: { type: 'json_object' } },
    { ...common, messages: [{ role: 'system', content: `${opts.system} Retorne somente JSON válido, sem markdown.` }, { role: 'user', content: opts.user }] },
  ];
  let lastUsage: ChatCompletion['usage'];
  for (const body of attempts) {
    const response = await togetherChatCreate(config, body, { signal: opts.signal, timeoutMs: opts.timeoutMs });
    lastUsage = response.usage ?? undefined;
    const parsed = extractJsonText(response, opts.maxTextLength);
    if (parsed !== null) {
      try {
        return { parsed: opts.schema.parse(parsed), inputTokens: lastUsage?.prompt_tokens, outputTokens: lastUsage?.completion_tokens };
      } catch { /* tenta próximo formato */ }
    }
  }
  throw new Error('Invalid output');
}

/** Verifica chave e modelo com uma requisição mínima (smoke de credencial). */
export async function togetherReachable(config: AiLlmConfig, signal: AbortSignal) {
  await togetherChatCreate(config, {
    model: config.model,
    max_tokens: 8,
    messages: [{ role: 'user', content: 'Responda apenas: ok' }],
  }, { signal, timeoutMs: 10_000 });
}