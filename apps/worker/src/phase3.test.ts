// 3. aşama: gönderim kuyruğu hazırlığı.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { OPT_OUT_LINE } from '@mk/shared';
import { prepareOutreach } from './agents/outreach';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });

beforeAll(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE outreach_items, opt_out_records, demo_websites, business_notes, business_contacts, business_sources, research_results, businesses RESTART IDENTITY CASCADE');
  await seed(prisma);
});
afterAll(async () => { await prisma.$disconnect(); });

async function make(name: string, phone: string | null, classes: string[], publish = true) {
  const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
  const b = await prisma.business.create({
    data: { name, normalizedName: name.toLowerCase(), sectorId: sector.id, normalizedPhone: phone, status: 'DEMO_READY', analysisClasses: classes as never },
  });
  await prisma.demoWebsite.create({ data: { businessId: b.id, slug: `petshoplar/${b.id}`, previewUrl: `https://demo.example/demo/petshoplar/${b.id}`, status: publish ? 'PUBLISHED' : 'DRAFT' } });
  return b;
}

describe('Gönderim kuyruğu', () => {
  it('sadece yayında demosu, cep telefonu ve uygun analizi olan, ret kaydı olmayan işletmeler kuyruğa girer', async () => {
    const ok = await make('Sitesiz Pet', '+905321110001', ['NO_WEBSITE']);
    const mobile2 = await make('Yavaş Pet', '+905321110002', ['POOR_MOBILE']);
    await make('Sabit Hat Pet', '+902161110003', ['NO_WEBSITE']);
    await make('Güçlü Pet', '+905321110004', ['STRONG_DIGITAL']);
    await make('Taslak Pet', '+905321110005', ['NO_WEBSITE'], false);
    const opted = await make('Ret Pet', '+905321110006', ['NO_WEBSITE']);
    await prisma.optOutRecord.create({ data: { contact: '+905321110006', source: 'test' } });

    const r = await prepareOutreach(prisma, 'Cemiloğlu Ajans');
    expect(r.queued).toBe(2);
    expect(r.skipped).toMatchObject({ no_mobile_phone: 1, not_eligible: 1, demo_not_published: 1, opted_out: 1 });

    const items = await prisma.outreachItem.findMany({ orderBy: { priority: 'asc' } });
    expect(items.map((i) => i.businessId)).toEqual([ok.id, mobile2.id]);
    expect(items[0].body).toContain('Sitesiz Pet');
    expect(items[0].body).toContain(`https://demo.example/demo/petshoplar/${ok.id}`);
    expect(items[0].body).toContain(OPT_OUT_LINE);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: ok.id } })).status).toBe('AWAITING_SEND');
    expect((await prisma.business.findUniqueOrThrow({ where: { id: opted.id } })).status).toBe('OPTED_OUT');

    // Tekrar çalıştırmak çoğaltmaz.
    expect((await prepareOutreach(prisma, 'Cemiloğlu Ajans')).queued).toBe(0);
  });

  it('aynı numaraya ikinci işletme kaydı üzerinden tekrar yazılmaz', async () => {
    await make('Sitesiz Pet Şube', '+905321110001', ['NO_WEBSITE']);
    const r = await prepareOutreach(prisma, 'Cemiloğlu Ajans');
    expect(r.queued).toBe(0);
    expect(r.skipped.phone_already_contacted).toBe(1);
  });
});
