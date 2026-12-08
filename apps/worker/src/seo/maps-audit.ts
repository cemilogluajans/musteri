// Google Haritalar (Business Profile) profil analizi. Veri kaynağı: bağlı Google hesabı üzerinden Business Profile API,
// yoksa Places API (yalnızca herkese açık alanlar; yorum yanıtı, gönderi ve doğrulama bilgisi gelmez).
import { BusinessProfileClient, GbpLocation, PlaceDetails } from '@mk/shared';
import { hostOf, normalizePhoneDigits, SeoCheck } from './checks';

export interface MapsProfile {
  source: 'business_profile' | 'places';
  title: string | null;
  description: string | null; // yalnızca Business Profile (işletme sahibinin yazdığı)
  primaryCategory: string | null;
  additionalCategories: number | null;
  phone: string | null;
  website: string | null;
  hasHours: boolean;
  hasSpecialHours: boolean | null;
  photoCount: number | null;
  rating: number | null;
  reviewCount: number | null;
  unansweredReviews: number | null; // son 50 yorumdan yanıtsız olanlar
  latestPostAt: string | null | undefined; // undefined: bilinmiyor
  verified: boolean | null;
  open: boolean | null;
  mapsUri: string | null;
}

export function profileFromPlace(p: PlaceDetails): MapsProfile {
  return {
    source: 'places',
    title: p.displayName?.text ?? null,
    description: null,
    primaryCategory: p.primaryTypeDisplayName?.text ?? null,
    additionalCategories: null,
    phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber ?? null,
    website: p.websiteUri ?? null,
    hasHours: !!p.regularOpeningHours?.periods?.length,
    hasSpecialHours: null,
    photoCount: p.photos ? p.photos.length : null, // Places en fazla 10 fotoğraf döndürür
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? null,
    unansweredReviews: null,
    latestPostAt: undefined,
    verified: null,
    open: p.businessStatus ? p.businessStatus === 'OPERATIONAL' : null,
    mapsUri: p.googleMapsUri ?? null,
  };
}

export async function profileFromBusinessProfile(client: BusinessProfileClient, account: string | null, location: string): Promise<MapsProfile> {
  const loc: GbpLocation = await client.getLocation(location);
  let rating: number | null = null;
  let reviewCount: number | null = null;
  let unanswered: number | null = null;
  let photoCount: number | null = null;
  let latestPostAt: string | null | undefined;
  if (account) {
    // v4 uç noktaları ayrı erişim onayı isteyebilir; hata verirse ilgili alan "bilinmiyor" kalır.
    try {
      const r = await client.reviews(account, location);
      rating = r.averageRating ?? null;
      reviewCount = r.totalReviewCount ?? r.reviews.length;
      unanswered = r.reviews.filter((x) => !x.reviewReply).length;
    } catch { /* bilinmiyor */ }
    try { photoCount = await client.mediaCount(account, location); } catch { /* bilinmiyor */ }
    try { latestPostAt = await client.latestPostAt(account, location); } catch { latestPostAt = undefined; }
  }
  return {
    source: 'business_profile',
    title: loc.title ?? null,
    description: loc.profile?.description ?? '',
    primaryCategory: loc.categories?.primaryCategory?.displayName ?? null,
    additionalCategories: loc.categories?.additionalCategories?.length ?? 0,
    phone: loc.phoneNumbers?.primaryPhone ?? null,
    website: loc.websiteUri ?? null,
    hasHours: !!loc.regularHours?.periods?.length,
    hasSpecialHours: !!loc.specialHours?.specialHourPeriods?.length,
    photoCount,
    rating,
    reviewCount,
    unansweredReviews: unanswered,
    latestPostAt,
    verified: loc.metadata?.hasVoiceOfMerchant ?? null,
    open: loc.openInfo?.status ? loc.openInfo.status === 'OPEN' : null,
    mapsUri: loc.metadata?.mapsUri ?? null,
  };
}

