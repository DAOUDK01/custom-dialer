import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types.js';

/**
 * Coarse role gates for routes. Finer rules (which team, which permission)
 * live in AccessService, called by the services.
 */
@Policy()
export class StaffPolicy {
  /** Admins only. */
  admin(user: AuthUser | null): boolean {
    return user?.role === 'ADMIN';
  }

  /** Admins and managers. */
  staff(user: AuthUser | null): boolean {
    return user?.role === 'ADMIN' || user?.role === 'MANAGER';
  }
}
