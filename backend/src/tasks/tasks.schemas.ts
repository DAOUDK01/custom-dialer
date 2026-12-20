import { z } from 'zod';

const checklist = z.array(z.object({ text: z.string().trim().min(1).max(300), done: z.boolean().default(false) })).max(50);
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const status = z.enum(['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED']);
const recurrence = z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']);
const instant = z.iso.datetime({ offset: true });

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Required').max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  /** Defaults to the creator. */
  assigneeId: z.uuid().optional(),
  leadId: z.uuid().nullable().optional(),
  type: z.enum(['TASK', 'FOLLOW_UP']).default('TASK'),
  dueAt: instant.nullable().optional(),
  priority: priority.default('MEDIUM'),
  /** Minutes before the due time; null = no reminder. */
  remindMinutesBefore: z.number().int().min(0).max(10_080).nullable().default(15),
  checklist: checklist.default([]),
  recurrence: recurrence.default('NONE'),
  recurrenceEndsAt: instant.nullable().optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).nullable(),
    assigneeId: z.uuid(),
    dueAt: instant.nullable(),
    priority,
    status,
    remindMinutesBefore: z.number().int().min(0).max(10_080).nullable(),
    checklist,
    recurrence,
    recurrenceEndsAt: instant.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const listTasksQuerySchema = z.object({
  /** mine: assigned to me; team: everyone I can see (staff); created: created by me. */
  scope: z.enum(['mine', 'team', 'created']).default('mine'),
  view: z.enum(['all', 'today', 'upcoming', 'overdue', 'completed']).default('all'),
  type: z.enum(['TASK', 'FOLLOW_UP']).optional(),
  leadId: z.uuid().optional(),
  assigneeId: z.uuid().optional(),
  /** The viewer's zone, so "today" means their day. */
  tz: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const idParam = z.uuid('Invalid id');
