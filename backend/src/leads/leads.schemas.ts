import { z } from 'zod';
import { e164Phone } from '../common/phone.js';
import { timezoneSchema } from '../campaigns/campaigns.schemas.js';

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullable().optional();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** Editable standard lead columns (shared by create, update and import). */
const leadInfo = {
  businessName: optionalText(200),
  contactName: optionalText(160),
  title: optionalText(120),
  email: optionalText(254),
  website: optionalText(300),
  address: optionalText(300),
  city: optionalText(120),
  state: optionalText(40),
  zip: optionalText(20),
  decisionMakerName: optionalText(160),
  decisionMakerTitle: optionalText(120),
  decisionMakerEmail: optionalText(254),
  decisionMakerPhone: e164Phone.nullable().optional(),
};

const customFields = z.record(z.string().max(60), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]));

export const createLeadSchema = z.object({
  campaignId: z.uuid(),
  phone: e164Phone,
  altPhones: z.array(e164Phone).max(10).optional(),
  ...leadInfo,
  timezone: timezoneSchema.optional(),
  customFields: customFields.optional(),
  assignedToId: z.uuid().nullable().optional(),
  stageId: z.uuid().optional(),
  listDate: dateOnly.optional(),
});
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadSchema = z
  .object({
    phone: e164Phone,
    altPhones: z.array(e164Phone).max(10),
    ...leadInfo,
    timezone: timezoneSchema,
    /** Merged into the existing values; null removes a key. */
    customFields,
    stageId: z.uuid(),
    assignedToId: z.uuid().nullable(),
    doNotContact: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

export const SORTABLE = [
  'businessName',
  'contactName',
  'phone',
  'city',
  'state',
  'listDate',
  'createdAt',
  'updatedAt',
  'lastCalledAt',
  'callAttempts',
  'nextFollowUpAt',
  'stage',
] as const;

export const listLeadsQuerySchema = z.object({
  campaignId: z.uuid().optional(),
  batchId: z.uuid().optional(),
  stageId: z.union([z.uuid(), z.array(z.uuid())]).optional(),
  /** A user id, "me" or "unassigned". */
  assignedTo: z.string().max(40).optional(),
  search: z.string().trim().max(100).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  week: z.coerce.number().int().min(1).max(5).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  includeDnc: z.enum(['true', 'false']).default('true'),
  sort: z.enum(SORTABLE).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(100),
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const periodsQuerySchema = z.object({ campaignId: z.uuid().optional() });

export const bulkSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('assign'), ids: z.array(z.uuid()).min(1).max(5000), assignedToId: z.uuid().nullable() }),
  z.object({ action: z.literal('stage'), ids: z.array(z.uuid()).min(1).max(5000), stageId: z.uuid() }),
  z.object({ action: z.literal('delete'), ids: z.array(z.uuid()).min(1).max(5000) }),
]);
export type BulkInput = z.infer<typeof bulkSchema>;

/**
 * One parsed sheet row, already mapped to lead columns by the web app.
 * Phones are validated here (not by the schema) so that a bad row is
 * reported back instead of failing the whole upload.
 */
const importRow = z.object({
  phone: text(40).optional(),
  altPhones: text(200).optional(),
  businessName: text(200).optional(),
  contactName: text(160).optional(),
  title: text(120).optional(),
  email: text(254).optional(),
  website: text(300).optional(),
  address: text(300).optional(),
  city: text(120).optional(),
  state: text(40).optional(),
  zip: text(20).optional(),
  timezone: text(64).optional(),
  decisionMakerName: text(160).optional(),
  decisionMakerTitle: text(120).optional(),
  decisionMakerEmail: text(254).optional(),
  decisionMakerPhone: text(40).optional(),
  customFields: z.record(z.string().max(60), z.string().max(2000)).optional(),
});
export type ImportRow = z.infer<typeof importRow>;

export const MAX_IMPORT_ROWS = 10_000;

export const importSchema = z.object({
  campaignId: z.uuid(),
  batchName: text(120).min(1, 'Required'),
  fileName: text(255).optional(),
  listDate: dateOnly,
  /** Zone for leads whose sheet gives neither a zone nor a known state; default: the campaign's. */
  timezone: timezoneSchema.optional(),
  duplicates: z.enum(['skip', 'import']).default('skip'),
  /** true: only report what would happen. */
  dryRun: z.boolean().default(false),
  assign: z
    .object({
      mode: z.enum(['none', 'single', 'roundRobin']),
      userIds: z.array(z.uuid()).max(200).default([]),
    })
    .default({ mode: 'none', userIds: [] }),
  rows: z.array(importRow).min(1).max(MAX_IMPORT_ROWS),
});
export type ImportInput = z.infer<typeof importSchema>;

export const noteSchema = z.object({ body: z.string().trim().min(1).max(5000) });

export const idParam = z.uuid('Invalid id');
