-- 81 il desteği: provinces tablosu, ilçeler ile işletmeler ile ilişkilendirilir.

-- CreateTable
CREATE TABLE "provinces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plateCode" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "districtsSyncedAt" TIMESTAMP(3),

    CONSTRAINT "provinces_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provinces_name_key" ON "provinces"("name");
CREATE UNIQUE INDEX "provinces_slug_key" ON "provinces"("slug");
CREATE UNIQUE INDEX "provinces_plateCode_key" ON "provinces"("plateCode");
CREATE INDEX "provinces_isActive_priority_idx" ON "provinces"("isActive", "priority");

-- Mevcut ilçeler İstanbul'a aittir: İstanbul'u önce ekle (aktif, öncelik 1).
INSERT INTO "provinces" ("id", "name", "slug", "plateCode", "isActive", "priority", "districtsSyncedAt")
VALUES ('prov_istanbul', 'İstanbul', 'istanbul', 34, true, 1, CURRENT_TIMESTAMP);

-- Districts
DROP INDEX "districts_name_key";
DROP INDEX "districts_slug_key";

ALTER TABLE "districts" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "provinceId" TEXT;

UPDATE "districts" SET "provinceId" = 'prov_istanbul' WHERE "provinceId" IS NULL;

ALTER TABLE "districts" ALTER COLUMN "provinceId" SET NOT NULL;

CREATE UNIQUE INDEX "districts_provinceId_name_key" ON "districts"("provinceId", "name");
CREATE UNIQUE INDEX "districts_provinceId_slug_key" ON "districts"("provinceId", "slug");

ALTER TABLE "districts" ADD CONSTRAINT "districts_provinceId_fkey" FOREIGN KEY ("provinceId") REFERENCES "provinces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Businesses
ALTER TABLE "businesses" ADD COLUMN "provinceId" TEXT;

UPDATE "businesses" b SET "provinceId" = d."provinceId"
FROM "districts" d WHERE b."districtId" = d."id";

CREATE INDEX "businesses_provinceId_idx" ON "businesses"("provinceId");

ALTER TABLE "businesses" ADD CONSTRAINT "businesses_provinceId_fkey" FOREIGN KEY ("provinceId") REFERENCES "provinces"("id") ON DELETE SET NULL ON UPDATE CASCADE;
