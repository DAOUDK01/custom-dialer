import { z } from 'zod';

/** Password rules for passwords being SET (not checked at sign-in, so older passwords keep working). */
export const newPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters');

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email('Invalid email address'));

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').max(254),
  password: z.string().min(1, 'Password is required').max(1024),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(1024),
    newPassword: newPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must differ from the current one',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

const nameField = z.string().trim().min(1, 'Required').max(80);

/** Public sign-up: creates a company and its first admin. */
export const signupSchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is too short').max(120),
  firstName: nameField,
  lastName: nameField,
  email: emailSchema,
  password: newPasswordSchema,
});
export type SignupInput = z.infer<typeof signupSchema>;
