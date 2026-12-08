// SEO asistanı: site/harita/Search Console kontrolleri, görev takibi ve haftalık rapor. Ağ yerine sahte HTTP; gerçek PostgreSQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { SearchConsoleClient } from '@mk/shared';
import { Fetcher } from './agents/website-audit';
import { scoreChecks } from './seo/checks';
import { analyzePage, crawlSite, parseRobots, siteChecks } from './seo/site-audit';
import { mapsChecks, profileFromPlace } from './seo/maps-audit';
import { gscChecks } from './seo/search-console';
import { runSeoAudit } from './seo/audit-job';
import { runSeoReport } from './seo/report';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });

const WEAK_HOME = `<html><head><title>Ev</title></head><body><a href="/hizmetler">Hizmetler</a><a href="/eski">Eski</a><img src="a.jpg"><p>Kısa metin</p></body></html>`;
const STRONG_HOME = (desc = true) => `<html lang="tr"><head><title>Kadıköy Diş Kliniği | Gülüş Ağız ve Diş Sağlığı</title>
${desc ? '<meta name="description" content="Kadıköy\'de implant, ortodonti ve diş beyazlatma. Ücretsiz muayene için hemen arayın, randevunuzu bugün oluşturun.">' : ''}
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://klinik.example/">
<meta property="og:title" content="Gülüş"><meta property="og:image" content="https://klinik.example/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist","name":"Gülüş"}</script></head>
<body><h1>Kadıköy diş kliniği</h1>${'<p>İmplant ortodonti beyazlatma tedavileri hakkında ayrıntılı bilgi. </p>'.repeat(40)}
<a href="tel:+902161234567">Ara</a><a href="/implant">İmplant</a><img src="x.jpg" alt="Klinik"></body></html>`;
const IMPLANT = `<html lang="tr"><head><title>Kadıköy İmplant Tedavisi | Gülüş Klinik</title><meta name="description" content="Kadıköy implant tedavisi: süreç, fiyat aralığı ve sık sorulan sorular. Ücretsiz muayene için arayın.">
<link rel="canonical" href="https://klinik.example/implant"></head><body><h1>İmplant</h1>${'<p>İmplant süreci adım adım anlatılıyor. </p>'.repeat(60)}</body></html>`;

let siteState: 'weak' | 'strong' = 'weak';
const fetcher: Fetcher = async (url, opts) => {
  const u = new URL(url);
  const page = (html: string, status = 200, finalUrl = url) => ({ finalUrl, status, html: opts?.method === 'HEAD' ? '' : html, bytes: html.length, elapsedMs: 200, https: u.protocol === 'https:', headers: {} });
  if (u.hostname !== 'klinik.example') throw new Error('getaddrinfo ENOTFOUND');
  if (u.protocol === 'http:') return page(siteState === 'weak' ? WEAK_HOME : STRONG_HOME(), 200, siteState === 'weak' ? url : 'https://klinik.example/');
  if (siteState === 'weak') {
    if (u.pathname === '/') return page(WEAK_HOME);
    if (u.pathname === '/hizmetler') return page('<html><head><title>Ev</title></head><body><h1>Hizmet</h1></body></html>');
    return page('', 404);
  }
  if (u.pathname === '/') return page(STRONG_HOME());
  if (u.pathname === '/robots.txt') return page('User-agent: *\nDisallow: /admin\nSitemap: https://klinik.example/sitemap.xml');
  if (u.pathname === '/sitemap.xml') return page('<?xml version="1.0"?><urlset><url><loc>https://klinik.example/</loc></url><url><loc>https://klinik.example/implant</loc></url></urlset>');
  if (u.pathname === '/implant') return page(IMPLANT);
  return page('', 404);
};

