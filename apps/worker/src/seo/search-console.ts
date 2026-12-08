// Search Console verisinden kontroller: fırsat sorguları, düşük tıklama oranlı sayfalar, sitemap hataları, trend.
import { GscSummary } from '@mk/shared';
import { SeoCheck, slugKey } from './checks';

export interface GscInput {
  current: GscSummary; // son 28 gün
  previous: GscSummary | null; // önceki 28 gün
  sitemaps: { path: string; errors?: string; warnings?: string }[] | null;
  keywords: string[];
}

const pct = (x: number) => `%${(x * 100).toFixed(1)}`;

export function gscChecks(g: GscInput): SeoCheck[] {
  const checks: SeoCheck[] = [];
  const add = (x: SeoCheck) => checks.push(x);

  if (g.sitemaps) {
    add({ key: 'gsc.sitemap_submitted', ok: g.sitemaps.length > 0, severity: 'medium', title: 'Search Console\'a site haritası gönderilmemiş', fix: 'Search Console > Site haritaları bölümünden sitemap.xml adresini gönderin.' });
    const withErrors = g.sitemaps.filter((s) => Number(s.errors ?? 0) > 0);
    add({ key: 'gsc.sitemap_errors', ok: !withErrors.length, severity: 'high', title: 'Site haritasında hatalar var', detail: withErrors.map((s) => `${s.path}: ${s.errors} hata`).join(', ') || undefined, fix: 'Search Console > Site haritaları raporundaki hataları düzeltip haritayı yeniden gönderin.' });
  }

  if (g.previous && g.previous.clicks >= 20) {
    const change = (g.current.clicks - g.previous.clicks) / g.previous.clicks;
    add({ key: 'gsc.clicks_trend', ok: change > -0.2, severity: 'medium', title: 'Arama tıklamaları belirgin şekilde düştü', detail: `Son 28 gün ${g.current.clicks} tıklama, önceki 28 gün ${g.previous.clicks} (${change >= 0 ? '+' : ''}${(change * 100).toFixed(0)}%)`, fix: 'Düşüş yaşayan sayfaları ve sorguları Search Console\'da karşılaştırın; teknik hata, içerik değişikliği veya rakip etkisini kontrol edin.' });
  }

  // Fırsat sorguları: 4-15. sırada ve yeterli gösterim alan sorgular. İlk sayfaya/ilk 3'e çıkması en kolay olanlar.
  const quick = g.current.topQueries
    .filter((r) => r.position >= 4 && r.position <= 15 && r.impressions >= 50 && r.keys?.[0])
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 5);
  for (const r of quick) {
    const q = r.keys![0];
    add({
      key: `gsc.quick_win:${slugKey(q)}`, ok: false, severity: 'medium',
      title: `"${q}" sorgusunda ilk sıralara çıkma fırsatı`,
      detail: `Ortalama ${r.position.toFixed(1)}. sıra · ${r.impressions} gösterim · ${r.clicks} tıklama`,
      fix: `Bu sorguda görünen sayfanın başlığına ve H1'ine "${q}" ifadesini ekleyin, içeriği genişletin ve diğer sayfalardan bu sayfaya iç bağlantı verin.`,
    });
  }

  // İlk sayfada olup az tıklanan sayfalar: başlık/açıklama çekici değil.
  const lowCtr = g.current.topPages
    .filter((r) => r.impressions >= 200 && r.position <= 10 && r.ctr < 0.015 && r.keys?.[0])
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 5);
  for (const r of lowCtr) {
    const page = r.keys![0];
    let path = page;
    try { path = new URL(page).pathname; } catch { /* tam adres */ }
    add({
      key: `gsc.low_ctr:${slugKey(path) || 'ana-sayfa'}`, ok: false, severity: 'medium',
      title: `${path} sayfası görünüyor ama az tıklanıyor`,
      detail: `${r.impressions} gösterim · tıklama oranı ${pct(r.ctr)} · ortalama ${r.position.toFixed(1)}. sıra`,
      fix: 'Bu sayfanın başlık ve meta açıklamasını yeniden yazın: fayda, şehir ve harekete geçirici ifade (ör. "Ücretsiz keşif", "Hemen arayın") ekleyin.',
      urls: [page],
    });
  }

  // Hedef anahtar kelimeler hiç gösterim almıyorsa.
  const queries = g.current.topQueries.map((r) => (r.keys?.[0] ?? '').toLocaleLowerCase('tr'));
  for (const kw of g.keywords) {
    const k = kw.toLocaleLowerCase('tr').trim();
    if (!k) continue;
    const hit = g.current.topQueries.find((r) => (r.keys?.[0] ?? '').toLocaleLowerCase('tr').includes(k));
    add({
      key: `gsc.keyword:${slugKey(k)}`, ok: !!hit && hit.position <= 10, severity: 'low',
      title: `"${kw}" aramalarında ilk sayfada değilsiniz`,
      detail: hit ? `Ortalama ${hit.position.toFixed(1)}. sıra · ${hit.impressions} gösterim` : queries.length ? 'Bu kelimeyle gösterim yok' : 'Sorgu verisi yok',
      fix: `"${kw}" için özel bir sayfa hazırlayın veya mevcut sayfayı bu kelimeye göre optimize edin; harita profilinin açıklamasında da kullanın.`,
    });
  }
  return checks;
}
