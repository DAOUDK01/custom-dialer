import { z } from 'zod';

const e164 = z.string().regex(/^\+1\d{10}$/, 'Use a US number in E.164 form, e.g. +12125550123');

export const searchSchema = z.object({
  areaCode: z.string().regex(/^\d{3}$/, 'Area code is 3 digits').optional(),
  region: z.string().regex(/^[A-Za-z]{2}$/, 'Use a 2-letter state').toUpperCase().optional(),
  contains: z.string().regex(/^\d{1,7}$/).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});
export type SearchQuery = z.infer<typeof searchSchema>;

export const purchaseSchema = z.object({
  number: e164,
  label: z.string().trim().max(80).optional(),
  locality: z.string().trim().max(80).optional(),
  region: z.string().trim().max(40).optional(),
  monthlyCost: z.number().min(0).max(1000).default(0),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;

export const updateSchema = z
  .object({ label: z.string().trim().max(80).nullable(), monthlyCost: z.number().min(0).max(1000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateInput = z.infer<typeof updateSchema>;

export const assigneesSchema = z.object({ userIds: z.array(z.uuid()).max(500) });

export const listSchema = z.object({
  includeReleased: z.enum(['true', 'false']).default('false'),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type ListQuery = z.infer<typeof listSchema>;

export const rateSchema = z.object({ callRatePerMinute: z.number().min(0).max(10) });

export const idParam = z.uuid('Invalid id');
