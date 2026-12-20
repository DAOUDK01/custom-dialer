"use client";

import { ShieldCheck, UserCheck, Users } from "lucide-react";
import Link from "next/link";
import { RoleGate } from "@/components/role-gate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useUsers } from "@/features/agents/api";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { DashboardOverview } from "@/features/reports/overview";
import { SystemStatus } from "@/features/system/system-status";

function Stat({ label, value, icon: Icon }: { label: string; value: number | undefined; icon: typeof Users }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent>
        {value === undefined ? <Skeleton className="h-8 w-12" /> : <p className="text-3xl font-semibold">{value}</p>}
      </CardContent>
    </Card>
  );
}

export default function AdminOverviewPage() {
  const me = useCurrentUser();
  const users = useUsers({ status: "all" });
  const list = users.data;
  const activeAgents = list?.filter((u) => u.role === "AGENT" && u.isActive).length;
  const activeAdmins = list?.filter((u) => u.role === "ADMIN" && u.isActive).length;
  const inactive = list?.filter((u) => !u.isActive).length;

  return (
    <RoleGate role="ADMIN">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome, {me.firstName}</h1>
          <p className="text-sm text-muted-foreground">{me.company.name}</p>
        </header>

        <DashboardOverview showTeam />

        <section aria-label="Team" className="grid gap-4 sm:grid-cols-3">
          <Stat label="Active agents" value={activeAgents} icon={UserCheck} />
          <Stat label="Active admins" value={activeAdmins} icon={ShieldCheck} />
          <Stat label="Deactivated" value={inactive} icon={Users} />
        </section>
        {users.isError && (
          <p role="alert" className="text-sm text-red-700">
            Could not load team numbers: {users.error.message}
          </p>
        )}
        <p className="text-sm">
          <Link href="/admin/agents" className="font-medium text-indigo-600 hover:underline">
            Manage agents →
          </Link>
        </p>

        <section aria-label="System status" className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">System status</h2>
          <SystemStatus />
        </section>
      </div>
    </RoleGate>
  );
}
