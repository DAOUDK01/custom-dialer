import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types.js';

/**
 * Who may manage team members. Company isolation is not decided here: the
 * service scopes every query by the caller's companyId, so another company's
 * user is simply not found (404).
 */
@Policy()
export class UserPolicy {
  manage(user: AuthUser | null): boolean {
    return user?.role === 'ADMIN';
  }
}
