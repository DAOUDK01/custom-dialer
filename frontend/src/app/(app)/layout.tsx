"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/app-shell";
import { FullPageSpinner } from "@/components/full-page-spinner";
import { useAuth } from "@/features/auth/auth-provider";

/**
 * Everything under (app) requires a signed-in user. This only decides what to
 * render: the API enforces authentication and roles on every request.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "anonymous") router.replace("/login");
  }, [state.status, router]);

  if (state.status !== "authenticated") return <FullPageSpinner />;
  return <AppShell>{children}</AppShell>;
}
