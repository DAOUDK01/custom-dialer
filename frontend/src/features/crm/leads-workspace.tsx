"use client";

import { LayoutGrid, Plus, Sheet, Upload } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { cn } from "@/lib/utils";
import { useCampaign, useCampaigns } from "./api";
import { KanbanView } from "./kanban-view";
import { LeadFilterBar } from "./lead-filter-bar";
import { filtersFrom, useLeadListState } from "./list-state";
import { SheetView } from "./sheet-view";

/**
 * The two synchronized views of one lead list. Filters live in the URL and
 * lead data in one shared cache, so an edit in either view shows in both.
 */
export function LeadsWorkspace({ title, defaultView }: { title: string; defaultView: "sheet" | "board" }) {
  const me = useCurrentUser();
  const { state, update } = useLeadListState();
  const campaigns = useCampaigns();
  // The board needs one campaign's stages: default to the first one.
  const campaignId = state.campaignId ?? (defaultView === "board" ? campaigns.data?.[0]?.id : undefined);
  const campaign = useCampaign(campaignId);
  const params = useSearchParams();
  const view = params.get("view") === "board" ? "board" : params.get("view") === "sheet" ? "sheet" : defaultView;
  const filters = filtersFrom({ ...state, campaignId });

  return (
    <div className="mx-auto max-w-[1600px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {me.role === "AGENT" ? "Your assigned leads, by campaign and list week." : "Leads by campaign and list week. Sheet and board show the same leads."}
          </p>
        </div>
        <div className="flex gap-2">
          <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200" role="group" aria-label="View">
            {(
              [
                ["sheet", "Sheet", Sheet],
                ["board", "Board", LayoutGrid],
              ] as const
            ).map(([v, label, Icon]) => (
              <Link
                key={v}
                href={`/leads?${new URLSearchParams({ ...Object.fromEntries(Object.entries({ ...state, campaignId }).filter(([, x]) => x)), view: v }).toString()}`}
                aria-current={view === v ? "page" : undefined}
                className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", view === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            ))}
          </div>
          {me.role !== "AGENT" && (
            <>
              <Button variant="outline" nativeButton={false} render={<Link href="/leads/new" />}>
                <Plus aria-hidden /> Lead
              </Button>
              <Button nativeButton={false} render={<Link href={campaignId ? `/leads/import?campaignId=${campaignId}` : "/leads/import"} />}>
                <Upload aria-hidden /> Import
              </Button>
            </>
          )}
        </div>
      </header>

      <LeadFilterBar state={{ ...state, campaignId }} update={update} campaign={campaign.data} />

      {view === "board" ? <KanbanView filters={filters} campaign={campaign.data} /> : <SheetView filters={filters} campaign={campaign.data} />}
    </div>
  );
}
