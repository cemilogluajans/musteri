// Ajan 4: dijital analiz (site + harita + sınıflandırma + not).
import { AnalysisNote, analysisUserPrompt, ANALYSIS_SYSTEM, formatNote, parseJson, ruleBasedNote } from '@mk/ai';
import { PrismaClient } from '@mk/db';
import { AiRunner } from './ai-config';
import { classify, MapSnapshot, profileCompleteness } from './classify';
import { auditWebsite, Fetcher } from './website-audit';

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export async function runAnalysis(prisma: PrismaClient, businessId: string, deps: { fetcher?: Fetcher; ai: AiRunner }): Promise<{ classes: string[] }> {
  const b = await prisma.business.findUniqueOrThrow({
    where: { id: businessId },
    include: { sector: true, district: true, sources: true, researchResults: { include: { job: true } } },
  });
  await prisma.business.update({ where: { id: businessId }, data: { status: b.status === 'NEW_BUSINESS' ? 'AWAITING_ANALYSIS' : b.status } });

  // Site analizi
  const site = await auditWebsite(b.websiteUrl, deps.fetcher);
  if (b.websiteUrl) {
    await prisma.websiteAudit.create({
      data: {
        businessId, url: site.url, isReachable: site.isReachable, hasSsl: site.hasSsl, isMobileFriendly: site.isMobileFriendly,
        performanceScore: site.performanceScore, seoScore: site.seoScore, hasTitle: site.hasTitle, hasMetaDescription: site.hasMetaDescription,
        brokenLinks: site.brokenLinks, hasWhatsappButton: site.hasWhatsappButton, hasCallButton: site.hasCallButton,
        hasBookingSystem: site.hasBookingSystem, designOutdated: site.designOutdated, details: site.details as object,
      },
    });
  }

  // Harita görünürlüğü: gözlemlenen sıra her sorgu/bölge/tarih için ayrı kaydedilir.
  let map: MapSnapshot | null = null;
  const google = b.sources.find((s) => s.provider === 'GOOGLE_PLACES');
  if (google) {
    const peers = await prisma.businessSource.findMany({
      where: { provider: 'GOOGLE_PLACES', reviewCount: { not: null }, business: { sectorId: b.sectorId, districtId: b.districtId } },
      select: { reviewCount: true },
    });
    const ranks = b.researchResults.filter((r) => r.rankPosition != null);
    map = {
      hasPhone: !!b.normalizedPhone, hasWebsite: !!b.websiteUrl, hasAddress: !!b.address, hasHours: !!b.openingHours,
      rating: google.rating, reviewCount: google.reviewCount,
      bestRank: ranks.length ? Math.min(...ranks.map((r) => r.rankPosition!)) : null,
      districtMedianReviews: median(peers.map((p) => p.reviewCount!)),
    };
    for (const r of ranks) {
      await prisma.mapVisibilityAudit.create({
        data: {
          businessId, provider: 'GOOGLE_PLACES', query: r.job.query, region: b.district?.name ?? 'İstanbul', rankPosition: r.rankPosition,
          profileCompleteness: profileCompleteness(map), hasWebsiteLink: !!b.websiteUrl,
          details: { rating: map.rating, reviewCount: map.reviewCount, districtMedianReviews: map.districtMedianReviews, measuredFor: r.job.runDate },
        },
      });
    }
  }

  const classes = classify(site, map);

  // Analiz notu: yapay zekâya yalnızca yapılandırılmış ölçümler gider.
  const facts = {
    name: b.name, sector: b.sector.name, district: b.district?.name ?? null, hasWebsite: !!b.websiteUrl, analysisClasses: classes,
    site: b.websiteUrl ? { ...site, details: undefined } : null,
    map: map ? { ...map } : null,
  };
  let note: AnalysisNote = ruleBasedNote(facts);
  let source = 'kural tabanlı';
  try {
    const r = await deps.ai('digital_analyst', [{ role: 'system', content: ANALYSIS_SYSTEM }, { role: 'user', content: analysisUserPrompt(facts) }], { maxTokens: 600 });
    const parsed = r ? parseJson<AnalysisNote>(r.text) : null;
    if (parsed?.summary && Array.isArray(parsed.strengths)) { note = parsed; source = 'yapay zekâ'; }
  } catch { /* yapay zekâ hatasında kural tabanlı not kullanılır */ }

  await prisma.business.update({
    where: { id: businessId },
    data: { analysisClasses: classes, aiNotes: formatNote(note), status: 'ANALYSIS_DONE', lastCheckedAt: new Date() },
  });
  await prisma.businessNote.create({ data: { businessId, isAi: true, body: `Dijital analiz tamamlandı (${source}).` } });
  return { classes };
}
