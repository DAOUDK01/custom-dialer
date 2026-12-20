"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { FullPageSpinner } from "@/components/full-page-spinner";
import { homePathFor, useCurrentUser } from "@/features/auth/auth-provider";

/** "/" sends each role to its own home screen. */
export default function RootRedirect() {
  const user = useCurrentUser();
  const router = useRouter();
  useEffect(() => {
    router.replace(homePathFor(user));
  }, [user, router]);
  return <FullPageSpinner />;
}
