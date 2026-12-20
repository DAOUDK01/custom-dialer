"use client";

import { useQuery } from "@tanstack/react-query";
import { PhoneCall } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { signupStatusRequest } from "@/features/auth/api";
import { homePathFor, useAuth } from "@/features/auth/auth-provider";
import { SignupForm } from "@/features/auth/signup-form";
import { FullPageSpinner } from "@/components/full-page-spinner";

export default function SignupPage() {
  const { state } = useAuth();
  const router = useRouter();
  const status = useQuery({ queryKey: ["signup-status"], queryFn: signupStatusRequest, retry: false });

  useEffect(() => {
    if (state.status === "authenticated") router.replace(homePathFor(state.user));
  }, [state, router]);

  if (state.status !== "anonymous") return <FullPageSpinner />;

  return (
    <main className="flex flex-1 items-center justify-center bg-slate-950 p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-2 text-white">
          <div className="rounded-lg bg-indigo-500 p-2">
            <PhoneCall className="size-5" aria-hidden />
          </div>
          <span className="text-lg font-semibold tracking-tight">Business Dialer</span>
        </div>
        <div className="rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-xl font-semibold tracking-tight">Create your company</h1>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">
            You become its admin, and can add managers and SDRs afterwards.
          </p>
          {status.data?.enabled === false ? (
            <p className="text-sm text-muted-foreground">Sign-up is closed. Ask your administrator for an account.</p>
          ) : (
            <SignupForm />
          )}
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-indigo-600 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
