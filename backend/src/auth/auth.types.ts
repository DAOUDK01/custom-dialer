import type { UserRole } from '../generated/prisma/enums.js';

/**
 * The signed-in user as every request sees it. Loaded from the database on
 * each request (never from token claims), so deactivation, a role change or a
 * suspended company takes effect immediately.
 */
export interface AuthUser {
  id: string;
  companyId: string;
  role: UserRole;
  email: string;
  firstName: string;
  lastName: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
