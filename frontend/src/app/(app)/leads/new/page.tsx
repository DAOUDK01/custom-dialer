"use client";

import { RoleGate } from "@/components/role-gate";
import { NewLeadForm } from "@/features/crm/new-lead-form";

export default function NewLeadPage() {
  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Add a lead</h1>
        <NewLeadForm />
      </div>
    </RoleGate>
  );
}