const placesFetch = (async () => new Response(JSON.stringify({
  id: 'place-1', displayName: { text: 'Gülüş Klinik' }, internationalPhoneNumber: '+90 216 123 45 67', websiteUri: 'https://klinik.example/',
  rating: 4.1, userRatingCount: 12, regularOpeningHours: { periods: [{}] }, primaryTypeDisplayName: { text: 'Diş kliniği' }, photos: [{}, {}, {}], businessStatus: 'OPERATIONAL',
}), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

const gscFetch = (async (url: string, init?: RequestInit) => {
  const u = String(url);
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.endsWith('/sitemaps')) return json({ sitemap: [{ path: 'https://klinik.example/sitemap.xml', errors: '0' }] });
  const body = JSON.parse(String(init?.body ?? '{}'));
  if (!body.dimensions) return json({ rows: [{ clicks: body.startDate > '2026-11-01' ? 40 : 100, impressions: 3000, ctr: 0.013, position: 9.2 }] });
  if (body.dimensions[0] === 'query') return json({ rows: [
    { keys: ['kadıköy diş kliniği'], clicks: 10, impressions: 800, ctr: 0.0125, position: 7.4 },
    { keys: ['gülüş klinik'], clicks: 30, impressions: 60, ctr: 0.5, position: 1.1 },
  ] });
  return json({ rows: [{ keys: ['https://klinik.example/implant'], clicks: 2, impressions: 900, ctr: 0.002, position: 6 }] });
}) as unknown as typeof fetch;

describe('Saf SEO kontrolleri', () => {
  it('sayfa bulguları: başlık, açıklama, schema, telefon', () => {
    const p = analyzePage(STRONG_HOME(), 'https://klinik.example/', { status: 200, elapsedMs: 100, bytes: 1000 });
    expect(p.title).toContain('Kadıköy');
    expect(p.schemaTypes).toContain('Dentist');
    expect(p.phones).toEqual(['2161234567']);
    expect(p.internalLinks).toContain('https://klinik.example/implant');
  });

  it('robots.txt tüm siteyi kapatıyorsa yakalanır', () => {
    expect(parseRobots('User-agent: *\nDisallow: /').blocksAll).toBe(true);
    expect(parseRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /tmp').blocksAll).toBe(false);
    expect(parseRobots(null).exists).toBe(false);
  });

  it('zayıf sitede kritik sorunlar, güçlü sitede yüksek puan', async () => {
    siteState = 'weak';
    const weak = siteChecks(await crawlSite('https://klinik.example', { fetcher }), ['implant kadıköy']);
    const failed = weak.filter((c) => !c.ok).map((c) => c.key);
    expect(failed).toEqual(expect.arrayContaining(['site.meta_description', 'site.viewport', 'site.sitemap', 'site.schema', 'site.broken_links', 'site.http_redirect', 'site.title_duplicate']));
    siteState = 'strong';
    const strong = siteChecks(await crawlSite('https://klinik.example', { fetcher }), ['kadıköy diş kliniği']);
    expect(strong.filter((c) => !c.ok).map((c) => c.key)).toEqual([]);
    expect(scoreChecks(strong)).toBe(100);
    expect(scoreChecks(weak)!).toBeLessThan(60);
  });

  it('erişilemeyen site tek kontrol döndürür', async () => {
    const c = siteChecks(await crawlSite('https://yok.example', { fetcher }));
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ key: 'site.reachable', ok: false });
  });

  it('harita profili: bilinmeyen alanlar için kontrol üretilmez, NAP uyuşmazlığı yakalanır', () => {
    const profile = profileFromPlace({ id: 'p', displayName: { text: 'X' }, rating: 4.8, userRatingCount: 50, regularOpeningHours: { periods: [{}] }, nationalPhoneNumber: '0216 111 22 33', websiteUri: 'https://baska.example' });
    const checks = mapsChecks(profile, { projectWebsite: 'https://klinik.example', sitePhones: ['2161234567'] });
    const keys = checks.map((c) => c.key);
    expect(keys).not.toContain('maps.review_replies');
    expect(keys).not.toContain('maps.posts');
    expect(checks.find((c) => c.key === 'maps.website_match')?.ok).toBe(false);
    expect(checks.find((c) => c.key === 'maps.nap_phone')?.ok).toBe(false);
    expect(checks.find((c) => c.key === 'maps.rating')?.ok).toBe(true);
  });

  it('Search Console: fırsat sorgusu ve düşük tıklama oranlı sayfa göreve dönüşür', () => {
    const current = { clicks: 40, impressions: 3000, ctr: 0.013, position: 9, topQueries: [{ keys: ['kadıköy diş kliniği'], clicks: 10, impressions: 800, ctr: 0.01, position: 7.4 }], topPages: [{ keys: ['https://klinik.example/implant'], clicks: 2, impressions: 900, ctr: 0.002, position: 6 }] };
    const checks = gscChecks({ current, previous: { ...current, clicks: 100 }, sitemaps: [], keywords: ['implant'] });
    const failed = checks.filter((c) => !c.ok).map((c) => c.key);
    expect(failed).toEqual(expect.arrayContaining(['gsc.sitemap_submitted', 'gsc.clicks_trend', 'gsc.quick_win:kadikoy-diş-klinigi'.replace('ş', 's'), 'gsc.low_ctr:/implant', 'gsc.keyword:implant']));
  });
});

