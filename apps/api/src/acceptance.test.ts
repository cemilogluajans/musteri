// Kabul testi 22 (yetkisiz kullanıcılar engelleniyor mu?) ve panel uç noktaları — gerçek veri tabanıyla.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://mk:mk@localhost:5432/mk_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/14';
process.env.JWT_SECRET = 'test-jwt-secret-test-jwt-secret-1234';
process.env.ENCRYPTION_KEY = 'test-encryption-key-test-encryption-key';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { authenticator } from 'otplib';
import { PrismaClient } from '@mk/db';
import { seed } from '@mk/db/dist/seed';
import { hashPassword } from '@mk/shared';
// Nest DI dekoratör meta verisi gerektirir; bu yüzden derlenmiş çıktı test edilir.
import { createApp } from '../dist/main';

const prisma = new PrismaClient();
let app: INestApplication;
let server: ReturnType<INestApplication['getHttpServer']>;

async function login(email: string, password: string) {
  const res = await request(server).post('/api/auth/login').send({ email, password });
  return { res, cookie: res.headers['set-cookie'] as unknown as string[] };
}

// Giriş uç noktası dakikada 10 istekle sınırlı; başarılı oturumlar tekrar kullanılır.
const sessions = new Map<string, string[]>();
async function session(email: string) {
  if (!sessions.has(email)) sessions.set(email, (await login(email, 'Parola-123')).cookie);
  return sessions.get(email)!;
}

beforeAll(async () => {
  await seed(prisma);
  const admin = await prisma.role.findUniqueOrThrow({ where: { name: 'admin' } });
  const viewer = await prisma.role.findUniqueOrThrow({ where: { name: 'viewer' } });
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany({ where: { email: { in: ['admin@test.local', 'viewer@test.local'] } } });
  await prisma.user.create({ data: { email: 'admin@test.local', name: 'Admin', passwordHash: hashPassword('Parola-123'), roleId: admin.id } });
  await prisma.user.create({ data: { email: 'viewer@test.local', name: 'Viewer', passwordHash: hashPassword('Parola-123'), roleId: viewer.id } });
  app = await createApp();
  await app.init();
  server = app.getHttpServer();
}, 60_000);

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('22. Yetkisiz kullanıcılar engelleniyor', () => {
  it('girişsiz istek 401 alır', async () => {
    for (const path of ['/api/businesses', '/api/overview', '/api/automation', '/api/integrations', '/api/auth/me']) {
      expect((await request(server).get(path)).status).toBe(401);
    }
  });

  it('sahte veya bozuk oturum çerezi 401 alır', async () => {
    const res = await request(server).get('/api/businesses').set('Cookie', 'mk_session=bozuk.token.degeri');
    expect(res.status).toBe(401);
  });

  it('yanlış parola 401 alır ve denetim kaydına yazılır', async () => {
    const { res } = await login('admin@test.local', 'yanlis');
    expect(res.status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: 'login_failed' } })).toBeGreaterThan(0);
  });

  it('görüntüleyici rolü yönetici işlemlerini yapamaz (403)', async () => {
    const { cookie } = await login('viewer@test.local', 'Parola-123');
    expect((await request(server).get('/api/businesses').set('Cookie', cookie)).status).toBe(200);
    expect((await request(server).post('/api/automation/emergency-stop').set('Cookie', cookie)).status).toBe(403);
    expect((await request(server).patch('/api/integrations/telegram').set('Cookie', cookie).send({ botToken: 'x' })).status).toBe(403);
  });

  it('2FA açık kullanıcı kod girmeden panele erişemez', async () => {
    const { cookie } = await login('admin@test.local', 'Parola-123');
    const setup = await request(server).post('/api/auth/2fa/setup').set('Cookie', cookie);
    expect(setup.status).toBe(201);
    const secret = setup.body.secret as string;
    expect((await request(server).post('/api/auth/2fa/enable').set('Cookie', cookie).send({ code: authenticator.generate(secret) })).status).toBe(200);

    const second = await login('admin@test.local', 'Parola-123');
    expect(second.res.body).toEqual({ requires2fa: true });
    expect((await request(server).get('/api/businesses').set('Cookie', second.cookie)).status).toBe(401);
    const verify = await request(server).post('/api/auth/2fa/verify').set('Cookie', second.cookie).send({ code: authenticator.generate(secret) });
    expect(verify.status).toBe(200);
    const full = verify.headers['set-cookie'] as unknown as string[];
    expect((await request(server).get('/api/businesses').set('Cookie', full)).status).toBe(200);
  });
});

