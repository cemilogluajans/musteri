import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  AutomationController, DistrictsController, HealthController, IntegrationsController,
  OverviewController, ProvincesController, ResearchController, SectorsController,
} from './admin.controller';
import { AuthController } from './auth.controller';
import { OutreachController, SettingsController } from './outreach.controller';
import { WhatsappWebhookController } from './webhooks.controller';
import { BusinessesController } from './businesses.controller';
import { BusinessActionsController, DemosController } from './demos.controller';
import { AuthGuard, CommonModule } from './common';
import { PrismaModule } from './prisma.service';
import { SeoController } from './seo.controller';
import { QueueModule } from './queue.service';

@Module({
  imports: [PrismaModule, QueueModule, CommonModule, ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }])],
  controllers: [
    HealthController, AuthController, BusinessActionsController, BusinessesController, DemosController, SectorsController, ProvincesController, DistrictsController,
    ResearchController, AutomationController, IntegrationsController, OverviewController, OutreachController, SettingsController, WhatsappWebhookController, SeoController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
