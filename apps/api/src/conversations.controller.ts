// Konuşmalar (insan devralma), ilgilenen müşteriler, fiyatlar ve Telegram buton webhook'u.
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';
import { CustomerStatus, Prisma } from '@mk/db';
import { decrypt, parseTelegramCredentials, sendWhatsappText, telegramCall, telegramWebhookSecret, TelegramCredentials } from '@mk/shared';
import { AuditService, CurrentUser, Public, RequirePermission, SessionUser, parse } from './common';
import { config } from './config';
import { PrismaService } from './prisma.service';
import { loadWhatsappCredentials } from './webhooks.controller';

@Controller('conversations')
export class ConversationsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('conversations:read')
  async list(@Query() query: unknown) {
    const f = parse(z.object({ filter: z.enum(['all', 'needs_human', 'ai']).default('all'), businessId: z.string().optional() }), query);
    const where: Prisma.WhatsappConversationWhereInput = {
      ...(f.businessId ? { businessId: f.businessId } : {}),
      ...(f.filter === 'needs_human' ? { humanTakeover: true } : f.filter === 'ai' ? { humanTakeover: false, aiEnabled: true } : {}),
    };
    return this.prisma.whatsappConversation.findMany({
      where,
      orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
      take: 200,
      include: {
        business: { select: { id: true, name: true, status: true, sector: { select: { name: true } } } },
        messages: { orderBy: { sentAt: 'desc' }, take: 1 },
      },
    });
  }

  @Get(':id')
  @RequirePermission('conversations:read')
  async get(@Param('id') id: string) {
    const c = await this.prisma.whatsappConversation.findUnique({
      where: { id },
      include: {
        business: { include: { sector: { select: { name: true } }, demos: { where: { isActive: true, status: 'PUBLISHED' }, take: 1 }, leads: { orderBy: { createdAt: 'desc' }, take: 1, include: { callbacks: true } } } },
        messages: { orderBy: { sentAt: 'asc' } },
        intents: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!c) throw new NotFoundException('Konuşma bulunamadı');
    return c;
  }

  /** İnsan devralma: açıkken yapay zekâ cevap vermez. */
  @Patch(':id')
  @RequirePermission('conversations:write')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({ humanTakeover: z.boolean().optional(), aiEnabled: z.boolean().optional() }), body);
    const c = await this.prisma.whatsappConversation.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Konuşma bulunamadı');
    if (data.aiEnabled && (await this.prisma.optOutRecord.findUnique({ where: { contact: c.waContact } }))) {
      throw new ConflictException('Bu numara iletişim istemiyor, yapay zekâ açılamaz');
    }
    const updated = await this.prisma.whatsappConversation.update({ where: { id }, data });
    await this.audit.log(user.id, 'update', 'conversation', id, { humanTakeover: c.humanTakeover, aiEnabled: c.aiEnabled }, data);
    return updated;
  }

  /** Panelden insan mesajı: yalnızca 24 saatlik pencere açıkken ve ret kaydı yokken. Konuşmayı insan devralır. */
  @Post(':id/messages')
  @RequirePermission('conversations:write')
  async send(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { text } = parse(z.object({ text: z.string().min(1).max(2000) }), body);
    const c = await this.prisma.whatsappConversation.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Konuşma bulunamadı');
    if (await this.prisma.optOutRecord.findUnique({ where: { contact: c.waContact } })) throw new ConflictException('Bu numara iletişim istemiyor');
    if (!c.windowExpiresAt || c.windowExpiresAt < new Date()) {
      throw new ConflictException('24 saatlik mesaj penceresi kapandı. İşletme yeniden yazana kadar serbest mesaj gönderilemez.');
    }
    const creds = await loadWhatsappCredentials(this.prisma);
    if (!creds.accessToken || !creds.phoneNumberId) throw new BadRequestException('WhatsApp: yapılandırma bekleniyor');
    const waMessageId = await sendWhatsappText({ accessToken: creds.accessToken, phoneNumberId: creds.phoneNumberId }, c.waContact, text);
    const [msg] = await this.prisma.$transaction([
      this.prisma.whatsappMessage.create({ data: { conversationId: id, waMessageId, direction: 'OUTBOUND', sender: 'HUMAN', body: text, status: 'sent' } }),
      this.prisma.whatsappConversation.update({ where: { id }, data: { humanTakeover: true, lastMessageAt: new Date() } }),
    ]);
    await this.audit.log(user.id, 'send_message', 'conversation', id);
    return msg;
  }
}

const LEAD_ACTIONS = ['called', 'later', 'won', 'lost'] as const;
type LeadAction = (typeof LEAD_ACTIONS)[number];

/** Lead işlemleri hem panelden hem Telegram butonlarından aynı kuralla yapılır. */
export async function applyLeadAction(prisma: PrismaService, leadId: string, action: LeadAction): Promise<{ businessName: string; label: string }> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { business: true } });
  if (!lead) throw new NotFoundException('Kayıt bulunamadı');
  const now = new Date();
  const labels: Record<LeadAction, string> = { called: '✅ Arandı', later: '⏰ Sonra aranacak', won: '🏆 Satış oldu', lost: '🙅 İlgilenmiyor' };
  const status: Partial<Record<LeadAction, CustomerStatus>> = { called: 'ACCEPTED_CALL', won: 'SALE_WON', lost: 'SALE_LOST' };
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  if (action === 'called' || action === 'won' || action === 'lost') {
    ops.push(prisma.lead.update({ where: { id: leadId }, data: { isCalled: true } }));
    ops.push(prisma.callbackRequest.updateMany({ where: { leadId, completedAt: null }, data: { completedAt: now } }));
  }
  if (status[action]) ops.push(prisma.business.update({ where: { id: lead.businessId }, data: { status: status[action] } }));
  if (action === 'won' || action === 'lost') ops.push(prisma.sale.create({ data: { leadId, won: action === 'won', amountTry: 0, notes: 'Telegram/panel işaretlemesi; tutar panelden girilir' } }));
  await prisma.$transaction(ops);
  return { businessName: lead.business.name, label: labels[action] };
}

