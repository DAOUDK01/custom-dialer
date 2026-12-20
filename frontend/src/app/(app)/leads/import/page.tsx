"use client";

import { RoleGate } from "@/components/role-gate";
import { ImportWizard } from "@/features/crm/import-wizard";

export default function ImportLeadsPage() {
  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Import leads</h1>
          <p className="text-sm text-muted-foreground">Upload a sheet, map its columns, check for duplicates, and hand the leads to your SDRs.</p>
        </header>
        <ImportWizard />
      </div>
    </RoleGate>
  );
}
