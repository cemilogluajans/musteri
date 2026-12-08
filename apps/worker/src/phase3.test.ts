// 3. aşama: gönderim kuyruğu hazırlığı.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { OPT_OUT_LINE } from '@mk/shared';
import { prepareOutreach } from './agents/outreach';
import { runSalesReply, sendOptOutConfirmation, OPT_OUT_CONFIRMATION } from './agents/sales-agent';
import { handleNotification, buildDailyReport } from './agents/notify';
import type { AiRunner } from './agents/ai-config';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE telegram_notifications, daily_reports, callback_requests, leads, customer_intents, whatsapp_messages, whatsapp_conversations, whatsapp_accounts, contact_permissions, outreach_items, opt_out_records, demo_websites, business_notes, business_contacts, business_sources, research_results, businesses RESTART IDENTITY CASCADE');
  await seed(prisma);
});
afterAll(async () => { await prisma.$disconnect(); });

async function make(name: string, phone: string | null, classes: string[], publish = true) {
  const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
  const b = await prisma.business.create({
    data: { name, normalizedName: name.toLowerCase(), sectorId: sector.id, normalizedPhone: phone, status: 'DEMO_READY', analysisClasses: classes as never },
  });
  await prisma.demoWebsite.create({ data: { businessId: b.id, slug: `petshoplar/${b.id}`, previewUrl: `https://demo.example/demo/petshoplar/${b.id}`, status: publish ? 'PUBLISHED' : 'DRAFT' } });
  return b;
}

describe('Gönderim kuyruğu', () => {
  it('sadece yayında demosu, cep telefonu ve uygun analizi olan, ret kaydı olmayan işletmeler kuyruğa girer', async () => {
    const ok = await make('Sitesiz Pet', '+905321110001', ['NO_WEBSITE']);
    const mobile2 = await make('Yavaş Pet', '+905321110002', ['POOR_MOBILE']);
    await make('Sabit Hat Pet', '+902161110003', ['NO_WEBSITE']);
    await make('Güçlü Pet', '+905321110004', ['STRONG_DIGITAL']);
    await make('Taslak Pet', '+905321110005', ['NO_WEBSITE'], false);
    const opted = await make('Ret Pet', '+905321110006', ['NO_WEBSITE']);
    await prisma.optOutRecord.create({ data: { contact: '+905321110006', source: 'test' } });

    const r = await prepareOutreach(prisma, 'Cemiloğlu Ajans');
    expect(r.queued).toBe(2);
    expect(r.skipped).toMatchObject({ no_mobile_phone: 1, not_eligible: 1, demo_not_published: 1, opted_out: 1 });

    const items = await prisma.outreachItem.findMany({ orderBy: { priority: 'asc' } });
    expect(items.map((i) => i.businessId)).toEqual([ok.id, mobile2.id]);
    expect(items[0].body).toContain('Sitesiz Pet');
    expect(items[0].body).toContain(`https://demo.example/demo/petshoplar/${ok.id}`);
    expect(items[0].body).toContain(OPT_OUT_LINE);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: ok.id } })).status).toBe('AWAITING_SEND');
    expect((await prisma.business.findUniqueOrThrow({ where: { id: opted.id } })).status).toBe('OPTED_OUT');

    // Tekrar çalıştırmak çoğaltmaz.
    expect((await prepareOutreach(prisma, 'Cemiloğlu Ajans')).queued).toBe(0);
  });

  it('aynı numaraya ikinci işletme kaydı üzerinden tekrar yazılmaz', async () => {
    await make('Sitesiz Pet Şube', '+905321110001', ['NO_WEBSITE']);
    const r = await prepareOutreach(prisma, 'Cemiloğlu Ajans');
    expect(r.queued).toBe(0);
    expect(r.skipped.phone_already_contacted).toBe(1);
  });
});


