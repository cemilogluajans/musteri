// Site SEO taraması: ana sayfa, robots.txt, sitemap ve sitemap/iç bağlantılardan en fazla N sayfa.
// Sayfa içerikleri güvenilmeyen veridir; yalnızca ölçülür, yapay zekâya ham metin gönderilmez.
import * as cheerio from 'cheerio';
import { Fetcher } from '../agents/website-audit';
import { safeFetch } from '../agents/safe-fetch';
import { hostOf, normalizePhoneDigits, SeoCheck, slugKey } from './checks';

export interface PageFindings {
  url: string;
  status: number;
  elapsedMs: number;
  bytes: number;
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  canonical: string | null;
  noindex: boolean;
  lang: string | null;
  hasViewport: boolean;
  ogTitle: boolean;
  ogImage: boolean;
  schemaTypes: string[];
  imageCount: number;
  imagesWithoutAlt: number;
  wordCount: number;
  internalLinks: string[];
  phones: string[];
  text: string; // küçük harf, anahtar kelime kontrolü için (dışarı gönderilmez)
  h1Text: string;
}

function collectSchemaTypes(node: unknown, out: Set<string>) {
  if (Array.isArray(node)) { node.forEach((n) => collectSchemaTypes(n, out)); return; }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  const t = o['@type'];
  if (typeof t === 'string') out.add(t);
  if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && out.add(x));
  if (o['@graph']) collectSchemaTypes(o['@graph'], out);
}

/** Saf fonksiyon: HTML'den SEO bulguları (ağ erişimi yok). */
export function analyzePage(html: string, url: string, meta: { status: number; elapsedMs: number; bytes: number }): PageFindings {
  const $ = cheerio.load(html);
  const schema = new Set<string>();
  $('script[type="application/ld+json"]').each((_, el) => {
    try { collectSchemaTypes(JSON.parse($(el).contents().text()), schema); } catch { /* bozuk JSON-LD */ }
  });
  const hrefs = $('a[href]').map((_, a) => $(a).attr('href') ?? '').get();
  const base = new URL(url);
  const host = base.hostname.replace(/^www\./, '');
  const internal = [...new Set(hrefs
    .map((h) => { try { const u = new URL(h, base); u.hash = ''; return u; } catch { return null; } })
    .filter((u): u is URL => !!u && /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === host)
    .map((u) => u.toString()))];
  const phones = hrefs.filter((h) => /^tel:/i.test(h)).map((h) => normalizePhoneDigits(h)).filter((p): p is string => !!p);
  const robots = ($('meta[name="robots"]').attr('content') ?? '').toLowerCase();
  const h1Text = $('h1').map((_, h) => $(h).text()).get().join(' ').replace(/\s+/g, ' ').trim();
  const title = $('title').first().text().replace(/\s+/g, ' ').trim() || null;
  const imgs = $('img');
  $('script, style, noscript, template').remove();
  const text = $('body').text().replace(/\s+/g, ' ').trim();
  return {
    url,
    status: meta.status,
    elapsedMs: meta.elapsedMs,
    bytes: meta.bytes,
    title,
    metaDescription: ($('meta[name="description"]').attr('content') ?? '').trim() || null,
    h1Count: $('h1').length,
    canonical: $('link[rel="canonical"]').attr('href') ?? null,
    noindex: robots.includes('noindex'),
    lang: $('html').attr('lang') ?? null,
    hasViewport: /width\s*=\s*device-width/i.test($('meta[name="viewport"]').attr('content') ?? ''),
    ogTitle: !!$('meta[property="og:title"]').attr('content'),
    ogImage: !!$('meta[property="og:image"]').attr('content'),
    schemaTypes: [...schema],
    imageCount: imgs.length,
    imagesWithoutAlt: imgs.filter((_, i) => $(i).attr('alt') === undefined || !($(i).attr('alt') ?? '').trim()).length,
    wordCount: text ? text.split(' ').length : 0,
    internalLinks: internal.slice(0, 200),
    phones: [...new Set(phones)],
    text: text.toLocaleLowerCase('tr'),
    h1Text,
  };
}

export interface RobotsInfo { exists: boolean; blocksAll: boolean; sitemaps: string[] }

