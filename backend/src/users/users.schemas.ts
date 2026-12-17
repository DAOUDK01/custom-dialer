import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '../auth/auth.schemas.js';
import { e164Phone } from '../common/phone.js';

const name = z.string().trim().min(1, 'Required').max(80);
const role = z.enum(['ADMIN', 'AGENT']);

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
