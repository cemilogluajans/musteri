// Günlük akış: sektör seçimi (Ajan 1) ve ilçe bazlı araştırma görevlerinin oluşturulması.
import { PrismaClient } from '@mk/db';
import { selectSector } from '@mk/shared';

export function istanbulToday(now = new Date()): Date {
  const ymd = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  return new Date(`${ymd}T00:00:00Z`);
}

export interface PlannedRun {
  sectorId: string;
  sectorName: string;
  jobIds: string[];
  created: number;
}

export async function chooseSector(prisma: PrismaClient, today: Date, minDaysBetween: number) {
  const sectors = await prisma.sector.findMany();
  return selectSector(sectors, { today, minDaysBetween });
}

/**
 * Seçilen sektör için 39 ilçenin her birinde, sektör adı ve takma adlarıyla araştırma görevleri oluşturur.
 * Benzersiz kısıt sayesinde aynı gün ikinci çalıştırma yeni görev üretmez.
 */
export async function planResearch(prisma: PrismaClient, sectorId: string, runDate: Date, maxAliases = 2, provider: 'GOOGLE_PLACES' | 'OSM' = 'GOOGLE_PLACES'): Promise<PlannedRun> {
  const sector = await prisma.sector.findUniqueOrThrow({ where: { id: sectorId }, include: { aliases: true } });
  const districts = await prisma.district.findMany({ orderBy: { name: 'asc' } });
  const terms = [...new Set(sector.aliases.map((a) => a.alias))].slice(0, maxAliases);
  if (!terms.length) terms.push(sector.name.toLocaleLowerCase('tr'));

  // OSM etiket tabanlı arar: ilçe başına tek görev yeterli. Google metin araması: ilçe × arama terimi.
  const data = provider === 'OSM'
    ? districts.map((d) => ({ sectorId, districtId: d.id, query: `${sector.name} ${d.name} İstanbul`, provider, runDate }))
    : districts.flatMap((d) => terms.map((t) => ({ sectorId, districtId: d.id, query: `${t} ${d.name} İstanbul`, provider, runDate })));
  const res = await prisma.researchJob.createMany({ data, skipDuplicates: true });
  const jobs = await prisma.researchJob.findMany({ where: { sectorId, runDate, status: { in: ['PENDING', 'FAILED'] } }, select: { id: true } });
  await prisma.sector.update({ where: { id: sectorId }, data: { lastResearchedAt: new Date() } });
  return { sectorId, sectorName: sector.name, jobIds: jobs.map((j) => j.id), created: res.count };
}
