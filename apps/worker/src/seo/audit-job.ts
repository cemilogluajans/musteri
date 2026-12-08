// Bir SEO projesinin tam analizi: site, harita profili, Search Console. Her bölüm bağımsızdır; biri hata verirse
// diğerleri devam eder ve hata analize yazılır.
import { PrismaClient, SeoAuditKind } from '@mk/db';
import { addDays, placeDetails } from '@mk/shared';
import { Fetcher } from '../agents/website-audit';
import { scoreChecks, SeoCheck } from './checks';
import { GoogleAccess } from './google-access';
import { mapsChecks, MapsProfile, profileFromBusinessProfile, profileFromPlace } from './maps-audit';
import { istanbulDate } from './report';
import { gscChecks } from './search-console';
import { crawlSite, siteChecks, siteMetrics } from './site-audit';
import { syncTasks, TaskSyncResult } from './tasks';

export interface SeoAuditDeps {
  fetcher?: Fetcher;
  google: GoogleAccess | null;
  placesFetch?: typeof fetch;
  now?: Date;
  maxPages?: number;
}

export interface SeoAuditOutcome { kind: SeoAuditKind; score: number | null; error?: string; tasks?: TaskSyncResult }

export async function runSeoAudit(prisma: PrismaClient, projectId: string, deps: SeoAuditDeps): Promise<SeoAuditOutcome[]> {
  const project = await prisma.seoProject.findUniqueOrThrow({ where: { id: projectId } });
  const now = deps.now ?? new Date();
  const out: SeoAuditOutcome[] = [];

  async function record(kind: SeoAuditKind, fn: () => Promise<{ checks: SeoCheck[]; metrics: object }>) {
    try {
      const { checks, metrics } = await fn();
      const score = scoreChecks(checks);
      await prisma.seoAudit.create({ data: { projectId, kind, score, checks: checks as object[], metrics } });
      const tasks = await syncTasks(prisma, projectId, kind, checks, now);
      out.push({ kind, score, tasks });
    } catch (err) {
      const error = (err as Error).message.slice(0, 500);
      await prisma.seoAudit.create({ data: { projectId, kind, checks: [], error } });
      out.push({ kind, score: null, error });
    }
  }

  let sitePhones: string[] = [];
  if (project.websiteUrl) {
    await record('SITE', async () => {
      const crawl = await crawlSite(project.websiteUrl!, { fetcher: deps.fetcher, maxPages: deps.maxPages });
      const metrics = siteMetrics(crawl);
      sitePhones = metrics.phones;
      return { checks: siteChecks(crawl, project.keywords), metrics };
    });
  }

  const gbp = deps.google?.gbp;
  const placesKey = deps.google?.placesKey;
  if (project.gbpLocationName || project.placeId) {
    await record('MAPS', async () => {
      let profile: MapsProfile;
      if (project.gbpLocationName && gbp) {
        profile = await profileFromBusinessProfile(gbp, project.gbpAccountName, project.gbpLocationName);
      } else if (project.placeId && placesKey) {
        profile = profileFromPlace(await placeDetails(placesKey, project.placeId, deps.placesFetch));
      } else {
        throw new Error(project.gbpLocationName ? 'Google hesabı bağlı değil (Search Console / Business Profile bağlantısı bekleniyor)' : 'Google Places API anahtarı girilmemiş');
      }
      return { checks: mapsChecks(profile, { projectWebsite: project.websiteUrl, sitePhones, now }), metrics: profile };
    });
  }

  const gsc = deps.google?.gsc;
  if (project.gscSiteUrl) {
    await record('SEARCH_CONSOLE', async () => {
      if (!gsc) throw new Error('Google hesabı bağlı değil (Search Console bağlantısı bekleniyor)');
      const end = addDays(istanbulDate(now), -3);
      const start = addDays(end, -27);
      const prevEnd = addDays(start, -1);
      const prevStart = addDays(prevEnd, -27);
      const [current, previous, sitemaps] = await Promise.all([
        gsc.summary(project.gscSiteUrl!, start, end),
        gsc.summary(project.gscSiteUrl!, prevStart, prevEnd).catch(() => null),
        gsc.sitemaps(project.gscSiteUrl!).catch(() => null),
      ]);
      await prisma.seoMetricSnapshot.upsert({
        where: { projectId_source_periodStart_periodEnd: { projectId, source: 'SEARCH_CONSOLE', periodStart: start, periodEnd: end } },
        update: { data: current as object }, create: { projectId, source: 'SEARCH_CONSOLE', periodStart: start, periodEnd: end, data: current as object },
      });
      const checks = gscChecks({ current, previous, sitemaps, keywords: project.keywords });
      return {
        checks,
        metrics: {
          periodStart: start.toISOString().slice(0, 10), periodEnd: end.toISOString().slice(0, 10),
          clicks: current.clicks, impressions: current.impressions, ctr: current.ctr, position: current.position,
          previous: previous ? { clicks: previous.clicks, impressions: previous.impressions, ctr: previous.ctr, position: previous.position } : null,
          topQueries: current.topQueries.slice(0, 20), topPages: current.topPages.slice(0, 10),
        },
      };
    });
  }

  await prisma.seoProject.update({ where: { id: projectId }, data: { lastAuditAt: now } });
  return out;
}
