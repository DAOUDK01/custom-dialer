import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import type { RequestMeta } from '../common/request-meta.js';

export interface AuditEntry {
  companyId: string;
  actorUserId: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  /** Non-sensitive details only: never passwords, tokens or secrets. */
  metadata?: Prisma.InputJsonValue;
  meta?: RequestMeta;
}

type Tx = Pick<PrismaService, 'auditLog'>;

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes an audit record. Pass `tx` to write inside the same transaction as
   * the change it describes, so neither can exist without the other.
   */
  async record(entry: AuditEntry, tx: Tx = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        companyId: entry.companyId,
        actorUserId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        metadata: entry.metadata,
        ipAddress: entry.meta?.ipAddress ?? null,
        userAgent: entry.meta?.userAgent ?? null,
      },
    });
  }

  /** Best-effort variant for events that must not fail the request (e.g. sign-in). */
  async recordSafe(entry: AuditEntry): Promise<void> {
    try {
      await this.record(entry);
    } catch (error) {
      this.logger.error(`Audit write failed for ${entry.action}: ${(error as Error).message}`);
    }
  }
}
