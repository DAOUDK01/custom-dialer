-- CreateEnum
CREATE TYPE "StageKind" AS ENUM ('OPEN', 'BOOKED', 'WON', 'LOST', 'DNC');

-- CreateEnum
CREATE TYPE "LeadFieldType" AS ENUM ('TEXT', 'NUMBER', 'DATE', 'EMAIL', 'PHONE', 'URL', 'SELECT');

-- CreateEnum
CREATE TYPE "CallOutcome" AS ENUM ('NO_ANSWER', 'BUSY', 'VOICEMAIL', 'WRONG_NUMBER', 'GATEKEEPER', 'INTERESTED', 'NOT_INTERESTED', 'CALLBACK_REQUESTED', 'APPOINTMENT_BOOKED', 'DO_NOT_CONTACT');

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "teamId" UUID,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'America/New_York',
    "callingHoursStart" VARCHAR(5) NOT NULL DEFAULT '09:00',
    "callingHoursEnd" VARCHAR(5) NOT NULL DEFAULT '18:00',
    "callingDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline_stages" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" VARCHAR(20) NOT NULL DEFAULT 'slate',
    "position" INTEGER NOT NULL,
    "kind" "StageKind" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pipeline_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_fields" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "type" "LeadFieldType" NOT NULL DEFAULT 'TEXT',
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL,
    "showOnCard" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lead_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_batches" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "fileName" VARCHAR(255),
    "listDate" DATE NOT NULL,
    "uploadedById" UUID,
    "totalRows" INTEGER NOT NULL,
    "importedRows" INTEGER NOT NULL,
    "duplicateRows" INTEGER NOT NULL,
    "invalidRows" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "batchId" UUID,
    "stageId" UUID NOT NULL,
    "assignedToId" UUID,
    "listDate" DATE NOT NULL,
    "businessName" VARCHAR(200),
    "contactName" VARCHAR(160),
    "title" VARCHAR(120),
    "phone" VARCHAR(20) NOT NULL,
    "altPhones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "email" VARCHAR(254),
    "website" VARCHAR(300),
    "address" VARCHAR(300),
    "city" VARCHAR(120),
    "state" VARCHAR(40),
    "zip" VARCHAR(20),
    "timezone" VARCHAR(64) NOT NULL,
    "decisionMakerName" VARCHAR(160),
    "decisionMakerTitle" VARCHAR(120),
    "decisionMakerEmail" VARCHAR(254),
    "decisionMakerPhone" VARCHAR(20),
    "customFields" JSONB NOT NULL DEFAULT '{}',
    "doNotContact" BOOLEAN NOT NULL DEFAULT false,
    "callAttempts" INTEGER NOT NULL DEFAULT 0,
    "lastCalledAt" TIMESTAMPTZ(3),
    "lastOutcome" "CallOutcome",
    "nextFollowUpAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_stage_changes" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "fromStageId" UUID,
    "toStageId" UUID NOT NULL,
    "changedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_stage_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_notes" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "authorId" UUID,
    "body" VARCHAR(5000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaigns_companyId_isActive_idx" ON "campaigns"("companyId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_id_companyId_key" ON "campaigns"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_companyId_name_key" ON "campaigns"("companyId", "name");

-- CreateIndex
CREATE INDEX "pipeline_stages_campaignId_position_idx" ON "pipeline_stages"("campaignId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stages_id_companyId_key" ON "pipeline_stages"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stages_campaignId_name_key" ON "pipeline_stages"("campaignId", "name");

-- CreateIndex
CREATE INDEX "lead_fields_campaignId_position_idx" ON "lead_fields"("campaignId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "lead_fields_campaignId_key_key" ON "lead_fields"("campaignId", "key");

-- CreateIndex
CREATE INDEX "lead_batches_companyId_campaignId_listDate_idx" ON "lead_batches"("companyId", "campaignId", "listDate");

-- CreateIndex
CREATE UNIQUE INDEX "lead_batches_id_companyId_key" ON "lead_batches"("id", "companyId");

-- CreateIndex
CREATE INDEX "leads_companyId_campaignId_listDate_idx" ON "leads"("companyId", "campaignId", "listDate");

-- CreateIndex
CREATE INDEX "leads_companyId_assignedToId_idx" ON "leads"("companyId", "assignedToId");

-- CreateIndex
CREATE INDEX "leads_companyId_phone_idx" ON "leads"("companyId", "phone");

-- CreateIndex
CREATE INDEX "leads_campaignId_stageId_idx" ON "leads"("campaignId", "stageId");

-- CreateIndex
CREATE INDEX "leads_batchId_idx" ON "leads"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "leads_id_companyId_key" ON "leads"("id", "companyId");

-- CreateIndex
CREATE INDEX "lead_stage_changes_leadId_createdAt_idx" ON "lead_stage_changes"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_stage_changes_companyId_createdAt_idx" ON "lead_stage_changes"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_notes_leadId_createdAt_idx" ON "lead_notes"("leadId", "createdAt");

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_teamId_companyId_fkey" FOREIGN KEY ("teamId", "companyId") REFERENCES "teams"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_campaignId_companyId_fkey" FOREIGN KEY ("campaignId", "companyId") REFERENCES "campaigns"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_fields" ADD CONSTRAINT "lead_fields_campaignId_companyId_fkey" FOREIGN KEY ("campaignId", "companyId") REFERENCES "campaigns"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_batches" ADD CONSTRAINT "lead_batches_campaignId_companyId_fkey" FOREIGN KEY ("campaignId", "companyId") REFERENCES "campaigns"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_campaignId_companyId_fkey" FOREIGN KEY ("campaignId", "companyId") REFERENCES "campaigns"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_batchId_companyId_fkey" FOREIGN KEY ("batchId", "companyId") REFERENCES "lead_batches"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_stageId_companyId_fkey" FOREIGN KEY ("stageId", "companyId") REFERENCES "pipeline_stages"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assignedToId_companyId_fkey" FOREIGN KEY ("assignedToId", "companyId") REFERENCES "users"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_stage_changes" ADD CONSTRAINT "lead_stage_changes_leadId_companyId_fkey" FOREIGN KEY ("leadId", "companyId") REFERENCES "leads"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_notes" ADD CONSTRAINT "lead_notes_leadId_companyId_fkey" FOREIGN KEY ("leadId", "companyId") REFERENCES "leads"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
