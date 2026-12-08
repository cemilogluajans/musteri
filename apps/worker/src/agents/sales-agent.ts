// Ajan: WhatsApp satış asistanı. İşletme cevap yazdığında çalışır; 24 saatlik pencere içinde cevap verir,
// niyeti kaydeder, ilgilenenleri potansiyel müşteri (lead) yapıp ajansa bildirir.
import { checkSalesReply, HANDOFF_REPLY, normalizeDecision, parseJson, PriceItem, ruleBasedSales, SALES_SYSTEM, SalesContext, SalesDecision, salesUserPrompt } from '@mk/ai';
import { CustomerStatus, PrismaClient } from '@mk/db';
import { ANALYSIS_LABELS, decrypt, sendWhatsappText } from '@mk/shared';
import { AiRunner } from './ai-config';

export type WhatsappSender = (toE164: string, body: string) => Promise<string>;
export type Notifier = (kind: string, data: Record<string, unknown>) => Promise<void>;

export interface SalesDeps {
  prisma: PrismaClient;
  ai: AiRunner;
  send: WhatsappSender;
  notify: Notifier;
  agencyName?: string;
  maxAiRepliesPerDay?: number;
}

export function createWhatsappSender(prisma: PrismaClient, encryptionKey: string): WhatsappSender {
  return async (to, body) => {
    const row = await prisma.integrationSetting.findUnique({ where: { key: 'whatsapp' } });
    if (!row?.valueEnc) throw new Error('WhatsApp: yapılandırma bekleniyor');
    const creds = JSON.parse(decrypt(row.valueEnc, encryptionKey)) as { accessToken?: string; phoneNumberId?: string };
    if (!creds.accessToken || !creds.phoneNumberId) throw new Error('WhatsApp: erişim anahtarı veya numara kimliği eksik');
    return sendWhatsappText({ accessToken: creds.accessToken, phoneNumberId: creds.phoneNumberId }, to, body);
  };
}

// İleri aşamadaki durumlar yapay zekâ tarafından geri alınmaz.
const FINAL: CustomerStatus[] = ['OPTED_OUT', 'SALE_WON', 'SALE_LOST', 'HANDED_TO_AGENT'];
const LEAD_INTENTS = new Set(['INTERESTED', 'WANTS_CALL', 'ACCEPTED_CALL']);

export type SalesOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'replied' | 'handed_off' | 'recorded'; intent: string; leadId?: string };

