// SEO asistanı uç noktaları: projeler (site + harita profili + Search Console), görevler, raporlar ve Google hesabı bağlantısı.
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import {
  BusinessProfileClient, buildAuthUrl, decrypt, encrypt, exchangeCode, fetchUserEmail, GoogleOAuthClient,
  placeSearch, refreshAccessToken, SearchConsoleClient,
} from '@mk/shared';
import { AuditService, CurrentUser, Public, RequirePermission, SessionUser, parse } from './common';
import { config } from './config';
import { PrismaService } from './prisma.service';
import { QueueService } from './queue.service';

const optionalUrl = z.string().trim().max(500).optional().nullable().transform((v) => (v ? v : null));
const projectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  websiteUrl: optionalUrl.refine((v) => !v || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v), 'Adres http:// veya https:// ile başlamalı'),
  gscSiteUrl: optionalUrl,
  gbpLocationName: optionalUrl.refine((v) => !v || /^locations\/\d+$/.test(v), 'Biçim: locations/123'),
  gbpAccountName: optionalUrl.refine((v) => !v || /^accounts\/\d+$/.test(v), 'Biçim: accounts/123'),
  placeId: optionalUrl,
  repo: optionalUrl.refine((v) => !v || /^[\w.-]+\/[\w.-]+$/.test(v), 'Biçim: kullanici/depo'),
  city: optionalUrl,
  keywords: z.array(z.string().trim().min(2).max(80)).max(30).default([]),
  isActive: z.boolean().optional(),
});

const JOB_OPTS = { attempts: 2, backoff: { type: 'exponential' as const, delay: 30_000 }, removeOnComplete: 500, removeOnFail: 1000 };

/** Panelden girilen şifreli entegrasyon değerini okur. */
async function readSetting(prisma: PrismaService, key: string): Promise<Record<string, string> | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { key } });
  if (!row?.valueEnc) return null;
  try { return JSON.parse(decrypt(row.valueEnc, config.encryptionKey)) as Record<string, string>; } catch { return null; }
}

function redirectUri(): string {
  return process.env.GOOGLE_REDIRECT_URI || `${config.corsOrigin.replace(/\/$/, '')}/control/api/seo/google/callback`;
}

async function oauthClient(prisma: PrismaService): Promise<GoogleOAuthClient | null> {
  const c = await readSetting(prisma, 'google_oauth');
  if (!c?.clientId || !c.clientSecret) return null;
  return { clientId: c.clientId, clientSecret: c.clientSecret, redirectUri: redirectUri() };
}

async function accessToken(prisma: PrismaService): Promise<string> {
  const client = await oauthClient(prisma);
  const account = await readSetting(prisma, 'google_account');
  if (!client || !account?.refreshToken) throw new BadRequestException('Google hesabı bağlı değil');
  try {
    return await refreshAccessToken(client, account.refreshToken);
  } catch (err) {
    throw new BadRequestException(`Google erişimi yenilenemedi, hesabı yeniden bağlayın: ${(err as Error).message}`);
  }
}

@Controller('seo')
export class SeoController {
  constructor(private prisma: PrismaService, private queues: QueueService, private audit: AuditService) {}

  // ---------------------------------------------------------------- Projeler

