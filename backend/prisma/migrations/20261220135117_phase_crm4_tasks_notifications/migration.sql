-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('TASK', 'FOLLOW_UP');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Recurrence" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "type" "TaskType" NOT NULL DEFAULT 'TASK',
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(5000),
    "assigneeId" UUID NOT NULL,
    "createdById" UUID,
    "leadId" UUID,
    "dueAt" TIMESTAMPTZ(3),
    "prospectTimezone" VARCHAR(64),
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "reminderAt" TIMESTAMPTZ(3),
    "reminderSentAt" TIMESTAMPTZ(3),
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "recurrence" "Recurrence" NOT NULL DEFAULT 'NONE',
    "recurrenceEndsAt" TIMESTAMPTZ(3),
    "seriesId" UUID,
    "completedAt" TIMESTAMPTZ(3),
    "completedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(1000),
    "link" VARCHAR(300),
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasks_companyId_assigneeId_status_dueAt_idx" ON "tasks"("companyId", "assigneeId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "tasks_leadId_type_status_dueAt_idx" ON "tasks"("leadId", "type", "status", "dueAt");

-- CreateIndex
CREATE INDEX "tasks_status_reminderAt_idx" ON "tasks"("status", "reminderAt");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_createdAt_idx" ON "notifications"("userId", "readAt", "createdAt");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_leadId_companyId_fkey" FOREIGN KEY ("leadId", "companyId") REFERENCES "leads"("id", "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
