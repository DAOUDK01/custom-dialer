import type { Prisma } from '../generated/prisma/client.js';

/**
 * The only user shape that leaves the API. passwordHash is never selected
 * here, so it cannot end up in a response or a log by accident.
 */
export const userViewSelect = {
  id: true,
  companyId: true,
  email: true,
  role: true,
  firstName: true,
  lastName: true,
  phone: true,
  isActive: true,
  teamId: true,
  managerPermissions: true,
  team: { select: { id: true, name: true } },
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  agentProfile: {
    select: {
      status: true,
      statusChangedAt: true,
      maxConcurrentCalls: true,
      dailyCallLimit: true,
      dailyCallTarget: true,
      timezone: true,
    },
  },
} satisfies Prisma.UserSelect;

export type UserView = Prisma.UserGetPayload<{ select: typeof userViewSelect }>;

/** Signed-in user + company, returned by /auth/me and sign-in. */
export const sessionUserSelect = {
  ...userViewSelect,
  company: { select: { id: true, name: true, slug: true, timezone: true } },
} satisfies Prisma.UserSelect;

export type SessionUserView = Prisma.UserGetPayload<{ select: typeof sessionUserSelect }>;
