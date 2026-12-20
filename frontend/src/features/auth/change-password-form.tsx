"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { passwordSchema } from "@/features/agents/schemas";
import { ApiError } from "@/lib/api-client";
import { changePasswordRequest } from "./api";
import { useAuth } from "./auth-provider";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one",
  });
type Values = z.infer<typeof schema>;

export function ChangePasswordForm() {
  const { setUser } = useAuth();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const user = await changePasswordRequest(v.currentPassword, v.newPassword);
      setUser(user);
      form.reset();
      toast.success("Password changed. Your other devices were signed out.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        form.setError("currentPassword", { message: "Current password is incorrect" });
      } else if (error instanceof ApiError && error.status === 429) {
        toast.error("Too many attempts. Wait a minute and try again.");
      } else {
        toast.error(error instanceof Error ? error.message : "Could not change the password");
      }
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-sm">
      <FieldGroup className="gap-4">
        <Field data-invalid={!!errors.currentPassword}>
          <FieldLabel htmlFor="currentPassword">Current password</FieldLabel>
          <Input id="currentPassword" type="password" autoComplete="current-password" {...form.register("currentPassword")} />
          <FieldError errors={[errors.currentPassword]} />
        </Field>
        <Field data-invalid={!!errors.newPassword}>
          <FieldLabel htmlFor="newPassword">New password</FieldLabel>
          <Input id="newPassword" type="password" autoComplete="new-password" {...form.register("newPassword")} />
          <FieldDescription>At least 12 characters.</FieldDescription>
          <FieldError errors={[errors.newPassword]} />
        </Field>
        <Field data-invalid={!!errors.confirm}>
          <FieldLabel htmlFor="confirm">Confirm new password</FieldLabel>
          <Input id="confirm" type="password" autoComplete="new-password" {...form.register("confirm")} />
          <FieldError errors={[errors.confirm]} />
        </Field>
        <Button type="submit" disabled={isSubmitting} className="w-fit">
          {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
          Change password
        </Button>
      </FieldGroup>
    </form>
  );
}
