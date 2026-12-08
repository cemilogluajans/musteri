// Bildirimler: ilgilenen müşteri (lead) ve ilk cevaplar Telegram'a, butonlarla birlikte gönderilir.
import { PrismaClient } from '@mk/db';
import { decrypt, escapeHtml, InlineButton, parseTelegramCredentials, sendTelegramMessage, STATUS_LABELS, TelegramCredentials, istanbulDayRange } from '@mk/shared';

export type TelegramSender = (chatId: string, html: string, buttons?: InlineButton[][]) => Promise<number>;

export async function loadTelegram(prisma: PrismaClient, encryptionKey: string): Promise<TelegramCredentials | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { key: 'telegram' } });
  if (!row?.valueEnc) return null;
  return parseTelegramCredentials(JSON.parse(decrypt(row.valueEnc, encryptionKey)) as Record<string, string>);
}

export function createTelegramSender(prisma: PrismaClient, encryptionKey: string): { chatIds: () => Promise<string[]>; send: TelegramSender } {
  return {
    chatIds: async () => (await loadTelegram(prisma, encryptionKey))?.allowedChatIds ?? [],
    send: async (chatId, html, buttons) => {
      const creds = await loadTelegram(prisma, encryptionKey);
      if (!creds) throw new Error('Telegram: yapılandırma bekleniyor');
      return sendTelegramMessage(creds.botToken, chatId, html, buttons);
    },
  };
}

function panelUrl(path: string): string | null {
  const base = process.env.CONTROL_PUBLIC_URL;
  return base ? `${base.replace(/\/$/, '')}${path}` : null;
}

function formatPhone(e164: string | null): string {
  if (!e164) return '—';
  return e164.replace(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/, '0$1 $2 $3 $4');
}

export async function buildLeadMessage(prisma: PrismaClient, leadId: string): Promise<{ html: string; buttons: InlineButton[][] } | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: {
      business: {
        include: {
          sector: { select: { name: true } }, district: { select: { name: true } }, province: { select: { name: true } },
          demos: { where: { isActive: true, status: 'PUBLISHED' }, take: 1 },
          conversations: { include: { intents: { orderBy: { createdAt: 'desc' }, take: 1 } }, take: 1 },
        },
      },
      callbacks: { where: { completedAt: null }, take: 1 },
    },
  });
  if (!lead) return null;
  const b = lead.business;
  const intent = b.conversations[0]?.intents[0]?.status;
  const lines = [
    '🔔 <b>Yeni ilgilenen müşteri</b>',
    '',
    `<b>${escapeHtml(b.name)}</b>`,
    `${escapeHtml(b.sector.name)} · ${escapeHtml([b.district?.name, b.province?.name].filter(Boolean).join(', ') || '—')}`,
    `Telefon: ${formatPhone(b.normalizedPhone)}`,
    intent ? `Durum: ${escapeHtml(STATUS_LABELS[intent] ?? intent)}` : null,
    lead.summary ? `Özet: ${escapeHtml(lead.summary)}` : null,
    lead.callbacks[0]?.preferredAt || lead.availability ? `Uygun zaman: ${escapeHtml(lead.callbacks[0]?.preferredAt ?? lead.availability ?? '')}` : null,
    b.demos[0]?.previewUrl ? `Demo: ${escapeHtml(b.demos[0].previewUrl)}` : null,
  ].filter((l): l is string => l !== null);
  const buttons: InlineButton[][] = [
    [{ text: '✅ Aradım', callback_data: `called:${lead.id}` }, { text: '⏰ Sonra ara', callback_data: `later:${lead.id}` }],
    [{ text: '🏆 Satış oldu', callback_data: `won:${lead.id}` }, { text: '🙅 İlgilenmiyor', callback_data: `lost:${lead.id}` }],
  ];
  const url = panelUrl(`/isletmeler/${b.id}`);
  if (url) buttons.push([{ text: 'Panelde aç', url }]);
  return { html: lines.join('\n'), buttons };
}

export interface NotifyDeps {
  prisma: PrismaClient;
  telegram: { chatIds: () => Promise<string[]>; send: TelegramSender };
}