describe('Panel uç noktaları', () => {
  it('entegrasyonlar anahtar girilmeden "Yapılandırma bekleniyor" görünür ve anahtar geri okunmaz', async () => {
    await prisma.user.update({ where: { email: 'admin@test.local' }, data: { totpEnabled: false } });
    const { cookie } = await login('admin@test.local', 'Parola-123');
    await prisma.integrationSetting.deleteMany();
    const list = await request(server).get('/api/integrations').set('Cookie', cookie);
    expect(list.body.filter((i: { key: string }) => i.key !== 'osm').every((i: { status: string }) => i.status === 'Yapılandırma bekleniyor')).toBe(true);
    expect(list.body.find((i: { key: string }) => i.key === 'osm').status).toContain('anahtar gerekmez');
    await request(server).patch('/api/integrations/telegram').set('Cookie', cookie).send({ botToken: 'gizli-token-123' }).expect(200);
    const after = await request(server).get('/api/integrations').set('Cookie', cookie);
    expect(JSON.stringify(after.body)).not.toContain('gizli-token-123');
    const row = await prisma.integrationSetting.findUniqueOrThrow({ where: { key: 'telegram' } });
    expect(row.valueEnc).not.toContain('gizli-token-123');
  });

  it('otomasyonlar varsayılan olarak kapalı ve acil durdurma çalışıyor', async () => {
    const { cookie } = await login('admin@test.local', 'Parola-123');
    const list = await request(server).get('/api/automation').set('Cookie', cookie);
    expect(list.body.items.length).toBe(12);
    await request(server).post('/api/automation/emergency-stop').set('Cookie', cookie).expect(200);
    expect((await request(server).get('/api/automation').set('Cookie', cookie)).body.emergencyStop).toBe(true);
    const run = await request(server).post('/api/research/run').set('Cookie', cookie).send({});
    expect(run.body.queued).toBe(false);
    await request(server).post('/api/automation/resume').set('Cookie', cookie).expect(200);
  });

  it('CSV dışa aktarım Google puan ve harita alanlarını içermez', async () => {
    const { cookie } = await login('admin@test.local', 'Parola-123');
    const res = await request(server).get('/api/businesses/export?format=csv').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const header = res.text.split('\n')[0];
    expect(header).toContain('İşletme adı');
    expect(header).not.toMatch(/puan|yorum|harita/i);
  });

  it('81 il listeleniyor, il açılınca ilçe senkronu kuyruğa giriyor, görüntüleyici il değiştiremez', async () => {
    const cookie = await session('admin@test.local');
    const list = await request(server).get('/api/provinces').set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(81);
    expect(list.body[0]).toMatchObject({ name: 'İstanbul', isActive: true });
    const izmir = list.body.find((p: { name: string }) => p.name === 'İzmir');
    const res = await request(server).patch(`/api/provinces/${izmir.id}`).set('Cookie', cookie).send({ isActive: true, priority: 3 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isActive: true, priority: 3 });
    const { Queue } = await import('bullmq');
    const IORedis = (await import('ioredis')).default;
    const conn = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
    const q = new Queue('orchestrator', { connection: conn });
    const jobs = await q.getJobs(['waiting', 'delayed', 'active', 'paused']);
    await q.obliterate({ force: true });
    await q.close();
    conn.disconnect();
    expect(jobs.some((j: { name: string; data: { provinceId?: string } }) => j.name === 'sync-districts' && j.data.provinceId === izmir.id)).toBe(true);
    await request(server).patch(`/api/provinces/${izmir.id}`).set('Cookie', cookie).send({ isActive: false, priority: 100 });
    const viewerCookie = await session('viewer@test.local');
    expect((await request(server).patch(`/api/provinces/${izmir.id}`).set('Cookie', viewerCookie).send({ isActive: true })).status).toBe(403);
    expect((await request(server).get('/api/districts').set('Cookie', cookie)).body.length).toBeGreaterThanOrEqual(52);
  });
});

