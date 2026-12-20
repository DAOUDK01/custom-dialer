import { z } from 'zod';

const teamName = z.string().trim().min(1, 'Required').max(80);
const description = z.string().trim().max(400).nullable();

export const createTeamSchema = z.object({
  name: teamName,
  description: description.optional(),
  managerId: z.uuid().nullable().optional(),
  memberIds: z.array(z.uuid()).max(500).optional(),
});
export type CreateTeamInput = z.infer<typeof createTeamSchema>;

export const updateTeamSchema = z
  .object({ name: teamName, description, managerId: z.uuid().nullable() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;

export const membersSchema = z.object({ userIds: z.array(z.uuid()).min(1).max(500) });

export const teamIdParam = z.uuid('Invalid id');
