"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homePathFor, useCurrentUser } from "@/features/auth/auth-provider";
import type { UserRole } from "@/features/auth/types";
import { FullPageSpinner } from "./full-page-spinner";

/**
 * Sends users away from screens meant for another role. Display only: the API
 * independently refuses (403) every action the role may not perform.
 */
export function RoleGate({ role, children }: { role: UserRole | UserRole[]; children: React.ReactNode }) {
  const user = useCurrentUser();
  const router = useRouter();
  const allowed = Array.isArray(role) ? role.includes(user.role) : user.role === role;

  useEffect(() => {
    if (!allowed) router.replace(homePathFor(user));
  }, [allowed, user, router]);

  return allowed ? <>{children}</> : <FullPageSpinner />;
}
