// Ajan 4 (site kısmı): internet sitesi teknik ve içerik analizi.
import * as cheerio from 'cheerio';
import { FetchedPage, safeFetch } from './safe-fetch';

export interface HtmlFindings {
  hasTitle: boolean;
  title: string | null;
  hasMetaDescription: boolean;
  hasViewport: boolean;
  hasH1: boolean;
  hasWhatsappButton: boolean;
  hasCallButton: boolean;
  hasBookingSystem: boolean;
  hasContactInfo: boolean;
  servicesDescribed: boolean;
  usesTables: boolean;
  usesFlash: boolean;
  copyrightYear: number | null;
  imageCount: number;
  imagesWithoutAlt: number;
  internalLinks: string[];
  wordCount: number;
}

/** Saf fonksiyon: HTML içeriğinden bulguları çıkarır (ağ erişimi yok, test edilebilir). */
export function analyzeHtml(html: string, baseUrl: string): HtmlFindings {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  const text = $('body').text().replace(/\s+/g, ' ').trim();
  const lower = text.toLocaleLowerCase('tr');
  const hrefs = $('a[href]').map((_, a) => $(a).attr('href') ?? '').get();
  const base = new URL(baseUrl);
  const internal = [...new Set(hrefs
    .map((h) => { try { return new URL(h, base).toString().split('#')[0]; } catch { return null; } })
    .filter((h): h is string => !!h && new URL(h).hostname === base.hostname))];
  const years = [...text.matchAll(/(?:©|copyright|telif)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1]));
  const title = $('title').first().text().trim() || null;
  const imgs = $('img');
  return {
    hasTitle: !!title && title.length >= 3,
    title,
    hasMetaDescription: ($('meta[name="description"]').attr('content') ?? '').trim().length >= 20,
    hasViewport: /width\s*=\s*device-width/i.test($('meta[name="viewport"]').attr('content') ?? ''),
    hasH1: $('h1').length > 0,
    hasWhatsappButton: hrefs.some((h) => /wa\.me|api\.whatsapp\.com|whatsapp:\/\//i.test(h)),
    hasCallButton: hrefs.some((h) => /^tel:/i.test(h)),
    hasBookingSystem: /randevu|rezervasyon|teklif al|online sipariş|booking|appointment/i.test(lower) || $('form').length > 0 && /randevu|teklif|rezervasyon/i.test($('form').text()),
    hasContactInfo: hrefs.some((h) => /^(tel:|mailto:)/i.test(h)) || /(\+?90|0)\s?\(?[2-5]\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/.test(text),
    servicesDescribed: /hizmet|ürün|menü|fiyat|paket|services/i.test(lower) && text.split(' ').length > 150,
    usesTables: $('table').length > 3 && $('table table').length > 0,
    usesFlash: $('object, embed[type*="flash"]').length > 0,
    copyrightYear: years.length ? Math.max(...years) : null,
    imageCount: imgs.length,
    imagesWithoutAlt: imgs.filter((_, i) => !($(i).attr('alt') ?? '').trim()).length,
    internalLinks: internal.slice(0, 50),
    wordCount: text ? text.split(' ').length : 0,
  };
}

export interface WebsiteAuditResult {
  url: string | null;
  isReachable: boolean | null;
  hasSsl: boolean | null;
  isMobileFriendly: boolean | null;
  performanceScore: number | null;
  seoScore: number | null;
  hasTitle: boolean | null;
  hasMetaDescription: boolean | null;
  brokenLinks: number | null;
  hasWhatsappButton: boolean | null;
  hasCallButton: boolean | null;
  hasBookingSystem: boolean | null;
  designOutdated: boolean | null;
  details: Record<string, unknown>;
}

/** Basit performans puanı (0-100): yanıt süresi ve sayfa ağırlığı. Lighthouse ölçümü varsa onun yerine geçer. */
export function performanceScore(elapsedMs: number, bytes: number): number {
  const t = elapsedMs <= 800 ? 100 : elapsedMs >= 6000 ? 0 : 100 - ((elapsedMs - 800) / 5200) * 100;
  const w = bytes <= 300_000 ? 100 : bytes >= 3_000_000 ? 0 : 100 - ((bytes - 300_000) / 2_700_000) * 100;
  return Math.round(t * 0.7 + w * 0.3);
}

export function seoScore(f: HtmlFindings, https: boolean): number {
  const checks = [f.hasTitle, f.hasMetaDescription, f.hasH1, f.hasViewport, https, f.imageCount === 0 || f.imagesWithoutAlt / f.imageCount < 0.5, f.wordCount > 150];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function isDesignOutdated(f: HtmlFindings, currentYear: number): boolean {
  return !f.hasViewport || f.usesFlash || f.usesTables || (f.copyrightYear !== null && currentYear - f.copyrightYear >= 4);
}

export type Fetcher = typeof safeFetch;

export async function auditWebsite(url: string | null, fetcher: Fetcher = safeFetch, now = new Date()): Promise<WebsiteAuditResult> {
  const empty: WebsiteAuditResult = {
    url, isReachable: null, hasSsl: null, isMobileFriendly: null, performanceScore: null, seoScore: null, hasTitle: null,
    hasMetaDescription: null, brokenLinks: null, hasWhatsappButton: null, hasCallButton: null, hasBookingSystem: null, designOutdated: null, details: {},
  };
  if (!url) return empty;

  let page: FetchedPage;
  try {
    page = await fetcher(url.includes('://') ? url : `https://${url}`);
    if (page.status >= 400 && !url.includes('://')) page = await fetcher(`http://${url}`);
  } catch (err) {
    return { ...empty, isReachable: false, details: { error: (err as Error).message } };
  }
  if (page.status >= 400 || !page.html) {
    return { ...empty, isReachable: false, details: { status: page.status } };
  }

  const f = analyzeHtml(page.html, page.finalUrl);
  let broken = 0;
  const sample = f.internalLinks.slice(0, 10);
  for (const link of sample) {
    try {
      const r = await fetcher(link, { method: 'HEAD' });
      if (r.status >= 400 && r.status !== 405) broken++;
    } catch { broken++; }
  }

  return {
    url: page.finalUrl,
    isReachable: true,
    hasSsl: page.https,
    isMobileFriendly: f.hasViewport,
    performanceScore: performanceScore(page.elapsedMs, page.bytes),
    seoScore: seoScore(f, page.https),
    hasTitle: f.hasTitle,
    hasMetaDescription: f.hasMetaDescription,
    brokenLinks: broken,
    hasWhatsappButton: f.hasWhatsappButton,
    hasCallButton: f.hasCallButton,
    hasBookingSystem: f.hasBookingSystem,
    designOutdated: isDesignOutdated(f, now.getFullYear()),
    details: {
      title: f.title, status: page.status, elapsedMs: page.elapsedMs, bytes: page.bytes, hasH1: f.hasH1,
      hasContactInfo: f.hasContactInfo, servicesDescribed: f.servicesDescribed, copyrightYear: f.copyrightYear,
      imageCount: f.imageCount, imagesWithoutAlt: f.imagesWithoutAlt, linksChecked: sample.length, wordCount: f.wordCount,
    },
  };
}
