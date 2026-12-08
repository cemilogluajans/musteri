import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { strToU8, zipSync } from 'fflate';
import { z } from 'zod';
import { DemoStatus } from '@mk/db';
import { AuditService, CurrentUser, RequirePermission, SessionUser, parse } from './common';
import { PrismaService } from './prisma.service';
import { QueueService } from './queue.service';

const jobOpts = { attempts: 3, backoff: { type: 'exponential' as const, delay: 30_000 }, removeOnComplete: 1000, removeOnFail: 5000 };

@Controller('demos')
export class DemosController {
  constructor(private prisma: PrismaService, private queues: QueueService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  async list(@Query() query: unknown) {
    const f = parse(z.object({ status: z.nativeEnum(DemoStatus).optional(), page: z.coerce.number().int().min(1).default(1) }), query);
    const where = { isActive: true, ...(f.status ? { status: f.status } : {}) };
    const [total, items, summary] = await Promise.all([
      this.prisma.demoWebsite.count({ where }),
      this.prisma.demoWebsite.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (f.page - 1) * 50, take: 50,
        select: {
          id: true, slug: true, previewUrl: true, status: true, createdAt: true, updatedAt: true, expiresAt: true,
          template: { select: { key: true } }, business: { select: { id: true, name: true, sector: { select: { name: true } } } },
          _count: { select: { analytics: true } },
        },
      }),
      this.prisma.demoWebsite.groupBy({ by: ['status'], where: { isActive: true }, _count: true }),
    ]);
    return { total, items, summary };
  }

  @Get(':id')
  @RequirePermission('businesses:read')
  async get(@Param('id') id: string) {
    const d = await this.prisma.demoWebsite.findUnique({ where: { id }, include: { business: { select: { id: true, name: true } }, _count: { select: { analytics: true } } } });
    if (!d) throw new NotFoundException('Demo bulunamadı');
    return d;
  }

  /** Yayınla / yayından kaldır. */
  @Patch(':id')
  @RequirePermission('demos:write')
  async setStatus(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser, @Req() req: Request) {
    const { status } = parse(z.object({ status: z.enum(['PUBLISHED', 'UNPUBLISHED']) }), body);
    const d = await this.prisma.demoWebsite.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Demo bulunamadı');
    const updated = await this.prisma.demoWebsite.update({ where: { id }, data: { status } });
    await this.audit.log(user.id, `demo_${status.toLowerCase()}`, 'demo', id, { status: d.status }, { status }, req.ip);
    return updated;
  }

  /** Demo metinlerini düzenler: HTML içindeki metin değiştirilir, kalite kontrol bir sonraki üretimde yeniden yapılır. */
  @Patch(':id/html')
  @RequirePermission('demos:write')
  async editHtml(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { find, replace } = parse(z.object({ find: z.string().min(2).max(500), replace: z.string().max(2000) }), body);
    const d = await this.prisma.demoWebsite.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Demo bulunamadı');
    const content = (d.content ?? {}) as { html?: string };
    if (!content.html?.includes(find)) throw new NotFoundException('Metin demoda bulunamadı');
    const esc = replace.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
    await this.prisma.demoWebsite.update({ where: { id }, data: { content: { ...content, html: content.html.split(find).join(esc) } as object } });
    await this.audit.log(user.id, 'demo_edit', 'demo', id, { find }, { replace });
    return { ok: true };
  }

  /** Mevcut demoyu pasifleştirip yenisini kuyruğa alır. */
  @Post(':id/regenerate')
  @HttpCode(202)
  @RequirePermission('demos:write')
  async regenerate(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const d = await this.prisma.demoWebsite.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Demo bulunamadı');
    await this.prisma.demoWebsite.update({ where: { id }, data: { isActive: false, status: 'UNPUBLISHED' } });
    await this.prisma.business.update({ where: { id: d.businessId }, data: { status: 'ANALYSIS_DONE' } });
    await this.queues.demo.add('demo', { businessId: d.businessId, publish: true }, { ...jobOpts, jobId: `demo-${d.businessId}-${Date.now()}` });
    await this.audit.log(user.id, 'demo_regenerate', 'demo', id);
    return { queued: true };
  }

  @Get(':id/zip')
  @RequirePermission('demos:read')
  async zip(@Param('id') id: string, @Res() res: Response) {
    const d = await this.prisma.demoWebsite.findUnique({ where: { id } });
    const html = (d?.content as { html?: string } | null)?.html;
    if (!d || !html) throw new NotFoundException('Demo bulunamadı');
    const zipped = zipSync({ 'index.html': strToU8(html) });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="demo-${d.slug.replace('/', '-')}.zip"`);
    res.end(Buffer.from(zipped));
  }

  @Delete(':id')
  @RequirePermission('demos:write')
  async remove(@Param('id') id: string, @CurrentUser() user: SessionUser, @Req() req: Request) {
    const d = await this.prisma.demoWebsite.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Demo bulunamadı');
    await this.prisma.demoWebsite.delete({ where: { id } });
    await this.audit.log(user.id, 'demo_delete', 'demo', id, { slug: d.slug }, undefined, req.ip);
    return { ok: true };
  }
}

@Controller('businesses')
export class BusinessActionsController {
  constructor(private queues: QueueService, private prisma: PrismaService, private audit: AuditService) {}

  @Post(':id/analyze')
  @HttpCode(202)
  @RequirePermission('businesses:write')
  async analyze(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    if (!(await this.prisma.business.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('İşletme bulunamadı');
    await this.queues.analysis.add('analysis', { businessId: id }, { ...jobOpts, jobId: `analysis-${id}-${Date.now()}` });
    await this.audit.log(user.id, 'analysis_requested', 'business', id);
    return { queued: true };
  }

  @Post(':id/demo')
  @HttpCode(202)
  @RequirePermission('demos:write')
  async demo(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    if (!(await this.prisma.business.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('İşletme bulunamadı');
    await this.queues.demo.add('demo', { businessId: id, publish: true }, { ...jobOpts, jobId: `demo-${id}-${Date.now()}` });
    await this.audit.log(user.id, 'demo_requested', 'business', id);
    return { queued: true };
  }
}