export function parseRobots(txt: string | null): RobotsInfo {
  if (txt == null) return { exists: false, blocksAll: false, sitemaps: [] };
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const sitemaps: string[] = [];
  let inStar = false;
  let blocksAll = false;
  let lastWasAgent = false;
  for (const l of lines) {
    const [rawK, ...rest] = l.split(':');
    const k = rawK.trim().toLowerCase();
    const v = rest.join(':').trim();
    if (k === 'sitemap') { sitemaps.push(v); continue; }
    if (k === 'user-agent') {
      inStar = lastWasAgent ? inStar || v === '*' : v === '*';
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (inStar && k === 'disallow' && v === '/') blocksAll = true;
  }
  return { exists: true, blocksAll, sitemaps };
}

export function parseSitemap(xml: string): { pages: string[]; children: string[] } {
  const $ = cheerio.load(xml, { xmlMode: true });
  const pages = $('urlset > url > loc').map((_, el) => $(el).text().trim()).get();
  const children = $('sitemapindex > sitemap > loc').map((_, el) => $(el).text().trim()).get();
  return { pages, children };
}

export interface SiteCrawl {
  startUrl: string;
  reachable: boolean;
  error?: string;
  httpsRedirect: boolean | null;
  robots: RobotsInfo;
  sitemapUrl: string | null;
  sitemapPageCount: number;
  pages: PageFindings[];
  brokenLinks: { url: string; status: number | string }[];
}

async function tryText(fetcher: Fetcher, url: string): Promise<string | null> {
  try {
    const r = await fetcher(url);
    return r.status < 400 ? r.html : null;
  } catch {
    return null;
  }
}

export async function crawlSite(websiteUrl: string, opts: { fetcher?: Fetcher; maxPages?: number } = {}): Promise<SiteCrawl> {
  const fetcher = opts.fetcher ?? safeFetch;
  const maxPages = opts.maxPages ?? 15;
  const startUrl = websiteUrl.includes('://') ? websiteUrl : `https://${websiteUrl}`;
  const empty: SiteCrawl = { startUrl, reachable: false, httpsRedirect: null, robots: { exists: false, blocksAll: false, sitemaps: [] }, sitemapUrl: null, sitemapPageCount: 0, pages: [], brokenLinks: [] };

  let home;
  try {
    home = await fetcher(startUrl);
  } catch (err) {
    return { ...empty, error: (err as Error).message };
  }
  if (home.status >= 400 || !home.html) return { ...empty, error: `HTTP ${home.status}` };
  const origin = new URL(home.finalUrl).origin;
  const homePage = analyzePage(home.html, home.finalUrl, home);

  let httpsRedirect: boolean | null = null;
  if (origin.startsWith('https:')) {
    try {
      const plain = await fetcher(origin.replace(/^https:/, 'http:') + '/');
      httpsRedirect = plain.finalUrl.startsWith('https:');
    } catch { httpsRedirect = null; }
  } else {
    httpsRedirect = false;
  }

  const robots = parseRobots(await tryText(fetcher, `${origin}/robots.txt`));
  const sitemapCandidates = [...robots.sitemaps, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];
  let sitemapUrl: string | null = null;
  let sitemapPages: string[] = [];
  for (const sm of sitemapCandidates) {
    const xml = await tryText(fetcher, sm);
    if (!xml || !/<(urlset|sitemapindex)/i.test(xml)) continue;
    sitemapUrl = sm;
    const parsed = parseSitemap(xml);
    sitemapPages = parsed.pages;
    for (const child of parsed.children.slice(0, 3)) {
      const cx = await tryText(fetcher, child);
      if (cx) sitemapPages.push(...parseSitemap(cx).pages);
    }
    break;
  }

  const host = new URL(origin).hostname.replace(/^www\./, '');
  const sameHost = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') === host; } catch { return false; } };
  const queue = [...new Set([...sitemapPages.filter(sameHost), ...homePage.internalLinks])]
    .filter((u) => u.replace(/\/$/, '') !== home.finalUrl.replace(/\/$/, '') && !/\.(pdf|jpe?g|png|webp|gif|svg|zip|mp4)(\?|$)/i.test(u));

  const pages: PageFindings[] = [homePage];
  const brokenLinks: SiteCrawl['brokenLinks'] = [];
  for (const url of queue.slice(0, maxPages - 1)) {
    try {
      const r = await fetcher(url);
      if (r.status >= 400) { brokenLinks.push({ url, status: r.status }); continue; }
      if (r.html) pages.push(analyzePage(r.html, r.finalUrl, r));
    } catch (err) {
      brokenLinks.push({ url, status: (err as Error).message.slice(0, 60) });
    }
  }

  return { startUrl, reachable: true, httpsRedirect, robots, sitemapUrl, sitemapPageCount: sitemapPages.length, pages, brokenLinks };
}

function list(urls: string[], max = 5): string {
  return urls.slice(0, max).map((u) => { try { return new URL(u).pathname || '/'; } catch { return u; } }).join(', ') + (urls.length > max ? ` (+${urls.length - max})` : '');
}

/** Saf fonksiyon: tarama sonucundan kontrol listesi. */
export function siteChecks(c: SiteCrawl, keywords: string[] = []): SeoCheck[] {
  if (!c.reachable) {
    return [{ key: 'site.reachable', ok: false, severity: 'high', title: 'Siteye erişilemiyor', detail: c.error, fix: 'Sunucu, alan adı ve SSL ayarlarını kontrol edin; site açılmadan diğer SEO çalışmaları etkisiz kalır.' }];
  }
  const checks: SeoCheck[] = [];
  const add = (x: SeoCheck) => checks.push(x);
  const home = c.pages[0];
  const pages = c.pages;
  const https = home.url.startsWith('https:');

  add({ key: 'site.reachable', ok: true, severity: 'high', title: 'Siteye erişilemiyor' });
  add({ key: 'site.https', ok: https, severity: 'high', title: 'Site HTTPS kullanmıyor', fix: 'SSL sertifikası kurun (Let\'s Encrypt ücretsiz) ve tüm sayfaları https üzerinden yayınlayın.' });
  if (https) add({ key: 'site.http_redirect', ok: c.httpsRedirect !== false, severity: 'medium', title: 'http:// adresi https:// adresine yönlenmiyor', fix: 'Sunucuda http → https kalıcı (301) yönlendirmesi ekleyin.' });
  add({ key: 'site.robots_txt', ok: c.robots.exists, severity: 'low', title: 'robots.txt dosyası yok', fix: 'Kök dizine robots.txt ekleyin ve içine "Sitemap: https://alanadi/sitemap.xml" satırını yazın.' });
  add({ key: 'site.robots_blocks_all', ok: !c.robots.blocksAll, severity: 'high', title: 'robots.txt tüm siteyi arama motorlarına kapatıyor', detail: 'User-agent: * altında "Disallow: /" var.', fix: 'robots.txt içindeki "Disallow: /" satırını kaldırın.' });
  add({ key: 'site.sitemap', ok: !!c.sitemapUrl, severity: 'medium', title: 'XML site haritası (sitemap.xml) bulunamadı', detail: c.sitemapUrl ? `${c.sitemapUrl} · ${c.sitemapPageCount} adres` : undefined, fix: 'sitemap.xml oluşturun, robots.txt\'ye ekleyin ve Search Console\'a gönderin.' });
  add({ key: 'site.viewport', ok: home.hasViewport, severity: 'high', title: 'Mobil uyum etiketi (viewport) eksik', fix: '<head> içine <meta name="viewport" content="width=device-width, initial-scale=1"> ekleyin.' });

  const noTitle = pages.filter((p) => !p.title).map((p) => p.url);
  add({ key: 'site.title_missing', ok: !noTitle.length, severity: 'high', title: 'Başlık etiketi (title) olmayan sayfalar var', detail: noTitle.length ? `${noTitle.length} sayfa: ${list(noTitle)}` : undefined, urls: noTitle, fix: 'Her sayfaya hizmeti ve şehri içeren, 30-60 karakterlik benzersiz bir <title> yazın.' });
  const badLen = pages.filter((p) => p.title && (p.title.length > 65 || p.title.length < 15)).map((p) => p.url);
  add({ key: 'site.title_length', ok: !badLen.length, severity: 'low', title: 'Başlıkları çok kısa veya çok uzun sayfalar var', detail: badLen.length ? `${badLen.length} sayfa: ${list(badLen)}` : undefined, urls: badLen, fix: 'Başlıkları 15-65 karakter arasına getirin; uzun başlıklar arama sonucunda kesilir.' });
  const titleCount = new Map<string, string[]>();
  for (const p of pages) if (p.title) titleCount.set(p.title, [...(titleCount.get(p.title) ?? []), p.url]);
  const dupTitles = [...titleCount.values()].filter((u) => u.length > 1).flat();
  add({ key: 'site.title_duplicate', ok: !dupTitles.length, severity: 'medium', title: 'Aynı başlığı kullanan sayfalar var', detail: dupTitles.length ? list(dupTitles) : undefined, urls: dupTitles, fix: 'Her sayfanın başlığını o sayfanın konusuna göre benzersiz yapın.' });

  const noDesc = pages.filter((p) => !p.metaDescription || p.metaDescription.length < 50).map((p) => p.url);
  add({ key: 'site.meta_description', ok: !noDesc.length, severity: 'medium', title: 'Meta açıklaması eksik veya çok kısa sayfalar var', detail: noDesc.length ? `${noDesc.length}/${pages.length} sayfa: ${list(noDesc)}` : undefined, urls: noDesc, fix: 'Her sayfaya 120-160 karakterlik, harekete geçiren (ör. "Hemen arayın") bir meta açıklama yazın.' });
  const descCount = new Map<string, number>();
  for (const p of pages) if (p.metaDescription) descCount.set(p.metaDescription, (descCount.get(p.metaDescription) ?? 0) + 1);
  const dupDesc = pages.filter((p) => p.metaDescription && (descCount.get(p.metaDescription) ?? 0) > 1).map((p) => p.url);
  add({ key: 'site.meta_description_duplicate', ok: !dupDesc.length, severity: 'low', title: 'Aynı meta açıklamayı kullanan sayfalar var', detail: dupDesc.length ? list(dupDesc) : undefined, urls: dupDesc, fix: 'Meta açıklamalarını sayfaya özel yazın.' });

  const noH1 = pages.filter((p) => p.h1Count === 0).map((p) => p.url);
  add({ key: 'site.h1', ok: !noH1.length, severity: 'medium', title: 'H1 başlığı olmayan sayfalar var', detail: noH1.length ? `${noH1.length} sayfa: ${list(noH1)}` : undefined, urls: noH1, fix: 'Her sayfada ana konuyu anlatan tek bir <h1> kullanın.' });
  const multiH1 = pages.filter((p) => p.h1Count > 1).map((p) => p.url);
  add({ key: 'site.h1_multiple', ok: !multiH1.length, severity: 'low', title: 'Birden fazla H1 kullanan sayfalar var', detail: multiH1.length ? list(multiH1) : undefined, urls: multiH1, fix: 'Sayfa başına bir H1 bırakın, diğerlerini H2/H3 yapın.' });

  const noCanon = pages.filter((p) => !p.canonical).map((p) => p.url);
  add({ key: 'site.canonical', ok: noCanon.length <= pages.length / 2, severity: 'low', title: 'Canonical etiketi çoğu sayfada eksik', detail: noCanon.length ? `${noCanon.length}/${pages.length} sayfa` : undefined, urls: noCanon, fix: 'Her sayfaya kendi adresini gösteren <link rel="canonical"> ekleyin.' });
  const noindex = pages.filter((p) => p.noindex).map((p) => p.url);
  add({ key: 'site.noindex', ok: !noindex.length, severity: 'high', title: 'Arama motorlarına kapalı (noindex) sayfalar var', detail: noindex.length ? list(noindex) : undefined, urls: noindex, fix: 'Bu sayfaların görünmesi gerekiyorsa robots meta etiketindeki "noindex" ifadesini kaldırın.' });
  add({ key: 'site.lang', ok: !!home.lang, severity: 'low', title: 'Sayfa dili (html lang) belirtilmemiş', fix: '<html lang="tr"> kullanın.' });
  add({ key: 'site.open_graph', ok: home.ogTitle && home.ogImage, severity: 'low', title: 'Sosyal paylaşım etiketleri (Open Graph) eksik', fix: 'Ana sayfaya og:title, og:description ve og:image etiketlerini ekleyin.' });
  const allSchema = new Set(pages.flatMap((p) => p.schemaTypes));
  const hasBizSchema = [...allSchema].some((t) => /LocalBusiness|Organization|Store|Restaurant|Dentist|Clinic|Salon|Service|Hotel|Agency|Shop|Physician|Attorney|Contractor/i.test(t));
  add({ key: 'site.schema', ok: hasBizSchema, severity: 'medium', title: 'İşletme yapılandırılmış verisi (LocalBusiness schema) yok', detail: allSchema.size ? `Bulunan türler: ${[...allSchema].join(', ')}` : undefined, fix: 'Ana sayfaya ad, adres, telefon, çalışma saatleri ve harita bağlantısını içeren LocalBusiness JSON-LD ekleyin.' });

  const imgs = pages.reduce((s, p) => s + p.imageCount, 0);
  const noAlt = pages.reduce((s, p) => s + p.imagesWithoutAlt, 0);
  add({ key: 'site.img_alt', ok: imgs === 0 || noAlt / imgs <= 0.2, severity: 'low', title: 'Görsellerin çoğunda alternatif metin (alt) yok', detail: imgs ? `${noAlt}/${imgs} görsel alt metinsiz` : undefined, fix: 'Görsellere içeriği anlatan kısa alt metinleri yazın.' });
  const thin = pages.filter((p) => p.wordCount < 250).map((p) => p.url);
  add({ key: 'site.thin_content', ok: thin.length <= pages.length / 3, severity: 'medium', title: 'İçeriği zayıf (250 kelimeden kısa) sayfalar var', detail: thin.length ? `${thin.length}/${pages.length} sayfa: ${list(thin)}` : undefined, urls: thin, fix: 'Hizmet sayfalarına süreç, fiyat aralığı, SSS ve bölge bilgisi ekleyerek içeriği zenginleştirin.' });
  const slow = home.elapsedMs > 2500 || home.bytes > 2_500_000;
  add({ key: 'site.speed', ok: !slow, severity: 'medium', title: 'Ana sayfa yavaş açılıyor', detail: `${(home.elapsedMs / 1000).toFixed(1)} sn · ${(home.bytes / 1024).toFixed(0)} KB`, fix: 'Görselleri WebP\'ye çevirip sıkıştırın, gereksiz eklenti/script\'leri kaldırın, önbellek ve CDN kullanın.' });
  add({ key: 'site.broken_links', ok: !c.brokenLinks.length, severity: 'high', title: 'Kırık iç bağlantılar var', detail: c.brokenLinks.length ? c.brokenLinks.slice(0, 5).map((b) => `${b.url} (${b.status})`).join(', ') : undefined, urls: c.brokenLinks.map((b) => b.url), fix: 'Bağlantıları düzeltin veya eski adresleri yeni sayfalara 301 ile yönlendirin.' });
  add({ key: 'site.phone', ok: pages.some((p) => p.phones.length > 0), severity: 'low', title: 'Tıklanabilir telefon bağlantısı yok', fix: 'Telefon numarasını <a href="tel:+90..."> olarak ekleyin; harita profilindeki numarayla aynı olsun.' });

  for (const kw of keywords) {
    const k = kw.toLocaleLowerCase('tr').trim();
    if (!k) continue;
    const inTitle = pages.filter((p) => (p.title ?? '').toLocaleLowerCase('tr').includes(k) || p.h1Text.toLocaleLowerCase('tr').includes(k));
    const inText = pages.some((p) => p.text.includes(k));
    add({
      key: `site.keyword:${slugKey(k)}`, ok: inTitle.length > 0, severity: 'medium',
      title: `"${kw}" anahtar kelimesi için hedef sayfa yok`,
      detail: inText ? 'Kelime metinde geçiyor ama hiçbir sayfanın başlığında veya H1\'inde yok.' : 'Kelime sitede hiç geçmiyor.',
      fix: `"${kw}" için ayrı bir sayfa oluşturun ya da en uygun sayfanın title, H1 ve ilk paragrafında bu ifadeyi kullanın.`,
    });
  }
  return checks;
}

export function siteMetrics(c: SiteCrawl) {
  const home = c.pages[0];
  return {
    pagesCrawled: c.pages.length,
    sitemapUrl: c.sitemapUrl,
    sitemapPageCount: c.sitemapPageCount,
    brokenLinks: c.brokenLinks.length,
    homeElapsedMs: home?.elapsedMs ?? null,
    homeBytes: home?.bytes ?? null,
    phones: [...new Set(c.pages.flatMap((p) => p.phones))],
    host: hostOf(c.startUrl),
    pages: c.pages.map((p) => ({ url: p.url, title: p.title, words: p.wordCount, h1: p.h1Count, hasDescription: !!p.metaDescription })),
  };
}