describe('Gönderilecekler (yarı otomatik WhatsApp)', () => {
  let cookie: string[];
  let viewerCookie: string[];
  beforeAll(async () => {
    cookie = await session('admin@test.local');
    viewerCookie = await session('viewer@test.local');
  });
  async function item(phone: string) {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const b = await prisma.business.create({ data: { name: `Test ${phone}`, normalizedName: 'test', sectorId: sector.id, normalizedPhone: phone, status: 'AWAITING_SEND' } });
    return prisma.outreachItem.create({ data: { businessId: b.id, phone, body: `Merhaba\nhttps://demo.example/x\n${'Bu tür mesajlar almak istemezseniz "RET" yazmanız yeterli, bir daha yazmayız.'}` } });
  }

  it('wa.me bağlantısı verir, günlük sınırı uygular, gönderildi onayı durumu günceller', async () => {
    await prisma.whatsappConversation.deleteMany();
    await prisma.outreachItem.deleteMany();
    await prisma.optOutRecord.deleteMany();
    await prisma.business.deleteMany({ where: { OR: [{ name: { startsWith: 'WA +' } }, { name: { startsWith: 'Test +' } }] } });
    expect((await request(server).patch('/api/settings/outreach').set('Cookie', cookie).send({ dailyCap: 2, sendStartHour: 0, sendEndHour: 24 })).status).toBe(200);
    const [a, b, c] = [await item('+905329990001'), await item('+905329990002'), await item('+905329990003')];

    const open = await request(server).post(`/api/outreach/${a.id}/open`).set('Cookie', cookie);
    expect(open.status).toBe(200);
    expect(open.body.waUrl).toMatch(/^https:\/\/wa\.me\/905329990001\?text=Merhaba/);
    // Tekrar açmak sınırdan düşmez.
    expect((await request(server).post(`/api/outreach/${a.id}/open`).set('Cookie', cookie)).status).toBe(200);
    expect((await request(server).post(`/api/outreach/${b.id}/open`).set('Cookie', cookie)).status).toBe(200);
    const blocked = await request(server).post(`/api/outreach/${c.id}/open`).set('Cookie', cookie);
    expect(blocked.status).toBe(429);

    // Açılıp gönderilmeyen geri alınınca yer açılır.
    expect((await request(server).post(`/api/outreach/${b.id}/cancel`).set('Cookie', cookie)).status).toBe(200);
    expect((await request(server).post(`/api/outreach/${c.id}/open`).set('Cookie', cookie)).status).toBe(200);

    const sent = await request(server).post(`/api/outreach/${a.id}/sent`).set('Cookie', cookie);
    expect(sent.status).toBe(200);
    const biz = await prisma.business.findUniqueOrThrow({ where: { id: a.businessId } });
    expect(biz.status).toBe('OFFER_SENT');
    expect(biz.firstOfferSentAt).not.toBeNull();
    expect((await request(server).post(`/api/outreach/${a.id}/open`).set('Cookie', cookie)).status).toBe(409);

    const list = await request(server).get('/api/outreach?status=QUEUED').set('Cookie', cookie);
    expect(list.body.today).toMatchObject({ used: 2, cap: 2, remaining: 0 });
  });

  it('ret kaydı olan numaraya WhatsApp açılmaz; mesajdan ret satırı ve fiyat çıkarılamaz', async () => {
    await request(server).patch('/api/settings/outreach').set('Cookie', cookie).send({ dailyCap: 50, sendStartHour: 0, sendEndHour: 24 });
    const x = await item('+905329990009');
    expect((await request(server).patch(`/api/outreach/${x.id}`).set('Cookie', cookie).send({ body: 'Merhaba, size özel site hazırladık, bakmak ister misiniz?' })).status).toBe(400);
    expect((await request(server).patch(`/api/outreach/${x.id}`).set('Cookie', cookie).send({ body: `${x.body}\nSadece 15000 TL` })).status).toBe(400);
    expect((await request(server).post(`/api/outreach/${x.id}/opt-out`).set('Cookie', cookie).send({ reason: 'Telefonda istemedi' })).status).toBe(200);
    expect(await prisma.optOutRecord.count({ where: { contact: '+905329990009' } })).toBe(1);
    expect((await request(server).post(`/api/outreach/${x.id}/open`).set('Cookie', cookie)).status).toBe(409);

    expect((await request(server).get('/api/outreach').set('Cookie', viewerCookie)).status).toBe(200);
    expect((await request(server).post(`/api/outreach/${x.id}/skip`).set('Cookie', viewerCookie)).status).toBe(403);
    expect((await request(server).patch('/api/settings/outreach').set('Cookie', viewerCookie).send({ dailyCap: 5, sendStartHour: 9, sendEndHour: 18 })).status).toBe(403);
  });
});

