// Gönderilecekler: yarı otomatik ilk temas. Sistem mesajı hazırlar, çalışan WhatsApp'ı açıp kendisi gönderir.
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, HttpException, HttpStatus, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { OutreachStatus, Prisma } from '@mk/db';
import { DEFAULT_OUTREACH_SETTINGS, OPT_OUT_LINE, OutreachSettings, istanbulDayRange, istanbulHour, waLink } from '@mk/shared';
import { AuditService, CurrentUser, RequirePermission, SessionUser, parse } from './common';
import { PrismaService } from './prisma.service';

const SETTINGS_KEY = 'outreach';
const FORBIDDEN_IN_MESSAGE = /\b(IBAN|garanti|kesin sonuç|indirim)\b|₺|\d+\s*TL\b/i;

export async function loadOutreachSettings(prisma: PrismaService | Prisma.TransactionClient): Promise<OutreachSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTINGS_KEY } });
  return { ...DEFAULT_OUTREACH_SETTINGS, ...((row?.value as Partial<OutreachSettings> | undefined) ?? {}) };
}

async function usedToday(tx: Prisma.TransactionClient | PrismaService): Promise<number> {
  const { start, end } = istanbulDayRange();
  return tx.outreachItem.count({ where: { openedAt: { gte: start, lt: end }, status: { in: ['OPENED', 'SENT'] } } });
}

