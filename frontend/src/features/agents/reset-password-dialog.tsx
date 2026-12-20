"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { UserView } from "@/features/auth/types";
import { useResetPassword } from "./api";
import { passwordSchema } from "./schemas";

const schema = z.object({ password: passwordSchema });

export function ResetPasswordDialog({
  user,
  onOpenChange,
}: {
  user: UserView | null;
  onOpenChange: (open: boolean) => void;
}) {
  const reset = useResetPassword();
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: "" } });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (user) form.reset({ password: "" });
  }, [user, form]);

  const onSubmit = form.handleSubmit(async ({ password }) => {
    if (!user) return;
    try {
      await reset.mutateAsync({ id: user.id, password });
      toast.success(`Password reset. ${user.firstName} was signed out everywhere.`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not reset the password");
    }
  });

  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset password</DialogTitle>
          <DialogDescription>
            {user?.firstName} {user?.lastName} will be signed out of every device and must use the new password.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <Input id="new-password" type="password" autoComplete="new-password" {...form.register("password")} />
            <FieldDescription>At least 12 characters. Share it with them securely.</FieldDescription>
            <FieldError errors={[errors.password]} />
          </Field>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
              Reset password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
