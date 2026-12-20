import { z } from "zod";

/** Mirrors backend/src/users/users.schemas.ts (the server re-validates everything). */
export const passwordSchema = z
  .string()
  .min(12, "At least 12 characters")
  .max(128, "At most 128 characters");

const optionalLimit = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 5000), "1–5000, or empty for no limit");

export const userFormSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(80),
  lastName: z.string().trim().min(1, "Required").max(80),
  email: z.string().trim().min(1, "Required").email("Enter a valid email"),
  phone: z.string().trim().max(32),
  role: z.enum(["ADMIN", "AGENT"]),
  dailyCallLimit: optionalLimit,
  timezone: z.string().trim().max(64),
  /** Required when creating; not part of editing. */
  password: z.string(),
});
export type UserFormValues = z.infer<typeof userFormSchema>;

export const createUserFormSchema = userFormSchema.extend({ password: passwordSchema });

export const TIMEZONES = [
  { value: "Asia/Karachi", label: "Pakistan (PKT)" },
  { value: "America/New_York", label: "US Eastern" },
  { value: "America/Chicago", label: "US Central" },
  { value: "America/Denver", label: "US Mountain" },
  { value: "America/Los_Angeles", label: "US Pacific" },
  { value: "UTC", label: "UTC" },
] as const;
