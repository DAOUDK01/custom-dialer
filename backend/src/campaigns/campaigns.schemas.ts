import { z } from 'zod';
import { isValidTimezone } from '../common/timezones.js';

export const timezoneSchema = z.string().trim().max(64).refine(isValidTimezone, 'Unknown timezone');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');

export const STAGE_COLORS = [
  'slate', 'gray', 'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald',
  'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
] as const;

const campaignFields = {
  name: z.string().trim().min(1, 'Required').max(120),
  description: z.string().trim().max(500).nullable(),
  teamId: z.uuid().nullable(),
  timezone: timezoneSchema,
  callingHoursStart: hhmm,
  callingHoursEnd: hhmm,
  callingDays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  isActive: z.boolean(),
};

export const createCampaignSchema = z.object({
  ...campaignFields,
  description: campaignFields.description.optional(),
  teamId: campaignFields.teamId.optional(),
  timezone: campaignFields.timezone.default('America/New_York'),
  callingHoursStart: campaignFields.callingHoursStart.default('09:00'),
  callingHoursEnd: campaignFields.callingHoursEnd.default('18:00'),
  callingDays: campaignFields.callingDays.default([1, 2, 3, 4, 5]),
  isActive: campaignFields.isActive.default(true),
});
export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const updateCampaignSchema = z
  .object(campaignFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export const stagesSchema = z.object({
  stages: z
    .array(
      z.object({
        id: z.uuid().optional(),
        name: z.string().trim().min(1).max(60),
        color: z.enum(STAGE_COLORS).default('slate'),
        kind: z.enum(['OPEN', 'BOOKED', 'WON', 'LOST', 'DNC']).default('OPEN'),
      }),
    )
    .min(1, 'A campaign needs at least one stage')
    .max(40)
    .refine((s) => new Set(s.map((x) => x.name.toLowerCase())).size === s.length, 'Stage names must be unique'),
});
export type StagesInput = z.infer<typeof stagesSchema>;

export const fieldsSchema = z.object({
  fields: z
    .array(
      z.object({
        id: z.uuid().optional(),
        label: z.string().trim().min(1).max(80),
        type: z.enum(['TEXT', 'NUMBER', 'DATE', 'EMAIL', 'PHONE', 'URL', 'SELECT']).default('TEXT'),
        options: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
        showOnCard: z.boolean().default(false),
      }),
    )
    .max(100),
});
export type FieldsInput = z.infer<typeof fieldsSchema>;

export const idParam = z.uuid('Invalid id');

/** The pipeline every new campaign starts with; managers can change it. */
export const DEFAULT_STAGES: { name: string; color: (typeof STAGE_COLORS)[number]; kind: 'OPEN' | 'BOOKED' | 'WON' | 'LOST' | 'DNC' }[] = [
  { name: 'New lead', color: 'slate', kind: 'OPEN' },
  { name: 'Attempted contact', color: 'sky', kind: 'OPEN' },
  { name: 'Gatekeeper', color: 'amber', kind: 'OPEN' },
  { name: 'Not interested', color: 'rose', kind: 'LOST' },
  { name: 'Interested', color: 'emerald', kind: 'OPEN' },
  { name: 'Follow-up required', color: 'violet', kind: 'OPEN' },
  { name: 'Qualified', color: 'teal', kind: 'OPEN' },
  { name: 'Appointment booked', color: 'indigo', kind: 'BOOKED' },
  { name: 'Appointment completed', color: 'blue', kind: 'BOOKED' },
  { name: 'No-show', color: 'orange', kind: 'OPEN' },
  { name: 'Closed won', color: 'green', kind: 'WON' },
  { name: 'Closed lost', color: 'gray', kind: 'LOST' },
  { name: 'Do not contact', color: 'red', kind: 'DNC' },
];

/** "Annual Revenue ($)" → "annual_revenue". */
export function fieldKey(label: string): string {
  const key = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  return key || 'field';
}
