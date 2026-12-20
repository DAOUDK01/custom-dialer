"use client";

import { Suspense } from "react";
import { FullPageSpinner } from "@/components/full-page-spinner";
import { KanbanView } from "@/features/crm/kanban-view";
import { useCampaign, useCampaigns } from "@/features/crm/api";
import { LeadFilterBar } from "@/features/crm/lead-filter-bar";
import { filtersFrom, useLeadListState } from "@/features/crm/list-state";

function Opportunities() {
  const { state, update } = useLeadListState();
  const campaigns = useCampaigns();
  const campaignId = state.campaignId ?? campaigns.data?.[0]?.id;
  const campaign = useCampaign(campaignId);
  return (
    <div className="mx-auto max-w-[1600px] space-y-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Opportunities</h1>
        <p className="text-sm text-muted-foreground">Drag a lead between stages. Changes show in the lead sheet too.</p>
      </header>
      <LeadFilterBar state={{ ...state, campaignId }} update={update} campaign={campaign.data} />
      <KanbanView filters={filtersFrom({ ...state, campaignId })} campaign={campaign.data} />
    </div>
  );
}

export default function OpportunitiesPage() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Opportunities />
    </Suspense>
  );
}