/** Bildirim kuyruğundaki bir işi işler. Telegram ayarlı değilse sessizce atlar (panelde görünür). */
export async function handleNotification(deps: NotifyDeps, kind: string, data: Record<string, unknown>): Promise<{ sent: number; skipped?: string }> {
  const { prisma } = deps;
  const instant = await prisma.automationSetting.findUnique({ where: { key: 'telegram_instant' } });
  if (kind !== 'daily_report' && !instant?.enabled) return { sent: 0, skipped: 'telegram_instant_disabled' };
  const chatIds = await deps.telegram.chatIds();
  if (!chatIds.length) return { sent: 0, skipped: 'telegram_not_configured' };

  let html: string;
  let buttons: InlineButton[][] = [];
  let leadId: string | undefined;
  if (kind === 'lead') {
    leadId = String(data.leadId);
    const msg = await buildLeadMessage(prisma, leadId);
    if (!msg) return { sent: 0, skipped: 'lead_not_found' };
    ({ html, buttons } = msg);
  } else if (kind === 'first_reply') {
    const b = await prisma.business.findUnique({ where: { id: String(data.businessId) }, select: { id: true, name: true } });
    if (!b) return { sent: 0, skipped: 'business_not_found' };
    html = `💬 <b>${escapeHtml(b.name)}</b> teklife cevap verdi.`;
    const url = panelUrl(`/konusmalar?isletme=${b.id}`);
    if (url) buttons = [[{ text: 'Konuşmayı aç', url }]];
  } else if (kind === 'daily_report') {
    html = await buildDailyReport(prisma);
  } else {
    return { sent: 0, skipped: `unknown_kind_${kind}` };
  }

  let sent = 0;
  for (const chatId of chatIds) {
    const row = await prisma.telegramNotification.create({ data: { kind, chatId, body: html, leadId } });
    try {
      const messageId = await deps.telegram.send(chatId, html, buttons);
      await prisma.telegramNotification.update({ where: { id: row.id }, data: { messageId: String(messageId), sentAt: new Date() } });
      sent++;
    } catch (err) {
      await prisma.telegramNotification.update({ where: { id: row.id }, data: { error: (err as Error).message.slice(0, 500) } });
    }
  }
  return { sent };
}

export async function buildDailyReport(prisma: PrismaClient, now = new Date()): Promise<string> {
  const { start, end } = istanbulDayRange(now);
  const range = { gte: start, lt: end };
  const [newBiz, demos, sent, replies, leads, optOuts, cost] = await Promise.all([
    prisma.business.count({ where: { createdAt: range } }),
    prisma.demoWebsite.count({ where: { createdAt: range, status: 'PUBLISHED' } }),
    prisma.outreachItem.count({ where: { sentAt: range } }),
    prisma.whatsappMessage.count({ where: { sentAt: range, direction: 'INBOUND' } }),
    prisma.lead.count({ where: { createdAt: range } }),
    prisma.optOutRecord.count({ where: { createdAt: range } }),
    prisma.aiUsage.aggregate({ where: { createdAt: range }, _sum: { costUsd: true } }),
  ]);
  const day = start.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' });
  const data = { newBiz, demos, sent, replies, leads, optOuts, aiCostUsd: Number(cost._sum.costUsd ?? 0) };
  await prisma.dailyReport.upsert({ where: { date: new Date(start.getTime() + 3 * 3600_000) }, update: { data }, create: { date: new Date(start.getTime() + 3 * 3600_000), data } });
  return [
    `📊 <b>Gün sonu raporu</b> (${day})`,
    '',
    `Yeni işletme: ${newBiz}`,
    `Yayınlanan demo: ${demos}`,
    `Gönderilen teklif: ${sent}`,
    `Gelen cevap mesajı: ${replies}`,
    `İlgilenen müşteri: ${leads}`,
    `İletişim istemeyen: ${optOuts}`,
    `Yapay zekâ maliyeti: $${data.aiCostUsd.toFixed(2)}`,
  ].join('\n');
}
