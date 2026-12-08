import { PrismaClient } from '@prisma/client';
import { scryptSync, randomBytes } from 'crypto';
import { PROVINCES, DEFAULT_ACTIVE_PROVINCES, SEED_DISTRICTS, SECTORS, AUTOMATIONS, AGENTS } from './reference';
import { slugify } from './slugify';

const prisma = new PrismaClient();

function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function seed(client: PrismaClient = prisma): Promise<void> {
  const active = new Map(DEFAULT_ACTIVE_PROVINCES);
  for (const [i, name] of PROVINCES.entries()) {
    const priority = active.get(name);
    await client.province.upsert({
      where: { plateCode: i + 1 },
      update: {},
      create: { name, slug: slugify(name), plateCode: i + 1, isActive: priority !== undefined, priority: priority ?? 100 },
    });
  }
  let districtCount = 0;
  for (const [provinceName, districts] of Object.entries(SEED_DISTRICTS)) {
    const province = await client.province.findUniqueOrThrow({ where: { name: provinceName } });
    for (const name of districts) {
      await client.district.upsert({
        where: { provinceId_name: { provinceId: province.id, name } },
        update: {},
        create: { name, slug: slugify(name), provinceId: province.id, city: provinceName },
      });
      districtCount++;
    }
    await client.province.update({ where: { id: province.id }, data: { districtsSyncedAt: province.districtsSyncedAt ?? new Date() } });
  }
  for (const [name, aliases] of SECTORS) {
    const sector = await client.sector.upsert({ where: { name }, update: {}, create: { name, slug: slugify(name) } });
    for (const alias of aliases) {
      await client.sectorAlias.upsert({
        where: { sectorId_alias: { sectorId: sector.id, alias } },
        update: {},
        create: { sectorId: sector.id, alias },
      });
    }
  }
  for (const [key, , schedule] of AUTOMATIONS) {
    await client.automationSetting.upsert({ where: { key }, update: {}, create: { key, enabled: false, schedule } });
  }
  for (const [key, name, permissions] of AGENTS) {
    await client.aiAgent.upsert({ where: { key }, update: {}, create: { key, name, permissions } });
  }
  const prices: [string, string, number, string, boolean][] = [
    ['website', 'Profesyonel internet sitesi', 15000, 'one_time', false],
    ['ads_setup', 'Google Ads reklam kurulumu', 0, 'one_time', true],
    ['ads_maintenance', 'Reklam bakım hizmeti', 1000, 'monthly', false],
  ];
  for (const [key, label, amount, period, isGift] of prices) {
    await client.pricing.upsert({ where: { key }, update: {}, create: { key, label, amountTry: amount, period, isGift } });
  }
  const roles: [string, string[]][] = [
    ['admin', ['*']],
    ['agent', ['businesses:read', 'outreach:*', 'conversations:*', 'leads:*']],
    ['viewer', ['businesses:read', 'outreach:read', 'conversations:read', 'leads:read', 'reports:read']],
  ];
  for (const [name, permissions] of roles) {
    await client.role.upsert({ where: { name }, update: { permissions }, create: { name, permissions } });
  }
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const admin = await client.role.findUniqueOrThrow({ where: { name: 'admin' } });
    await client.user.upsert({
      where: { email },
      update: {},
      create: { email, name: 'Yönetici', passwordHash: hashPassword(password), roleId: admin.id },
    });
  }
  console.log(`Seed tamam: ${PROVINCES.length} il, ${districtCount} ilçe, ${SECTORS.length} sektör`);
}

if (require.main === module) {
  seed().finally(() => prisma.$disconnect());
}
