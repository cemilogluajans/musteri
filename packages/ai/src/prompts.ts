// Ajan istemleri. Modele yalnızca yapılandırılmış alanlar verilir; harici sitelerden ham metin
// gönderilmez (prompt injection'a karşı). Model doğrulanmamış bilgi üretmemeye yönlendirilir.

export interface BusinessFacts {
  name: string;
  sector: string;
  district: string | null;
  hasWebsite: boolean;
  analysisClasses: string[];
  site: Record<string, unknown> | null;
  map: Record<string, unknown> | null;
}

export interface AnalysisNote {
  strengths: string[];
  improvements: string[];
  recommendedServices: string[];
  summary: string;
}

export const ANALYSIS_SYSTEM = `Sen bir dijital pazarlama ajansının dijital analiz uzmanısın.
Sana bir işletmenin ölçülmüş dijital verileri JSON olarak verilecek.
Kurallar:
- Yalnızca verilen alanlara dayan. Verilmeyen bir bilgiyi (yorum, ödül, fiyat, kampanya, müşteri sayısı) asla uydurma.
- Değeri null olan alanlar "bilinmiyor" demektir; bunlar hakkında yorum yapma.
- Garanti verme (sıralama, satış, reklam performansı).
- Kısa, somut ve Türkçe yaz.
- Yanıtı yalnızca şu JSON biçiminde ver:
{"strengths": [..], "improvements": [..], "recommendedServices": [..], "summary": "en fazla 2 cümle"}`;

export function analysisUserPrompt(f: BusinessFacts): string {
  return `İşletme verileri:\n${JSON.stringify(f, null, 2)}`;
}

const LABELS: Record<string, string> = {
  NO_WEBSITE: 'aktif bir internet sitesi bulunamadı',
  WEBSITE_DOWN: 'internet sitesine erişilemiyor',
  WEBSITE_OUTDATED: 'site tasarımı güncel görünmüyor',
  POOR_MOBILE: 'site mobil cihazlara uyumlu değil',
  POOR_SEO: 'temel SEO etiketleri eksik',
  LOW_VISIBILITY: 'çevrimiçi görünürlük bölgedeki benzerlerinin gerisinde',
  INCOMPLETE_MAP_PROFILE: 'harita profili eksik bilgi içeriyor',
};

/** Yapay zekâ yapılandırılmamışsa kural tabanlı not. */
export function ruleBasedNote(f: BusinessFacts): AnalysisNote {
  const site = (f.site ?? {}) as Record<string, unknown>;
  const strengths: string[] = [];
  const improvements = f.analysisClasses.filter((c) => LABELS[c]).map((c) => LABELS[c]);
  if (site.hasSsl) strengths.push('Site güvenli bağlantı (SSL) kullanıyor');
  if (site.isMobileFriendly) strengths.push('Site mobil uyumlu');
  if (site.hasWhatsappButton) strengths.push('Sitede WhatsApp iletişim butonu var');
  if (site.hasCallButton) strengths.push('Sitede tek tıkla arama butonu var');
  const map = (f.map ?? {}) as Record<string, unknown>;
  if (typeof map.rating === 'number' && (map.rating as number) >= 4.5) strengths.push(`Harita puanı yüksek (${map.rating})`);
  if (site.hasWhatsappButton === false && f.hasWebsite) improvements.push('sitede WhatsApp butonu yok');
  if (site.hasBookingSystem === false && f.hasWebsite) improvements.push('randevu veya teklif alma bölümü yok');

  const services: string[] = [];
  if (!f.hasWebsite || f.analysisClasses.includes('WEBSITE_DOWN')) services.push('Profesyonel internet sitesi');
  else if (f.analysisClasses.some((c) => ['WEBSITE_OUTDATED', 'POOR_MOBILE', 'POOR_SEO'].includes(c))) services.push('Modern ve mobil uyumlu site yenileme');
  if (f.analysisClasses.includes('LOW_VISIBILITY') || f.analysisClasses.includes('INCOMPLETE_MAP_PROFILE')) services.push('Google Ads reklam kurulumu');
  if (!services.length) services.push('Dijital görünürlük odaklı reklam kurulumu');

  return {
    strengths,
    improvements,
    recommendedServices: services,
    summary: improvements.length
      ? `${f.name} için öncelikli geliştirme alanı: ${improvements[0]}.`
      : `${f.name} dijital altyapı açısından iyi durumda.`,
  };
}

export function formatNote(n: AnalysisNote): string {
  const list = (title: string, items: string[]) => (items.length ? `${title}:\n${items.map((i) => `- ${i}`).join('\n')}` : '');
  return [n.summary, list('Güçlü yönler', n.strengths), list('Geliştirilmesi gereken alanlar', n.improvements), list('Önerilen hizmetler', n.recommendedServices)]
    .filter(Boolean)
    .join('\n\n');
}

// ---------------------------------------------------------------- Demo metinleri (Ajan 5)

export interface DemoCopy {
  heroTitle: string;
  heroSubtitle: string;
  about: string;
  services: { title: string; description: string }[];
  ctaText: string;
}

export const DEMO_COPY_SYSTEM = `Sen bir web tasarım ajansında metin yazarısın. Bir işletme için örnek (demo) internet sitesi metni yazacaksın.
Kurallar:
- Yalnızca verilen bilgileri kullan: işletme adı, sektör, ilçe ve verilmişse hizmetler.
- Yorum, müşteri referansı, sertifika, ödül, kuruluş yılı, fiyat, kampanya, indirim veya rakam UYDURMA.
- İddialı garanti ifadeleri kullanma ("en iyi", "1 numara" gibi).
- Sektör için genel ve doğru hizmet başlıkları kullanabilirsin.
- Türkçe, sade ve profesyonel yaz.
- Yanıtı yalnızca JSON olarak ver:
{"heroTitle": "...", "heroSubtitle": "...", "about": "2-3 cümle", "services": [{"title": "...", "description": "1 cümle"}], "ctaText": "..."}
- 3 ile 6 arası hizmet yaz.`;

export function demoCopyUserPrompt(input: { name: string; sector: string; district: string | null; services: string[] }): string {
  return `İşletme:\n${JSON.stringify(input, null, 2)}`;
}

const FORBIDDEN = /(\d+\s*(yıl|yildir|yıldır|müşteri|proje)|ödül|sertifika|garanti|indirim|kampanya|%\s*\d|\d+\s*tl|en iyi|bir numara|1 numara)/i;

/** Demo metninde doğrulanmamış iddia olup olmadığını kontrol eder (kalite kontrol ajanı da kullanır). */
export function findUnverifiedClaims(copy: DemoCopy): string[] {
  const texts = [copy.heroTitle, copy.heroSubtitle, copy.about, copy.ctaText, ...copy.services.flatMap((s) => [s.title, s.description])];
  return texts.filter((t) => FORBIDDEN.test(t));
}
