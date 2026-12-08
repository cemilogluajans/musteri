import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AUTOMATIONS, slugify } from '@mk/db';
import { AUTOMATION_LABELS, encrypt } from '@mk/shared';
import { AuditService, CurrentUser, Public, RequirePermission, SessionUser, parse } from './common';
import { config } from './config';
import { PrismaService } from './prisma.service';
import { QueueService } from './queue.service';

@Controller()
export class HealthController {
  constructor(private prisma: PrismaService, private queues: QueueService) {}

  @Public()
  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    await this.queues.redis.ping();
    return { ok: true, env: config.appEnv };
  }
}

@Controller('sectors')
export class SectorsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  list() {
    return this.prisma.sector.findMany({ orderBy: { name: 'asc' }, include: { aliases: true, _count: { select: { businesses: true } } } });
  }

  @Post()
  @RequirePermission('sectors:write')
  async create(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { name, aliases } = parse(z.object({ name: z.string().min(2).max(100), aliases: z.array(z.string().min(2)).default([]) }), body);
    const sector = await this.prisma.sector.create({
      data: { name, slug: slugify(name), aliases: { create: aliases.map((alias) => ({ alias })) } },
      include: { aliases: true },
    });
    await this.audit.log(user.id, 'create', 'sector', sector.id, undefined, sector);
    return sector;
  }

  @Patch(':id')
  @RequirePermission('sectors:write')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({ isActive: z.boolean() }), body);
    const s = await this.prisma.sector.update({ where: { id }, data });
    await this.audit.log(user.id, 'update', 'sector', id, undefined, data);
    return s;
  }
}

