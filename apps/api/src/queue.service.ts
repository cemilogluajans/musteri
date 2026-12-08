import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { EMERGENCY_STOP_KEY, QUEUES } from '@mk/shared';
import { config } from './config';

@Injectable()
export class QueueService implements OnModuleDestroy {
  readonly redis = new IORedis(config.redisUrl, { maxRetriesPerRequest: null });
  readonly orchestrator = new Queue(QUEUES.orchestrator, { connection: this.redis });
  readonly research = new Queue(QUEUES.research, { connection: this.redis });
  readonly analysis = new Queue(QUEUES.analysis, { connection: this.redis });
  readonly demo = new Queue(QUEUES.demo, { connection: this.redis });
  readonly conversation = new Queue(QUEUES.conversation, { connection: this.redis });
  readonly notify = new Queue(QUEUES.notify, { connection: this.redis });
  readonly seo = new Queue(QUEUES.seo, { connection: this.redis });

  async isStopped(): Promise<boolean> {
    return (await this.redis.get(EMERGENCY_STOP_KEY)) === '1';
  }

  async emergencyStop(): Promise<void> {
    await this.redis.set(EMERGENCY_STOP_KEY, '1');
    await Promise.all([this.orchestrator.pause(), this.research.pause(), this.analysis.pause(), this.demo.pause(), this.conversation.pause(), this.notify.pause(), this.seo.pause()]);
  }

  async resume(): Promise<void> {
    await this.redis.del(EMERGENCY_STOP_KEY);
    await Promise.all([this.orchestrator.resume(), this.research.resume(), this.analysis.resume(), this.demo.resume(), this.conversation.resume(), this.notify.resume(), this.seo.resume()]);
  }

  async counts() {
    const [o, r] = await Promise.all([
      this.orchestrator.getJobCounts('waiting', 'active', 'failed', 'delayed', 'completed'),
      this.research.getJobCounts('waiting', 'active', 'failed', 'delayed', 'completed'),
    ]);
    return { orchestrator: o, research: r };
  }

  async onModuleDestroy() {
    await Promise.all([this.orchestrator.close(), this.research.close(), this.analysis.close(), this.demo.close(), this.conversation.close(), this.notify.close(), this.seo.close()]);
    this.redis.disconnect();
  }
}

@Global()
@Module({ providers: [QueueService], exports: [QueueService] })
export class QueueModule {}