@Controller('outreach')
export class OutreachController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('outreach:read')
  async list(@Query() query: unknown) {
    const f = parse(z.object({ status: z.nativeEnum(OutreachStatus).default('QUEUED'), page: z.coerce.number().int().min(1).default(1) }), query);
    const settings = await loadOutreachSettings(this.prisma);
    const [items, total, used, counts] = await Promise.all([
      this.prisma.outreachItem.findMany({
        where: { status: f.status },
        orderBy: f.status === 'QUEUED' ? [{ priority: 'asc' }, { createdAt: 'asc' }] : [{ updatedAt: 'desc' }],
        skip: (f.page - 1) * 50,
        take: 50,
        include: {
          business: {
            select: {
              id: true, name: true, analysisClasses: true, websiteUrl: true,
              sector: { select: { name: true } }, district: { select: { name: true } }, province: { select: { name: true } },
              demos: { where: { isActive: true, status: 'PUBLISHED' }, select: { previewUrl: true }, take: 1 },
            },
          },
        },
      }),
      this.prisma.outreachItem.count({ where: { status: f.status } }),
      usedToday(this.prisma),
      this.prisma.outreachItem.groupBy({ by: ['status'], _count: true }),
    ]);
    const hour = istanbulHour();
    return {
      items, total, counts,
      today: { used, cap: settings.dailyCap, remaining: Math.max(0, settings.dailyCap - used) },
      hours: { start: settings.sendStartHour, end: settings.sendEndHour, open: hour >= settings.sendStartHour && hour < settings.sendEndHour },
    };
  }

  /** Mesajı düzenle. Ret satırı silinemez; fiyat, ödeme veya garanti ifadesi eklenemez. */
  @Patch(':id')
  @RequirePermission('outreach:send')
  async edit(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { body: text } = parse(z.object({ body: z.string().min(20).max(1500) }), body);
    if (!text.includes(OPT_OUT_LINE)) throw new BadRequestException('Mesajda ret satırı bulunmalı');
    if (FORBIDDEN_IN_MESSAGE.test(text)) throw new BadRequestException('İlk mesajda fiyat, ödeme, indirim veya garanti ifadesi kullanılamaz');
    const item = await this.get(id);
    if (item.status !== 'QUEUED') throw new ConflictException('Sadece bekleyen mesajlar düzenlenebilir');
    const updated = await this.prisma.outreachItem.update({ where: { id }, data: { body: text } });
    await this.audit.log(user.id, 'edit_message', 'outreach', id, { body: item.body }, { body: text });
    return updated;
  }

  /** WhatsApp'ı açmak için bağlantı verir. Günlük sınır, gönderim saatleri ve ret kaydı burada kontrol edilir. */
  @Post(':id/open')
  @HttpCode(200)
  @RequirePermission('outreach:send')
  async open(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Aynı anda iki çalışanın sınırı aşmasını engeller.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('outreach-daily-cap'))`;
      const item = await tx.outreachItem.findUnique({ where: { id } });
      if (!item) throw new NotFoundException('Kayıt bulunamadı');
      if (item.status === 'SENT') throw new ConflictException('Bu işletmeye teklif zaten gönderildi');
      if (item.status === 'SKIPPED' || item.status === 'BLOCKED') throw new ConflictException('Bu kayıt atlandı veya engellendi');
      if (await tx.optOutRecord.findUnique({ where: { contact: item.phone } })) {
        await tx.outreachItem.update({ where: { id }, data: { status: 'BLOCKED', skippedReason: 'opted_out' } });
        await tx.business.update({ where: { id: item.businessId }, data: { status: 'OPTED_OUT' } });
        throw new ConflictException('Bu numara iletişim istemiyor, gönderim engellendi');
      }
      if (item.status === 'OPENED') return item; // tekrar açmak sınırdan düşmez
      const settings = await loadOutreachSettings(tx);
      const hour = istanbulHour();
      if (hour < settings.sendStartHour || hour >= settings.sendEndHour) {
        throw new ConflictException(`Gönderim saatleri ${settings.sendStartHour}:00 ile ${settings.sendEndHour}:00 arası`);
      }
      if ((await usedToday(tx)) >= settings.dailyCap) {
        throw new HttpException(`Günlük gönderim sınırına ulaşıldı (${settings.dailyCap})`, HttpStatus.TOO_MANY_REQUESTS);
      }
      return tx.outreachItem.update({ where: { id }, data: { status: 'OPENED', openedAt: new Date(), openedById: user.id } });
    });
    await this.audit.log(user.id, 'open_whatsapp', 'outreach', id);
    return { item: result, waUrl: waLink(result.phone, result.body) };
  }

  /** Çalışan mesajı WhatsApp'ta gönderdiğini onaylar. */
  @Post(':id/sent')
  @HttpCode(200)
  @RequirePermission('outreach:send')
  async sent(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const item = await this.get(id);
    if (item.status !== 'OPENED') throw new ConflictException('Önce WhatsApp\'ta açılmalı');
    const now = new Date();
    const [updated] = await this.prisma.$transaction([
      this.prisma.outreachItem.update({ where: { id }, data: { status: 'SENT', sentAt: now, sentById: user.id } }),
      this.prisma.business.update({ where: { id: item.businessId }, data: { status: 'OFFER_SENT', firstOfferSentAt: now } }),
      this.prisma.businessNote.create({ data: { businessId: item.businessId, authorId: user.id, body: 'İlk teklif WhatsApp üzerinden elle gönderildi.' } }),
    ]);
    await this.audit.log(user.id, 'mark_sent', 'outreach', id);
    return updated;
  }

  /** WhatsApp açıldı ama gönderilmedi: kuyruğa geri al. Günlük sayaçtan düşer. */
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermission('outreach:send')
  async cancel(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const item = await this.get(id);
    if (item.status !== 'OPENED') throw new ConflictException('Sadece açılmış kayıtlar geri alınabilir');
    const updated = await this.prisma.outreachItem.update({ where: { id }, data: { status: 'QUEUED', openedAt: null, openedById: null } });
    await this.audit.log(user.id, 'cancel_open', 'outreach', id);
    return updated;
  }

  @Post(':id/skip')
  @HttpCode(200)
  @RequirePermission('outreach:send')
  async skip(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { reason } = parse(z.object({ reason: z.string().max(300).default('Elle atlandı') }), body ?? {});
    const item = await this.get(id);
    if (item.status === 'SENT') throw new ConflictException('Gönderilmiş kayıt atlanamaz');
    const [updated] = await this.prisma.$transaction([
      this.prisma.outreachItem.update({ where: { id }, data: { status: 'SKIPPED', skippedReason: reason } }),
      this.prisma.business.update({ where: { id: item.businessId }, data: { status: 'DEMO_READY' } }),
    ]);
    await this.audit.log(user.id, 'skip', 'outreach', id, undefined, { reason });
    return updated;
  }

  /** İşletme telefonda veya başka yoldan iletişim istemediğini söyledi: kalıcı ret kaydı. */
  @Post(':id/opt-out')
  @HttpCode(200)
  @RequirePermission('outreach:send')
  async optOut(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { reason } = parse(z.object({ reason: z.string().max(300).optional() }), body ?? {});
    const item = await this.get(id);
    await this.prisma.$transaction([
      this.prisma.optOutRecord.upsert({
        where: { contact: item.phone },
        update: {},
        create: { contact: item.phone, businessId: item.businessId, reason, source: 'panel' },
      }),
      this.prisma.outreachItem.update({ where: { id }, data: { status: 'BLOCKED', skippedReason: 'opted_out' } }),
      this.prisma.business.update({ where: { id: item.businessId }, data: { status: 'OPTED_OUT' } }),
    ]);
    await this.audit.log(user.id, 'opt_out', 'outreach', id, undefined, { reason });
    return { ok: true };
  }

  private async get(id: string) {
    const item = await this.prisma.outreachItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Kayıt bulunamadı');
    return item;
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get('outreach')
  @RequirePermission('outreach:read')
  outreach() {
    return loadOutreachSettings(this.prisma);
  }

  @Patch('outreach')
  @RequirePermission('settings:write')
  async updateOutreach(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(
      z.object({
        dailyCap: z.number().int().min(1).max(200),
        sendStartHour: z.number().int().min(0).max(23),
        sendEndHour: z.number().int().min(1).max(24),
      }).refine((v) => v.sendEndHour > v.sendStartHour, 'Bitiş saati başlangıçtan sonra olmalı'),
      body,
    );
    const before = await loadOutreachSettings(this.prisma);
    await this.prisma.appSetting.upsert({ where: { key: SETTINGS_KEY }, update: { value: data }, create: { key: SETTINGS_KEY, value: data } });
    await this.audit.log(user.id, 'update', 'settings.outreach', null, before, data);
    return data;
  }
}
