"use client";

import { Suspense } from "react";
import { FullPageSpinner } from "@/components/full-page-spinner";
import { LeadsWorkspace } from "@/features/crm/leads-workspace";

export default function LeadListsPage() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <LeadsWorkspace title="Lead lists" defaultView="sheet" />
    </Suspense>
  );
}
