// Kabul testleri 5, 6, 7, 8 + OSM sağlayıcısı. Gerçek PostgreSQL, gerçek demo sunucusu ve (CHROME_PATH varsa) gerçek tarayıcı.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressInfo } from 'net';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { createDemoServer } from '@mk/demos/dist/server';
import { analyzeHtml, auditWebsite, Fetcher } from './agents/website-audit';
import { classify } from './agents/classify';
import { runAnalysis } from './agents/analysis-job';
import { generateDemo, DemoSettings } from './agents/demo-job';
import { browserChecks } from './agents/quality-control';
import { buildOverpassQuery, mapOsmElement, OsmOverpassProvider, provinceIso } from './providers/osm-overpass';
import { isPrivateAddress } from './agents/safe-fetch';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });
const noAi = async () => null;

const OLD_SITE = `<html><head><title>Eski Kuaför</title></head><body><table><tr><td><table><tr><td>Hoş geldiniz</td></tr></table></td></tr></table>
<a href="/hizmetler">Hizmetler</a><a href="/kirik">Kırık</a><p>© 2015 Eski Kuaför</p></body></html>`;
const GOOD_SITE = `<html><head><title>Modern Pet Kadıköy</title><meta name="description" content="Kadıköy'de mama, aksesuar ve bakım ürünleri satan petshop.">
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Modern Pet</h1>${'<p>Hizmetlerimiz ürünlerimiz mama aksesuar bakım. </p>'.repeat(40)}
<a href="tel:+902161234567">Ara</a><a href="https://wa.me/905321112233">WhatsApp</a><a href="/randevu">Randevu al</a><p>© 2026</p></body></html>`;

/** Ağ yerine kullanılan sahte HTTP katmanı (yalnızca test). */
const fakeFetcher: Fetcher = async (url, opts) => {
  const u = new URL(url);
  const page = (html: string, status = 200) => ({ finalUrl: url, status, html: opts?.method === 'HEAD' ? '' : html, bytes: html.length, elapsedMs: 300, https: u.protocol === 'https:', headers: {} });
  if (u.hostname === 'eski.example') return u.pathname === '/kirik' ? page('', 404) : page(OLD_SITE);
  if (u.hostname === 'modern.example') return page(GOOD_SITE);
  throw new Error('getaddrinfo ENOTFOUND');
};

const settings = (baseUrl: string): DemoSettings => ({
  baseUrl, agency: { name: 'Test Ajans', phone: '0212 000 00 00', email: 'info@test.local', website: null }, validDays: 30, autoPublish: true,
});

let server: ReturnType<typeof createDemoServer>;
let base: string;

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE demo_analytics, demo_assets, demo_websites, demo_templates, website_audits, map_visibility_audits, business_notes, business_contacts, business_sources, research_results, businesses RESTART IDENTITY CASCADE');
  await seed(prisma);
  server = createDemoServer(prisma);
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(async () => {
  server.close();
  await prisma.$disconnect();
});

describe('Site analizi birimleri', () => {
  it('eski siteyi tespit eder', () => {
    const f = analyzeHtml(OLD_SITE, 'https://eski.example');
    expect(f.hasViewport).toBe(false);
    expect(f.copyrightYear).toBe(2015);
    expect(f.internalLinks.length).toBe(2);
  });
  it('iç ağ adreslerini engeller', () => {
    expect(isPrivateAddress('10.0.0.5')).toBe(true);
    expect(isPrivateAddress('192.168.1.1')).toBe(true);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
  });
});

describe('OpenStreetMap sağlayıcısı', () => {
  it('sektör etiketine göre ilçe sorgusu üretir', () => {
    const q = buildOverpassQuery('petshoplar', 'İstanbul', 'Kadıköy', [], 'TR-34');
    expect(q).toContain('nwr["shop"="pet"](area.d)');
    expect(q).toContain('area["ISO3166-2"="TR-34"]->.il');
    expect(q).toContain('area["name"="Kadıköy"]["admin_level"="6"](area.il)');
    expect(buildOverpassQuery('bilinmeyen', 'Mersin', 'Tarsus', ['oto ekspertiz'])).toContain('area["name"="Mersin"]["admin_level"="4"]');
    expect(buildOverpassQuery('bilinmeyen', 'İstanbul', 'Şişli', ['oto ekspertiz'])).toContain('nwr["name"~"oto ekspertiz",i]');
    expect(provinceIso(1)).toBe('TR-01');
  });
  it('OSM yanıtını işletme kaydına çevirir, adsız kayıtları atlar', async () => {
    const fake = (async () => new Response(JSON.stringify({ elements: [
      { type: 'node', id: 1, tags: { name: 'Pati Dünyası', shop: 'pet', phone: '+90 532 111 22 33', 'contact:email': 'info@pati.example', 'addr:street': 'Moda Caddesi', 'addr:housenumber': '5', opening_hours: 'Mo-Sa 09:00-20:00' } },
      { type: 'way', id: 2, tags: { shop: 'pet' } },
    ] }))) as unknown as typeof fetch;
    const r = await new OsmOverpassProvider('https://overpass.test/api', fake).search('x', { sectorSlug: 'petshoplar', province: 'İstanbul', district: 'Kadıköy', nameTerms: [] });
    expect(r.records).toHaveLength(1);
    expect(r.records[0]).toMatchObject({ provider: 'OSM', externalId: 'node/1', phone: '+90 532 111 22 33', email: 'info@pati.example', openingHours: 'Mo-Sa 09:00-20:00' });
    expect(mapOsmElement({ type: 'node', id: 3 }, 1, 'Kadıköy')).toBeNull();
  });
});

