// 81 il desteği: il seed'i, il önceliği, günlük görev sınırı ve OpenStreetMap ilçe senkronu.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { istanbulToday, planResearch } from './orchestrator/daily';
import { buildDistrictQuery, parseDistricts, syncProvinceDistricts } from './providers/osm-districts';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE research_results, research_jobs, business_contacts, business_sources, businesses, districts, provinces RESTART IDENTITY CASCADE');
  await seed(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('81 il', () => {
  it('81 il plaka koduyla yükleniyor, İstanbul ve Mersin varsayılan aktif', async () => {
    expect(await prisma.province.count()).toBe(81);
    const active = await prisma.province.findMany({ where: { isActive: true }, orderBy: { priority: 'asc' } });
    expect(active.map((p) => [p.name, p.plateCode])).toEqual([['İstanbul', 34], ['Mersin', 33]]);
    expect((await prisma.province.findUniqueOrThrow({ where: { plateCode: 1 } })).name).toBe('Adana');
    expect((await prisma.province.findUniqueOrThrow({ where: { plateCode: 81 } })).name).toBe('Düzce');
  });

  it('görev sınırı öncelikli ilden başlar, pasif il ve ilçeler atlanır', async () => {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Çiçekçiler' } });
    await prisma.province.update({ where: { name: 'Mersin' }, data: { priority: 0 } });
    await prisma.district.update({ where: { provinceId_name: { provinceId: (await prisma.province.findUniqueOrThrow({ where: { name: 'Mersin' } })).id, name: 'Mut' } }, data: { isActive: false } });
    const plan = await planResearch(prisma, sector.id, istanbulToday(), 1, 'OSM', 12);
    expect(plan.created).toBe(12);
    const jobs = await prisma.researchJob.findMany({ where: { sectorId: sector.id }, include: { district: { include: { province: true } } } });
    expect(jobs.every((j) => j.district.province.name === 'Mersin')).toBe(true);
    expect(jobs.some((j) => j.district.name === 'Mut')).toBe(false);
    await prisma.province.update({ where: { name: 'Mersin' }, data: { priority: 2 } });
  });

  it('OSM idari sınırlarından ilçe listesi okunuyor ve yeni il senkronlanıyor', async () => {
    expect(buildDistrictQuery('Adana', 'TR-01')).toContain('area["ISO3166-2"="TR-01"]->.il');
    const parsed = parseDistricts([
      { tags: { name: 'Seyhan' }, center: { lat: 37, lon: 35.3 } },
      { tags: { name: 'Çukurova İlçesi' } },
      { tags: { name: 'Seyhan' } },
      { tags: {} },
    ]);
    expect(parsed.map((d) => d.name)).toEqual(['Çukurova', 'Seyhan']);

    const adana = await prisma.province.findUniqueOrThrow({ where: { name: 'Adana' } });
    expect(adana.districtsSyncedAt).toBeNull();
    const fetcher = async (_name: string, iso: string) => (iso === 'TR-01' ? parsed : []);
    expect(await syncProvinceDistricts(prisma, adana.id, fetcher)).toEqual({ added: 2, total: 2 });
    expect(await syncProvinceDistricts(prisma, adana.id, fetcher)).toEqual({ added: 0, total: 2 });
    const after = await prisma.province.findUniqueOrThrow({ where: { id: adana.id }, include: { districts: true } });
    expect(after.districtsSyncedAt).not.toBeNull();
    expect(after.districts.find((d) => d.name === 'Seyhan')?.centerLat).toBe(37);

    // Aynı adlı ilçe farklı illerde olabilir (ör. Merkez).
    const ankara = await prisma.province.findUniqueOrThrow({ where: { name: 'Ankara' } });
    await expect(syncProvinceDistricts(prisma, ankara.id, async () => [])).rejects.toThrow('ilçe bulunamadı');
  });
});
