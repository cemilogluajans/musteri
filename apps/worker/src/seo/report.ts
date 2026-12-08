// Haftalık SEO raporu: puan değişimi, Search Console ve harita metrikleri, tamamlanan/yeni görevler, sıradaki işler.
import { ChatMessage, parseJson } from '@mk/ai';
import { PrismaClient, SeoAuditKind } from '@mk/db';
import { addDays, GscSummary } from '@mk/shared';
import { AiRunner } from '../agents/ai-config';
import { GoogleAccess } from './google-access';

export const KIND_LABELS: Record<SeoAuditKind, string> = { SITE: 'Site', MAPS: 'Haritalar', SEARCH_CONSOLE: 'Search Console' };

/** İstanbul saatine göre bugünün tarihi (UTC gece yarısı olarak). */
export function istanbulDate(now: Date): Date {
  return new Date(now.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }) + 'T00:00:00Z');
}

export interface ReportData {
  periodStart: string;
  periodEnd: string;
  scores: Record<string, { now: number | null; prev: number | null }>;
  gsc: { current: Omit<GscSummary, 'topPages'>; previous: Omit<GscSummary, 'topPages'> | null } | null;
  maps: { current: Record<string, number>; previous: Record<string, number> | null } | null;
  tasks: {
    completed: { title: string; verified: boolean }[];
    created: { title: string; priority: string }[];
    open: number;
    next: { id: string; title: string; priority: string; kind: string | null }[];
  };
  errors: string[];
}

const PRIORITY_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

function trimGsc(s: GscSummary): Omit<GscSummary, 'topPages'> {
  return { clicks: s.clicks, impressions: s.impressions, ctr: s.ctr, position: s.position, topQueries: s.topQueries.slice(0, 10) };
}

