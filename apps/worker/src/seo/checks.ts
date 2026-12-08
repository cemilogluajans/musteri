// SEO kontrol sonucu ortak tipi. Başarısız kontroller göreve dönüşür (bkz. tasks.ts).

export type Severity = 'high' | 'medium' | 'low';

export interface SeoCheck {
  key: string; // kalıcı anahtar: site.meta_description, maps.photos, gsc.quick_win:<sorgu>
  ok: boolean;
  severity: Severity;
  title: string; // başarısız olduğunda görev başlığı
  detail?: string; // ölçülen durum
  fix?: string; // ne yapılmalı (görev açıklaması)
  urls?: string[];
}

const WEIGHT: Record<Severity, number> = { high: 3, medium: 2, low: 1 };

/** Ağırlıklı puan (0-100). Kontrol yoksa null. */
export function scoreChecks(checks: SeoCheck[]): number | null {
  if (!checks.length) return null;
  const total = checks.reduce((s, c) => s + WEIGHT[c.severity], 0);
  const passed = checks.filter((c) => c.ok).reduce((s, c) => s + WEIGHT[c.severity], 0);
  return Math.round((passed / total) * 100);
}

export function slugKey(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (ch) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[ch] ?? ch)
    .replace(/[^a-z0-9/._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function normalizePhoneDigits(p: string | null | undefined): string | null {
  if (!p) return null;
  const d = p.replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.slice(-10); // ülke kodu ve baştaki 0 farkını yok say
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}
