// Yarı otomatik ilk temas: mesaj metni, wa.me bağlantısı, ret algılama ve günlük sınır yardımcıları.

export interface OfferInput {
  businessName: string;
  sectorName: string;
  analysisClasses: string[];
  demoUrl: string;
  agencyName: string;
}

export const OPT_OUT_LINE = "Bu tür mesajlar almak istemezseniz \"RET\" yazmanız yeterli, bir daha yazmayız.";

// Analiz sınıfına göre tek cümlelik, doğrulanabilir gözlem. Uydurma bilgi içermez.
const OBSERVATIONS: Record<string, string> = {
  NO_WEBSITE: 'İnternette işletmenize ait bir site göremedik.',
  WEBSITE_DOWN: 'Sitenize ulaşmaya çalıştık ama şu an açılmıyor.',
  WEBSITE_OUTDATED: 'Sitenizin teknik altyapısı biraz eski görünüyor.',
  POOR_MOBILE: 'Siteniz telefondan açıldığında düzgün görünmüyor.',
  POOR_SEO: 'Sitenizde arama motorlarının okuduğu bazı temel bilgiler eksik.',
  LOW_VISIBILITY: 'İnternette sizi bulmak biraz zor.',
  INCOMPLETE_MAP_PROFILE: 'Harita kaydınızda bazı bilgiler eksik görünüyor.',
};

const PRIORITY = ['WEBSITE_DOWN', 'NO_WEBSITE', 'POOR_MOBILE', 'WEBSITE_OUTDATED', 'POOR_SEO', 'INCOMPLETE_MAP_PROFILE', 'LOW_VISIBILITY'];

/** Teklif mesajına uygun mu? Güçlü veya yeterli siteye teklif gönderilmez. */
export function isOfferEligible(classes: string[]): boolean {
  return classes.some((c) => PRIORITY.includes(c));
}

export function buildOfferMessage(i: OfferInput): string {
  const key = PRIORITY.find((c) => i.analysisClasses.includes(c));
  const observation = key ? OBSERVATIONS[key] : '';
  return [
    `Merhaba, ${i.businessName} yetkilisine ulaştım mı?`,
    '',
    `Ben ${i.agencyName} ekibinden yazıyorum. ${observation} Size özel, örnek bir internet sitesi hazırladık, ücretsiz bakabilirsiniz:`,
    i.demoUrl,
    '',
    'Beğenirseniz detayları konuşabiliriz. Herhangi bir yükümlülüğünüz yok.',
    '',
    OPT_OUT_LINE,
  ].join('\n').replace(/ {2,}/g, ' ');
}

/** wa.me bağlantısı: WhatsApp uygulamasını metin hazır şekilde açar, gönderimi insan yapar. */
export function waLink(e164: string, text: string): string {
  const digits = e164.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const OPT_OUT_PATTERNS = [
  /^\s*(ret|red|stop|dur|iptal)\s*[.!]*\s*$/iu,
  /\b(istemiyorum|istemiyoruz|yazmay[ıi]n|rahats[ıi]z etmeyin|beni (listeden )?[çc][ıi]kar[ıi]n|numaram[ıi] silin|mesaj atmay[ıi]n|ilgilenmiyorum)\b/iu,
];

/** Gelen mesaj iletişim reddi mi? Belirsiz durumda false döner, yapay zekâ ayrıca değerlendirir. */
export function isOptOutMessage(text: string): boolean {
  const t = text.toLocaleLowerCase('tr');
  return OPT_OUT_PATTERNS.some((r) => r.test(t));
}

/** İstanbul saatine göre günün başlangıç ve bitişi (UTC). */
export function istanbulDayRange(now = new Date()): { start: Date; end: Date } {
  const ymd = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const start = new Date(`${ymd}T00:00:00+03:00`);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export function istanbulHour(now = new Date()): number {
  return Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }));
}

export interface OutreachSettings {
  dailyCap: number;
  sendStartHour: number;
  sendEndHour: number;
}

export const DEFAULT_OUTREACH_SETTINGS: OutreachSettings = { dailyCap: 20, sendStartHour: 10, sendEndHour: 19 };
