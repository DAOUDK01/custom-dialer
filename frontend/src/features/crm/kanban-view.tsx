"use client";

import { CalendarClock, LayoutList, Loader2, Phone, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clockIn, formatWhen } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useLeads, useUpdateLead } from "./api";
import { stageColor } from "./stage-colors";
import { useColumnPrefs } from "./use-column-prefs";
import { OUTCOME_LABELS, type Campaign, type Lead, type LeadFilters } from "./types";

/** What a card can show; custom fields marked "show on card" are added per campaign. */
const CARD_FIELDS = [
  { id: "contactName", label: "Contact" },
  { id: "phone", label: "Phone" },
  { id: "localTime", label: "Local time" },
  { id: "location", label: "City / state" },
  { id: "assignedTo", label: "SDR" },
  { id: "lastOutcome", label: "Last outcome" },
  { id: "nextFollowUpAt", label: "Next follow-up" },
  { id: "email", label: "Email", defaultHidden: true },
  { id: "callAttempts", label: "Call attempts", defaultHidden: true },
] as const;

const MAX_CARDS = 1000;

/**
 * Pipeline board. Dragging a card to another column changes its stage; the
 * same cached leads feed the sheet view, so both stay in step.
 */
export function KanbanView({ filters, campaign }: { filters: LeadFilters; campaign: Campaign | undefined }) {
  const leads = useLeads({ ...filters, stageId: undefined, sort: "updatedAt", order: "desc", page: 1, pageSize: MAX_CARDS }, !!campaign);
  const update = useUpdateLead(campaign);
  const prefs = useColumnPrefs(campaign?.id ?? "all", [...CARD_FIELDS], "bd:cardfields");
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  if (!campaign) {
    return (
      <div className="rounded-lg border border-dashed bg-white p-10 text-center text-sm text-muted-foreground">
        <LayoutList className="mx-auto mb-2 size-6" aria-hidden />
        Choose a campaign to see its pipeline.
      </div>
    );
  }

  const items = leads.data?.items ?? [];
  const byStage = new Map<string, Lead[]>(campaign.stages.map((s) => [s.id, []]));
  for (const lead of items) byStage.get(lead.stageId)?.push(lead);

  const drop = (stageId: string) => {
    const id = dragging;
    setDragging(null);
    setOver(null);
    const lead = items.find((l) => l.id === id);
    if (!lead || lead.stageId === stageId) return;
    update.mutate(
      { id: lead.id, patch: { stageId } },
      { onError: (e) => toast.error(e instanceof Error ? e.message : "Could not move the lead") },
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {leads.isPending ? "Loading…" : `${(leads.data?.total ?? 0).toLocaleString()} leads`}
          {(leads.data?.total ?? 0) > MAX_CARDS && ` (showing the ${MAX_CARDS} most recently updated; narrow the period to see others)`}
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <SlidersHorizontal aria-hidden /> Card fields
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Show on cards</DropdownMenuLabel>
              {CARD_FIELDS.map((f) => (
                <DropdownMenuCheckboxItem key={f.id} checked={prefs.isVisible(f.id)} onCheckedChange={() => prefs.toggle(f.id)}>
                  {f.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
            <p className="px-2 py-1.5 text-xs text-muted-foreground">Custom fields: choose “Show on card” in campaign settings.</p>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4" role="list" aria-label="Pipeline stages">
        {campaign.stages.map((stage) => {
          const cards = byStage.get(stage.id) ?? [];
          const color = stageColor(stage.color);
          return (
            <section
              key={stage.id}
              role="listitem"
              aria-label={`${stage.name}, ${cards.length} leads`}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-lg border-t-4 bg-slate-100/80",
                color.column,
                over === stage.id && "ring-2 ring-indigo-400",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                if (over !== stage.id) setOver(stage.id);
              }}
              onDragLeave={() => setOver((o) => (o === stage.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(stage.id);
              }}
            >
              <header className="flex items-center justify-between px-3 py-2">
                <h3 className="truncate text-sm font-semibold">{stage.name}</h3>
                <span className="rounded-full bg-white px-2 text-xs text-muted-foreground">{cards.length}</span>
              </header>
              <div className="flex max-h-[calc(100vh-16rem)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {leads.isPending && <Loader2 className="mx-auto my-4 size-4 animate-spin text-muted-foreground" aria-hidden />}
                {cards.map((lead) => (
                  <LeadCard
                    key={lead.id}
                    lead={lead}
                    campaign={campaign}
                    show={prefs.isVisible}
                    dragging={dragging === lead.id}
                    onDragStart={() => setDragging(lead.id)}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    onMove={(stageId) => update.mutate({ id: lead.id, patch: { stageId } })}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function LeadCard({
  lead,
  campaign,
  show,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  lead: Lead;
  campaign: Campaign;
  show: (id: string) => boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stageId: string) => void;
}) {
  const custom = campaign.fields.filter((f) => f.showOnCard);
  const rows: [string, string][] = [];
  if (show("contactName") && lead.contactName) rows.push(["Contact", lead.contactName]);
  if (show("phone")) rows.push(["Phone", lead.phone]);
  if (show("email") && lead.email) rows.push(["Email", lead.email]);
  if (show("localTime")) rows.push(["Local", clockIn(lead.timezone)]);
  if (show("location") && (lead.city || lead.state)) rows.push(["Location", [lead.city, lead.state].filter(Boolean).join(", ")]);
  if (show("assignedTo")) rows.push(["SDR", lead.assignedTo ? `${lead.assignedTo.firstName} ${lead.assignedTo.lastName}` : "Unassigned"]);
  if (show("lastOutcome") && lead.lastOutcome) rows.push(["Outcome", OUTCOME_LABELS[lead.lastOutcome]]);
  if (show("callAttempts")) rows.push(["Calls", String(lead.callAttempts)]);
  if (show("nextFollowUpAt") && lead.nextFollowUpAt) rows.push(["Follow-up", formatWhen(lead.nextFollowUpAt)]);
  for (const f of custom) {
    const v = lead.customFields?.[f.key];
    if (v !== null && v !== undefined && v !== "") rows.push([f.label, String(v)]);
  }
  const index = campaign.stages.findIndex((s) => s.id === lead.stageId);

  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", lead.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onKeyDown={(e) => {
        // Keyboard alternative to dragging: Alt+← / Alt+→ moves between stages.
        if (!e.altKey) return;
        const next = e.key === "ArrowRight" ? campaign.stages[index + 1] : e.key === "ArrowLeft" ? campaign.stages[index - 1] : undefined;
        if (next) {
          e.preventDefault();
          onMove(next.id);
        }
      }}
      tabIndex={0}
      aria-label={`${lead.businessName ?? lead.contactName ?? lead.phone}. Alt+Left or Alt+Right moves it to another stage.`}
      className={cn(
        "cursor-grab rounded-lg bg-white p-3 text-xs shadow-sm ring-1 ring-slate-200 focus-visible:ring-2 focus-visible:ring-indigo-500 active:cursor-grabbing",
        dragging && "opacity-40",
        lead.doNotContact && "opacity-60",
      )}
    >
      <Link href={`/leads/${lead.id}`} className="block truncate text-sm font-medium text-slate-900 hover:underline">
        {lead.businessName ?? lead.contactName ?? lead.phone}
      </Link>
      <dl className="mt-1.5 space-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="w-16 shrink-0 text-slate-400">{k}</dt>
            <dd className="truncate text-slate-700">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 flex gap-1">
        <Button
          size="xs"
          variant="outline"
          className="text-emerald-700"
          disabled={lead.doNotContact}
          nativeButton={lead.doNotContact}
          render={lead.doNotContact ? undefined : <Link href={`/leads/${lead.id}?call=1`} />}
        >
          <Phone aria-hidden /> Call
        </Button>
        <Button size="xs" variant="outline" nativeButton={false} render={<Link href={`/leads/${lead.id}?tab=tasks`} />}>
          <CalendarClock aria-hidden /> Follow-up
        </Button>
      </div>
    </article>
  );
}
