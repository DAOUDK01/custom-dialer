-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateTable
CREATE TABLE "closers" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254),
    "userId" UUID,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'America/New_York',
    "weeklyHours" JSONB NOT NULL DEFAULT '[]',
    "meetingMinutes" INTEGER NOT NULL DEFAULT 30,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "closers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "closerId" UUID NOT NULL,
    "bookedById" UUID,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "prospectTimezone" VARCHAR(64) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "notes" VARCHAR(5000),
    "meetingUrl" VARCHAR(500),
    "cancelReason" VARCHAR(500),
    "rescheduledCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "closers_id_companyId_key" ON "closers"("id", "companyId");

-- CreateIndex
CREATE INDEX "appointments_companyId_startsAt_idx" ON "appointments"("companyId", "startsAt");

-- CreateIndex
CREATE INDEX "appointments_closerId_startsAt_idx" ON "appointments"("closerId", "startsAt");

-- CreateIndex
CREATE INDEX "appointments_leadId_idx" ON "appointments"("leadId");

-- AddForeignKey
ALTER TABLE "closers" ADD CONSTRAINT "closers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_leadId_companyId_fkey" FOREIGN KEY ("leadId", "companyId") REFERENCES "leads"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_closerId_companyId_fkey" FOREIGN KEY ("closerId", "companyId") REFERENCES "closers"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- No double bookings: a closer's scheduled appointments may not overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist ("closerId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE ("status" = 'SCHEDULED');
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_ends_after_start" CHECK ("endsAt" > "startsAt");
