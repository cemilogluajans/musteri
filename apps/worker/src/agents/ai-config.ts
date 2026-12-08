import { AiConfig, ChatMessage, complete, CompletionResult } from '@mk/ai';
import { PrismaClient } from '@mk/db';
import { decrypt } from '@mk/shared';

export type AiRunner = (agentKey: string, messages: ChatMessage[], opts?: { maxTokens?: number }) => Promise<CompletionResult | null>;

/** Panelden girilen yapay zekâ ayarını okur; yoksa null döner (kural tabanlı yedek kullanılır). Her çağrı ai_usage'a yazılır. */
export function createAiRunner(prisma: PrismaClient, encryptionKey: string): AiRunner {
  return async (agentKey, messages, opts) => {
    const row = await prisma.integrationSetting.findUnique({ where: { key: 'ai' } });
    if (!row?.valueEnc) return null;
    const raw = JSON.parse(decrypt(row.valueEnc, encryptionKey)) as Record<string, string>;
    if (!raw.apiKey || !raw.model) return null;
    const agent = await prisma.aiAgent.findUnique({ where: { key: agentKey } });
    if (agent && !agent.isEnabled) return null;
    const cfg: AiConfig = {
      provider: (raw.provider as AiConfig['provider']) || 'openai',
      apiKey: raw.apiKey,
      model: agent?.model || raw.model,
      baseUrl: raw.baseUrl || undefined,
      inputPerMTok: raw.inputPerMTok ? Number(raw.inputPerMTok) : undefined,
      outputPerMTok: raw.outputPerMTok ? Number(raw.outputPerMTok) : undefined,
    };
    const result = await complete(cfg, messages, opts);
    await prisma.aiUsage.create({
      data: { agentKey, model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: result.costUsd },
    });
    return result;
  };
}
