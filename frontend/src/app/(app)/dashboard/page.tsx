"use client";

import { Clock, Phone } from "lucide-react";
import Link from "next/link";
import { RoleGate } from "@/components/role-gate";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { DashboardOverview } from "@/features/reports/overview";

export default function AgentDashboardPage() {
  const me = useCurrentUser();
  const profile = me.agentProfile;

  return (
    <RoleGate role={["AGENT", "MANAGER"]}>
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Hello, {me.firstName}</h1>
          <p className="text-sm text-muted-foreground">{me.company.name}</p>
        </header>

        <DashboardOverview showTeam={me.role === "MANAGER"} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Phone className="size-4" aria-hidden />
                Calling
              </CardTitle>
              <CardDescription>
                Call US numbers from your browser with the{" "}
                <Link href="/dialer" className="font-medium text-indigo-600 underline-offset-2 hover:underline">
                  Dialer
                </Link>
                , or work your callbacks and leads from a calling session.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="size-4" aria-hidden />
                Your settings
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p>
                <span className="text-muted-foreground">Timezone:</span> {profile?.timezone ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Daily call limit:</span>{" "}
                {profile?.dailyCallLimit ?? "No limit"}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </RoleGate>
  );
}
