// Ajan 2 + 3: işletme kaydını havuza ekler, mükerrerleri tek profilde birleştirir.
import { DataProvider, Prisma, PrismaClient } from '@mk/db';
import { ExistingBusiness, extractDomain, findMatch, normalizeName, normalizePhone } from '@mk/shared';
import { PlaceRecord } from '../providers/types';

const GOOGLE_CACHE_DAYS = 30;

export interface IngestContext {
  sectorId: string;
  provinceId?: string;
  fallbackDistrictId: string;
  districtsByName: Map<string, string>;
}

export interface IngestOutcome {
  businessId: string;
  isNew: boolean;
}

function districtKey(name: string): string {
  return normalizeName(name);
}

export function buildDistrictMap(districts: { id: string; name: string }[]): Map<string, string> {
  return new Map(districts.map((d) => [districtKey(d.name), d.id]));
}

function resolveDistrict(rec: PlaceRecord, ctx: IngestContext): string {
  if (rec.district) {
    const id = ctx.districtsByName.get(districtKey(rec.district));
    if (id) return id;
  }
  if (rec.address) {
    for (const [key, id] of ctx.districtsByName) {
      if (normalizeName(rec.address).includes(key)) return id;
    }
  }
  return ctx.fallbackDistrictId;
}

async function candidates(tx: Prisma.TransactionClient, rec: PlaceRecord, phone: string | null, domain: string | null, districtId: string, name: string): Promise<ExistingBusiness[]> {
  const rows = await tx.business.findMany({
    where: {
      OR: [
        { sources: { some: { provider: rec.provider as DataProvider, externalId: rec.externalId } } },
        ...(phone ? [{ normalizedPhone: phone }] : []),
        ...(domain ? [{ websiteDomain: domain }] : []),
        { districtId, normalizedName: { contains: name.split(' ')[0] ?? name } },
      ],
    },
    include: { sources: { select: { provider: true, externalId: true } } },
    take: 50,
  });
  return rows.map((b) => ({
    id: b.id,
    normalizedName: b.normalizedName,
    normalizedPhone: b.normalizedPhone,
    websiteDomain: b.websiteDomain,
    address: b.address,
    districtId: b.districtId,
    sourceKeys: b.sources.map((s) => `${s.provider}:${s.externalId}`),
  }));
}

export async function ingestRecord(prisma: PrismaClient, rec: PlaceRecord, ctx: IngestContext): Promise<IngestOutcome> {
  const phone = normalizePhone(rec.phone);
  const domain = extractDomain(rec.website);
  const name = normalizeName(rec.name);
  const districtId = resolveDistrict(rec, ctx);
  const cachedUntil = rec.provider === 'GOOGLE_PLACES' ? new Date(Date.now() + GOOGLE_CACHE_DAYS * 86_400_000) : null;

  return prisma.$transaction(async (tx) => {
    // Paralel görevler aynı işletmeyi aynı anda eklemesin: eşleştirme anahtarlarına göre kilitle (sıralı, kilitlenmesiz).
    const lockKeys = [
      `src:${rec.provider}:${rec.externalId}`,
      phone ? `phone:${phone}` : null,
      domain ? `domain:${domain}` : null,
      `name:${districtId}:${name.split(' ')[0] ?? name}`,
    ].filter((k): k is string => !!k).sort();
    for (const k of lockKeys) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`;

    const existing = await candidates(tx, rec, phone, domain, districtId, name);
    const match = findMatch(
      { provider: rec.provider, externalId: rec.externalId, name: rec.name, phone: rec.phone, website: rec.website, address: rec.address, districtId },
      existing,
    );

    let businessId: string;
    let isNew = false;
    if (match) {
      businessId = match.businessId;
      const current = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
      // Yalnızca boş alanları doldur; mevcut bilgiyi tahminle ezme.
      await tx.business.update({
        where: { id: businessId },
        data: {
          normalizedPhone: current.normalizedPhone ?? phone,
          websiteUrl: current.websiteUrl ?? rec.website,
          websiteDomain: current.websiteDomain ?? domain,
          address: current.address ?? rec.address,
          neighborhood: current.neighborhood ?? rec.neighborhood,
          districtId: current.districtId ?? districtId,
          provinceId: current.provinceId ?? ctx.provinceId,
          openingHours: current.openingHours ?? (rec.openingHours ? [rec.openingHours] : undefined),
          lastCheckedAt: new Date(),
        },
      });
    } else {
      const created = await tx.business.create({
        data: {
          name: rec.name,
          normalizedName: name,
          sectorId: ctx.sectorId,
          districtId,
          provinceId: ctx.provinceId,
          neighborhood: rec.neighborhood,
          address: rec.address,
          normalizedPhone: phone,
          websiteUrl: rec.website,
          websiteDomain: domain,
          openingHours: rec.openingHours ? [rec.openingHours] : undefined,
          status: 'NEW_BUSINESS',
          lastCheckedAt: new Date(),
        },
      });
      businessId = created.id;
      isNew = true;
    }

    await tx.businessSource.upsert({
      where: { provider_externalId: { provider: rec.provider as DataProvider, externalId: rec.externalId } },
      update: { businessId, mapsUrl: rec.mapsUrl, rating: rec.rating, reviewCount: rec.reviewCount, cachedUntil, fetchedAt: new Date() },
      create: { businessId, provider: rec.provider as DataProvider, externalId: rec.externalId, mapsUrl: rec.mapsUrl, rating: rec.rating, reviewCount: rec.reviewCount, cachedUntil },
    });

    if (phone) {
      await tx.businessContact.upsert({
        where: { businessId_channel_value: { businessId, channel: 'PHONE', value: phone } },
        update: {},
        create: { businessId, channel: 'PHONE', value: phone, source: rec.provider as DataProvider, isWhatsapp: phone.startsWith('+905') ? null : false },
      });
    }
    if (rec.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rec.email)) {
      await tx.businessContact.upsert({
        where: { businessId_channel_value: { businessId, channel: 'EMAIL', value: rec.email.toLowerCase() } },
        update: {},
        create: { businessId, channel: 'EMAIL', value: rec.email.toLowerCase(), source: rec.provider as DataProvider },
      });
    }
    return { businessId, isNew };
  });
}