@Controller('provinces')
export class ProvincesController {
  constructor(private prisma: PrismaService, private queues: QueueService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  list() {
    return this.prisma.province.findMany({
      orderBy: [{ isActive: 'desc' }, { priority: 'asc' }, { plateCode: 'asc' }],
      include: { _count: { select: { districts: true, businesses: true } } },
    });
  }

  @Patch(':id')
  @RequirePermission('sectors:write')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({ isActive: z.boolean().optional(), priority: z.number().int().min(0).max(1000).optional() }), body);
    const p = await this.prisma.province.update({ where: { id }, data });
    await this.audit.log(user.id, 'update', 'province', id, undefined, data);
    // Açılan ve ilçeleri henüz gelmemiş il için ilçe senkronunu hemen kuyruğa al.
    if (data.isActive && !p.districtsSyncedAt) await this.enqueueSync(id);
    return p;
  }

  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('sectors:write')
  async bulk(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { isActive } = parse(z.object({ isActive: z.boolean() }), body);
    const res = await this.prisma.province.updateMany({ data: { isActive } });
    await this.audit.log(user.id, 'bulk_update', 'province', null, undefined, { isActive, count: res.count });
    return { updated: res.count };
  }

  @Post(':id/sync-districts')
  @HttpCode(202)
  @RequirePermission('sectors:write')
  async sync(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    await this.prisma.province.findUniqueOrThrow({ where: { id } }).catch(() => { throw new NotFoundException(); });
    await this.enqueueSync(id);
    await this.audit.log(user.id, 'sync_districts', 'province', id);
    return { queued: true };
  }

  private enqueueSync(provinceId: string) {
    return this.queues.orchestrator.add('sync-districts', { provinceId }, {
      jobId: `sync-districts-${provinceId}-${Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 100, removeOnFail: 500,
    });
  }
}

@Controller('districts')
export class DistrictsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  list(@Query() query: unknown) {
    const { provinceId } = parse(z.object({ provinceId: z.string().optional() }), query);
    return this.prisma.district.findMany({
      where: provinceId ? { provinceId } : {},
      orderBy: [{ province: { priority: 'asc' } }, { name: 'asc' }],
      include: { province: { select: { id: true, name: true, isActive: true } }, _count: { select: { businesses: true } } },
    });
  }

  @Patch(':id')
  @RequirePermission('sectors:write')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({ isActive: z.boolean() }), body);
    const d = await this.prisma.district.update({ where: { id }, data });
    await this.audit.log(user.id, 'update', 'district', id, undefined, data);
    return d;
  }
}

@Controller('research')
export class ResearchController {
  constructor(private prisma: PrismaService, private queues: QueueService, private audit: AuditService) {}

  @Get('jobs')
  @RequirePermission('businesses:read')
  async jobs(@Query() query: unknown) {
    const { runDate } = parse(z.object({ runDate: z.string().optional() }), query);
    const where = runDate ? { runDate: new Date(runDate) } : {};
    const [items, summary] = await Promise.all([
      this.prisma.researchJob.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500, include: { sector: { select: { name: true } }, district: { select: { name: true, province: { select: { name: true } } } } } }),
      this.prisma.researchJob.groupBy({ by: ['status'], where, _count: true }),
    ]);
    return { items, summary };
  }

  /** Günlük akışı elle başlatır (sektör seçimi + araştırma planı). Otomasyon ayarından bağımsızdır. */
  @Post('run')
  @HttpCode(202)
  @RequirePermission('research:write')
  async run(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { sectorId } = parse(z.object({ sectorId: z.string().optional() }), body ?? {});
    if (await this.queues.isStopped()) return { queued: false, reason: 'Acil durdurma aktif' };
    const job = await this.queues.orchestrator.add('daily-run', { sectorId, manual: true, requestedBy: user.id }, { removeOnComplete: 100, removeOnFail: 500 });
    await this.audit.log(user.id, 'research_run', 'research', null, undefined, { sectorId, jobId: job.id });
    return { queued: true, jobId: job.id };
  }
}

@Controller('automation')
export class AutomationController {
  constructor(private prisma: PrismaService, private queues: QueueService, private audit: AuditService) {}

  @Get()
  @RequirePermission('automation:read')
  async list() {
    const rows = await this.prisma.automationSetting.findMany();
    const order = AUTOMATIONS.map(([k]) => k);
    return {
      emergencyStop: await this.queues.isStopped(),
      queues: await this.queues.counts(),
      items: rows
        .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
        .map((r) => ({ ...r, label: AUTOMATION_LABELS[r.key] ?? r.key })),
    };
  }

  @Patch(':key')
  @RequirePermission('automation:write')
  async toggle(@Param('key') key: string, @Body() body: unknown, @CurrentUser() user: SessionUser, @Req() req: Request) {
    const data = parse(z.object({ enabled: z.boolean().optional(), schedule: z.string().max(50).nullable().optional() }), body);
    const before = await this.prisma.automationSetting.findUnique({ where: { key } });
    if (!before) throw new NotFoundException('Otomasyon bulunamadı');
    const updated = await this.prisma.automationSetting.update({ where: { key }, data });
    await this.audit.log(user.id, 'automation_update', 'automation', key, before, data, req.ip);
    return updated;
  }

  @Post('emergency-stop')
  @HttpCode(200)
  @RequirePermission('automation:write')
  async stop(@CurrentUser() user: SessionUser, @Req() req: Request) {
    await this.queues.emergencyStop();
    await this.audit.log(user.id, 'emergency_stop', 'system', null, undefined, undefined, req.ip);
    return { emergencyStop: true };
  }

  @Post('resume')
  @HttpCode(200)
  @RequirePermission('automation:write')
  async resume(@CurrentUser() user: SessionUser, @Req() req: Request) {
    await this.queues.resume();
    await this.audit.log(user.id, 'resume', 'system', null, undefined, undefined, req.ip);
    return { emergencyStop: false };
  }
}

const INTEGRATIONS: Record<string, { label: string; fields: string[] }> = {
  google_places: { label: 'Google Places API', fields: ['apiKey'] },
  google_oauth: { label: 'Google OAuth istemcisi (Search Console ve Business Profile)', fields: ['clientId', 'clientSecret'] },
  ai: { label: 'Yapay zekâ sağlayıcısı', fields: ['provider', 'apiKey', 'model', 'baseUrl', 'inputPerMTok', 'outputPerMTok'] },
  whatsapp: { label: 'WhatsApp Business Platform', fields: ['accessToken', 'phoneNumberId', 'wabaId', 'appSecret', 'verifyToken'] },
  telegram: { label: 'Telegram Bot API', fields: ['botToken', 'allowedChatIds'] },
};

@Controller('integrations')
export class IntegrationsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('integrations:read')
  async list() {
    const rows = await this.prisma.integrationSetting.findMany();
    const google = rows.find((x) => x.key === 'google_places')?.isConfigured || !!process.env.GOOGLE_PLACES_API_KEY;
    const osm = {
      key: 'osm', label: 'OpenStreetMap (Overpass)', fields: [] as string[], isConfigured: true, updatedAt: null,
      status: google ? 'Hazır (Google anahtarı olduğu için yedekte)' : 'Aktif araştırma kaynağı · anahtar gerekmez · © OpenStreetMap katkıda bulunanlar',
    };
    return [osm, ...Object.entries(INTEGRATIONS).map(([key, meta]) => {
      const r = rows.find((x) => x.key === key);
      return { key, label: meta.label, fields: meta.fields, isConfigured: !!r?.isConfigured, status: r?.isConfigured ? 'Yapılandırıldı' : 'Yapılandırma bekleniyor', updatedAt: r?.updatedAt ?? null };
    })];
  }

  /** Değerler şifrelenerek saklanır ve hiçbir uç noktadan geri okunmaz. */
  @Patch(':key')
  @RequirePermission('integrations:write')
  async set(@Param('key') key: string, @Body() body: unknown, @CurrentUser() user: SessionUser, @Req() req: Request) {
    const meta = INTEGRATIONS[key];
    if (!meta) throw new NotFoundException('Entegrasyon bulunamadı');
    const values = parse(z.record(z.string(), z.string().max(4000)), body);
    const clean = Object.fromEntries(Object.entries(values).filter(([k]) => meta.fields.includes(k)));
    await this.prisma.integrationSetting.upsert({
      where: { key },
      update: { valueEnc: encrypt(JSON.stringify(clean), config.encryptionKey), isConfigured: true },
      create: { key, valueEnc: encrypt(JSON.stringify(clean), config.encryptionKey), isConfigured: true },
    });
    await this.audit.log(user.id, 'integration_update', 'integration', key, undefined, { fields: Object.keys(clean) }, req.ip);
    return { ok: true };
  }
}

@Controller('overview')
export class OverviewController {
  constructor(private prisma: PrismaService, private queues: QueueService) {}

  @Get()
  @RequirePermission('businesses:read')
  async get() {
    const startOfDay = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }) + 'T00:00:00+03:00');
    const [total, today, byStatus, lastJob, jobSummary, demos, emergencyStop] = await Promise.all([
      this.prisma.business.count(),
      this.prisma.business.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.business.groupBy({ by: ['status'], _count: true }),
      this.prisma.researchJob.findFirst({ orderBy: { createdAt: 'desc' }, include: { sector: true } }),
      this.prisma.researchJob.groupBy({ by: ['status'], where: { runDate: { gte: startOfDay } }, _count: true }),
      this.prisma.demoWebsite.count({ where: { status: 'PUBLISHED' } }),
      this.queues.isStopped(),
    ]);
    const jobsTotal = jobSummary.reduce((s, x) => s + x._count, 0);
    const jobsDone = jobSummary.filter((x) => x.status === 'COMPLETED' || x.status === 'FAILED').reduce((s, x) => s + x._count, 0);
    return {
      totalBusinesses: total,
      todayBusinesses: today,
      activeSector: lastJob?.sector.name ?? null,
      researchProgress: jobsTotal ? { done: jobsDone, total: jobsTotal } : null,
      publishedDemos: demos,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      emergencyStop,
    };
  }
}
