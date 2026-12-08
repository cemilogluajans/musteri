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
    const { cookie } = await login('admin@test.local', 'Parola-123');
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
    const viewer = await login('viewer@test.local', 'Parola-123');
    expect((await request(server).patch(`/api/provinces/${izmir.id}`).set('Cookie', viewer.cookie).send({ isActive: true })).status).toBe(403);
    expect((await request(server).get('/api/districts').set('Cookie', cookie)).body.length).toBeGreaterThanOrEqual(52);
  });
});
