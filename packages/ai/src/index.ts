// Yapılandırılabilir model sağlayıcı katmanı. Ajanlar bu arayüz üzerinden çalışır; hiçbir ajanın
// sunucu, dosya sistemi veya terminal erişimi yoktur.

export interface AiConfig {
  provider: 'openai' | 'anthropic' | 'openai-compatible';
  apiKey: string;
  model: string;
  baseUrl?: string;
  /** Maliyet hesabı için 1M token başına USD (panelden girilir). */
  inputPerMTok?: number;
  outputPerMTok?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompletionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  model: string;
}

export class AiNotConfiguredError extends Error {
  constructor() { super('Yapay zekâ sağlayıcısı: yapılandırma bekleniyor'); }
}

export function cost(cfg: AiConfig, input: number, output: number): number {
  return (input * (cfg.inputPerMTok ?? 0) + output * (cfg.outputPerMTok ?? 0)) / 1_000_000;
}

export async function complete(cfg: AiConfig, messages: ChatMessage[], opts: { maxTokens?: number; temperature?: number } = {}, fetchImpl: typeof fetch = fetch): Promise<CompletionResult> {
  const maxTokens = opts.maxTokens ?? 800;
  if (cfg.provider === 'anthropic') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const res = await fetchImpl(`${cfg.baseUrl ?? 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: cfg.model, max_tokens: maxTokens, temperature: opts.temperature ?? 0.4, system,
        messages: messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { content: { type: string; text?: string }[]; usage: { input_tokens: number; output_tokens: number }; model: string };
    const text = data.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
    return { text, inputTokens: data.usage.input_tokens, outputTokens: data.usage.output_tokens, costUsd: cost(cfg, data.usage.input_tokens, data.usage.output_tokens), model: data.model };
  }
  const base = cfg.baseUrl ?? 'https://api.openai.com/v1';
  const res = await fetchImpl(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, messages, max_completion_tokens: maxTokens, temperature: opts.temperature ?? 0.4 }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[]; usage: { prompt_tokens: number; completion_tokens: number }; model: string };
  return {
    text: data.choices[0]?.message.content ?? '',
    inputTokens: data.usage.prompt_tokens,
    outputTokens: data.usage.completion_tokens,
    costUsd: cost(cfg, data.usage.prompt_tokens, data.usage.completion_tokens),
    model: data.model,
  };
}

/** Modelden gelen JSON'u güvenle ayrıştırır (```json blokları dahil). */
export function parseJson<T>(text: string): T | null {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (m ? m[1] : text).trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)) as T; } catch { return null; }
}

export * from './prompts';
export * from './sales';