describe('10-12. WhatsApp webhook', () => {
  const APP_SECRET = 'test-app-secret';
  let cookie: string[];
  beforeAll(async () => {
    await prisma.whatsappConversation.deleteMany();
    await prisma.whatsappAccount.deleteMany();
    await prisma.outreachItem.deleteMany();
    await prisma.optOutRecord.deleteMany();
    await prisma.business.deleteMany({ where: { name: { startsWith: 'WA +' } } });
    cookie = await session('admin@test.local');
    await request(server).patch('/api/integrations/whatsapp').set('Cookie', cookie)
      .send({ accessToken: 'tok', phoneNumberId: '111', appSecret: APP_SECRET, verifyToken: 'dogrula-123' });
  });

  async function post(payload: unknown, secret = APP_SECRET) {
    const { createHmac } = await import('crypto');
    const body = JSON.stringify(payload);
    const sig = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    return request(server).post('/api/webhooks/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sig).send(body);
  }
  const wrap = (field: string, value: Record<string, unknown>) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '905320000000', phone_number_id: '111' }, ...value } }] }],
  });
  const inbound = (from: string, id: string, text: string) => wrap('messages', { contacts: [{ wa_id: from, profile: { name: 'Ali' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] });

  async function business(phone: string) {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    const b = await prisma.business.create({ data: { name: `WA ${phone}`, normalizedName: 'wa', sectorId: sector.id, normalizedPhone: phone, status: 'AWAITING_SEND' } });
    const item = await prisma.outreachItem.create({ data: { businessId: b.id, phone, body: 'Merhaba', status: 'OPENED', openedAt: new Date() } });
    return { b, item };
  }

  it('abonelik doğrulaması yalnızca doğru anahtarla geçer', async () => {
    const ok = await request(server).get('/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=dogrula-123&hub.challenge=42');
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('42');
    expect((await request(server).get('/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=yanlis&hub.challenge=42')).status).toBe(403);
  });

  it('imzası geçersiz istek reddedilir', async () => {
    expect((await post(inbound('905321230000', 'wamid.x', 'Merhaba'), 'yanlis-anahtar')).status).toBe(403);
    expect((await request(server).post('/api/webhooks/whatsapp').send(inbound('905321230000', 'wamid.y', 'x'))).status).toBe(403);
  });

  it('uygulamadan gönderilen ilk teklif otomatik "gönderildi" olur, teslim ve okundu durumları işlenir, cevap yapay zekâ kuyruğuna girer', async () => {
    const { b, item } = await business('+905321230001');
    const echo = wrap('smb_message_echoes', { message_echoes: [{ from: '905320000000', to: '905321230001', id: 'wamid.echo1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Merhaba' } }] });
    expect((await post(echo)).status).toBe(200);
    expect((await prisma.outreachItem.findUniqueOrThrow({ where: { id: item.id } })).status).toBe('SENT');
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('OFFER_SENT');

    await post(wrap('messages', { statuses: [{ id: 'wamid.echo1', status: 'read', timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: '905321230001' }] }));
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('MESSAGE_READ');

    const r = await post(inbound('905321230001', 'wamid.in1', 'Merhaba, fiyat nedir?'));
    expect(r.body).toMatchObject({ processed: 1 });
    // Aynı webhook ikinci kez gelirse çoğaltmaz.
    await post(inbound('905321230001', 'wamid.in1', 'Merhaba, fiyat nedir?'));
    const conv = await prisma.whatsappConversation.findFirstOrThrow({ where: { businessId: b.id }, include: { messages: true } });
    expect(conv.messages).toHaveLength(2);
    expect(conv.windowExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('REPLIED');
    expect(await prisma.contactPermission.count({ where: { businessId: b.id, basis: 'inbound_message' } })).toBe(1);

    const { Queue } = await import('bullmq');
    const IORedis = (await import('ioredis')).default;
    const conn = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
    const q = new Queue('conversation', { connection: conn });
    const jobs = await q.getJobs(['waiting', 'delayed', 'paused']);
    expect(jobs.some((j) => j.name === 'sales-reply' && j.data.conversationId === conv.id)).toBe(true);
    await q.obliterate({ force: true });
    await q.close();
    conn.disconnect();
  });

  it('13. "RET" yazan işletme kalıcı olarak engellenir ve yapay zekâ kapanır', async () => {
    const { b } = await business('+905321230002');
    await post(inbound('905321230002', 'wamid.in2', 'RET'));
    expect(await prisma.optOutRecord.count({ where: { contact: '+905321230002' } })).toBe(1);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('OPTED_OUT');
    const conv = await prisma.whatsappConversation.findFirstOrThrow({ where: { businessId: b.id } });
    expect(conv.aiEnabled).toBe(false);
  });

  it('tanınmayan numaradan gelen mesaj yapay zekâya verilmez', async () => {
    const r = await post(inbound('905559999999', 'wamid.unknown', 'Merhaba'));
    expect(r.body).toMatchObject({ processed: 0, ignored: 1 });
  });
});

