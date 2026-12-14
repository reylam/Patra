-- AlterEnum
ALTER TYPE "ReportSource" ADD VALUE IF NOT EXISTS 'PUBLIC_REPORT';

-- DropForeignKey
ALTER TABLE "ViolationReport" DROP CONSTRAINT IF EXISTS "ViolationReport_cameraId_fkey";

-- AlterTable
ALTER TABLE "ViolationReport"
ALTER COLUMN "cameraId" DROP NOT NULL,
ADD COLUMN IF NOT EXISTS "reporterName" TEXT,
ADD COLUMN IF NOT EXISTS "reporterContact" TEXT,
ADD COLUMN IF NOT EXISTS "reporterNotes" TEXT,
ADD COLUMN IF NOT EXISTS "gpsAccuracyMeters" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "capturedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "photoSha256" TEXT;

-- AddForeignKey
ALTER TABLE "ViolationReport"
ADD CONSTRAINT "ViolationReport_cameraId_fkey"
FOREIGN KEY ("cameraId") REFERENCES "CctvCamera"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ViolationReport_regionId_source_createdAt_idx"
ON "ViolationReport"("regionId", "source", "createdAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ViolationReport_photoSha256_idx"
ON "ViolationReport"("photoSha256");
