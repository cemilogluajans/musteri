-- CreateEnum
CREATE TYPE "OutreachStatus" AS ENUM ('QUEUED', 'OPENED', 'SENT', 'SKIPPED', 'BLOCKED');

-- CreateTable
CREATE TABLE "outreach_items" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "demoId" TEXT,
    "phone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "OutreachStatus" NOT NULL DEFAULT 'QUEUED',
    "priority" INTEGER NOT NULL DEFAULT 100,
    "openedAt" TIMESTAMP(3),
    "openedById" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "skippedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outreach_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "outreach_items_businessId_key" ON "outreach_items"("businessId");

-- CreateIndex
CREATE INDEX "outreach_items_status_priority_createdAt_idx" ON "outreach_items"("status", "priority", "createdAt");

-- CreateIndex
CREATE INDEX "outreach_items_sentAt_idx" ON "outreach_items"("sentAt");

-- AddForeignKey
ALTER TABLE "outreach_items" ADD CONSTRAINT "outreach_items_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

