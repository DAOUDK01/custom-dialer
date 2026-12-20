"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FullPageSpinner } from "@/components/full-page-spinner";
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
        <Suspense fallback={<FullPageSpinner />}>
          <ImportFromCampaign />
        </Suspense>
      </div>
    </RoleGate>
  );
}

/** Opened from Lead Lists with a campaign filter: import into that campaign. */
function ImportFromCampaign() {
  const campaignId = useSearchParams().get("campaignId") ?? "";
  return <ImportWizard key={campaignId} initialCampaignId={campaignId} />;
}
