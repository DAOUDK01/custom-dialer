"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { ROLE_LABELS } from "@/features/auth/types";

export default function ProfilePage() {
  const me = useCurrentUser();
  const rows: [string, string][] = [
    ["Name", `${me.firstName} ${me.lastName}`],
    ["Email", me.email],
    ["Phone", me.phone ?? "—"],
    ["Role", ROLE_LABELS[me.role]],
    ["Company", me.company.name],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your account</CardTitle>
          <CardDescription>Only an administrator can change these details.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Change password</CardTitle>
          <CardDescription>Changing it signs you out of every other device.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
