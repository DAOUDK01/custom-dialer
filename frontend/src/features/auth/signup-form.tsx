"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, NetworkError } from "@/lib/api-client";
import { signupRequest } from "./api";
import { useAuth } from "./auth-provider";

const schema = z
  .object({
    companyName: z.string().trim().min(2, "Enter your company name").max(120),
    firstName: z.string().trim().min(1, "Enter your first name").max(80),
    lastName: z.string().trim().min(1, "Enter your last name").max(80),
    email: z.string().trim().min(1, "Enter your email").email("Enter a valid email"),
    password: z.string().min(12, "At least 12 characters").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });
type Values = z.infer<typeof schema>;

export function SignupForm() {
  const { setUser } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { companyName: "", firstName: "", lastName: "", email: "", password: "", confirm: "" },
  });

  const onSubmit = handleSubmit(async ({ companyName, firstName, lastName, email, password }) => {
    setFormError(null);
    try {
      setUser(await signupRequest({ companyName, firstName, lastName, email, password }));
      // The sign-up page redirects to the admin home once signed in.
    } catch (error) {
      if (error instanceof ApiError && error.status === 409)
        setFormError("An account with this email already exists. Sign in instead.");
      else if (error instanceof ApiError && error.status === 429)
        setFormError("Too many sign-ups from this network. Try again later.");
      else if (error instanceof ApiError && error.status === 404) setFormError("Sign-up is closed.");
      else if (error instanceof NetworkError) setFormError("Cannot reach the server. Check your connection.");
      else setFormError("Sign-up failed. Please try again.");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.companyName}>
          <FieldLabel htmlFor="companyName">Company name</FieldLabel>
          <Input id="companyName" autoComplete="organization" autoFocus aria-invalid={!!errors.companyName} {...register("companyName")} />
          <FieldError errors={[errors.companyName]} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field data-invalid={!!errors.firstName}>
            <FieldLabel htmlFor="firstName">First name</FieldLabel>
            <Input id="firstName" autoComplete="given-name" aria-invalid={!!errors.firstName} {...register("firstName")} />
            <FieldError errors={[errors.firstName]} />
          </Field>
          <Field data-invalid={!!errors.lastName}>
            <FieldLabel htmlFor="lastName">Last name</FieldLabel>
            <Input id="lastName" autoComplete="family-name" aria-invalid={!!errors.lastName} {...register("lastName")} />
            <FieldError errors={[errors.lastName]} />
          </Field>
        </div>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Work email</FieldLabel>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
          <FieldError errors={[errors.password]} />
        </Field>
        <Field data-invalid={!!errors.confirm}>
          <FieldLabel htmlFor="confirm">Repeat password</FieldLabel>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register("confirm")} />
          <FieldError errors={[errors.confirm]} />
        </Field>

        {formError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-600/20">
            {formError}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          Create company
        </Button>
      </FieldGroup>
    </form>
  );
}