describe('SEO projesi: analiz → görevler → ilerleme → rapor', () => {
  let projectId: string;
  const google = () => ({ gsc: new SearchConsoleClient('test-token', gscFetch), gbp: null, placesKey: 'places-key' });

  beforeAll(async () => {
    await seed(prisma);
    await prisma.seoProject.deleteMany();
    const p = await prisma.seoProject.create({ data: { name: 'Gülüş Klinik', websiteUrl: 'https://klinik.example', placeId: 'place-1', gscSiteUrl: 'sc-domain:klinik.example', keywords: ['kadıköy diş kliniği'] } });
    projectId = p.id;
  }, 60_000);

  afterAll(async () => { await prisma.$disconnect(); });

  it('ilk analiz üç bölümü de çalıştırır ve görevleri açar', async () => {
    siteState = 'weak';
    const out = await runSeoAudit(prisma, projectId, { fetcher, google: google(), placesFetch, now: new Date('2026-12-08T09:00:00Z') });
    expect(out.map((o) => o.kind)).toEqual(['SITE', 'MAPS', 'SEARCH_CONSOLE']);
    expect(out.every((o) => !o.error)).toBe(true);
    const tasks = await prisma.seoTask.findMany({ where: { projectId } });
    const keys = tasks.map((t) => t.key);
    expect(keys).toEqual(expect.arrayContaining(['site.meta_description', 'maps.photos', 'maps.reviews_count', 'maps.rating', 'gsc.clicks_trend']));
    expect(keys.some((k) => k.startsWith('gsc.quick_win:'))).toBe(true);
    expect(tasks.find((t) => t.key === 'site.viewport')?.priority).toBe('HIGH');
    expect(tasks.find((t) => t.key === 'site.meta_description')?.description).toContain('meta açıklama');
    const snap = await prisma.seoMetricSnapshot.count({ where: { projectId, source: 'SEARCH_CONSOLE' } });
    expect(snap).toBe(1);
  });

  it('düzelen sorunların görevleri doğrulanır, düzelmeyen "tamamlandı" görevi yeniden açılır', async () => {
    const photos = await prisma.seoTask.findUniqueOrThrow({ where: { projectId_key: { projectId, key: 'maps.photos' } } });
    await prisma.seoTask.update({ where: { id: photos.id }, data: { status: 'DONE', completedAt: new Date() } });
    const rating = await prisma.seoTask.findUniqueOrThrow({ where: { projectId_key: { projectId, key: 'maps.rating' } } });
    await prisma.seoTask.update({ where: { id: rating.id }, data: { status: 'DISMISSED' } });

    siteState = 'strong';
    await runSeoAudit(prisma, projectId, { fetcher, google: google(), placesFetch, now: new Date('2026-12-09T09:00:00Z') });
    const meta = await prisma.seoTask.findUniqueOrThrow({ where: { projectId_key: { projectId, key: 'site.meta_description' } } });
    expect(meta.status).toBe('DONE');
    expect(meta.verifiedAt).not.toBeNull();
    expect((await prisma.seoTask.findUniqueOrThrow({ where: { id: photos.id } })).status).toBe('OPEN');
    expect((await prisma.seoTask.findUniqueOrThrow({ where: { id: rating.id } })).status).toBe('DISMISSED');
    const site = await prisma.seoAudit.findFirstOrThrow({ where: { projectId, kind: 'SITE' }, orderBy: { createdAt: 'desc' } });
    expect(site.score).toBe(100);
  });

  it('bağlantı yoksa ilgili bölüm hata ile kaydedilir, diğerleri çalışır', async () => {
    const out = await runSeoAudit(prisma, projectId, { fetcher, google: null, placesFetch });
    expect(out.find((o) => o.kind === 'SITE')?.error).toBeUndefined();
    expect(out.find((o) => o.kind === 'SEARCH_CONSOLE')?.error).toContain('Google hesabı bağlı değil');
    expect(out.find((o) => o.kind === 'MAPS')?.error).toContain('Places');
  });

  it('haftalık rapor: puanlar, Search Console, tamamlanan görevler ve sıradaki işler', async () => {
    const r = await runSeoReport(prisma, projectId, { ai: async () => null, google: google(), now: new Date('2026-12-14T06:00:00Z') });
    const data = r.data as { periodStart: string; periodEnd: string; scores: Record<string, { now: number }>; gsc: { current: { clicks: number } }; tasks: { completed: unknown[]; next: unknown[] } };
    expect(data.periodEnd).toBe('2026-12-13');
    expect(data.periodStart).toBe('2026-12-07');
    expect(data.scores.SITE.now).toBe(100);
    expect(data.gsc.current.clicks).toBeGreaterThan(0);
    expect(data.tasks.completed.length).toBeGreaterThan(0);
    expect(data.tasks.next.length).toBeGreaterThan(0);
    expect(r.summary).toContain('Gülüş Klinik');
    // Aynı hafta için tekrar çalışırsa yeni kayıt açılmaz.
    await runSeoReport(prisma, projectId, { ai: async () => null, google: google(), now: new Date('2026-12-14T07:00:00Z') });
    expect(await prisma.seoReport.count({ where: { projectId } })).toBe(1);
  });
});
