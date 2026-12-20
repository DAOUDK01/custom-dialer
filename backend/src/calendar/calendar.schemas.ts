import { z } from 'zod';
import { isValidTimezone } from '../common/timezones.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const tz = z.string().refine(isValidTimezone, 'Unknown time zone');

export const weeklyHoursSchema = z
  .array(z.object({ day: z.number().int().min(1).max(7), start: hhmm, end: hhmm }).refine((h) => h.start < h.end, 'End must be after start'))
  .max(21);
export type WeeklyHours = z.infer<typeof weeklyHoursSchema>;

const closerFields = {
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254).nullable(),
  userId: z.uuid().nullable(),
  timezone: tz,
  weeklyHours: weeklyHoursSchema,
  meetingMinutes: z.number().int().min(10).max(240),
  bufferMinutes: z.number().int().min(0).max(120),
  isActive: z.boolean(),
};
export const createCloserSchema = z.object({
  ...closerFields,
  email: closerFields.email.default(null),
  userId: closerFields.userId.default(null),
  timezone: tz.default('America/New_York'),
  weeklyHours: weeklyHoursSchema.default([1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '17:00' }))),
  meetingMinutes: closerFields.meetingMinutes.default(30),
  bufferMinutes: closerFields.bufferMinutes.default(0),
  isActive: z.boolean().default(true),
});
export type CreateCloserInput = z.infer<typeof createCloserSchema>;
export const updateCloserSchema = z.object(closerFields).partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCloserInput = z.infer<typeof updateCloserSchema>;

export const slotsQuerySchema = z.object({
  closerId: z.uuid(),
  /** First day (in the closer's zone), YYYY-MM-DD. Defaults to today. */
  from: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(21).default(7),
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const bookSchema = z.object({
  leadId: z.uuid(),
  closerId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(10).max(240).optional(),
  notes: z.string().trim().max(5000).optional(),
  meetingUrl: z.url().max(500).optional(),
  /** Managers and admins may book outside the closer's hours. */
  allowOutsideHours: z.boolean().default(false),
});
export type BookInput = z.infer<typeof bookSchema>;

export const updateAppointmentSchema = z
  .object({
    startsAt: z.iso.datetime({ offset: true }),
    closerId: z.uuid(),
    durationMinutes: z.number().int().min(10).max(240),
    status: z.enum(['SCHEDULED', 'COMPLETED', 'NO_SHOW']),
    notes: z.string().trim().max(5000).nullable(),
    meetingUrl: z.url().max(500).nullable(),
    allowOutsideHours: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;

export const cancelSchema = z.object({ reason: z.string().trim().max(500).optional() });

export const listAppointmentsSchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  closerId: z.uuid().optional(),
  leadId: z.uuid().optional(),
  includeCancelled: z.enum(['true', 'false']).default('false'),
});
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsSchema>;

export const idParam = z.uuid('Invalid id');
