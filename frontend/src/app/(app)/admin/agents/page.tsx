"use client";

import { RoleGate } from "@/components/role-gate";
import { AgentsTable } from "@/features/agents/agents-table";

export default function AgentsPage() {
  return (
    <RoleGate role="ADMIN">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Agents & admins</h1>
          <p className="text-sm text-muted-foreground">
            Create accounts, change roles and limits, and remove access. Changes apply immediately.
          </p>
        </header>
        <AgentsTable />
      </div>
    </RoleGate>
  );
}
