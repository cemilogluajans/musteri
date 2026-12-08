// Dijital analiz sınıfları ve harita görünürlüğü değerlendirmesi. Bir işletme birden fazla sınıfa girebilir.
import type { AnalysisClass } from '@mk/db';
import type { WebsiteAuditResult } from './website-audit';

export interface MapSnapshot {
  hasPhone: boolean;
  hasWebsite: boolean;
  hasAddress: boolean;
  hasHours: boolean;
  rating: number | null;
  reviewCount: number | null;
  bestRank: number | null; // gözlemlenen en iyi sıra (sorgu ve tarihe bağlı)
  districtMedianReviews: number | null;
}

/** Harita profili doluluk oranı (0-100). */
export function profileCompleteness(m: MapSnapshot): number {
  const checks = [m.hasPhone, m.hasWebsite, m.hasAddress, m.hasHours, m.rating !== null, (m.reviewCount ?? 0) > 0];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function classify(site: WebsiteAuditResult, map: MapSnapshot | null): AnalysisClass[] {
  const out = new Set<AnalysisClass>();
  if (!site.url) out.add('NO_WEBSITE');
  else if (site.isReachable === false) out.add('WEBSITE_DOWN');
  else if (site.isReachable) {
    if (site.designOutdated) out.add('WEBSITE_OUTDATED');
    if (site.isMobileFriendly === false) out.add('POOR_MOBILE');
    if ((site.seoScore ?? 100) < 60) out.add('POOR_SEO');
  }

  if (map) {
    const completeness = profileCompleteness(map);
    if (completeness < 70) out.add('INCOMPLETE_MAP_PROFILE');
    const fewReviews = map.reviewCount !== null && map.districtMedianReviews !== null && map.reviewCount < map.districtMedianReviews / 2;
    const lowRank = map.bestRank !== null && map.bestRank > 20;
    if (fewReviews || lowRank || (!site.url && (map.reviewCount ?? 0) < 10)) out.add('LOW_VISIBILITY');
  }

  if (!map && !site.url) out.add('INSUFFICIENT_DATA');

  const weaknesses = [...out].filter((c) => c !== 'INSUFFICIENT_DATA');
  if (site.isReachable && weaknesses.length === 0) {
    const strong = (site.performanceScore ?? 0) >= 70 && (site.seoScore ?? 0) >= 85 && site.hasSsl && (site.hasWhatsappButton || site.hasCallButton);
    out.add(strong ? 'STRONG_DIGITAL' : 'WEBSITE_ADEQUATE');
  }
  return [...out];
}