describe('Kabul testleri (2. aşama)', () => {
  async function makeBusiness(name: string, website: string | null) {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const district = await prisma.district.findFirstOrThrow({ where: { name: 'Kadıköy', province: { name: 'İstanbul' } } });
    return prisma.business.create({ data: { name, normalizedName: name.toLowerCase(), sectorId: sector.id, districtId: district.id, websiteUrl: website, normalizedPhone: '+905321112233', address: 'Moda Cad. No 5, Kadıköy' } });
  }

  it('5. İnternet sitesi analiz ediliyor ve sınıflandırılıyor', async () => {
    const old = await makeBusiness('Eski Kuaför', 'https://eski.example');
    const none = await makeBusiness('Sitesiz Pet', null);
    const good = await makeBusiness('Modern Pet', 'https://modern.example');
    const down = await makeBusiness('Kapalı Site', 'https://yok.example');

    await runAnalysis(prisma, old.id, { fetcher: fakeFetcher, ai: noAi });
    await runAnalysis(prisma, none.id, { fetcher: fakeFetcher, ai: noAi });
    await runAnalysis(prisma, good.id, { fetcher: fakeFetcher, ai: noAi });
    await runAnalysis(prisma, down.id, { fetcher: fakeFetcher, ai: noAi });

    const get = (id: string) => prisma.business.findUniqueOrThrow({ where: { id }, include: { websiteAudits: true } });
    const o = await get(old.id);
    expect(o.status).toBe('ANALYSIS_DONE');
    expect(o.analysisClasses).toEqual(expect.arrayContaining(['WEBSITE_OUTDATED', 'POOR_MOBILE', 'POOR_SEO']));
    expect(o.websiteAudits[0].brokenLinks).toBe(1);
    expect(o.aiNotes).toContain('Önerilen hizmetler');
    expect((await get(none.id)).analysisClasses).toContain('NO_WEBSITE');
    expect((await get(down.id)).analysisClasses).toContain('WEBSITE_DOWN');
    const g = await get(good.id);
    expect(g.analysisClasses.some((c) => c === 'WEBSITE_ADEQUATE' || c === 'STRONG_DIGITAL')).toBe(true);
    expect(g.websiteAudits[0]).toMatchObject({ hasWhatsappButton: true, hasCallButton: true, hasBookingSystem: true, isMobileFriendly: true });
    // Hiçbir işletme sınıflandırma nedeniyle silinmez.
    expect(await prisma.business.count()).toBe(4);
  });

  it('6-7. İşletmeye özel demo oluşturuluyor ve önizleme bağlantısı çalışıyor', async () => {
    const b = await prisma.business.findFirstOrThrow({ where: { name: 'Sitesiz Pet' } });
    const demo = await generateDemo(prisma, b.id, { ai: noAi, settings: settings(base) });
    expect(demo.status).toBe('PUBLISHED');
    expect(demo.previewUrl).toMatch(new RegExp(`^${base}/demo/petshoplar/sitesiz-pet-[a-f0-9]{5}$`));
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('DEMO_READY');

    const res = await fetch(demo.previewUrl!);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    const html = await res.text();
    expect(html).toContain('Sitesiz Pet');
    expect(html).toContain('İşletmenizin resmî internet sitesi değildir');
    expect(html).toContain('Test Ajans');

    // Görüntülenme sayacı
    await fetch(`${base}/demo-view/${demo.id}`, { method: 'POST' });
    expect(await prisma.demoAnalytics.count({ where: { demoId: demo.id } })).toBe(1);

    // Aynı işletme için ikinci çalıştırma mükerrer demo üretmez.
    const again = await generateDemo(prisma, b.id, { ai: noAi, settings: settings(base) });
    expect(again.id).toBe(demo.id);

    // Farklı işletmeye farklı demo.
    const other = await prisma.business.findFirstOrThrow({ where: { name: 'Eski Kuaför' } });
    const demo2 = await generateDemo(prisma, other.id, { ai: noAi, settings: settings(base) });
    expect((demo2.content as { html: string }).html).not.toBe((demo.content as { html: string }).html);

    // Yayından kaldırılan demo açılmaz.
    await prisma.demoWebsite.update({ where: { id: demo2.id }, data: { status: 'UNPUBLISHED' } });
    expect((await fetch(demo2.previewUrl!)).status).toBe(404);
    expect(await (await fetch(`${base}/robots.txt`)).text()).toContain('Disallow: /');
  }, 60_000);

  it.skipIf(!process.env.CHROME_PATH)('8. Demo mobil, tablet ve masaüstünde taşmadan görüntüleniyor', async () => {
    const demo = await prisma.demoWebsite.findFirstOrThrow({ where: { status: 'PUBLISHED' } });
    const qc = await browserChecks((demo.content as { html: string }).html);
    expect(qc?.checks).toMatchObject({ mobileNoOverflow: true, tabletNoOverflow: true, desktopNoOverflow: true, mobileDisclaimerVisible: true, anchorsResolve: true });
    expect((demo.content as { qc: { browser: { passed: boolean } } }).qc.browser.passed).toBe(true);
  }, 60_000);
});

describe('sınıflandırma kuralları', () => {
  it('veri yoksa "Veri yetersiz" der', () => {
    expect(classify({ url: null } as never, null)).toEqual(expect.arrayContaining(['NO_WEBSITE', 'INSUFFICIENT_DATA']));
  });
  it('erişilemeyen site için tek sınıf verir', async () => {
    const r = await auditWebsite('https://yok.example', fakeFetcher);
    expect(r.isReachable).toBe(false);
  });
});
