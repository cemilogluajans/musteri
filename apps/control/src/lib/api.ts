'use client';
// Panel istekleri Next.js üzerinden aynı kökenle API'ye gider; oturum httpOnly çerezde.

export const BASE = '/control/api';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (res.status === 401 && typeof window !== 'undefined' && !window.location.pathname.endsWith('/login')) {
    window.location.href = '/control/login';
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).message ?? msg; } catch { /* boş gövde */ }
    throw new ApiError(res.status, Array.isArray(msg) ? msg.join(', ') : msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const STATUS_LABELS: Record<string, string> = {
  NEW_BUSINESS: 'Yeni işletme', AWAITING_ANALYSIS: 'Analiz bekliyor', ANALYSIS_DONE: 'Analiz tamamlandı',
  DEMO_IN_PROGRESS: 'Demo hazırlanıyor', DEMO_READY: 'Demo hazır', AWAITING_SEND: 'Gönderim bekliyor',
  OFFER_SENT: 'Teklif gönderildi', MESSAGE_DELIVERED: 'Mesaj teslim edildi', MESSAGE_READ: 'Mesaj okundu',
  REPLIED: 'Cevap verdi', WANTS_INFO: 'Bilgi istiyor', ASKED_PRICE: 'Fiyat sordu', DEMO_VIEWED: 'Demo incelendi',
  UNDECIDED: 'Kararsız', INTERESTED: 'İlgileniyor', WANTS_CALL: 'Telefon görüşmesi istiyor',
  ACCEPTED_CALL: 'Aranmayı kabul etti', HANDED_TO_AGENT: 'Ajans yetkilisine yönlendirildi',
  NOT_INTERESTED: 'İlgilenmiyor', OPTED_OUT: 'İletişim istemiyor', SALE_WON: 'Satış tamamlandı', SALE_LOST: 'Satış başarısız',
};

export const ANALYSIS_LABELS: Record<string, string> = {
  NO_WEBSITE: 'İnternet sitesi bulunmuyor', WEBSITE_DOWN: 'İnternet sitesi çalışmıyor', WEBSITE_OUTDATED: 'İnternet sitesi güncel değil',
  POOR_MOBILE: 'Mobil uyumluluk yetersiz', POOR_SEO: 'SEO altyapısı yetersiz', LOW_VISIBILITY: 'Dijital görünürlük düşük',
  INCOMPLETE_MAP_PROFILE: 'Harita profili eksik', WEBSITE_ADEQUATE: 'İnternet sitesi yeterli', STRONG_DIGITAL: 'Dijital altyapı güçlü',
  INSUFFICIENT_DATA: 'Veri yetersiz',
};

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  return new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
}

export const SEO_KIND_LABELS: Record<string, string> = { SITE: 'İnternet sitesi', MAPS: 'Google Haritalar', SEARCH_CONSOLE: 'Search Console' };
export const SEO_PRIORITY_LABELS: Record<string, string> = { HIGH: 'Yüksek', MEDIUM: 'Orta', LOW: 'Düşük' };
export const SEO_TASK_STATUS_LABELS: Record<string, string> = { OPEN: 'Yapılacak', IN_PROGRESS: 'Devam ediyor', DONE: 'Tamamlandı', DISMISSED: 'Yoksayıldı' };

export function scoreClass(score: number | null | undefined): string {
  if (score == null) return 'text-slate-400';
  if (score >= 80) return 'text-green-600 dark:text-green-400';
  if (score >= 50) return 'text-amber-600 dark:text-amber-400';
  return 'text-red-600 dark:text-red-400';
}

export function fmtDay(s: string | null | undefined): string {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('tr-TR', { timeZone: 'UTC', dateStyle: 'medium' });
}