  @Get('projects')
  @RequirePermission('seo:read')
  async list() {
    const projects = await this.prisma.seoProject.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] });
    const ids = projects.map((p) => p.id);
    const [audits, openTasks, doneTasks] = await Promise.all([
      this.prisma.seoAudit.findMany({ where: { projectId: { in: ids }, error: null }, orderBy: { createdAt: 'desc' }, distinct: ['projectId', 'kind'], select: { projectId: true, kind: true, score: true, createdAt: true } }),
      this.prisma.seoTask.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, status: { in: ['OPEN', 'IN_PROGRESS'] } }, _count: true }),
      this.prisma.seoTask.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, status: 'DONE' }, _count: true }),
    ]);
    return projects.map((p) => ({
      ...p,
      scores: Object.fromEntries(audits.filter((a) => a.projectId === p.id).map((a) => [a.kind, a.score])),
      openTasks: openTasks.find((t) => t.projectId === p.id)?._count ?? 0,
      doneTasks: doneTasks.find((t) => t.projectId === p.id)?._count ?? 0,
    }));
  }

  @Post('projects')
  @RequirePermission('seo:write')
  async create(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(projectSchema, body);
    if (!data.websiteUrl && !data.gbpLocationName && !data.placeId && !data.gscSiteUrl) {
      throw new BadRequestException('En az bir kaynak girin: internet sitesi, harita profili veya Search Console mülkü');
    }
    const project = await this.prisma.seoProject.create({ data });
    await this.audit.log(user.id, 'create', 'seo_project', project.id, undefined, data);
    // Eklenen proje hemen analiz edilir.
    await this.queues.seo.add('seo-audit', { projectId: project.id }, { ...JOB_OPTS, jobId: `seo-audit-${project.id}-${Date.now()}` });
    return project;
  }

  @Get('projects/:id')
  @RequirePermission('seo:read')
  async get(@Param('id') id: string) {
    const project = await this.prisma.seoProject.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('Proje bulunamadı');
    const kinds = ['SITE', 'MAPS', 'SEARCH_CONSOLE'] as const;
    const [latest, history, tasks, reports] = await Promise.all([
      Promise.all(kinds.map((kind) => this.prisma.seoAudit.findFirst({ where: { projectId: id, kind }, orderBy: { createdAt: 'desc' } }))),
      this.prisma.seoAudit.findMany({ where: { projectId: id, error: null }, orderBy: { createdAt: 'asc' }, take: 300, select: { kind: true, score: true, createdAt: true } }),
      this.prisma.seoTask.findMany({ where: { projectId: id }, orderBy: [{ status: 'asc' }, { priority: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.seoReport.findMany({ where: { projectId: id }, orderBy: { periodStart: 'desc' }, take: 26, select: { id: true, period: true, periodStart: true, periodEnd: true, summary: true, createdAt: true } }),
    ]);
    return { project, audits: Object.fromEntries(kinds.map((k, i) => [k, latest[i]])), history, tasks, reports };
  }

  @Patch('projects/:id')
  @RequirePermission('seo:write')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(projectSchema.partial(), body);
    const before = await this.prisma.seoProject.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Proje bulunamadı');
    const p = await this.prisma.seoProject.update({ where: { id }, data });
    await this.audit.log(user.id, 'update', 'seo_project', id, before, data);
    return p;
  }

  @Delete('projects/:id')
  @RequirePermission('seo:write')
  async remove(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const before = await this.prisma.seoProject.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Proje bulunamadı');
    await this.prisma.seoProject.delete({ where: { id } });
    await this.audit.log(user.id, 'delete', 'seo_project', id, before);
    return { ok: true };
  }

  @Post('projects/:id/audit')
  @HttpCode(202)
  @RequirePermission('seo:write')
  async runAudit(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    await this.ensure(id);
    if (await this.queues.isStopped()) return { queued: false, reason: 'Acil durdurma aktif' };
    await this.queues.seo.add('seo-audit', { projectId: id }, { ...JOB_OPTS, jobId: `seo-audit-${id}-${Date.now()}` });
    await this.audit.log(user.id, 'seo_audit', 'seo_project', id);
    return { queued: true };
  }

  @Post('projects/:id/report')
  @HttpCode(202)
  @RequirePermission('seo:write')
  async runReport(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    await this.ensure(id);
    if (await this.queues.isStopped()) return { queued: false, reason: 'Acil durdurma aktif' };
    await this.queues.seo.add('seo-report', { projectId: id }, { ...JOB_OPTS, jobId: `seo-report-${id}-${Date.now()}` });
    await this.audit.log(user.id, 'seo_report', 'seo_project', id);
    return { queued: true };
  }

  private async ensure(id: string) {
    if (!(await this.prisma.seoProject.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Proje bulunamadı');
  }

  // ---------------------------------------------------------------- Görevler

  @Post('projects/:id/tasks')
  @RequirePermission('seo:write')
  async addTask(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    await this.ensure(id);
    const data = parse(z.object({
      title: z.string().trim().min(3).max(200),
      description: z.string().max(4000).optional(),
      priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).default('MEDIUM'),
      kind: z.enum(['SITE', 'MAPS', 'SEARCH_CONSOLE']).optional(),
      dueAt: z.string().datetime().optional(),
    }), body);
    const task = await this.prisma.seoTask.create({
      data: { projectId: id, key: `manual:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, isAuto: false, ...data, dueAt: data.dueAt ? new Date(data.dueAt) : undefined },
    });
    await this.audit.log(user.id, 'create', 'seo_task', task.id, undefined, data);
    return task;
  }

  @Patch('tasks/:id')
  @RequirePermission('seo:write')
  async updateTask(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const data = parse(z.object({
      status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'DISMISSED']).optional(),
      priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
      dueAt: z.string().datetime().nullable().optional(),
    }), body);
    const before = await this.prisma.seoTask.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Görev bulunamadı');
    const status = data.status;
    const task = await this.prisma.seoTask.update({
      where: { id },
      data: {
        ...data,
        dueAt: data.dueAt === undefined ? undefined : data.dueAt ? new Date(data.dueAt) : null,
        // Elle "tamamlandı" işaretlenen otomatik görev bir sonraki analizde doğrulanır.
        ...(status === 'DONE' && before.status !== 'DONE' ? { completedAt: new Date(), verifiedAt: null } : {}),
        ...(status && status !== 'DONE' ? { completedAt: null, verifiedAt: null } : {}),
      },
    });
    await this.audit.log(user.id, 'update', 'seo_task', id, { status: before.status }, data);
    return task;
  }

  @Delete('tasks/:id')
  @RequirePermission('seo:write')
  async deleteTask(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const t = await this.prisma.seoTask.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Görev bulunamadı');
    if (t.isAuto) throw new BadRequestException('Otomatik görevler silinmez; "Yoksay" olarak işaretleyin');
    await this.prisma.seoTask.delete({ where: { id } });
    await this.audit.log(user.id, 'delete', 'seo_task', id, t);
    return { ok: true };
  }

  // ---------------------------------------------------------------- Raporlar

  @Get('reports/:id')
  @RequirePermission('seo:read')
  async report(@Param('id') id: string) {
    const r = await this.prisma.seoReport.findUnique({ where: { id }, include: { project: { select: { id: true, name: true, websiteUrl: true } } } });
    if (!r) throw new NotFoundException('Rapor bulunamadı');
    return r;
  }

  // ---------------------------------------------------------------- Google hesabı

  @Get('google/status')
  @RequirePermission('seo:read')
  async status() {
    const [client, account, places] = await Promise.all([oauthClient(this.prisma), readSetting(this.prisma, 'google_account'), readSetting(this.prisma, 'google_places')]);
    return {
      clientConfigured: !!client,
      connected: !!account?.refreshToken,
      email: account?.email ?? null,
      connectedAt: account?.connectedAt ?? null,
      redirectUri: redirectUri(),
      placesConfigured: !!places?.apiKey || !!process.env.GOOGLE_PLACES_API_KEY,
    };
  }

  @Get('google/connect')
  @RequirePermission('integrations:write')
  async connect(@CurrentUser() user: SessionUser) {
    const client = await oauthClient(this.prisma);
    if (!client) throw new BadRequestException('Önce Google OAuth istemci kimliği ve gizli anahtarını girin');
    const state = jwt.sign({ sub: user.id, purpose: 'google_oauth' }, config.jwtSecret, { expiresIn: '10m' });
    return { url: buildAuthUrl(client, state) };
  }

  /** Google'ın geri dönüş adresi. Oturum çerezi yerine imzalı "state" ile doğrulanır. */
  @Public()
  @Get('google/callback')
  async callback(@Query() query: Record<string, string>, @Res() res: Response, @Req() req: Request) {
    const back = (q: string) => res.redirect(`/control/seo/google?${q}`);
    if (query.error) return back(`error=${encodeURIComponent(query.error)}`);
    let userId: string;
    try {
      const payload = jwt.verify(query.state ?? '', config.jwtSecret) as { sub: string; purpose: string };
      if (payload.purpose !== 'google_oauth') throw new Error('purpose');
      userId = payload.sub;
    } catch {
      return back('error=state');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
    if (!user?.isActive) return back('error=user');
    const client = await oauthClient(this.prisma);
    if (!client || !query.code) return back('error=config');
    try {
      const tokens = await exchangeCode(client, query.code);
      const previous = await readSetting(this.prisma, 'google_account');
      const refreshToken = tokens.refreshToken ?? previous?.refreshToken;
      if (!refreshToken) return back('error=no_refresh_token');
      const email = await fetchUserEmail(tokens.accessToken).catch(() => null);
      const value = encrypt(JSON.stringify({ refreshToken, email: email ?? '', scope: tokens.scope, connectedAt: new Date().toISOString() }), config.encryptionKey);
      await this.prisma.integrationSetting.upsert({ where: { key: 'google_account' }, update: { valueEnc: value, isConfigured: true }, create: { key: 'google_account', valueEnc: value, isConfigured: true } });
      await this.audit.log(userId, 'google_connect', 'integration', 'google_account', undefined, { email }, req.ip);
      return back('connected=1');
    } catch (err) {
      await this.prisma.systemLog.create({ data: { level: 'error', source: 'api', message: 'Google bağlantısı başarısız', context: { error: (err as Error).message.slice(0, 300) } } });
      return back('error=exchange');
    }
  }

  @Post('google/disconnect')
  @HttpCode(200)
  @RequirePermission('integrations:write')
  async disconnect(@CurrentUser() user: SessionUser, @Req() req: Request) {
    await this.prisma.integrationSetting.deleteMany({ where: { key: 'google_account' } });
    await this.audit.log(user.id, 'google_disconnect', 'integration', 'google_account', undefined, undefined, req.ip);
    return { ok: true };
  }

  /** Bağlı hesaptaki Search Console mülkleri (proje formunda seçim için). */
  @Get('google/sites')
  @RequirePermission('seo:read')
  async sites() {
    return new SearchConsoleClient(await accessToken(this.prisma)).listSites();
  }

  /** Bağlı hesaptaki Business Profile konumları. Business Profile API erişimi Google onayı gerektirir. */
  @Get('google/locations')
  @RequirePermission('seo:read')
  async locations() {
    const client = new BusinessProfileClient(await accessToken(this.prisma));
    try {
      const accounts = await client.listAccounts();
      const out: { account: string; accountName: string | null; name: string; title: string | null; address: string | null; websiteUri: string | null; placeId: string | null }[] = [];
      for (const a of accounts) {
        for (const l of await client.listLocations(a.name)) {
          out.push({
            account: a.name, accountName: a.accountName ?? null, name: l.name, title: l.title ?? null,
            address: [...(l.storefrontAddress?.addressLines ?? []), l.storefrontAddress?.locality].filter(Boolean).join(', ') || null,
            websiteUri: l.websiteUri ?? null, placeId: l.metadata?.placeId ?? null,
          });
        }
      }
      return out;
    } catch (err) {
      throw new BadRequestException(`Business Profile konumları alınamadı: ${(err as Error).message}`);
    }
  }

  /** Business Profile erişimi yoksa işletmeyi Places üzerinden bulmak için. */
  @Get('places/search')
  @RequirePermission('seo:read')
  async places(@Query() query: unknown) {
    const { q } = parse(z.object({ q: z.string().trim().min(2).max(200) }), query);
    const s = await readSetting(this.prisma, 'google_places');
    const key = s?.apiKey || process.env.GOOGLE_PLACES_API_KEY;
    if (!key) throw new BadRequestException('Google Places API anahtarı girilmemiş');
    try {
      return await placeSearch(key, q);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }
}
