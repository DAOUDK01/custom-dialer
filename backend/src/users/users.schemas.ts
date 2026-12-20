import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '../auth/auth.schemas.js';
import { e164Phone } from '../common/phone.js';

const name = z.string().trim().min(1, 'Required').max(80);
const role = z.enum(['ADMIN', 'MANAGER', 'AGENT']);

export const MANAGER_PERMISSIONS = [
  'IMPORT_LEADS',
  'ASSIGN_LEADS',
  'MANAGE_CAMPAIGNS',
  'MANAGE_SCRIPTS',
  'MANAGE_TASKS',
  'PURCHASE_NUMBERS',
  'ASSIGN_NUMBERS',
] as const;
/** What a new manager may do unless the admin says otherwise (buying numbers costs money: off). */
export const DEFAULT_MANAGER_PERMISSIONS = MANAGER_PERMISSIONS.filter((p) => p !== 'PURCHASE_NUMBERS');
const managerPermissions = z.array(z.enum(MANAGER_PERMISSIONS)).max(MANAGER_PERMISSIONS.length);

const timezone = z
  .string()
  .trim()
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown timezone');

export const agentSettingsSchema = z.object({
  dailyCallLimit: z.number().int().min(1).max(5000).nullable().optional(),
  /** Calls the agent is expected to make per day (dashboard target). */
  dailyCallTarget: z.number().int().min(1).max(5000).nullable().optional(),
  timezone: timezone.optional(),
});

export const createUserSchema = z.object({
  email: emailSchema,
  firstName: name,
  lastName: name,
  phone: e164Phone.nullable().optional(),
  role: role.default('AGENT'),
  /** Initial password set by the admin and handed to the agent. */
  password: newPasswordSchema,
  agent: agentSettingsSchema.optional(),
  /** Team of an agent. */
  teamId: z.uuid().nullable().optional(),
  /** Only for managers; defaults to DEFAULT_MANAGER_PERMISSIONS. */
  managerPermissions: managerPermissions.optional(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    email: emailSchema,
    firstName: name,
    lastName: name,
    phone: e164Phone.nullable(),
    role,
    agent: agentSettingsSchema,
    teamId: z.uuid().nullable(),
    managerPermissions,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({ password: newPasswordSchema });

export const listUsersQuerySchema = z.object({
  role: role.optional(),
  status: z.enum(['active', 'inactive', 'all']).default('all'),
  search: z.string().trim().max(100).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const userIdParam = z.uuid('Invalid id');
