// Gönderim kuyruğu hazırlığı: demosu yayında olan, uygun işletmeler için WhatsApp mesajını hazırlar.
// Mesajı sistem göndermez; ajans çalışanı panelden WhatsApp'ı açıp kendisi gönderir.
import { PrismaClient } from '@mk/db';
import { buildOfferMessage, isMobilePhone, isOfferEligible } from '@mk/shared';

export interface PrepareResult {
  queued: number;
  skipped: Record<string, number>;
}

export async function prepareOutreach(prisma: PrismaClient, agencyName = process.env.AGENCY_NAME || 'Ajans', limit = 200): Promise<PrepareResult> {
  const now = new Date();
  const rows = await prisma.business.findMany({
    where: { status: 'DEMO_READY', firstOfferSentAt: null, outreach: null },
    include: {
      sector: { select: { name: true } },
      demos: { where: { isActive: true, status: 'PUBLISHED', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { updatedAt: 'asc' },
    take: limit,
  });
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => { skipped[reason] = (skipped[reason] ?? 0) + 1; };
  let queued = 0;
  for (const b of rows) {
    const demo = b.demos[0];
    if (!demo?.previewUrl) { skip('demo_not_published'); continue; }
    if (!b.normalizedPhone || !isMobilePhone(b.normalizedPhone)) { skip('no_mobile_phone'); continue; }
    if (!isOfferEligible(b.analysisClasses)) { skip('not_eligible'); continue; }
    if (await prisma.optOutRecord.findUnique({ where: { contact: b.normalizedPhone } })) {
      await prisma.business.update({ where: { id: b.id }, data: { status: 'OPTED_OUT' } });
      skip('opted_out');
      continue;
    }
    // Aynı numara başka bir işletme kaydıyla zaten kuyrukta veya gönderilmişse ikinci kez yazılmaz.
    if (await prisma.outreachItem.findFirst({ where: { phone: b.normalizedPhone } })) { skip('phone_already_contacted'); continue; }
    const body = buildOfferMessage({ businessName: b.name, sectorName: b.sector.name, analysisClasses: b.analysisClasses, demoUrl: demo.previewUrl, agencyName });
    // Sitesi olmayan veya çalışmayan işletmeler önce gösterilir.
    const priority = b.analysisClasses.includes('NO_WEBSITE') || b.analysisClasses.includes('WEBSITE_DOWN') ? 10 : 50;
    await prisma.$transaction([
      prisma.outreachItem.create({ data: { businessId: b.id, demoId: demo.id, phone: b.normalizedPhone, body, priority } }),
      prisma.business.update({ where: { id: b.id }, data: { status: 'AWAITING_SEND' } }),
    ]);
    queued++;
  }
  return { queued, skipped };
}
