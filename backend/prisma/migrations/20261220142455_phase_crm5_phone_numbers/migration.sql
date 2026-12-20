-- CreateEnum
CREATE TYPE "PhoneNumberStatus" AS ENUM ('ACTIVE', 'RELEASED');

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "callRatePerMinute" DECIMAL(8,4) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "phone_numbers" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "providerId" VARCHAR(120),
    "label" VARCHAR(80),
    "locality" VARCHAR(80),
    "region" VARCHAR(40),
    "status" "PhoneNumberStatus" NOT NULL DEFAULT 'ACTIVE',
    "monthlyCost" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "purchasedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMPTZ(3),

    CONSTRAINT "phone_numbers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phone_number_assignments" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "phoneNumberId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "assignedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phone_number_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "phone_numbers_id_companyId_key" ON "phone_numbers"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "phone_numbers_companyId_number_key" ON "phone_numbers"("companyId", "number");

-- CreateIndex
CREATE INDEX "phone_number_assignments_userId_idx" ON "phone_number_assignments"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "phone_number_assignments_phoneNumberId_userId_key" ON "phone_number_assignments"("phoneNumberId", "userId");

-- CreateIndex
CREATE INDEX "calls_companyId_fromNumber_startedAt_idx" ON "calls"("companyId", "fromNumber", "startedAt");

-- AddForeignKey
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phone_number_assignments" ADD CONSTRAINT "phone_number_assignments_phoneNumberId_companyId_fkey" FOREIGN KEY ("phoneNumberId", "companyId") REFERENCES "phone_numbers"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phone_number_assignments" ADD CONSTRAINT "phone_number_assignments_userId_companyId_fkey" FOREIGN KEY ("userId", "companyId") REFERENCES "users"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
