// Ajan 5 + 6: işletmeye özel demo site üretimi, kalite kontrol ve yayın.
import { randomBytes } from 'crypto';
import { DemoCopy, demoCopyUserPrompt, DEMO_COPY_SYSTEM, findUnverifiedClaims, parseJson } from '@mk/ai';
import { PrismaClient, slugify } from '@mk/db';
import { fallbackCopy, pickLayout, pickPalette, renderDemo, sectorGroup } from '@mk/demo-templates';
import { AiRunner } from './ai-config';
import { browserChecks, staticChecks } from './quality-control';

export interface DemoSettings {
  baseUrl: string; // ör. https://demo.ajans-domain.com
  agency: { name: string; phone: string | null; email: string | null; website: string | null };
  validDays: number;
  autoPublish: boolean;
}

export function demoSettingsFromEnv(): DemoSettings {
  return {
    baseUrl: (process.env.DEMO_BASE_URL ?? 'http://localhost:4100').replace(/\/$/, ''),
    agency: {
      name: process.env.AGENCY_NAME ?? 'Ajans',
      phone: process.env.AGENCY_PHONE || null,
      email: process.env.AGENCY_EMAIL || null,
      website: process.env.AGENCY_WEBSITE || null,
    },
    validDays: Number(process.env.DEMO_VALID_DAYS ?? 60),
    autoPublish: process.env.DEMO_AUTO_PUBLISH === 'true',
  };
}

function isValidCopy(c: DemoCopy | null): c is DemoCopy {
  return !!c && typeof c.heroTitle === 'string' && typeof c.about === 'string' && Array.isArray(c.services) && c.services.length >= 3 &&
    c.services.every((s) => typeof s.title === 'string' && typeof s.description === 'string');
}

export async function generateDemo(prisma: PrismaClient, businessId: string, deps: { ai: AiRunner; settings: DemoSettings; publish?: boolean }) {
  const b = await prisma.business.findUniqueOrThrow({ where: { id: businessId }, include: { sector: true, district: true } });

  // Mükerrer üretim engeli: aktif ve yayında/taslak bir demo varsa onu döndür (yeniden üretim ayrı uç noktadan yapılır).
  const existing = await prisma.demoWebsite.findFirst({ where: { businessId, isActive: true, status: { in: ['PUBLISHED', 'DRAFT', 'GENERATING'] } } });
  if (existing) return existing;

  const group = sectorGroup(b.sector.slug);
  const template = await prisma.demoTemplate.upsert({
    where: { key: `sector-${group}` },
    update: {},
    create: { key: `sector-${group}`, name: `Sektör şablonu: ${group}`, sectorSlugs: [], config: { group } },
  });
  const slug = `${b.sector.slug}/${slugify(b.name).slice(0, 50) || 'isletme'}-${randomBytes(3).toString('hex').slice(0, 5)}`;
  const demo = await prisma.demoWebsite.create({ data: { businessId, templateId: template.id, slug, status: 'GENERATING' } });
  await prisma.business.update({ where: { id: businessId }, data: { status: 'DEMO_IN_PROGRESS' } });

  try {
    // Metin: yapay zekâ varsa kişiselleştirilmiş, yoksa sektöre özel yedek metin. İddia içeren metin reddedilir.
    let copy: DemoCopy = fallbackCopy(b.name, b.sector.name, group, b.district?.name ?? null, b.services);
    let copySource = 'şablon';
    try {
      const r = await deps.ai('web_designer', [
        { role: 'system', content: DEMO_COPY_SYSTEM },
        { role: 'user', content: demoCopyUserPrompt({ name: b.name, sector: b.sector.name, district: b.district?.name ?? null, services: b.services }) },
      ], { maxTokens: 900 });
      const parsed = r ? parseJson<DemoCopy>(r.text) : null;
      if (isValidCopy(parsed) && findUnverifiedClaims(parsed).length === 0) { copy = { ...parsed, services: parsed.services.slice(0, 6) }; copySource = 'yapay zekâ'; }
    } catch { /* yedek metin kullanılır */ }

    const palette = pickPalette(group, b.id);
    const layout = pickLayout(b.id);
    const previewUrl = `${deps.settings.baseUrl}/demo/${slug}`;
    const html = renderDemo({
      businessName: b.name, sectorName: b.sector.name, group, district: b.district?.name ?? null, address: b.address,
      phone: b.normalizedPhone, openingHours: Array.isArray(b.openingHours) ? (b.openingHours as string[]) : null,
      palette, layout, copy, agency: deps.settings.agency, trackingUrl: `${deps.settings.baseUrl}/demo-view/${demo.id}`,
    });

    const qc = staticChecks(html, copy);
    const browser = await browserChecks(html).catch((e) => ({ passed: false, issues: [`tarayıcı kontrolü hatası: ${(e as Error).message}`], checks: {} }));
    const passed = qc.passed && (browser?.passed ?? true);
    const publish = passed && (deps.publish ?? deps.settings.autoPublish);

    const updated = await prisma.demoWebsite.update({
      where: { id: demo.id },
      data: {
        previewUrl,
        content: { html, copy, palette, layout, copySource, qc: { static: qc, browser } } as object,
        status: !passed ? 'FAILED' : publish ? 'PUBLISHED' : 'DRAFT',
        expiresAt: new Date(Date.now() + deps.settings.validDays * 86_400_000),
      },
    });
    await prisma.business.update({ where: { id: businessId }, data: { status: passed ? 'DEMO_READY' : 'ANALYSIS_DONE' } });
    await prisma.businessNote.create({
      data: { businessId, isAi: true, body: passed ? `Demo hazırlandı (${copySource} metni, ${layout} düzen).` : `Demo kalite kontrolden geçemedi: ${[...qc.issues, ...(browser?.issues ?? [])].join(', ')}` },
    });
    return updated;
  } catch (err) {
    await prisma.demoWebsite.update({ where: { id: demo.id }, data: { status: 'FAILED', content: { error: (err as Error).message } } });
    await prisma.business.update({ where: { id: businessId }, data: { status: 'ANALYSIS_DONE' } });
    throw err;
  }
}
