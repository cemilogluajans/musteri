import { PrismaClient } from '@mk/db';
import { buildDistrictMap, ingestRecord } from '../agents/ingest';
import { ProviderFactory } from '../providers/registry';
import { provinceIso } from '../providers/osm-overpass';

export interface ResearchJobOutcome {
  status: 'COMPLETED' | 'SKIPPED';
  results: number;
  newCount: number;
  duplicateCount: number;
}

/** Tek bir araştırma görevini çalıştırır. Tamamlanmış görev tekrar çalışmaz (idempotent). */
export async function runResearchJob(prisma: PrismaClient, jobId: string, providers: ProviderFactory): Promise<ResearchJobOutcome> {
  const job = await prisma.researchJob.findUniqueOrThrow({ where: { id: jobId }, include: { sector: { include: { aliases: true } }, district: { include: { province: true } } } });
  if (job.status === 'COMPLETED') return { status: 'SKIPPED', results: job.resultCount, newCount: job.newCount, duplicateCount: job.duplicateCount };

  await prisma.researchJob.update({ where: { id: jobId }, data: { status: 'RUNNING', startedAt: new Date(), attempts: { increment: 1 } } });
  const provider = await providers(job.provider);
  const { records } = await provider.search(job.query, {
    sectorSlug: job.sector.slug,
    province: job.district.province.name,
    provinceIso: provinceIso(job.district.province.plateCode),
    district: job.district.name,
    nameTerms: [job.sector.name, ...job.sector.aliases.map((a) => a.alias)],
  });

  // İlçe adı eşleştirmesi yalnızca görevin ilindeki ilçelerle yapılır (farklı illerde aynı adlı ilçeler var).
  const districts = await prisma.district.findMany({ where: { provinceId: job.district.provinceId }, select: { id: true, name: true } });
  const ctx = { sectorId: job.sectorId, provinceId: job.district.provinceId, fallbackDistrictId: job.districtId, districtsByName: buildDistrictMap(districts) };

  let newCount = 0;
  let duplicateCount = 0;
  for (const rec of records) {
    if (!rec.name) continue;
    const { businessId, isNew } = await ingestRecord(prisma, rec, ctx);
    isNew ? newCount++ : duplicateCount++;
    await prisma.researchResult.upsert({
      where: { jobId_provider_externalId: { jobId, provider: rec.provider, externalId: rec.externalId } },
      update: { businessId, rankPosition: rec.rankPosition },
      create: { jobId, provider: rec.provider, externalId: rec.externalId, businessId, isNew, rankPosition: rec.rankPosition },
    });
  }

  await prisma.researchJob.update({
    where: { id: jobId },
    data: { status: 'COMPLETED', finishedAt: new Date(), resultCount: records.length, newCount, duplicateCount, error: null },
  });
  await prisma.sector.update({ where: { id: job.sectorId }, data: { businessesFound: await prisma.business.count({ where: { sectorId: job.sectorId } }) } });
  return { status: 'COMPLETED', results: records.length, newCount, duplicateCount };
}