export async function runSalesReply(deps: SalesDeps, conversationId: string, messageId: string): Promise<SalesOutcome> {
  const { prisma } = deps;
  const conv = await prisma.whatsappConversation.findUnique({
    where: { id: conversationId },
    include: {
      business: {
        include: {
          sector: { select: { name: true } }, district: { select: { name: true } }, province: { select: { name: true } },
          demos: { where: { isActive: true, status: 'PUBLISHED' }, take: 1, orderBy: { createdAt: 'desc' } },
        },
      },
      messages: { orderBy: { sentAt: 'asc' }, take: 60 },
    },
  });
  if (!conv) return { status: 'skipped', reason: 'conversation_not_found' };
  const b = conv.business;
  if (FINAL.includes(b.status)) return { status: 'skipped', reason: `status_${b.status}` };
  if (!conv.aiEnabled || conv.humanTakeover) return { status: 'skipped', reason: 'human_takeover' };
  if (await prisma.optOutRecord.findUnique({ where: { contact: conv.waContact } })) return { status: 'skipped', reason: 'opted_out' };
  const lastInbound = [...conv.messages].reverse().find((m) => m.direction === 'INBOUND');
  // Art arda gelen mesajlarda yalnızca sonuncusuna cevap verilir.
  if (!lastInbound || lastInbound.id !== messageId) return { status: 'skipped', reason: 'newer_message_exists' };
  if (conv.messages.some((m) => m.direction === 'OUTBOUND' && m.sentAt > lastInbound.sentAt)) return { status: 'skipped', reason: 'already_answered' };

  const auto = await prisma.automationSetting.findUnique({ where: { key: 'ai_replies' } });
  const windowOpen = !!conv.windowExpiresAt && conv.windowExpiresAt > new Date();

  const prices: PriceItem[] = (await prisma.pricing.findMany({ orderBy: { key: 'desc' } })).map((p) => ({ label: p.label, amountTry: Number(p.amountTry), period: p.period, isGift: p.isGift }));
  const ctx: SalesContext = {
    agencyName: deps.agencyName ?? process.env.AGENCY_NAME ?? 'Ajans',
    businessName: b.name,
    sectorName: b.sector.name,
    location: [b.district?.name, b.province?.name].filter(Boolean).join(', ') || null,
    demoUrl: b.demos[0]?.previewUrl ?? null,
    findings: b.analysisClasses.map((c) => ANALYSIS_LABELS[c] ?? c),
    prices,
  };
  const turns = conv.messages.map((m) => ({ from: m.direction === 'INBOUND' ? 'business' as const : 'agency' as const, text: m.body }));

  let decision: SalesDecision | null = null;
  const result = await deps.ai('sales_agent', [{ role: 'system', content: SALES_SYSTEM }, { role: 'user', content: salesUserPrompt(ctx, turns) }], { maxTokens: 600 }).catch(() => null);
  if (result) decision = normalizeDecision(parseJson<Partial<SalesDecision>>(result.text));
  if (!decision) decision = ruleBasedSales(ctx, lastInbound.body);

  // Güvenlik denetimi: yasak ifade veya listede olmayan fiyat varsa cevap yerine insana devret.
  if (decision.reply) {
    const problems = checkSalesReply(decision.reply, prices);
    if (problems.length) {
      await prisma.systemLog.create({ data: { level: 'warn', source: 'sales_agent', message: 'Yapay zekâ cevabı denetimden geçmedi, insana devredildi', context: { conversationId, problems } } });
      decision = { ...decision, reply: HANDOFF_REPLY, handoff: true };
    }
  }

  // Günlük yapay zekâ cevap sınırı: döngüye girmeyi önler.
  const since = new Date(Date.now() - 86_400_000);
  const aiToday = conv.messages.filter((m) => m.sender === 'AI' && m.sentAt > since).length;
  const overLimit = aiToday >= (deps.maxAiRepliesPerDay ?? 12);
  if (overLimit) decision = { ...decision, handoff: true };

  await prisma.customerIntent.create({ data: { conversationId, status: decision.intent as CustomerStatus, confidence: decision.confidence, summary: decision.summary } });

  const nextStatus: CustomerStatus = decision.handoff ? 'HANDED_TO_AGENT' : (decision.intent as CustomerStatus);
  if (decision.intent === 'OPTED_OUT') {
    await prisma.$transaction([
      prisma.optOutRecord.upsert({ where: { contact: conv.waContact }, update: {}, create: { contact: conv.waContact, businessId: b.id, reason: lastInbound.body.slice(0, 300), source: 'sales_agent' } }),
      prisma.business.update({ where: { id: b.id }, data: { status: 'OPTED_OUT' } }),
      prisma.whatsappConversation.update({ where: { id: conv.id }, data: { aiEnabled: false } }),
    ]);
    return { status: 'recorded', intent: 'OPTED_OUT' };
  }
  await prisma.business.update({ where: { id: b.id }, data: { status: nextStatus } });

  let leadId: string | undefined;
  if (decision.handoff || LEAD_INTENTS.has(decision.intent)) {
    const existing = await prisma.lead.findFirst({ where: { businessId: b.id, isCalled: false }, orderBy: { createdAt: 'desc' } });
    const lead = existing
      ? await prisma.lead.update({ where: { id: existing.id }, data: { summary: decision.summary, availability: decision.callbackTime ?? existing.availability } })
      : await prisma.lead.create({ data: { businessId: b.id, summary: decision.summary, availability: decision.callbackTime } });
    leadId = lead.id;
    if (decision.callbackTime || decision.intent === 'WANTS_CALL' || decision.intent === 'ACCEPTED_CALL') {
      const open = await prisma.callbackRequest.findFirst({ where: { leadId: lead.id, completedAt: null } });
      if (open) await prisma.callbackRequest.update({ where: { id: open.id }, data: { preferredAt: decision.callbackTime ?? open.preferredAt } });
      else await prisma.callbackRequest.create({ data: { leadId: lead.id, preferredAt: decision.callbackTime } });
    }
    if (!existing) await deps.notify('lead', { leadId: lead.id, businessId: b.id, intent: decision.intent, summary: decision.summary, callbackTime: decision.callbackTime });
  }
  if (decision.handoff) {
    await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { humanTakeover: true } });
  }

  // Otomatik cevap kapalıysa veya pencere kapandıysa sadece kayıt ve bildirim yapılır, mesaj gönderilmez.
  if (!auto?.enabled || !windowOpen || !decision.reply || overLimit) {
    return { status: 'recorded', intent: decision.intent, leadId };
  }
  const waMessageId = await deps.send(conv.waContact, decision.reply);
  await prisma.whatsappMessage.create({ data: { conversationId: conv.id, waMessageId, direction: 'OUTBOUND', sender: 'AI', body: decision.reply, status: 'sent' } });
  await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } });
  return { status: decision.handoff ? 'handed_off' : 'replied', intent: decision.intent, leadId };
}

export const OPT_OUT_CONFIRMATION = 'Talebinizi aldık, size bir daha mesaj göndermeyeceğiz. İyi çalışmalar dileriz.';

/** RET yazan işletmeye, pencere açıksa tek seferlik onay mesajı gönderir. */
export async function sendOptOutConfirmation(deps: Pick<SalesDeps, 'prisma' | 'send'>, conversationId: string): Promise<boolean> {
  const conv = await deps.prisma.whatsappConversation.findUnique({ where: { id: conversationId }, include: { messages: { where: { sender: 'SYSTEM' } } } });
  if (!conv || !conv.windowExpiresAt || conv.windowExpiresAt < new Date()) return false;
  if (conv.messages.some((m) => m.body === OPT_OUT_CONFIRMATION)) return false;
  const waMessageId = await deps.send(conv.waContact, OPT_OUT_CONFIRMATION);
  await deps.prisma.whatsappMessage.create({ data: { conversationId, waMessageId, direction: 'OUTBOUND', sender: 'SYSTEM', body: OPT_OUT_CONFIRMATION, status: 'sent' } });
  return true;
}