describe('Konuşmalar, lead ve fiyat uç noktaları', () => {
  let cookie: string[];
  let viewerCookie: string[];
  beforeAll(async () => {
    cookie = await session('admin@test.local');
    viewerCookie = await session('viewer@test.local');
  });

  async function setup(phone: string) {
    const sector = await prisma.sector.findUniqueOrThrow({ where: { name: 'Petshoplar' } });
    await prisma.sale.deleteMany({ where: { lead: { business: { name: `Lead ${phone}` } } } });
    await prisma.telegramNotification.deleteMany({ where: { lead: { business: { name: `Lead ${phone}` } } } });
    await prisma.optOutRecord.deleteMany({ where: { contact: phone } });
    await prisma.business.deleteMany({ where: { name: `Lead ${phone}` } });
    await prisma.optOutRecord.deleteMany({ where: { contact: phone } });
    const b = await prisma.business.create({ data: { name: `Lead ${phone}`, normalizedName: 'lead', sectorId: sector.id, normalizedPhone: phone, status: 'WANTS_CALL' } });
    const acc = await prisma.whatsappAccount.upsert({ where: { phoneNumberId: 'api-test' }, update: {}, create: { phoneNumberId: 'api-test', displayPhone: '+905320000099' } });
    const conv = await prisma.whatsappConversation.create({ data: { businessId: b.id, accountId: acc.id, waContact: phone, windowExpiresAt: new Date(Date.now() - 1000) } });
    const lead = await prisma.lead.create({ data: { businessId: b.id, summary: 'Aranmak istiyor', callbacks: { create: { preferredAt: 'Yarın' } } } });
    return { b, conv, lead };
  }

  it('insan devralma açılıp kapanır, pencere kapalıyken mesaj gönderilmez, ret kaydında yapay zekâ açılamaz', async () => {
    const { conv } = await setup('+905321118001');
    expect((await request(server).patch(`/api/conversations/${conv.id}`).set('Cookie', cookie).send({ humanTakeover: true })).body.humanTakeover).toBe(true);
    const closed = await request(server).post(`/api/conversations/${conv.id}/messages`).set('Cookie', cookie).send({ text: 'Merhaba' });
    expect(closed.status).toBe(409);
    await prisma.optOutRecord.create({ data: { contact: '+905321118001', source: 'test' } });
    expect((await request(server).patch(`/api/conversations/${conv.id}`).set('Cookie', cookie).send({ aiEnabled: true })).status).toBe(409);
    expect((await request(server).get(`/api/conversations/${conv.id}`).set('Cookie', viewerCookie)).status).toBe(200);
    expect((await request(server).patch(`/api/conversations/${conv.id}`).set('Cookie', viewerCookie).send({ humanTakeover: false })).status).toBe(403);
  });

  it('lead "arandı" ve "satış oldu" işaretlenir', async () => {
    const { b, lead } = await setup('+905321118002');
    expect((await request(server).post(`/api/leads/${lead.id}/called`).set('Cookie', cookie)).status).toBe(200);
    const l = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id }, include: { callbacks: true } });
    expect(l.isCalled).toBe(true);
    expect(l.callbacks[0].completedAt).not.toBeNull();
    await request(server).post(`/api/leads/${lead.id}/won`).set('Cookie', cookie);
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('SALE_WON');
    expect((await request(server).post(`/api/leads/${lead.id}/sil`).set('Cookie', cookie)).status).toBe(400);
  });

  it('Telegram butonları yalnızca doğru gizli anahtar ve izinli sohbetten işlenir', async () => {
    const { lead } = await setup('+905321118003');
    await request(server).patch('/api/integrations/telegram').set('Cookie', cookie).send({ botToken: '123:abc', allowedChatIds: '1001, 1002' });
    const { telegramWebhookSecret } = await import('@mk/shared');
    const secret = telegramWebhookSecret('123:abc', process.env.ENCRYPTION_KEY!);
    const cb = (chat: number) => ({ callback_query: { id: 'q1', data: `called:${lead.id}`, from: { id: 5, first_name: 'Ayşe' }, message: { message_id: 9, chat: { id: chat } } } });
    expect((await request(server).post('/api/webhooks/telegram').send(cb(1001))).status).toBe(403);
    expect((await request(server).post('/api/webhooks/telegram').set('X-Telegram-Bot-Api-Secret-Token', secret).send(cb(9999))).status).toBe(200);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).isCalled).toBe(false);
    expect((await request(server).post('/api/webhooks/telegram').set('X-Telegram-Bot-Api-Secret-Token', secret).send(cb(1001))).status).toBe(200);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).isCalled).toBe(true);
  });

  it('fiyatları yalnızca yönetici değiştirir', async () => {
    expect((await request(server).get('/api/pricing').set('Cookie', viewerCookie)).body).toHaveLength(3);
    expect((await request(server).patch('/api/pricing/website').set('Cookie', viewerCookie).send({ amountTry: 1 })).status).toBe(403);
    const ok = await request(server).patch('/api/pricing/website').set('Cookie', cookie).send({ amountTry: 15000 });
    expect(ok.status).toBe(200);
  });
});
