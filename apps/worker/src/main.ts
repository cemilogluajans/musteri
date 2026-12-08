// Worker: BullMQ kuyruklarını işler, günlük akışı zamanlar.
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@mk/db';
import { EMERGENCY_STOP_KEY, QUEUES } from '@mk/shared';
import { chooseSector, istanbulToday, planResearch } from './orchestrator/daily';
import { runResearchJob } from './orchestrator/research-job';
import { activeResearchProvider, createProviderFactory, ProviderFactory } from './providers/registry';
import { ProviderNotConfiguredError, RateLimitError } from './providers/types';
import { AiRunner, createAiRunner } from './agents/ai-config';
import { runAnalysis } from './agents/analysis-job';
import { demoSettingsFromEnv, DemoSettings, generateDemo } from './agents/demo-job';
import { Fetcher } from './agents/website-audit';
import { prepareOutreach } from './agents/outreach';
import { createWhatsappSender, runSalesReply, sendOptOutConfirmation, WhatsappSender } from './agents/sales-agent';
import { createTelegramSender, handleNotification, NotifyDeps } from './agents/notify';
import { DistrictFetcher, overpassDistrictFetcher, syncProvinceDistricts } from './providers/osm-districts';

export interface WorkerDeps {
  prisma: PrismaClient;
  redis: IORedis;
  providers: ProviderFactory;
  ai?: AiRunner;
  demoSettings?: DemoSettings;
  fetcher?: Fetcher;
  districtFetcher?: DistrictFetcher;
  whatsappSend?: WhatsappSender;
  telegram?: NotifyDeps['telegram'];
}

