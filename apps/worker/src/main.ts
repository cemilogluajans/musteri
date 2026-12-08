// Worker: BullMQ kuyruklarını işler, günlük akışı zamanlar.
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@mk/db';
import { EMERGENCY_STOP_KEY, QUEUES } from '@mk/shared';
import { chooseSector, istanbulToday, planResearch } from './orchestrator/daily';
import { runResearchJob } from './orchestrator/research-job';
import { createProviderFactory, ProviderFactory } from './providers/registry';
import { ProviderNotConfiguredError, RateLimitError } from './providers/types';

export interface WorkerDeps {
  prisma: PrismaClient;
  redis: IORedis;
  providers: ProviderFactory;
}

export function startWorkers({ prisma, redis, providers }: WorkerDeps) {
  const researchQueue = new Queue(QUEUES.research, { connection: redis });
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
        const plan = await planResearch(prisma, sector.id, today, Number(process.env.SECTOR_MAX_ALIASES ?? 2));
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
  return { orchestrator, research, researchQueue };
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
  await q.close();
}

if (require.main === module) {
  const prisma = new PrismaClient();
  const redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: null });
  const key = process.env.ENCRYPTION_KEY;
  if (!key) throw new Error('ENCRYPTION_KEY ortam değişkeni tanımlı değil');
  startWorkers({ prisma, redis, providers: createProviderFactory(prisma, key) });
  const sync = () => syncSchedules(prisma, redis).catch((e) => console.error('Zamanlama senkronu hatası', e));
  void sync();
  setInterval(sync, 60_000);
  console.log('Worker çalışıyor');
}
