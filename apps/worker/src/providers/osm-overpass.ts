// OpenStreetMap (Overpass API) sağlayıcısı: anahtar ve ücret gerektirmez.
// Lisans: ODbL. Veri © OpenStreetMap katkıda bulunanlar; panelde ve dışa aktarımda atıf gösterilir.
// Kapsam Google'a göre daha düşüktür, özellikle telefon ve site bilgisi eksik olabilir.
// Kamuya açık Overpass sunucusu adil kullanım sınırı uygular: görevler tek tek ve aralıklı çalıştırılır.
import { BusinessDataProvider, PlaceRecord, RateLimitError, SearchContext, SearchResult } from './types';

/** Sektör → OSM etiketleri. Eşlemesi olmayan sektörlerde ada göre arama yapılır. */
export const OSM_TAGS: Record<string, string[]> = {
  'erkek-kuaforleri': ['shop=hairdresser'],
  'kadin-kuaforleri': ['shop=hairdresser'],
  'guzellik-salonlari': ['shop=beauty'],
  petshoplar: ['shop=pet'],
  'veteriner-klinikleri': ['amenity=veterinary'],
  'oto-yikamacilar': ['amenity=car_wash'],
  'oto-tamircileri': ['shop=car_repair'],
  lastikciler: ['shop=tyres'],
  'arac-kiralama-firmalari': ['amenity=car_rental'],
  'evden-eve-nakliyat-firmalari': ['office=moving_company'],
  'temizlik-sirketleri': ['shop=dry_cleaning', 'craft=cleaning'],
  cicekciler: ['shop=florist'],
  mobilyacilar: ['shop=furniture'],
  restoranlar: ['amenity=restaurant'],
  kafeler: ['amenity=cafe'],
  pastaneler: ['shop=pastry', 'shop=confectionery'],
  'dugun-salonlari': ['amenity=events_venue'],
  'emlak-ofisleri': ['office=estate_agent'],
  'surucu-kurslari': ['amenity=driving_school'],
  'ozel-egitim-kurumlari': ['amenity=prep_school', 'amenity=language_school'],
  'spor-salonlari': ['leisure=fitness_centre'],
  'pilates-salonlari': ['sport=pilates', 'leisure=fitness_centre'],
  elektrikciler: ['craft=electrician', 'shop=electrical'],
  'su-tesisatcilari': ['craft=plumber'],
  cilingirler: ['shop=locksmith', 'craft=locksmith'],
  'insaat-firmalari': ['office=construction_company'],
  'mimarlik-ofisleri': ['office=architect'],
  'fotograf-studyolari': ['shop=photo', 'craft=photographer'],
  matbaalar: ['shop=copyshop', 'craft=printer'],
  'perde-magazalari': ['shop=curtain'],
  butikler: ['shop=boutique', 'shop=clothes'],
  'turizm-acenteleri': ['shop=travel_agency', 'office=travel_agent'],
  oteller: ['tourism=hotel'],
  pansiyonlar: ['tourism=guest_house', 'tourism=hostel'],
  'bilgisayar-servisleri': ['shop=computer'],
  'telefon-tamircileri': ['shop=mobile_phone'],
};

interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\"]/g, '\\$&');
}

export function provinceIso(plateCode: number): string {
  return `TR-${String(plateCode).padStart(2, '0')}`;
}

/** İl alanı seçicisi: ISO kodu varsa onu kullanır (ad farklılıklarına karşı daha sağlam). */
export function provinceAreaSelector(province: string, iso?: string): string {
  return iso ? `area["ISO3166-2"="${escapeRegex(iso)}"]` : `area["name"="${escapeRegex(province)}"]["admin_level"="4"]`;
}

export function buildOverpassQuery(sectorSlug: string, province: string, district: string, nameTerms: string[], iso?: string): string {
  const tags = OSM_TAGS[sectorSlug];
  const filters = tags?.length
    ? tags.map((t) => { const [k, v] = t.split('='); return `nwr["${k}"="${v}"](area.d);`; })
    : nameTerms.map((n) => `nwr["name"~"${escapeRegex(n)}",i](area.d);`);
  return `[out:json][timeout:90];
${provinceAreaSelector(province, iso)}->.il;
area["name"="${escapeRegex(district)}"]["admin_level"="6"](area.il)->.d;
(${filters.join('')});
out center tags;`;
}

export function mapOsmElement(e: OsmElement, rank: number, district: string, province = 'İstanbul'): PlaceRecord | null {
  const t = e.tags ?? {};
  const name = t.name ?? t['name:tr'];
  if (!name) return null;
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' No:');
  const address = [street, t['addr:neighbourhood'] ?? t['addr:suburb'], t['addr:district'] ?? district, province].filter(Boolean).join(', ');
  return {
    provider: 'OSM',
    externalId: `${e.type}/${e.id}`,
    name,
    address: street ? address : null,
    district: t['addr:district'] ?? district,
    neighborhood: t['addr:neighbourhood'] ?? t['addr:suburb'] ?? null,
    phone: t.phone ?? t['contact:phone'] ?? t.mobile ?? t['contact:mobile'] ?? null,
    website: t.website ?? t['contact:website'] ?? null,
    mapsUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`,
    rating: null,
    reviewCount: null,
    rankPosition: rank,
    email: t.email ?? t['contact:email'] ?? null,
    openingHours: t.opening_hours ?? null,
  };
}

export class OsmOverpassProvider implements BusinessDataProvider {
  readonly key = 'OSM' as const;

  constructor(private endpoint = 'https://overpass-api.de/api/interpreter', private fetchImpl: typeof fetch = fetch) {}

  async search(_query: string, ctx?: SearchContext): Promise<SearchResult> {
    if (!ctx) throw new Error('OSM araması sektör ve ilçe bilgisi gerektirir');
    const body = new URLSearchParams({ data: buildOverpassQuery(ctx.sectorSlug, ctx.province, ctx.district, ctx.nameTerms, ctx.provinceIso) });
    const res = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'musteri-kazanim/1.0 (business research)' },
      body,
    });
    if (res.status === 429 || res.status === 504) throw new RateLimitError(120_000);
    if (!res.ok) throw new Error(`Overpass ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { elements?: OsmElement[] };
    const records = (data.elements ?? [])
      .map((e, i) => mapOsmElement(e, i + 1, ctx.district, ctx.province))
      .filter((r): r is PlaceRecord => !!r);
    return { records, requests: 1 };
  }
}
