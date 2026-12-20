-- CreateEnum
CREATE TYPE "CallDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('INITIATED', 'RINGING', 'ANSWERED', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "calls" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "leadId" UUID,
    "campaignId" UUID,
    "direction" "CallDirection" NOT NULL DEFAULT 'OUTBOUND',
    "fromNumber" VARCHAR(20),
    "toNumber" VARCHAR(20) NOT NULL,
    "providerCallId" VARCHAR(120),
    "status" "CallStatus" NOT NULL DEFAULT 'INITIATED',
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "outcome" "CallOutcome",
    "notes" VARCHAR(5000),
    "recordingUrl" VARCHAR(500),
    "dispositionAt" TIMESTAMPTZ(3),
    "failureReason" VARCHAR(300),

    CONSTRAINT "calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scripts" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "campaignId" UUID,
    "name" VARCHAR(120) NOT NULL,
    "body" VARCHAR(20000) NOT NULL,
    "objections" JSONB NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "scripts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calls_companyId_startedAt_idx" ON "calls"("companyId", "startedAt");

-- CreateIndex
CREATE INDEX "calls_companyId_userId_startedAt_idx" ON "calls"("companyId", "userId", "startedAt");

-- CreateIndex
CREATE INDEX "calls_leadId_startedAt_idx" ON "calls"("leadId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "calls_id_companyId_key" ON "calls"("id", "companyId");

-- CreateIndex
CREATE INDEX "scripts_companyId_campaignId_isActive_idx" ON "scripts"("companyId", "campaignId", "isActive");

-- AddForeignKey
ALTER TABLE "calls" ADD CONSTRAINT "calls_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calls" ADD CONSTRAINT "calls_leadId_companyId_fkey" FOREIGN KEY ("leadId", "companyId") REFERENCES "leads"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_campaignId_companyId_fkey" FOREIGN KEY ("campaignId", "companyId") REFERENCES "campaigns"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
