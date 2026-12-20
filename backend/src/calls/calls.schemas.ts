import { z } from 'zod';
import { e164Phone } from '../common/phone.js';

export const CALL_OUTCOMES = [
  'NO_ANSWER',
  'BUSY',
  'VOICEMAIL',
  'WRONG_NUMBER',
  'GATEKEEPER',
  'INTERESTED',
  'NOT_INTERESTED',
  'CALLBACK_REQUESTED',
  'APPOINTMENT_BOOKED',
  'DO_NOT_CONTACT',
] as const;

export const startCallSchema = z.object({
  leadId: z.uuid().optional(),
  toNumber: e164Phone,
  fromNumber: e164Phone.optional(),
});
export type StartCallInput = z.infer<typeof startCallSchema>;

/** Browser-side call progress, reported by the softphone. The server stamps the times. */
export const callEventSchema = z.object({
  event: z.enum(['ringing', 'answered', 'ended', 'failed']),
  providerCallId: z.string().trim().max(120).optional(),
  failureReason: z.string().trim().max(300).optional(),
});
export type CallEventInput = z.infer<typeof callEventSchema>;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');

/** What to do after the call: nothing, a callback at the prospect's local time, or another task. */
export const followUpSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({
    type: z.literal('callback'),
    /** The prospect's local date and time; converted to an instant with their zone. */
    date: dateOnly,
    time: hhmm,
    timezone: z.string().max(64).optional(),
    note: z.string().trim().max(2000).optional(),
  }),
  z.object({
    type: z.literal('task'),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).optional(),
    dueAt: z.iso.datetime({ offset: true }),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  }),
]);
export type FollowUpInput = z.infer<typeof followUpSchema>;

export const dispositionSchema = z.object({
  outcome: z.enum(CALL_OUTCOMES),
  stageId: z.uuid().optional(),
  notes: z.string().trim().max(5000).optional(),
  followUp: followUpSchema.default({ type: 'none' }),
});
export type DispositionInput = z.infer<typeof dispositionSchema>;

export const listCallsQuerySchema = z.object({
  leadId: z.uuid().optional(),
  userId: z.uuid().optional(),
  fromNumber: z.string().max(20).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListCallsQuery = z.infer<typeof listCallsQuerySchema>;

export const queueQuerySchema = z.object({
  campaignId: z.uuid().optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  week: z.coerce.number().int().min(1).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type QueueQuery = z.infer<typeof queueQuerySchema>;

export const idParam = z.uuid('Invalid id');
