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
  role: z.enum(["ADMIN", "MANAGER", "AGENT"]),
  dailyCallLimit: optionalLimit,
  dailyCallTarget: optionalLimit,
  /** "" = no team. */
  teamId: z.string(),
  managerPermissions: z.array(z.string()),
  timezone: z.string().trim().max(64),
  /** Required when creating; not part of editing. */
  password: z.string(),
});
export type UserFormValues = z.infer<typeof userFormSchema>;

export const createUserFormSchema = userFormSchema.extend({ password: passwordSchema });

export const MANAGER_PERMISSIONS = [
  { value: "IMPORT_LEADS", label: "Upload lead sheets" },
  { value: "ASSIGN_LEADS", label: "Assign leads to SDRs" },
  { value: "MANAGE_CAMPAIGNS", label: "Manage campaigns, stages & lead fields" },
  { value: "MANAGE_SCRIPTS", label: "Manage calling scripts" },
  { value: "MANAGE_TASKS", label: "Assign tasks to their SDRs" },
  { value: "ASSIGN_NUMBERS", label: "Assign phone numbers to SDRs" },
  { value: "PURCHASE_NUMBERS", label: "Buy phone numbers (costs money)" },
] as const;
export const DEFAULT_MANAGER_PERMISSIONS = MANAGER_PERMISSIONS.map((p) => p.value).filter((p) => p !== "PURCHASE_NUMBERS");

export const TIMEZONES = [
  { value: "Asia/Karachi", label: "Pakistan (PKT)" },
  { value: "America/New_York", label: "US Eastern" },
  { value: "America/Chicago", label: "US Central" },
  { value: "America/Denver", label: "US Mountain" },
  { value: "America/Los_Angeles", label: "US Pacific" },
  { value: "UTC", label: "UTC" },
] as const;