export function startWorkers({ prisma, redis, providers, ai = async () => null, demoSettings = demoSettingsFromEnv(), fetcher, districtFetcher = overpassDistrictFetcher(process.env.OVERPASS_URL || undefined),
  whatsappSend = async () => { throw new Error('WhatsApp: yapılandırma bekleniyor'); },
  telegram = { chatIds: async () => [], send: async () => { throw new Error('Telegram: yapılandırma bekleniyor'); } },
}: WorkerDeps) {
  const researchQueue = new Queue(QUEUES.research, { connection: redis });
  const analysisQueue = new Queue(QUEUES.analysis, { connection: redis });
  const demoQueue = new Queue(QUEUES.demo, { connection: redis });
  const notifyQueue = new Queue(QUEUES.notify, { connection: redis });
  const stopped = async () => (await redis.get(EMERGENCY_STOP_KEY)) === '1';

  const log = (level: string, message: string, context?: object) =>
    prisma.systemLog.create({ data: { level, source: 'worker', message, context: context as object | undefined } }).catch(() => undefined);

  const orchestrator = new Worker(
    QUEUES.orchestrator,
    async (job) => {
      if (await stopped()) return { skipped: 'emergency_stop' };
      if (job.name === 'daily-run') {
        const auto = await prisma.automationSetting.findUnique({ where: { key: 'sector_selection' } });
        if (!job.data.manual && !auto?.enabled) return { skipped: 'automation_disabled' };
        const today = istanbulToday();
        const sector = job.data.sectorId
          ? await prisma.sector.findUniqueOrThrow({ where: { id: job.data.sectorId } })
          : await chooseSector(prisma, today, Number(process.env.SECTOR_MIN_DAYS ?? 30));
        if (!sector) {
          await log('warn', 'Araştırılacak uygun sektör bulunamadı');
          return { skipped: 'no_sector' };
        }
        // İlçeleri henüz senkronlanmamış aktif iller için önce ilçe listesini çek.
        const unsynced = await prisma.province.findMany({ where: { isActive: true, districtsSyncedAt: null } });
        for (const p of unsynced) {
          try {
            const r = await syncProvinceDistricts(prisma, p.id, districtFetcher);
            await log('info', `${p.name}: ${r.added} ilçe eklendi`);
          } catch (err) {
            await log('warn', `${p.name}: ilçe senkronu başarısız`, { error: (err as Error).message });
          }
        }
        const providerKey = job.data.provider ?? (await activeResearchProvider(prisma));
        const plan = await planResearch(prisma, sector.id, today, Number(process.env.SECTOR_MAX_ALIASES ?? 2), providerKey, Number(process.env.RESEARCH_MAX_JOBS_PER_DAY ?? 0));
        const researchAuto = await prisma.automationSetting.findUnique({ where: { key: 'research' } });
        if (job.data.manual || researchAuto?.enabled) {
          await researchQueue.addBulk(
            plan.jobIds.map((id) => ({
              name: 'research',
              data: { researchJobId: id },
              opts: { jobId: `research-${id}`, attempts: 3, backoff: { type: 'exponential', delay: 30_000 }, removeOnComplete: 1000, removeOnFail: 5000 },
            })),
          );
        }
        await prisma.automationSetting.update({ where: { key: 'sector_selection' }, data: { lastRunAt: new Date(), lastStatus: `${plan.sectorName}: ${plan.jobIds.length} görev` } });
        await log('info', `Günün sektörü: ${plan.sectorName}`, { jobs: plan.jobIds.length });
        return plan;
      }
      if (job.name === 'pipeline-tick') return pipelineTick();
      if (job.name === 'sync-districts') {
        const r = await syncProvinceDistricts(prisma, job.data.provinceId as string, districtFetcher);
        await log('info', 'İlçe senkronu tamamlandı', { provinceId: job.data.provinceId, ...r });
        return r;
      }
      throw new UnrecoverableError(`Bilinmeyen görev: ${job.name}`);
    },
    { connection: redis, concurrency: 1 },
  );

  const research = new Worker(
    QUEUES.research,
    async (job) => {
      if (await stopped()) throw new Error('Acil durdurma aktif');
      const id = job.data.researchJobId as string;
      try {
        const out = await runResearchJob(prisma, id, providers);
        await prisma.jobQueueLog.create({ data: { queue: QUEUES.research, jobName: job.name, bullJobId: job.id, researchJobId: id, status: 'COMPLETED', attempts: job.attemptsMade + 1 } });
        return out;
      } catch (err) {
        const message = (err as Error).message;
        const final = err instanceof ProviderNotConfiguredError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        await prisma.researchJob.update({ where: { id }, data: { status: final ? 'FAILED' : 'PENDING', error: message } });
        await prisma.jobQueueLog.create({ data: { queue: QUEUES.research, jobName: job.name, bullJobId: job.id, researchJobId: id, status: 'FAILED', attempts: job.attemptsMade + 1, error: message } });
        if (err instanceof ProviderNotConfiguredError) throw new UnrecoverableError(message);
        if (err instanceof RateLimitError) await research.rateLimit(err.retryAfterMs);
        throw err;
      }
    },
    { connection: redis, concurrency: Number(process.env.RESEARCH_CONCURRENCY ?? 2), limiter: { max: 5, duration: 1000 } },
  );

  research.on('failed', (job, err) => void log('error', `Araştırma görevi başarısız: ${err.message}`, { jobId: job?.id }));

  const jobOpts = { attempts: 3, backoff: { type: 'exponential' as const, delay: 30_000 }, removeOnComplete: 1000, removeOnFail: 5000 };

  /** Analiz ve demo aşamalarını otomasyon ayarlarına göre besler. Önceki aşama bitmeden sonraki başlamaz. */
  async function pipelineTick() {
    const settings = await prisma.automationSetting.findMany({ where: { key: { in: ['website_audit', 'demo_generation', 'demo_publish', 'offer_queue'] } } });
    const on = (k: string) => settings.find((s) => s.key === k)?.enabled ?? false;
    let analysis = 0;
    let demos = 0;
    if (on('website_audit')) {
      const rows = await prisma.business.findMany({ where: { status: 'NEW_BUSINESS' }, select: { id: true }, take: 200, orderBy: { createdAt: 'asc' } });
      await analysisQueue.addBulk(rows.map((r) => ({ name: 'analysis', data: { businessId: r.id }, opts: { ...jobOpts, jobId: `analysis-${r.id}` } })));
      analysis = rows.length;
    }
    if (on('demo_generation')) {
      const rows = await prisma.business.findMany({ where: { status: 'ANALYSIS_DONE', demos: { none: { isActive: true, status: { in: ['PUBLISHED', 'DRAFT', 'GENERATING'] } } } }, select: { id: true }, take: 100, orderBy: { updatedAt: 'asc' } });
      await demoQueue.addBulk(rows.map((r) => ({ name: 'demo', data: { businessId: r.id, publish: on('demo_publish') }, opts: { ...jobOpts, jobId: `demo-${r.id}-${Date.now()}` } })));
      demos = rows.length;
    }
    let outreach = 0;
    if (on('offer_queue')) {
      const r = await prepareOutreach(prisma);
      outreach = r.queued;
      if (r.queued) await log('info', `Gönderim kuyruğuna ${r.queued} işletme eklendi`, r.skipped);
    }
    return { analysis, demos, outreach };
  }

  const analysisWorker = new Worker(
    QUEUES.analysis,
    async (job) => {
      if (await stopped()) throw new Error('Acil durdurma aktif');
      const out = await runAnalysis(prisma, job.data.businessId, { fetcher, ai });
      await prisma.automationSetting.update({ where: { key: 'website_audit' }, data: { lastRunAt: new Date(), lastStatus: 'Çalışıyor' } }).catch(() => undefined);
      return out;
    },
    { connection: redis, concurrency: Number(process.env.ANALYSIS_CONCURRENCY ?? 4) },
  );

  const demoWorker = new Worker(
    QUEUES.demo,
    async (job) => {
      if (await stopped()) throw new Error('Acil durdurma aktif');
      const demo = await generateDemo(prisma, job.data.businessId, { ai, settings: demoSettings, publish: job.data.publish });
      await prisma.automationSetting.update({ where: { key: 'demo_generation' }, data: { lastRunAt: new Date(), lastStatus: 'Çalışıyor' } }).catch(() => undefined);
      return { demoId: demo.id, status: demo.status };
    },
    { connection: redis, concurrency: Number(process.env.DEMO_CONCURRENCY ?? 2) },
  );
  for (const w of [analysisWorker, demoWorker]) w.on('failed', (job, err) => void log('error', `${w.name} görevi başarısız: ${err.message}`, { jobId: job?.id }));

  const notifyOpts = { attempts: 5, backoff: { type: 'exponential' as const, delay: 30_000 }, removeOnComplete: 1000, removeOnFail: 5000 };
  const conversationWorker = new Worker(
    QUEUES.conversation,
    async (job) => {
      if (await stopped()) throw new Error('Acil durdurma aktif');
      if (job.name === 'sales-reply') {
        return runSalesReply({
          prisma, ai, send: whatsappSend,
          notify: async (kind, data) => { await notifyQueue.add(kind, data, notifyOpts); },
        }, job.data.conversationId, job.data.messageId);
      }
      if (job.name === 'opt-out-confirm') return sendOptOutConfirmation({ prisma, send: whatsappSend }, job.data.conversationId);
      throw new UnrecoverableError(`Bilinmeyen görev: ${job.name}`);
    },
    { connection: redis, concurrency: 4 },
  );
  const notifyWorker = new Worker(
    QUEUES.notify,
    async (job) => handleNotification({ prisma, telegram }, job.name, job.data),
    { connection: redis, concurrency: 2 },
  );
  for (const w of [conversationWorker, notifyWorker]) w.on('failed', (job, err) => void log('error', `${w.name} görevi başarısız: ${err.message}`, { jobId: job?.id }));

  return { orchestrator, research, researchQueue, analysisWorker, demoWorker, conversationWorker, notifyWorker, analysisQueue, demoQueue, notifyQueue, pipelineTick };
}

