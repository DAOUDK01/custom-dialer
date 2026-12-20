"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ManagerPermission, UserView } from "@/features/auth/types";
import { useTeams } from "@/features/teams/api";
import { ApiError } from "@/lib/api-client";
import { useCreateUser, useUpdateUser, type CreateUserPayload } from "./api";
import {
  DEFAULT_MANAGER_PERMISSIONS,
  MANAGER_PERMISSIONS,
  TIMEZONES,
  createUserFormSchema,
  userFormSchema,
  type UserFormValues,
} from "./schemas";

const ROLE_ITEMS = { AGENT: "SDR (agent)", MANAGER: "Manager", ADMIN: "Administrator" };
const TZ_ITEMS = Object.fromEntries(TIMEZONES.map((t) => [t.value, t.label]));

function toValues(user?: UserView): UserFormValues {
  return {
    firstName: user?.firstName ?? "",
    lastName: user?.lastName ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    role: user?.role ?? "AGENT",
    dailyCallLimit: user?.agentProfile?.dailyCallLimit?.toString() ?? "",
    dailyCallTarget: user?.agentProfile?.dailyCallTarget?.toString() ?? "",
    teamId: user?.teamId ?? "",
    managerPermissions: user ? user.managerPermissions : [...DEFAULT_MANAGER_PERMISSIONS],
    timezone: user?.agentProfile?.timezone ?? "Asia/Karachi",
    password: "",
  };
}

