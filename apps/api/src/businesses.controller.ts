import { Body, Controller, Get, NotFoundException, Param, Patch, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { CustomerStatus, Prisma } from '@mk/db';
import { ANALYSIS_LABELS, STATUS_LABELS } from '@mk/shared';
import { AuditService, CurrentUser, RequirePermission, SessionUser, parse } from './common';
import { PrismaService } from './prisma.service';

const listSchema = z.object({
  q: z.string().optional(),
  sectorId: z.string().optional(),
  provinceId: z.string().optional(),
  districtId: z.string().optional(),
  status: z.nativeEnum(CustomerStatus).optional(),
  website: z.enum(['has', 'none']).optional(),
  analysis: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export function buildWhere(f: z.infer<typeof listSchema>): Prisma.BusinessWhereInput {
  const where: Prisma.BusinessWhereInput = {};
  if (f.q) where.OR = [{ name: { contains: f.q, mode: 'insensitive' } }, { normalizedPhone: { contains: f.q.replace(/\D/g, '') || f.q } }];
  if (f.sectorId) where.sectorId = f.sectorId;
  if (f.provinceId) where.provinceId = f.provinceId;
  if (f.districtId) where.districtId = f.districtId;
  if (f.status) where.status = f.status;
  if (f.website === 'has') where.websiteUrl = { not: null };
  if (f.website === 'none') where.websiteUrl = null;
  if (f.analysis) where.analysisClasses = { has: f.analysis as Prisma.EnumAnalysisClassNullableListFilter['has'] & string };
  if (f.from || f.to) where.createdAt = { gte: f.from, lte: f.to };
  return where;
}

const statusSchema = z.object({ status: z.nativeEnum(CustomerStatus), note: z.string().max(2000).optional() });

@Controller('businesses')
export class BusinessesController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @RequirePermission('businesses:read')
  async list(@Query() query: unknown) {
    const f = parse(listSchema, query);
    const where = buildWhere(f);
    const [total, items] = await Promise.all([
      this.prisma.business.count({ where }),
      this.prisma.business.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: {
          sector: { select: { name: true } },
          district: { select: { name: true } },
          province: { select: { name: true } },
          contacts: { where: { channel: 'EMAIL' }, take: 1 },
          demos: { where: { isActive: true }, take: 1, select: { previewUrl: true, status: true } },
        },
      }),
    ]);
    return { total, page: f.page, pageSize: f.pageSize, items };
  }

  @Get('export')
  @RequirePermission('businesses:read')
  async export(@Query() query: unknown, @Res() res: Response) {
    const f = parse(listSchema.extend({ format: z.enum(['csv', 'xlsx']).default('csv') }), query);
    const rows = await this.prisma.business.findMany({
      where: buildWhere(f),
      orderBy: { createdAt: 'asc' },
      take: 50_000,
      include: { sector: true, district: true, province: true, contacts: true, demos: { where: { isActive: true }, take: 1 } },
    });
    // Google Places verisinden gelen alanlar (puan, yorum, harita bağlantısı) sağlayıcı şartları nedeniyle dışa aktarılmaz.
    const header = ['İşletme adı', 'Sektör', 'İl', 'İlçe', 'Telefon', 'E-posta', 'İnternet sitesi', 'Dijital durum', 'Demo bağlantısı', 'Müşteri durumu', 'Son işlem'];
    const data = rows.map((b) => [
      b.name, b.sector.name, b.province?.name ?? '', b.district?.name ?? '', b.normalizedPhone ?? '',
      b.contacts.find((c) => c.channel === 'EMAIL')?.value ?? '', b.websiteUrl ?? '',
      b.analysisClasses.map((a) => ANALYSIS_LABELS[a]).join(', '), b.demos[0]?.previewUrl ?? '',
      STATUS_LABELS[b.status], b.updatedAt.toISOString(),
    ]);
    const stamp = new Date().toISOString().slice(0, 10);
    if (f.format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('İşletmeler');
      ws.addRow(header);
      data.forEach((r) => ws.addRow(r));
      ws.getRow(1).font = { bold: true };
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="isletmeler-${stamp}.xlsx"`);
      await wb.xlsx.write(res);
      res.end();
      return;
    }
    const esc = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = '﻿' + [header, ...data].map((r) => r.map((c) => esc(String(c))).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="isletmeler-${stamp}.csv"`);
    res.send(csv);
  }

  @Get(':id')
  @RequirePermission('businesses:read')
  async get(@Param('id') id: string) {
    const b = await this.prisma.business.findUnique({
      where: { id },
      include: {
        sector: true, district: true, sources: true, contacts: true,
        notes: { orderBy: { createdAt: 'desc' }, include: { author: { select: { name: true } } } },
        websiteAudits: { orderBy: { auditedAt: 'desc' }, take: 5 },
        mapAudits: { orderBy: { measuredAt: 'desc' }, take: 10 },
        demos: { orderBy: { createdAt: 'desc' } },
        permissions: true, optOuts: true,
        conversations: { include: { messages: { orderBy: { sentAt: 'asc' } }, intents: { orderBy: { createdAt: 'desc' }, take: 5 } } },
        leads: { include: { notifications: true, sales: true } },
      },
    });
    if (!b) throw new NotFoundException('İşletme bulunamadı');
    const history = await this.prisma.auditLog.findMany({ where: { entity: 'business', entityId: id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return { ...b, history };
  }

  @Patch(':id/status')
  @RequirePermission('businesses:write')
  async setStatus(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser, @Req() req: Request) {
    const { status, note } = parse(statusSchema, body);
    const before = await this.prisma.business.findUnique({ where: { id }, select: { status: true } });
    if (!before) throw new NotFoundException('İşletme bulunamadı');
    const updated = await this.prisma.business.update({ where: { id }, data: { status } });
    if (note) await this.prisma.businessNote.create({ data: { businessId: id, authorId: user.id, body: note } });
    await this.audit.log(user.id, 'status_change', 'business', id, before, { status }, req.ip);
    return updated;
  }
}