/** automation_settings içindeki zamanlamayı BullMQ zamanlayıcısına yansıtır (Europe/Istanbul). */
export async function syncSchedules(prisma: PrismaClient, redis: IORedis) {
  const q = new Queue(QUEUES.orchestrator, { connection: redis });
  const s = await prisma.automationSetting.findUnique({ where: { key: 'sector_selection' } });
  if (s?.enabled && s.schedule) {
    await q.upsertJobScheduler('daily-run', { pattern: s.schedule, tz: 'Europe/Istanbul' }, { name: 'daily-run', data: { manual: false } });
  } else {
    await q.removeJobScheduler('daily-run');
  }
  const daily = await prisma.automationSetting.findUnique({ where: { key: 'telegram_daily' } });
  const nq = new Queue(QUEUES.notify, { connection: redis });
  if (daily?.enabled && daily.schedule) {
    await nq.upsertJobScheduler('daily-report', { pattern: daily.schedule, tz: 'Europe/Istanbul' }, { name: 'daily_report', data: {} });
  } else {
    await nq.removeJobScheduler('daily-report');
  }
  await nq.close();
  // Analiz/demo besleyicisi her 10 dakikada bir çalışır; ayarlar kapalıysa iş yapmaz.
  await q.upsertJobScheduler('pipeline-tick', { every: 10 * 60_000 }, { name: 'pipeline-tick', data: {} });
  await q.close();
}

if (require.main === module) {
  const prisma = new PrismaClient();
  const redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: null });
  const key = process.env.ENCRYPTION_KEY;
  if (!key) throw new Error('ENCRYPTION_KEY ortam değişkeni tanımlı değil');
  startWorkers({
    prisma, redis, providers: createProviderFactory(prisma, key), ai: createAiRunner(prisma, key),
    whatsappSend: createWhatsappSender(prisma, key), telegram: createTelegramSender(prisma, key),
  });
  const sync = () => syncSchedules(prisma, redis).catch((e) => console.error('Zamanlama senkronu hatası', e));
  void sync();
  setInterval(sync, 60_000);
  console.log('Worker çalışıyor');
}
