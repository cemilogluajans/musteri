// WhatsApp Cloud API webhook'u. İmzası doğrulanmayan istek işlenmez.
import { Controller, ForbiddenException, Get, HttpCode, Post, Query, RawBodyRequest, Req, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { decrypt, parseWebhook, verifyWebhookSignature, WhatsappCredentials } from '@mk/shared';
import { Public } from './common';
import { config } from './config';
import { PrismaService } from './prisma.service';
import { QueueService } from './queue.service';
import { handleWhatsappEvents } from './whatsapp-inbound';

export async function loadWhatsappCredentials(prisma: PrismaService): Promise<Partial<WhatsappCredentials>> {
  const row = await prisma.integrationSetting.findUnique({ where: { key: 'whatsapp' } });
  if (!row?.valueEnc) return {};
  return JSON.parse(decrypt(row.valueEnc, config.encryptionKey)) as Partial<WhatsappCredentials>;
}

const jobOpts = { attempts: 3, backoff: { type: 'exponential' as const, delay: 10_000 }, removeOnComplete: 1000, removeOnFail: 5000 };

@Public()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  constructor(private prisma: PrismaService, private queues: QueueService) {}

  /** Meta'nın abonelik doğrulaması. */
  @Get()
  async verify(@Query() q: Record<string, string>, @Res() res: Response) {
    const creds = await loadWhatsappCredentials(this.prisma);
    if (q['hub.mode'] === 'subscribe' && creds.verifyToken && q['hub.verify_token'] === creds.verifyToken) {
      res.status(200).type('text/plain').send(q['hub.challenge'] ?? '');
      return;
    }
    res.status(403).send('forbidden');
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>) {
    const creds = await loadWhatsappCredentials(this.prisma);
    const raw = req.rawBody;
    if (!raw || !creds.appSecret || !verifyWebhookSignature(raw, req.header('x-hub-signature-256'), creds.appSecret)) {
      await this.prisma.systemLog.create({ data: { level: 'warn', source: 'whatsapp', message: 'İmzası geçersiz webhook reddedildi' } });
      throw new ForbiddenException('Geçersiz imza');
    }
    const events = parseWebhook(req.body);
    const result = await handleWhatsappEvents(this.prisma, events, {
      enqueueReply: async (conversationId, messageId) => {
        // Art arda gelen mesajlar tek cevapta toplanır: kısa gecikme ve konuşma başına tek iş.
        await this.queues.conversation.add('sales-reply', { conversationId, messageId }, { ...jobOpts, delay: 8_000, jobId: `reply-${conversationId}-${messageId}` });
      },
      enqueueOptOutConfirm: async (conversationId) => {
        await this.queues.conversation.add('opt-out-confirm', { conversationId }, { ...jobOpts, jobId: `optout-${conversationId}` });
      },
      notify: async (kind, data) => {
        await this.queues.notify.add(kind, data, jobOpts);
      },
    });
    return { ok: true, ...result };
  }
}
