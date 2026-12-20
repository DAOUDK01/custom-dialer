"use client";

import { RoleGate } from "@/components/role-gate";
import { TeamsBoard } from "@/features/teams/teams-board";

export default function TeamsPage() {
  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
          <p className="text-sm text-muted-foreground">Managers lead teams of SDRs and see their work.</p>
        </header>
        <TeamsBoard />
      </div>
    </RoleGate>
  );
}
