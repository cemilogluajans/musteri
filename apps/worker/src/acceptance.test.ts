// Kabul testleri 1, 2, 3, 4, 9 — gerçek PostgreSQL ve Redis üzerinde.
// Dış harita servisi yerine yalnızca testte kullanılan bir sağlayıcı (test double) enjekte edilir.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Queue, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { QUEUES } from '@mk/shared';
import { startWorkers } from './main';
import { planResearch, istanbulToday, chooseSector } from './orchestrator/daily';
import { BusinessDataProvider, PlaceRecord } from './providers/types';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });
const redis = new IORedis(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15', { maxRetriesPerRequest: null });

const queries: string[] = [];

function rec(id: string, name: string, extra: Partial<PlaceRecord> = {}): PlaceRecord {
  return { provider: 'GOOGLE_PLACES', externalId: id, name, address: null, district: null, neighborhood: null, phone: null, website: null, mapsUrl: null, rating: null, reviewCount: null, rankPosition: 1, ...extra };
}

/** Sorgudaki ilçeye göre sabit kayıtlar döner. Kadıköy'de aynı işletme iki farklı sorguda gelir. */
const testProvider: BusinessDataProvider = {
  key: 'GOOGLE_PLACES',
  async search(query: string) {
    queries.push(query);
    if (query.includes('Kadıköy')) {
      return {
        requests: 1,
        records: [
          rec('g-kadikoy-1', 'Pati Dünyası Petshop', { district: 'Kadıköy', phone: '0532 111 22 33', address: 'Moda Cad. No 5, Kadıköy/İstanbul' }),
          rec('g-kadikoy-2', 'Mama Evi', { district: 'Kadıköy', website: 'https://mamaevi.com.tr' }),
        ],
      };
    }
    if (query.includes('Beşiktaş')) {
      // Aynı telefon, farklı platform kimliği: tek profile birleşmeli.
      return { requests: 1, records: [rec('g-besiktas-dup', 'Pati Dünyası', { district: 'Kadıköy', phone: '+90 532 111 2233' })] };
    }
    return { requests: 1, records: [] };
  },
};

let workers: ReturnType<typeof startWorkers>;

beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE research_results, research_jobs, business_contacts, business_sources, businesses, sector_aliases, sectors, districts, provinces, job_queue_logs, system_logs RESTART IDENTITY CASCADE',
  );
  await redis.flushdb();
  await seed(prisma);
  workers = startWorkers({ prisma, redis, providers: async () => testProvider });
}, 60_000);

afterAll(async () => {
  await workers.orchestrator.close();
  await workers.research.close();
  await workers.researchQueue.close();
  await prisma.$disconnect();
  redis.disconnect();
});

describe('Kabul testleri (1. aşama)', () => {
  it('1. Yeni sektör otomatik seçilebiliyor', async () => {
    const s = await chooseSector(prisma, istanbulToday(), 30);
    expect(s).not.toBeNull();
    expect(s!.lastResearchedAt).toBeNull();
  });

  it('2-3. Araştırma görevleri her ilçe için ayrı oluşturuluyor ve tekrar çalıştırmada çoğalmıyor', async () => {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const first = await planResearch(prisma, sector.id, istanbulToday(), 2);
    // Varsayılan aktif iller: İstanbul (39 ilçe, öncelik 1) ve Mersin (13 ilçe, öncelik 2).
    expect(first.created).toBe(52 * 2);
    const districtCount = await prisma.researchJob.groupBy({ by: ['districtId'], where: { sectorId: sector.id } });
    expect(districtCount).toHaveLength(52);
    const mersinJob = await prisma.researchJob.findFirstOrThrow({ where: { sectorId: sector.id, district: { name: 'Tarsus' } } });
    expect(mersinJob.query).toContain('Tarsus Mersin');
    const second = await planResearch(prisma, sector.id, istanbulToday(), 2);
    expect(second.created).toBe(0);
  });

  it('4 ve 9. Kuyruk üzerinden araştırma çalışıyor, mükerrerler birleşiyor, işletme doğru sektöre ekleniyor', async () => {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const orchestrator = new Queue(QUEUES.orchestrator, { connection: redis });
    const events = new QueueEvents(QUEUES.research, { connection: redis });
    await events.waitUntilReady();

    await orchestrator.add('daily-run', { sectorId: sector.id, manual: true, provider: 'GOOGLE_PLACES' });
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      const pending = await prisma.researchJob.count({ where: { sectorId: sector.id, status: { in: ['PENDING', 'RUNNING'] } } });
      if (pending === 0) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    expect(await prisma.researchJob.count({ where: { sectorId: sector.id, status: 'COMPLETED' } })).toBe(104);
    expect(queries.some((q) => q.includes('Adalar'))).toBe(true);

    const businesses = await prisma.business.findMany({ where: { sectorId: sector.id }, include: { sources: true, district: true } });
    // Pati Dünyası: Kadıköy'de iki sorgu + Beşiktaş'ta farklı kimlik → tek profil, iki kaynak.
    const pati = businesses.filter((b) => b.normalizedPhone === '+905321112233');
    expect(pati).toHaveLength(1);
    expect(pati[0].sources.map((s) => s.externalId).sort()).toEqual(['g-besiktas-dup', 'g-kadikoy-1']);
    expect(pati[0].district?.name).toBe('Kadıköy');
    expect(businesses).toHaveLength(2);
    expect(businesses.every((b) => b.sectorId === sector.id)).toBe(true);
    expect(businesses.find((b) => b.name === 'Mama Evi')?.websiteDomain).toBe('mamaevi.com.tr');

    await orchestrator.close();
    await events.close();
  }, 60_000);
});
