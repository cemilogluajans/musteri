// WhatsApp webhook olaylarını işler: gelen mesaj, uygulamadan gönderilen mesaj (coexistence yankısı) ve teslim durumları.
import { CustomerStatus, PrismaClient } from '@mk/db';
import { isOptOutMessage, normalizePhone, WaEvent, waIdToE164 } from '@mk/shared';

export interface InboundHooks {
  /** Yapay zekâ cevabı için konuşmayı kuyruğa alır. */
  enqueueReply(conversationId: string, messageId: string): Promise<void>;
  /** Ret onayı mesajı ve bildirimler için. */
  enqueueOptOutConfirm(conversationId: string): Promise<void>;
  notify(kind: string, data: Record<string, unknown>): Promise<void>;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;
// İlk cevapla "Cevap verdi" durumuna geçebilecek durumlar. Daha ileri aşamadaki işletmenin durumu geri alınmaz.
const BEFORE_REPLY: CustomerStatus[] = ['AWAITING_SEND', 'OFFER_SENT', 'MESSAGE_DELIVERED', 'MESSAGE_READ'];
const STATUS_ORDER: Record<string, CustomerStatus> = { delivered: 'MESSAGE_DELIVERED', read: 'MESSAGE_READ' };

async function account(prisma: PrismaClient, e: { phoneNumberId: string; displayPhone: string }) {
  const display = normalizePhone(e.displayPhone) ?? e.displayPhone;
  return prisma.whatsappAccount.upsert({
    where: { phoneNumberId: e.phoneNumberId },
    update: { isConnected: true },
    create: { phoneNumberId: e.phoneNumberId, displayPhone: display, isConnected: true },
  });
}

async function findBusiness(prisma: PrismaClient, phone: string) {
  // Önce bu numaraya teklif gönderilen işletme, yoksa numarası eşleşen ilk kayıt.
  const item = await prisma.outreachItem.findFirst({ where: { phone }, orderBy: { createdAt: 'asc' } });
  if (item) return prisma.business.findUnique({ where: { id: item.businessId } });
  return prisma.business.findFirst({ where: { normalizedPhone: phone }, orderBy: { createdAt: 'asc' } });
}

export async function handleWhatsappEvents(prisma: PrismaClient, events: WaEvent[], hooks: InboundHooks): Promise<{ processed: number; ignored: number }> {
  let processed = 0;
  let ignored = 0;
  for (const e of events) {
    if (e.kind === 'status') {
      const msg = await prisma.whatsappMessage.findUnique({ where: { waMessageId: e.id }, include: { conversation: true } });
      if (!msg) { ignored++; continue; }
      await prisma.whatsappMessage.update({
        where: { id: msg.id },
        data: { status: e.status, ...(e.status === 'delivered' ? { deliveredAt: e.at } : {}), ...(e.status === 'read' ? { readAt: e.at } : {}) },
      });
      const next = STATUS_ORDER[e.status];
      if (next) {
        const allowed: CustomerStatus[] = next === 'MESSAGE_DELIVERED' ? ['OFFER_SENT'] : ['OFFER_SENT', 'MESSAGE_DELIVERED'];
        await prisma.business.updateMany({ where: { id: msg.conversation.businessId, status: { in: allowed } }, data: { status: next } });
      }
      processed++;
      continue;
    }

    const contact = waIdToE164(e.kind === 'inbound' ? e.from : e.to);
    if (await prisma.whatsappMessage.findUnique({ where: { waMessageId: e.id } })) { processed++; continue; } // tekrar gelen webhook
    const business = await findBusiness(prisma, contact);
    if (!business) {
      // Sistemin tanımadığı numaralar (ajansın kendi müşterileri vb.) yapay zekâya verilmez.
      await prisma.systemLog.create({ data: { level: 'info', source: 'whatsapp', message: 'Tanınmayan numaradan mesaj, yok sayıldı', context: { kind: e.kind } } });
      ignored++;
      continue;
    }
    const acc = await account(prisma, e);
    const conv = await prisma.whatsappConversation.upsert({
      where: { accountId_waContact: { accountId: acc.id, waContact: contact } },
      update: {},
      create: { accountId: acc.id, waContact: contact, businessId: business.id },
    });

    if (e.kind === 'echo') {
      // Ajans çalışanı WhatsApp Business uygulamasından yazdı.
      await prisma.whatsappMessage.create({ data: { conversationId: conv.id, waMessageId: e.id, direction: 'OUTBOUND', sender: 'HUMAN', body: e.text, status: 'sent', sentAt: e.at } });
      const item = await prisma.outreachItem.findUnique({ where: { businessId: business.id } });
      if (item && (item.status === 'QUEUED' || item.status === 'OPENED')) {
        // İlk teklif uygulamadan gönderildi: "Gönderdim" demeye gerek kalmadan işaretlenir.
        await prisma.$transaction([
          prisma.outreachItem.update({ where: { id: item.id }, data: { status: 'SENT', sentAt: e.at, openedAt: item.openedAt ?? e.at } }),
          prisma.business.update({ where: { id: business.id }, data: { status: 'OFFER_SENT', firstOfferSentAt: business.firstOfferSentAt ?? e.at } }),
        ]);
      } else if (conv.lastMessageAt) {
        // Konuşma sürerken insan yazdıysa yapay zekâ geri çekilir.
        await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { humanTakeover: true } });
      }
      await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { lastMessageAt: e.at } });
      processed++;
      continue;
    }

    // Gelen mesaj
    const msg = await prisma.whatsappMessage.create({ data: { conversationId: conv.id, waMessageId: e.id, direction: 'INBOUND', sender: 'BUSINESS', body: e.text, sentAt: e.at } });
    await prisma.whatsappConversation.update({ where: { id: conv.id }, data: { lastMessageAt: e.at, windowExpiresAt: new Date(e.at.getTime() + WINDOW_MS) } });
    const hasPermission = await prisma.contactPermission.findFirst({ where: { businessId: business.id, channel: 'WHATSAPP', contact, revokedAt: null } });
    if (!hasPermission) {
      await prisma.contactPermission.create({ data: { businessId: business.id, channel: 'WHATSAPP', contact, basis: 'inbound_message', evidence: e.id } });
    }

    if (isOptOutMessage(e.text)) {
      await prisma.$transaction([
        prisma.optOutRecord.upsert({ where: { contact }, update: {}, create: { contact, businessId: business.id, reason: e.text.slice(0, 300), source: 'whatsapp' } }),
        prisma.business.update({ where: { id: business.id }, data: { status: 'OPTED_OUT' } }),
        prisma.whatsappConversation.update({ where: { id: conv.id }, data: { aiEnabled: false } }),
        prisma.contactPermission.updateMany({ where: { businessId: business.id, channel: 'WHATSAPP', revokedAt: null }, data: { revokedAt: new Date() } }),
      ]);
      await hooks.enqueueOptOutConfirm(conv.id);
      processed++;
      continue;
    }

    if (BEFORE_REPLY.includes(business.status)) {
      await prisma.business.update({ where: { id: business.id }, data: { status: 'REPLIED' } });
      await hooks.notify('first_reply', { businessId: business.id, conversationId: conv.id });
    }
    if (conv.aiEnabled && !conv.humanTakeover && business.status !== 'OPTED_OUT') {
      await hooks.enqueueReply(conv.id, msg.id);
    }
    processed++;
  }
  return { processed, ignored };
}