@Controller('leads')
export class LeadsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('leads:read')
  list(@Query() query: unknown) {
    const { open } = parse(z.object({ open: z.enum(['1', '0']).optional() }), query);
    return this.prisma.lead.findMany({
      where: open === '1' ? { isCalled: false } : open === '0' ? { isCalled: true } : {},
      orderBy: { createdAt: 'desc' },
      take: 300,
      include: {
        business: { select: { id: true, name: true, normalizedPhone: true, status: true, sector: { select: { name: true } }, district: { select: { name: true } }, province: { select: { name: true } }, conversations: { select: { id: true }, take: 1 } } },
        callbacks: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
  }

  @Post(':id/:action')
  @HttpCode(200)
  @RequirePermission('leads:write')
  async act(@Param('id') id: string, @Param('action') action: string, @CurrentUser() user: SessionUser) {
    if (!LEAD_ACTIONS.includes(action as LeadAction)) throw new BadRequestException('Geçersiz işlem');
    const r = await applyLeadAction(this.prisma, id, action as LeadAction);
    await this.audit.log(user.id, `lead_${action}`, 'lead', id);
    return r;
  }
}

@Controller('pricing')
export class PricingController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  list() {
    return this.prisma.pricing.findMany({ orderBy: { key: 'desc' } });
  }

  /** Fiyatlar yalnızca yönetici tarafından değiştirilir; yapay zekâ bu listeyi aynen kullanır. */
  @Patch(':key')
  @RequirePermission('settings:write')
  async update(@Param('key') key: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({ label: z.string().min(2).max(100).optional(), amountTry: z.number().min(0).max(10_000_000).optional(), isGift: z.boolean().optional() }), body);
    const before = await this.prisma.pricing.findUnique({ where: { key } });
    if (!before) throw new NotFoundException('Fiyat bulunamadı');
    const updated = await this.prisma.pricing.update({ where: { key }, data });
    await this.audit.log(user.id, 'update', 'pricing', key, { label: before.label, amountTry: Number(before.amountTry), isGift: before.isGift }, data);
    return updated;
  }
}

async function loadTelegram(prisma: PrismaService): Promise<TelegramCredentials | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { key: 'telegram' } });
  if (!row?.valueEnc) return null;
  return parseTelegramCredentials(JSON.parse(decrypt(row.valueEnc, config.encryptionKey)) as Record<string, string>);
}

@Controller('telegram')
export class TelegramSetupController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** Telegram'a buton webhook adresini kaydeder. PUBLIC_API_URL dışarıdan erişilebilir olmalı. */
  @Post('register-webhook')
  @HttpCode(200)
  @RequirePermission('integrations:write')
  async register(@CurrentUser() user: SessionUser) {
    const creds = await loadTelegram(this.prisma);
    if (!creds) throw new BadRequestException('Telegram: bot anahtarı ve izinli sohbet kimlikleri girilmeli');
    const base = process.env.PUBLIC_API_URL;
    if (!base) throw new BadRequestException('PUBLIC_API_URL ortam değişkeni tanımlı değil');
    await telegramCall(creds.botToken, 'setWebhook', {
      url: `${base.replace(/\/$/, '')}/api/webhooks/telegram`,
      secret_token: telegramWebhookSecret(creds.botToken, config.encryptionKey),
      allowed_updates: ['callback_query'],
    });
    await this.audit.log(user.id, 'telegram_register_webhook', 'integration', 'telegram');
    return { ok: true };
  }
}

@Public()
@SkipThrottle()
@Controller('webhooks/telegram')
export class TelegramWebhookController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Post()
  @HttpCode(200)
  async receive(@Body() update: { callback_query?: { id: string; data?: string; from?: { id: number; first_name?: string }; message?: { message_id: number; chat: { id: number }; text?: string } } }, @Headers('x-telegram-bot-api-secret-token') secret?: string) {
    const creds = await loadTelegram(this.prisma);
    if (!creds || secret !== telegramWebhookSecret(creds.botToken, config.encryptionKey)) throw new ForbiddenException();
    const cq = update.callback_query;
    if (!cq?.data || !cq.message) return { ok: true };
    const chatId = String(cq.message.chat.id);
    // Yalnızca izinli sohbetlerden gelen butonlar işlenir.
    if (!creds.allowedChatIds.includes(chatId)) {
      await telegramCall(creds.botToken, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Yetkiniz yok' }).catch(() => undefined);
      return { ok: true };
    }
    const [action, leadId] = cq.data.split(':');
    if (!LEAD_ACTIONS.includes(action as LeadAction) || !leadId) return { ok: true };
    const r = await applyLeadAction(this.prisma, leadId, action as LeadAction);
    await this.audit.log(null, `lead_${action}`, 'lead', leadId, undefined, { via: 'telegram', by: cq.from?.first_name ?? String(cq.from?.id ?? '') });
    await telegramCall(creds.botToken, 'answerCallbackQuery', { callback_query_id: cq.id, text: r.label }).catch(() => undefined);
    await telegramCall(creds.botToken, 'editMessageReplyMarkup', {
      chat_id: chatId, message_id: cq.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: `${r.label} (${cq.from?.first_name ?? 'ekip'})`, callback_data: 'noop:0' }]] },
    }).catch(() => undefined);
    return { ok: true };
  }
}