export function UserFormDialog({
  open,
  onOpenChange,
  user,
  isSelf = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present: edit this user. Absent: create a new one. */
  user?: UserView;
  isSelf?: boolean;
}) {
  const editing = !!user;
  const create = useCreateUser();
  const update = useUpdateUser();

  const form = useForm<UserFormValues>({
    resolver: zodResolver(editing ? userFormSchema : createUserFormSchema),
    defaultValues: toValues(user),
  });
  const { register, handleSubmit, control, reset, setError, formState } = form;
  const { errors, isSubmitting } = formState;
  const role = useWatch({ control, name: "role" });
  const teams = useTeams(open);
  const teamItems = { "": "No team", ...Object.fromEntries((teams.data ?? []).map((t) => [t.id, t.name])) };

  useEffect(() => {
    if (open) reset(toValues(user));
  }, [open, user, reset]);

  const onSubmit = handleSubmit(async (v) => {
    const agent =
      v.role === "AGENT"
        ? {
            dailyCallLimit: v.dailyCallLimit === "" ? null : Number(v.dailyCallLimit),
            dailyCallTarget: v.dailyCallTarget === "" ? null : Number(v.dailyCallTarget),
            timezone: v.timezone,
          }
        : undefined;
    const base = {
      firstName: v.firstName,
      lastName: v.lastName,
      email: v.email,
      phone: v.phone === "" ? null : v.phone,
      role: v.role,
      agent,
      teamId: v.role === "AGENT" ? v.teamId || null : undefined,
      managerPermissions: v.role === "MANAGER" ? (v.managerPermissions as ManagerPermission[]) : undefined,
    };

    try {
      if (editing) {
        await update.mutateAsync({ id: user.id, payload: isSelf ? { ...base, role: undefined } : base });
        toast.success(`${v.firstName} ${v.lastName} updated`);
      } else {
        await create.mutateAsync({ ...base, password: v.password } satisfies CreateUserPayload);
        toast.success(`${v.firstName} ${v.lastName} can now sign in with the password you set`);
      }
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setError("email", { message: "A user with this email already exists" });
      } else if (error instanceof ApiError && error.status === 400) {
        // Server messages look like "phone: Invalid phone number".
        const messages = Array.isArray(error.body?.message) ? error.body.message : [error.message];
        let mapped = false;
        for (const m of messages) {
          const [field, ...rest] = m.split(": ");
          const name = field === "agent.dailyCallLimit" ? "dailyCallLimit" : field;
          if (rest.length && name in toValues()) {
            setError(name as keyof UserFormValues, { message: rest.join(": ") });
            mapped = true;
          }
        }
        if (!mapped) toast.error(error.message);
      } else {
        toast.error(error instanceof Error ? error.message : "Something went wrong");
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit team member" : "Add team member"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply immediately, including on open sessions."
              : "Set an initial password and share it with the person securely. They can change it from their profile."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.firstName}>
                <FieldLabel htmlFor="firstName">First name</FieldLabel>
                <Input id="firstName" aria-invalid={!!errors.firstName} {...register("firstName")} />
                <FieldError errors={[errors.firstName]} />
              </Field>
              <Field data-invalid={!!errors.lastName}>
                <FieldLabel htmlFor="lastName">Last name</FieldLabel>
                <Input id="lastName" aria-invalid={!!errors.lastName} {...register("lastName")} />
                <FieldError errors={[errors.lastName]} />
              </Field>
            </div>

            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="email">Email (sign-in)</FieldLabel>
              <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register("email")} />
              <FieldError errors={[errors.email]} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.phone}>
                <FieldLabel htmlFor="phone">Phone (optional)</FieldLabel>
                <Input id="phone" type="tel" placeholder="+92 300 1234567" aria-invalid={!!errors.phone} {...register("phone")} />
                <FieldError errors={[errors.phone]} />
              </Field>
              <Field>
                <FieldLabel>Role</FieldLabel>
                <Controller
                  control={control}
                  name="role"
                  render={({ field }) => (
                    <Select items={ROLE_ITEMS} value={field.value} onValueChange={(v) => v && field.onChange(v)} disabled={isSelf}>
                      <SelectTrigger className="w-full" aria-label="Role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AGENT">SDR (agent)</SelectItem>
                        <SelectItem value="MANAGER">Manager</SelectItem>
                        <SelectItem value="ADMIN">Administrator</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                {isSelf && <FieldDescription>You cannot change your own role.</FieldDescription>}
              </Field>
            </div>

            {role === "AGENT" && (
              <div className="grid gap-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200 sm:grid-cols-2">
                <Field className="sm:col-span-2">
                  <FieldLabel>Team</FieldLabel>
                  <Controller
                    control={control}
                    name="teamId"
                    render={({ field }) => (
                      <Select items={teamItems} value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
                        <SelectTrigger className="w-full" aria-label="Team">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(teamItems).map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field data-invalid={!!errors.dailyCallTarget}>
                  <FieldLabel htmlFor="dailyCallTarget">Daily call target</FieldLabel>
                  <Input id="dailyCallTarget" inputMode="numeric" placeholder="No target" {...register("dailyCallTarget")} />
                  <FieldError errors={[errors.dailyCallTarget]} />
                </Field>
                <Field data-invalid={!!errors.dailyCallLimit}>
                  <FieldLabel htmlFor="dailyCallLimit">Daily call limit</FieldLabel>
                  <Input id="dailyCallLimit" inputMode="numeric" placeholder="No limit" {...register("dailyCallLimit")} />
                  <FieldError errors={[errors.dailyCallLimit]} />
                </Field>
                <Field>
                  <FieldLabel>Agent timezone</FieldLabel>
                  <Controller
                    control={control}
                    name="timezone"
                    render={({ field }) => (
                      <Select items={TZ_ITEMS} value={field.value} onValueChange={(v) => v && field.onChange(v)}>
                        <SelectTrigger className="w-full" aria-label="Agent timezone">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TIMEZONES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </div>
            )}

            {role === "MANAGER" && (
              <fieldset className="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
                <legend className="px-1 text-sm font-medium">Manager permissions</legend>
                <Controller
                  control={control}
                  name="managerPermissions"
                  render={({ field }) => (
                    <div className="mt-1 grid gap-2 sm:grid-cols-2">
                      {MANAGER_PERMISSIONS.map((p) => (
                        <label key={p.value} className="flex items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 accent-indigo-600"
                            checked={field.value.includes(p.value)}
                            onChange={(e) =>
                              field.onChange(
                                e.target.checked ? [...field.value, p.value] : field.value.filter((x) => x !== p.value),
                              )
                            }
                          />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  )}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  Managers always see their own teams&apos; leads, calls, tasks and performance.
                </p>
              </fieldset>
            )}

            {!editing && (
              <Field data-invalid={!!errors.password}>
                <FieldLabel htmlFor="password">Initial password</FieldLabel>
                <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
                <FieldDescription>At least 12 characters.</FieldDescription>
                <FieldError errors={[errors.password]} />
              </Field>
            )}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
              {editing ? "Save changes" : "Create account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