describe('14-15, 17-18. Yapay zekâ satış asistanı ve Telegram', () => {
  const sent: { to: string; body: string }[] = [];
  const send = async (to: string, body: string) => { sent.push({ to, body }); return `wamid.out${sent.length}`; };
  const notes: { kind: string; data: Record<string, unknown> }[] = [];
  const notify = async (kind: string, data: Record<string, unknown>) => { notes.push({ kind, data }); };
  const aiReturning = (obj: unknown): AiRunner => async () => ({ text: JSON.stringify(obj), inputTokens: 1, outputTokens: 1, costUsd: 0, model: 'test' });

  async function conversation(phone: string, text: string) {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const b = await prisma.business.create({ data: { name: `Sohbet ${phone}`, normalizedName: 'sohbet', sectorId: sector.id, normalizedPhone: phone, status: 'REPLIED', analysisClasses: ['NO_WEBSITE'] } });
    const acc = await prisma.whatsappAccount.upsert({ where: { phoneNumberId: 'p1' }, update: {}, create: { phoneNumberId: 'p1', displayPhone: '+905320000000' } });
    const conv = await prisma.whatsappConversation.create({ data: { businessId: b.id, accountId: acc.id, waContact: phone, windowExpiresAt: new Date(Date.now() + 3600_000) } });
    const msg = await prisma.whatsappMessage.create({ data: { conversationId: conv.id, direction: 'INBOUND', sender: 'BUSINESS', body: text } });
    return { b, conv, msg };
  }

  beforeAll(async () => {
    await prisma.automationSetting.update({ where: { key: 'ai_replies' }, data: { enabled: true } });
    await prisma.automationSetting.update({ where: { key: 'telegram_instant' }, data: { enabled: true } });
  });

  it('fiyat soran işletmeye listedeki fiyatla cevap verir ve niyeti kaydeder', async () => {
    const { b, conv, msg } = await conversation('+905321119001', 'Fiyat nedir?');
    const r = await runSalesReply({ prisma, ai: aiReturning({ reply: 'İnternet sitesi 15.000 TL (tek seferlik). Sizi aramamızı ister misiniz?', intent: 'ASKED_PRICE', confidence: 0.9, summary: 'Fiyat sordu', handoff: false, callbackTime: null }), send, notify }, conv.id, msg.id);
    expect(r).toMatchObject({ status: 'replied', intent: 'ASKED_PRICE' });
    expect(sent.at(-1)).toMatchObject({ to: '+905321119001' });
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('ASKED_PRICE');
    expect(await prisma.customerIntent.count({ where: { conversationId: conv.id } })).toBe(1);
    expect(await prisma.whatsappMessage.count({ where: { conversationId: conv.id, sender: 'AI' } })).toBe(1);
    // Aynı mesaja ikinci kez cevap verilmez.
    expect(await runSalesReply({ prisma, ai: aiReturning({}), send, notify }, conv.id, msg.id)).toMatchObject({ status: 'skipped', reason: 'already_answered' });
  });

  it('listede olmayan fiyat veya IBAN içeren cevap gönderilmez, insana devredilir', async () => {
    const { b, conv, msg } = await conversation('+905321119002', 'İndirim olur mu? IBAN atın ödeyelim');
    const r = await runSalesReply({ prisma, ai: aiReturning({ reply: 'Size özel 9.000 TL, IBAN: TR12 0006 1000 0000 1234 5678 90', intent: 'INTERESTED', confidence: 0.8, summary: 'Ödeme yapmak istiyor', handoff: false }), send, notify }, conv.id, msg.id);
    expect(r.status).toBe('handed_off');
    expect(sent.at(-1)!.body).not.toMatch(/IBAN|9\.000/);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('HANDED_TO_AGENT');
    expect((await prisma.whatsappConversation.findUniqueOrThrow({ where: { id: conv.id } })).humanTakeover).toBe(true);
    expect(notes.some((n) => n.kind === 'lead' && n.data.businessId === b.id)).toBe(true);
  });

  it('aranmak isteyen işletme için lead ve geri arama kaydı oluşur; insan devraldıysa yapay zekâ susar', async () => {
    const { b, conv, msg } = await conversation('+905321119003', 'Yarın 14:00 gibi arayın');
    await runSalesReply({ prisma, ai: aiReturning({ reply: 'Tabii, yarın 14:00 gibi ekibimiz sizi arayacak.', intent: 'WANTS_CALL', confidence: 0.95, summary: 'Yarın 14:00 aranmak istiyor', handoff: false, callbackTime: 'Yarın 14:00' }), send, notify }, conv.id, msg.id);
    const lead = await prisma.lead.findFirstOrThrow({ where: { businessId: b.id }, include: { callbacks: true } });
    expect(lead.callbacks[0].preferredAt).toBe('Yarın 14:00');

    await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { humanTakeover: true } });
    const m2 = await prisma.whatsappMessage.create({ data: { conversationId: conv.id, direction: 'INBOUND', sender: 'BUSINESS', body: 'Tamam' } });
    expect(await runSalesReply({ prisma, ai: aiReturning({}), send, notify }, conv.id, m2.id)).toMatchObject({ status: 'skipped', reason: 'human_takeover' });
  });

  it('yapay zekâ ayarlı değilse kural tabanlı asistan çalışır; 24 saat penceresi kapalıysa mesaj gönderilmez', async () => {
    const { conv, msg } = await conversation('+905321119004', 'Fiyat ne kadar?');
    await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { windowExpiresAt: new Date(Date.now() - 1000) } });
    const before = sent.length;
    const r = await runSalesReply({ prisma, ai: async () => null, send, notify }, conv.id, msg.id);
    expect(r).toMatchObject({ status: 'recorded', intent: 'ASKED_PRICE' });
    expect(sent.length).toBe(before);
  });

  it('RET onayı pencere açıkken bir kez gönderilir', async () => {
    const { conv } = await conversation('+905321119005', 'RET');
    expect(await sendOptOutConfirmation({ prisma, send }, conv.id)).toBe(true);
    expect(sent.at(-1)!.body).toBe(OPT_OUT_CONFIRMATION);
    expect(await sendOptOutConfirmation({ prisma, send }, conv.id)).toBe(false);
  });

  it('lead Telegram\'a butonlarla gönderilir; gün sonu raporu oluşur', async () => {
    const lead = await prisma.lead.findFirstOrThrow({ where: { business: { normalizedPhone: '+905321119003' } } });
    const tg: { chatId: string; html: string; buttons?: unknown[][] }[] = [];
    const telegram = { chatIds: async () => ['1001'], send: async (chatId: string, html: string, buttons?: unknown[][]) => { tg.push({ chatId, html, buttons }); return 77; } };
    const r = await handleNotification({ prisma, telegram: telegram as never }, 'lead', { leadId: lead.id });
    expect(r.sent).toBe(1);
    expect(tg[0].html).toContain('Sohbet +905321119003');
    expect(tg[0].html).toContain('0532 111 90 03');
    expect(JSON.stringify(tg[0].buttons)).toContain(`called:${lead.id}`);
    expect(await prisma.telegramNotification.count({ where: { leadId: lead.id, messageId: '77' } })).toBe(1);

    const report = await buildDailyReport(prisma);
    expect(report).toContain('Gün sonu raporu');
    expect(await prisma.dailyReport.count()).toBeGreaterThan(0);

    await prisma.automationSetting.update({ where: { key: 'telegram_instant' }, data: { enabled: false } });
    expect(await handleNotification({ prisma, telegram: telegram as never }, 'lead', { leadId: lead.id })).toMatchObject({ skipped: 'telegram_instant_disabled' });
  });
});
