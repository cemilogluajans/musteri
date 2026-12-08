// Eşleştirme için normalizasyon yardımcıları.

/** Türk telefon numarasını E.164 biçimine çevirir (+905xxxxxxxxx). Geçersizse null. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0090')) digits = digits.slice(4);
  else if (digits.startsWith('90') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  if (!/^[2-5]/.test(digits)) return null;
  return `+90${digits}`;
}

/** Cep telefonu mu (WhatsApp için aday)? Türkiye'de cep numaraları 5 ile başlar. */
export function isMobilePhone(e164: string | null): boolean {
  return !!e164 && /^\+905\d{9}$/.test(e164);
}

const TR_LOWER: Record<string, string> = { I: 'ı', İ: 'i' };
const TR_ASCII: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const STOP_WORDS = new Set(['ltd', 'sti', 'şti', 'as', 'a.ş', 'san', 'tic', 've', 'the', 'hizmetleri', 'merkezi']);

/** İşletme adını karşılaştırma için sadeleştirir. */
export function normalizeName(name: string): string {
  const lower = name.replace(/[Iİ]/g, (c) => TR_LOWER[c]).toLowerCase();
  const ascii = lower.replace(/[çğıöşüâîû]/g, (c) => TR_ASCII[c] ?? c);
  return ascii
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .join(' ')
    .trim();
}

/** URL'den kök alan adını çıkarır (www. olmadan). Sosyal medya bağlantıları alan adı sayılmaz. */
export function extractDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.includes('://') ? url : `https://${url}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const social = ['instagram.com', 'facebook.com', 'wa.me', 'whatsapp.com', 'linktr.ee', 'tiktok.com', 'youtube.com', 'x.com', 'twitter.com', 'google.com', 'goo.gl', 'business.site', 'sahibinden.com', 'armut.com'];
    if (social.some((s) => host === s || host.endsWith(`.${s}`))) return null;
    return host;
  } catch {
    return null;
  }
}

/** Basit adres normalizasyonu: şube ayrımı için kullanılır. */
export function normalizeAddress(addr: string | null | undefined): string | null {
  if (!addr) return null;
  return normalizeName(addr).replace(/\b(mah|mahallesi|cad|caddesi|sok|sokak|sk|no|kat|d)\b/g, '').replace(/\s+/g, ' ').trim();
}