export async function buildReportData(prisma: PrismaClient, projectId: string, google: GoogleAccess | null, now = new Date()): Promise<ReportData> {
  const project = await prisma.seoProject.findUniqueOrThrow({ where: { id: projectId } });
  const today = istanbulDate(now);
  const periodEnd = addDays(today, -1);
  const periodStart = addDays(periodEnd, -6);
  const errors: string[] = [];

  const scores: ReportData['scores'] = {};
  for (const kind of ['SITE', 'MAPS', 'SEARCH_CONSOLE'] as SeoAuditKind[]) {
    const [latest, prev] = await Promise.all([
      prisma.seoAudit.findFirst({ where: { projectId, kind, error: null }, orderBy: { createdAt: 'desc' } }),
      prisma.seoAudit.findFirst({ where: { projectId, kind, error: null, createdAt: { lt: periodStart } }, orderBy: { createdAt: 'desc' } }),
    ]);
    if (latest) scores[kind] = { now: latest.score, prev: prev?.score ?? null };
  }

  // Search Console verisi ~3 gün gecikmeli gelir; aynı uzunlukta pencere geriye kaydırılır.
  let gsc: ReportData['gsc'] = null;
  if (google?.gsc && project.gscSiteUrl) {
    const end = addDays(today, -3);
    const start = addDays(end, -6);
    try {
      const [cur, prev] = await Promise.all([
        google.gsc.summary(project.gscSiteUrl, start, end),
        google.gsc.summary(project.gscSiteUrl, addDays(start, -7), addDays(start, -1)),
      ]);
      gsc = { current: trimGsc(cur), previous: trimGsc(prev) };
      await prisma.seoMetricSnapshot.upsert({
        where: { projectId_source_periodStart_periodEnd: { projectId, source: 'SEARCH_CONSOLE', periodStart: start, periodEnd: end } },
        update: { data: cur as object }, create: { projectId, source: 'SEARCH_CONSOLE', periodStart: start, periodEnd: end, data: cur as object },
      });
    } catch (err) { errors.push(`Search Console: ${(err as Error).message}`); }
  }

  let maps: ReportData['maps'] = null;
  if (google?.gbp && project.gbpLocationName) {
    const end = addDays(today, -3);
    const start = addDays(end, -6);
    try {
      const [cur, prev] = await Promise.all([
        google.gbp.performance(project.gbpLocationName, start, end),
        google.gbp.performance(project.gbpLocationName, addDays(start, -7), addDays(start, -1)),
      ]);
      maps = { current: cur, previous: prev };
      await prisma.seoMetricSnapshot.upsert({
        where: { projectId_source_periodStart_periodEnd: { projectId, source: 'MAPS', periodStart: start, periodEnd: end } },
        update: { data: cur }, create: { projectId, source: 'MAPS', periodStart: start, periodEnd: end, data: cur },
      });
    } catch (err) { errors.push(`Business Profile performans: ${(err as Error).message}`); }
  }

  const [completed, created, open] = await Promise.all([
    prisma.seoTask.findMany({ where: { projectId, status: 'DONE', completedAt: { gte: periodStart } }, orderBy: { completedAt: 'asc' } }),
    prisma.seoTask.findMany({ where: { projectId, createdAt: { gte: periodStart } }, orderBy: { createdAt: 'asc' } }),
    prisma.seoTask.findMany({ where: { projectId, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
  ]);
  const next = open.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.createdAt.getTime() - b.createdAt.getTime()).slice(0, 7);

  return {
    periodStart: periodStart.toISOString().slice(0, 10),
    periodEnd: periodEnd.toISOString().slice(0, 10),
    scores,
    gsc,
    maps,
    tasks: {
      completed: completed.map((t) => ({ title: t.title, verified: !!t.verifiedAt })),
      created: created.map((t) => ({ title: t.title, priority: t.priority })),
      open: open.length,
      next: next.map((t) => ({ id: t.id, title: t.title, priority: t.priority, kind: t.kind })),
    },
    errors,
  };
}

function change(cur: number, prev: number | null | undefined): string {
  if (prev == null || prev === 0) return '';
  const p = ((cur - prev) / prev) * 100;
  return ` (${p >= 0 ? '+' : ''}${p.toFixed(0)}%)`;
}

export function ruleBasedSummary(name: string, d: ReportData): string {
  const parts: string[] = [];
  const scoreText = Object.entries(d.scores)
    .map(([k, v]) => `${KIND_LABELS[k as SeoAuditKind]} ${v.now ?? '—'}${v.prev != null && v.now != null && v.prev !== v.now ? ` (önceki ${v.prev})` : ''}`)
    .join(', ');
  parts.push(`${name} için ${d.periodStart} – ${d.periodEnd} haftası.${scoreText ? ` Puanlar: ${scoreText}.` : ''}`);
  if (d.gsc) parts.push(`Google aramalarında ${d.gsc.current.clicks} tıklama${change(d.gsc.current.clicks, d.gsc.previous?.clicks)} ve ${d.gsc.current.impressions} gösterim${change(d.gsc.current.impressions, d.gsc.previous?.impressions)} alındı.`);
  if (d.maps) {
    const calls = d.maps.current.CALL_CLICKS ?? 0;
    const dirs = d.maps.current.BUSINESS_DIRECTION_REQUESTS ?? 0;
    parts.push(`Harita profilinden ${calls} arama${change(calls, d.maps.previous?.CALL_CLICKS)} ve ${dirs} yol tarifi isteği${change(dirs, d.maps.previous?.BUSINESS_DIRECTION_REQUESTS)} geldi.`);
  }
  parts.push(`Bu hafta ${d.tasks.completed.length} görev tamamlandı, ${d.tasks.created.length} yeni görev açıldı; ${d.tasks.open} açık görev var.`);
  if (d.tasks.next.length) parts.push(`Öncelikli iş: ${d.tasks.next[0].title}.`);
  return parts.join(' ');
}

const SYSTEM = `Sen bir SEO uzmanısın. Bir işletmenin haftalık SEO verileri JSON olarak verilecek.
Kurallar:
- Yalnızca verilen sayılara dayan; olmayan veriyi uydurma, sıralama veya satış garantisi verme.
- İşletme sahibine hitap eden, sade Türkçe 3-5 cümlelik bir özet yaz: ne iyi gitti, ne kötü gitti, bu hafta en önemli 2 iş ne.
- Yanıtı yalnızca şu JSON biçiminde ver: {"summary": "..."}`;

export async function runSeoReport(prisma: PrismaClient, projectId: string, deps: { ai: AiRunner; google: GoogleAccess | null; now?: Date }) {
  const project = await prisma.seoProject.findUniqueOrThrow({ where: { id: projectId } });
  const data = await buildReportData(prisma, projectId, deps.google, deps.now);
  let summary = ruleBasedSummary(project.name, data);
  try {
    const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify({ name: project.name, ...data, errors: undefined }) }];
    const r = await deps.ai('seo_specialist', messages, { maxTokens: 500 });
    const parsed = r ? parseJson<{ summary: string }>(r.text) : null;
    if (parsed?.summary) summary = parsed.summary;
  } catch { /* kural tabanlı özet kullanılır */ }
  const periodStart = new Date(`${data.periodStart}T00:00:00Z`);
  return prisma.seoReport.upsert({
    where: { projectId_period_periodStart: { projectId, period: 'WEEKLY', periodStart } },
    update: { summary, data: data as object, periodEnd: new Date(`${data.periodEnd}T00:00:00Z`), createdAt: deps.now ?? new Date() },
    create: { projectId, period: 'WEEKLY', periodStart, periodEnd: new Date(`${data.periodEnd}T00:00:00Z`), summary, data: data as object },
  });
}