/** Saf fonksiyon: profil verisinden kontroller. Bilinmeyen (null) alanlar için kontrol üretilmez. */
export function mapsChecks(p: MapsProfile, ctx: { projectWebsite?: string | null; sitePhones?: string[]; now?: Date } = {}): SeoCheck[] {
  const now = ctx.now ?? new Date();
  const checks: SeoCheck[] = [];
  const add = (x: SeoCheck) => checks.push(x);

  if (p.verified !== null) add({ key: 'maps.verified', ok: p.verified, severity: 'high', title: 'Harita profili doğrulanmamış', fix: 'Business Profile panelinden doğrulamayı tamamlayın; doğrulanmamış profil aramalarda zayıf görünür ve düzenlenemez.' });
  if (p.open !== null) add({ key: 'maps.open', ok: p.open, severity: 'high', title: 'Profil kapalı veya geçici olarak kapalı görünüyor', fix: 'İşletme açıksa profildeki durumu "Açık" olarak güncelleyin.' });
  add({ key: 'maps.category', ok: !!p.primaryCategory, severity: 'high', title: 'Ana kategori seçilmemiş', fix: 'En spesifik ana kategoriyi seçin (ör. "Kuaför" yerine "Kadın kuaförü" uygunsa onu).' });
  if (p.additionalCategories !== null) add({ key: 'maps.additional_categories', ok: p.additionalCategories > 0, severity: 'low', title: 'Ek kategori yok', detail: `${p.additionalCategories} ek kategori`, fix: 'Sunduğunuz diğer hizmetlere uyan 2-5 ek kategori ekleyin.' });
  if (p.description !== null) add({ key: 'maps.description', ok: p.description.length >= 250, severity: 'medium', title: 'İşletme açıklaması eksik veya kısa', detail: `${p.description.length} karakter`, fix: 'Hizmetleri, hizmet verilen bölgeleri ve öne çıkan özellikleri anlatan 400-750 karakterlik bir açıklama yazın.' });
  add({ key: 'maps.phone', ok: !!p.phone, severity: 'high', title: 'Profilde telefon numarası yok', fix: 'Profile işletmenin ana telefon numarasını ekleyin.' });
  add({ key: 'maps.website', ok: !!p.website, severity: 'high', title: 'Profilde internet sitesi bağlantısı yok', fix: 'Profile internet sitenizin adresini ekleyin.' });
  if (p.website && ctx.projectWebsite) {
    const same = hostOf(p.website) === hostOf(ctx.projectWebsite);
    add({ key: 'maps.website_match', ok: same, severity: 'medium', title: 'Profildeki site adresi projedeki siteden farklı', detail: `${p.website} ≠ ${ctx.projectWebsite}`, fix: 'Profildeki internet sitesi alanını doğru adresle güncelleyin.' });
  }
  if (p.phone && ctx.sitePhones?.length) {
    const ph = normalizePhoneDigits(p.phone);
    add({ key: 'maps.nap_phone', ok: !!ph && ctx.sitePhones.includes(ph), severity: 'medium', title: 'Sitedeki telefon numarası harita profilindekiyle aynı değil', detail: `Profil: ${p.phone}`, fix: 'Ad, adres ve telefon (NAP) her yerde birebir aynı olmalı; sitedeki veya profildeki numarayı eşitleyin.' });
  }
  add({ key: 'maps.hours', ok: p.hasHours, severity: 'high', title: 'Çalışma saatleri girilmemiş', fix: 'Haftalık çalışma saatlerini girin.' });
  if (p.hasSpecialHours !== null) add({ key: 'maps.special_hours', ok: p.hasSpecialHours, severity: 'low', title: 'Özel gün/tatil saatleri girilmemiş', fix: 'Yaklaşan resmi tatiller için özel çalışma saatlerini ekleyin.' });
  if (p.photoCount !== null) {
    const enough = p.source === 'places' ? p.photoCount >= 10 : p.photoCount >= 15;
    add({ key: 'maps.photos', ok: enough, severity: 'medium', title: 'Profilde yeterli fotoğraf yok', detail: `${p.photoCount} fotoğraf${p.source === 'places' ? ' (Places en fazla 10 gösterir)' : ''}`, fix: 'Logo, kapak, dış cephe, iç mekân, ekip ve iş örneklerinden en az 15 fotoğraf ekleyin; her hafta 1-2 yeni fotoğraf yükleyin.' });
  }
  if (p.reviewCount !== null) add({ key: 'maps.reviews_count', ok: p.reviewCount >= 30, severity: 'medium', title: 'Yorum sayısı düşük', detail: `${p.reviewCount} yorum`, fix: 'Memnun müşterilere yorum bağlantısını (QR kod, WhatsApp mesajı) düzenli olarak gönderin; hedef ayda en az 5 yeni yorum.' });
  if (p.rating !== null) add({ key: 'maps.rating', ok: p.rating >= 4.3, severity: p.rating < 4 ? 'high' : 'medium', title: 'Ortalama puan düşük', detail: `${p.rating.toFixed(1)} puan`, fix: 'Olumsuz yorumlara kibar ve çözüm odaklı yanıt verin, memnun müşterilerden yorum isteyin.' });
  if (p.unansweredReviews !== null) add({ key: 'maps.review_replies', ok: p.unansweredReviews === 0, severity: 'medium', title: 'Yanıtlanmamış yorumlar var', detail: `Son yorumlardan ${p.unansweredReviews} tanesi yanıtsız`, fix: 'Tüm yorumlara 48 saat içinde yanıt verin; yanıtlarda hizmet ve bölge adını doğal şekilde geçirin.' });
  if (p.latestPostAt !== undefined) {
    const days = p.latestPostAt ? (now.getTime() - new Date(p.latestPostAt).getTime()) / 86_400_000 : Infinity;
    add({ key: 'maps.posts', ok: days <= 14, severity: 'medium', title: 'Son 14 günde profil gönderisi paylaşılmamış', detail: p.latestPostAt ? `Son gönderi ${Math.floor(days)} gün önce` : 'Hiç gönderi yok', fix: 'Haftada en az bir gönderi (kampanya, iş örneği, duyuru) paylaşın.' });
  }
  return checks;
}
