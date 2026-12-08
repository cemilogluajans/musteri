// İlçe senkronu: bir ilin ilçelerini OpenStreetMap idari sınırlarından (admin_level=6) okur.
import { PrismaClient, slugify } from '@mk/db';
import { provinceAreaSelector, provinceIso } from './osm-overpass';
import { RateLimitError } from './types';

export interface DistrictInfo {
  name: string;
  lat: number | null;
  lng: number | null;
}

export type DistrictFetcher = (province: string, iso: string) => Promise<DistrictInfo[]>;

export function buildDistrictQuery(province: string, iso: string): string {
  return `[out:json][timeout:60];
${provinceAreaSelector(province, iso)}->.il;
rel(area.il)["boundary"="administrative"]["admin_level"="6"];
out tags center;`;
}

interface OsmRel {
  tags?: Record<string, string>;
  center?: { lat: number; lon: number };
}

export function parseDistricts(elements: OsmRel[]): DistrictInfo[] {
  const seen = new Map<string, DistrictInfo>();
  for (const e of elements) {
    const raw = e.tags?.['name:tr'] ?? e.tags?.name;
    if (!raw) continue;
    // "Akdeniz İlçesi" gibi ekleri temizle.
    const name = raw.replace(/\s+(İlçesi|ilçesi|Merkez İlçesi)$/u, '').trim();
    if (!name || seen.has(name)) continue;
    seen.set(name, { name, lat: e.center?.lat ?? null, lng: e.center?.lon ?? null });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

export function overpassDistrictFetcher(endpoint = 'https://overpass-api.de/api/interpreter', fetchImpl: typeof fetch = fetch): DistrictFetcher {
  return async (province, iso) => {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'musteri-kazanim/1.0 (district sync)' },
      body: new URLSearchParams({ data: buildDistrictQuery(province, iso) }),
    });
    if (res.status === 429 || res.status === 504) throw new RateLimitError(120_000);
    if (!res.ok) throw new Error(`Overpass ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { elements?: OsmRel[] };
    return parseDistricts(data.elements ?? []);
  };
}

/** İlin ilçelerini ekler (var olanlara dokunmaz). Boş sonuç hata sayılır, mevcut veri korunur. */
export async function syncProvinceDistricts(prisma: PrismaClient, provinceId: string, fetchDistricts: DistrictFetcher): Promise<{ added: number; total: number }> {
  const province = await prisma.province.findUniqueOrThrow({ where: { id: provinceId } });
  const list = await fetchDistricts(province.name, provinceIso(province.plateCode));
  if (!list.length) throw new Error(`${province.name}: OpenStreetMap'ten ilçe bulunamadı`);
  let added = 0;
  for (const d of list) {
    const existing = await prisma.district.findUnique({ where: { provinceId_name: { provinceId, name: d.name } } });
    if (existing) continue;
    await prisma.district.create({
      data: { provinceId, name: d.name, slug: slugify(d.name), city: province.name, centerLat: d.lat, centerLng: d.lng },
    });
    added++;
  }
  await prisma.province.update({ where: { id: provinceId }, data: { districtsSyncedAt: new Date() } });
  return { added, total: list.length };
}
