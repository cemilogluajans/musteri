-- CreateEnum
CREATE TYPE "SeoAuditKind" AS ENUM ('SITE', 'MAPS', 'SEARCH_CONSOLE');

-- CreateEnum
CREATE TYPE "SeoTaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'DISMISSED');

-- CreateEnum
CREATE TYPE "SeoTaskPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateTable
CREATE TABLE "seo_projects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "gscSiteUrl" TEXT,
    "gbpLocationName" TEXT,
    "gbpAccountName" TEXT,
    "placeId" TEXT,
    "repo" TEXT,
    "city" TEXT,
    "keywords" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastAuditAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seo_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_audits" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "SeoAuditKind" NOT NULL,
    "score" INTEGER,
    "checks" JSONB NOT NULL,
    "metrics" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seo_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_tasks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "SeoAuditKind",
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "SeoTaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "SeoTaskStatus" NOT NULL DEFAULT 'OPEN',
    "isAuto" BOOLEAN NOT NULL DEFAULT true,
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seo_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_metric_snapshots" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "source" "SeoAuditKind" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seo_metric_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_reports" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "period" "ReportPeriod" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "summary" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seo_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "seo_audits_projectId_kind_createdAt_idx" ON "seo_audits"("projectId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "seo_tasks_projectId_status_idx" ON "seo_tasks"("projectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "seo_tasks_projectId_key_key" ON "seo_tasks"("projectId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "seo_metric_snapshots_projectId_source_periodStart_periodEnd_key" ON "seo_metric_snapshots"("projectId", "source", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "seo_reports_projectId_createdAt_idx" ON "seo_reports"("projectId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "seo_reports_projectId_period_periodStart_key" ON "seo_reports"("projectId", "period", "periodStart");

-- AddForeignKey
ALTER TABLE "seo_audits" ADD CONSTRAINT "seo_audits_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "seo_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_tasks" ADD CONSTRAINT "seo_tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "seo_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_metric_snapshots" ADD CONSTRAINT "seo_metric_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "seo_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_reports" ADD CONSTRAINT "seo_reports_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "seo_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Mevcut kurulumlar seed çalıştırmadan SEO otomasyonlarını ve ajanını görsün.
INSERT INTO "automation_settings" ("key", "enabled", "schedule", "updatedAt") VALUES
  ('seo_audit', false, '0 4 * * *', CURRENT_TIMESTAMP),
  ('seo_report', false, '0 8 * * 1', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "ai_agents" ("key", "name", "isEnabled", "permissions", "updatedAt") VALUES
  ('seo_specialist', 'SEO uzmanı', true, ARRAY['seo:read', 'seo:write'], CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
