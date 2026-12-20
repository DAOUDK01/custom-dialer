"use client";

import { PhoneCall } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homePathFor, useAuth } from "@/features/auth/auth-provider";
import { LoginForm } from "@/features/auth/login-form";
import { FullPageSpinner } from "@/components/full-page-spinner";

export default function LoginPage() {
  const { state } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "authenticated") router.replace(homePathFor(state.user));
  }, [state, router]);

  if (state.status !== "anonymous") return <FullPageSpinner />;

  return (
    <main className="flex flex-1 items-center justify-center bg-slate-950 p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2 text-white">
          <div className="rounded-lg bg-indigo-500 p-2">
            <PhoneCall className="size-5" aria-hidden />
          </div>
          <span className="text-lg font-semibold tracking-tight">Business Dialer</span>
        </div>
        <div className="rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">Use your email and password.</p>
          <LoginForm />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            New here?{" "}
            <Link href="/signup" className="font-medium text-indigo-600 hover:underline">
              Create a company
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
