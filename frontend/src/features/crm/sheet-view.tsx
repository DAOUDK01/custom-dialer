"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Loader2, Phone, Trash2, UserPlus, X } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { clockIn, formatDay, formatWhen } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useAssignees, useBulkLeads, useLeads, useUpdateLead } from "./api";
import { EditableCell } from "./editable-cell";
import { StagePicker } from "./stage-picker";
import { useColumnPrefs } from "./use-column-prefs";
import { OUTCOME_LABELS, type Campaign, type Lead, type LeadFilters, type LeadUpdate } from "./types";

type ColumnKind = "text" | "stage" | "assignee" | "readonly";

export interface ColumnDef {
  id: string;
  label: string;
  kind: ColumnKind;
  /** Server sort key, when the column can be sorted. */
  sort?: string;
  /** Read a display value. */
  get: (lead: Lead) => string;
  /** Build the update for an edited text value. */
  set?: (value: string) => LeadUpdate;
  width?: string;
  defaultHidden?: boolean;
}

const nullable = (v: string) => (v.trim() === "" ? null : v.trim());

function standardColumns(): ColumnDef[] {
  const text = (id: keyof Lead, label: string, opts: Partial<ColumnDef> = {}): ColumnDef => ({
    id,
    label,
    kind: "text",
    get: (l) => (l[id] as string | null) ?? "",
    set: (v) => ({ [id]: nullable(v) }) as LeadUpdate,
    ...opts,
  });
  return [
    text("businessName", "Business", { sort: "businessName", width: "min-w-48" }),
    text("contactName", "Contact", { sort: "contactName", width: "min-w-40" }),
    text("phone", "Phone", { sort: "phone", width: "min-w-36", set: (v) => ({ phone: v.trim() }) }),
    text("email", "Email", { width: "min-w-48" }),
    text("title", "Title", { defaultHidden: true }),
    text("website", "Website", { defaultHidden: true }),
    text("address", "Address", { defaultHidden: true }),
    text("city", "City", { sort: "city" }),
    text("state", "State", { sort: "state", width: "min-w-20" }),
    text("zip", "ZIP", { defaultHidden: true }),
    { id: "localTime", label: "Local time", kind: "readonly", get: (l) => clockIn(l.timezone), width: "min-w-28" },
    { id: "stage", label: "Stage", kind: "stage", sort: "stage", get: (l) => l.stage.name, width: "min-w-44" },
    {
      id: "assignedTo",
      label: "SDR",
      kind: "assignee",
      get: (l) => (l.assignedTo ? `${l.assignedTo.firstName} ${l.assignedTo.lastName}` : "Unassigned"),
      width: "min-w-36",
    },
    { id: "lastOutcome", label: "Last outcome", kind: "readonly", get: (l) => (l.lastOutcome ? OUTCOME_LABELS[l.lastOutcome] : "") },
    { id: "callAttempts", label: "Calls", kind: "readonly", sort: "callAttempts", get: (l) => String(l.callAttempts) },
    { id: "lastCalledAt", label: "Last called", kind: "readonly", sort: "lastCalledAt", get: (l) => (l.lastCalledAt ? formatWhen(l.lastCalledAt) : "") },
    {
      id: "nextFollowUpAt",
      label: "Follow-up",
      kind: "readonly",
      sort: "nextFollowUpAt",
      get: (l) => (l.nextFollowUpAt ? formatWhen(l.nextFollowUpAt) : ""),
    },
    text("decisionMakerName", "Decision maker", { defaultHidden: true }),
    text("decisionMakerTitle", "DM title", { defaultHidden: true }),
    text("decisionMakerEmail", "DM email", { defaultHidden: true }),
    { id: "listDate", label: "List date", kind: "readonly", sort: "listDate", get: (l) => formatDay(l.listDate), defaultHidden: true },
  ];
}

export function columnsFor(campaign: Campaign | undefined): ColumnDef[] {
  const custom: ColumnDef[] = (campaign?.fields ?? []).map((f) => ({
    id: `cf:${f.key}`,
    label: f.label,
    kind: "text",
    get: (l) => {
      const v = l.customFields?.[f.key];
      return v === null || v === undefined ? "" : String(v);
    },
    set: (v) => ({ customFields: { [f.key]: v.trim() === "" ? null : v.trim() } }),
    width: "min-w-32",
  }));
  return [...standardColumns(), ...custom];
}

/**
 * Spreadsheet-style lead list: editable cells, colored stage dropdowns,
 * sorting, column visibility, bulk actions and a call button per row.
 */
export function SheetView({ filters, campaign }: { filters: LeadFilters; campaign: Campaign | undefined }) {
  const me = useCurrentUser();
  const isStaff = me.role !== "AGENT";
  const [sort, setSort] = useState<{ key: string; order: "asc" | "desc" }>({ key: "createdAt", order: "desc" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const pageSize = 100;

  const leads = useLeads({ ...filters, sort: sort.key, order: sort.order, page, pageSize });
  const update = useUpdateLead(campaign);
  const columns = columnsFor(campaign);
  const prefs = useColumnPrefs(campaign?.id ?? "all", columns);
  const visible = columns.filter((c) => prefs.isVisible(c.id) && (c.kind !== "assignee" || isStaff));

  const items = leads.data?.items ?? [];
  const total = leads.data?.total ?? 0;
  const allOnPage = items.length > 0 && items.every((l) => selected.has(l.id));

  const save = (lead: Lead, patch: LeadUpdate) =>
    update.mutate({ id: lead.id, patch }, { onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save") });

  const toggleSort = (key: string) => {
    setSort((s) => (s.key === key ? { key, order: s.order === "asc" ? "desc" : "asc" } : { key, order: "asc" }));
    setPage(1);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {leads.isPending ? "Loading…" : `${total.toLocaleString()} lead${total === 1 ? "" : "s"}`}
          {leads.isFetching && !leads.isPending && <Loader2 className="ml-2 inline size-3 animate-spin" aria-hidden />}
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            <Columns3 aria-hidden /> Columns
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-96 w-56 overflow-y-auto">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Show columns</DropdownMenuLabel>
              {columns.map((c) => (
                <DropdownMenuCheckboxItem key={c.id} checked={prefs.isVisible(c.id)} onCheckedChange={() => prefs.toggle(c.id)}>
                  {c.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {selected.size > 0 && (
        <BulkBar ids={[...selected]} campaign={campaign} isStaff={isStaff} onDone={() => setSelected(new Set())} />
      )}

      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs font-medium text-slate-600">
            <tr>
              <th className="w-10 border-b px-2 py-2">
                <input
                  type="checkbox"
                  aria-label="Select all leads on this page"
                  className="size-4 accent-indigo-600"
                  checked={allOnPage}
                  onChange={(e) =>
                    setSelected((s) => {
                      const next = new Set(s);
                      for (const l of items) {
                        if (e.target.checked) next.add(l.id);
                        else next.delete(l.id);
                      }
                      return next;
                    })
                  }
                />
              </th>
              <th className="w-12 border-b px-2 py-2">
                <span className="sr-only">Call</span>
              </th>
              {visible.map((c) => (
                <th key={c.id} className={cn("border-b border-l px-2 py-2 whitespace-nowrap", c.width)}>
                  {c.sort ? (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-slate-900" onClick={() => toggleSort(c.sort!)}>
                      {c.label}
                      {sort.key === c.sort &&
                        (sort.order === "asc" ? <ArrowUp className="size-3" aria-label="ascending" /> : <ArrowDown className="size-3" aria-label="descending" />)}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {leads.isError && (
              <tr>
                <td colSpan={visible.length + 2} className="py-10 text-center text-red-700" role="alert">
                  {leads.error instanceof Error ? leads.error.message : "Could not load leads"}
                </td>
              </tr>
            )}
            {!leads.isPending && items.length === 0 && (
              <tr>
                <td colSpan={visible.length + 2} className="py-10 text-center text-muted-foreground">
                  No leads match these filters.
                </td>
              </tr>
            )}
            {items.map((lead) => (
              <tr key={lead.id} className={cn("hover:bg-slate-50", selected.has(lead.id) && "bg-indigo-50/60", lead.doNotContact && "text-slate-400")}>
                <td className="border-b px-2 py-1">
                  <input
                    type="checkbox"
                    aria-label={`Select ${lead.businessName ?? lead.phone}`}
                    className="size-4 accent-indigo-600"
                    checked={selected.has(lead.id)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.add(lead.id);
                        else next.delete(lead.id);
                        return next;
                      })
                    }
                  />
                </td>
                <td className="border-b px-1 py-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-emerald-700 hover:bg-emerald-50"
                    aria-label={`Open and call ${lead.businessName ?? lead.phone}`}
                    disabled={lead.doNotContact}
                    nativeButton={lead.doNotContact}
                    render={lead.doNotContact ? undefined : <Link href={`/leads/${lead.id}?call=1`} />}
                  >
                    <Phone aria-hidden />
                  </Button>
                </td>
                {visible.map((c) => (
                  <td key={c.id} className="border-b border-l px-0 py-0 align-middle">
                    <Cell lead={lead} column={c} campaign={campaign} isStaff={isStaff} onSave={(patch) => save(lead, patch)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > pageSize && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">
            Page {page} of {Math.ceil(total / pageSize)}
          </span>
          <Button size="icon-sm" variant="outline" aria-label="Previous page" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Next page"
            disabled={page * pageSize >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}

function Cell({
  lead,
  column,
  campaign,
  isStaff,
  onSave,
}: {
  lead: Lead;
  column: ColumnDef;
  campaign: Campaign | undefined;
  isStaff: boolean;
  onSave: (patch: LeadUpdate) => void;
}) {
  if (column.kind === "stage") {
    const stages = campaign?.stages.filter((s) => s.id) ?? [];
    return (
      <div className="px-1 py-0.5">
        <StagePicker stage={lead.stage} stages={stages} onChange={(stageId) => onSave({ stageId })} disabled={!campaign} />
      </div>
    );
  }
  if (column.kind === "assignee") {
    return <AssigneeCell lead={lead} disabled={!isStaff} onSave={onSave} />;
  }
  if (column.kind === "readonly" || !column.set) {
    return <div className="truncate px-2 py-1.5 text-slate-600">{column.get(lead)}</div>;
  }
  return <EditableCell value={column.get(lead)} label={column.label} onCommit={(v) => onSave(column.set!(v))} />;
}

function AssigneeCell({ lead, disabled, onSave }: { lead: Lead; disabled: boolean; onSave: (patch: LeadUpdate) => void }) {
  const assignees = useAssignees();
  const items = { "": "Unassigned", ...Object.fromEntries(assignees.data.map((a) => [a.id, a.name])) };
  if (lead.assignedTo && !(lead.assignedTo.id in items)) {
    (items as Record<string, string>)[lead.assignedTo.id] = `${lead.assignedTo.firstName} ${lead.assignedTo.lastName}`;
  }
  return (
    <Select
      items={items}
      value={lead.assignedToId ?? ""}
      onValueChange={(v) => onSave({ assignedToId: (v as string | null) || null })}
      disabled={disabled}
    >
      <SelectTrigger size="sm" className="h-8 w-full rounded-none border-0 shadow-none" aria-label="SDR">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function BulkBar({ ids, campaign, isStaff, onDone }: { ids: string[]; campaign: Campaign | undefined; isStaff: boolean; onDone: () => void }) {
  const bulk = useBulkLeads();
  const assignees = useAssignees();
  const run = (body: Parameters<typeof bulk.mutate>[0], label: string) =>
    bulk.mutate(body, {
      onSuccess: (r) => {
        toast.success(`${r.count} lead${r.count === 1 ? "" : "s"} ${label}`);
        onDone();
      },
      onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong"),
    });

  const stageItems = Object.fromEntries((campaign?.stages ?? []).map((s) => [s.id, s.name]));
  const assigneeItems = { "": "Unassigned", ...Object.fromEntries(assignees.data.map((a) => [a.id, a.name])) };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm ring-1 ring-indigo-200" role="region" aria-label="Bulk actions">
      <span className="font-medium">{ids.length} selected</span>
      {campaign && (
        <Select items={stageItems} value={null} onValueChange={(v) => v && run({ action: "stage", ids, stageId: v as string }, "moved")}>
          <SelectTrigger size="sm" className="w-44 bg-white" aria-label="Move selected to stage">
            <SelectValue placeholder="Move to stage…" />
          </SelectTrigger>
          <SelectContent>
            {campaign.stages.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {isStaff && (
        <Select
          items={assigneeItems}
          value={null}
          onValueChange={(v) => v !== null && run({ action: "assign", ids, assignedToId: (v as string) || null }, "assigned")}
        >
          <SelectTrigger size="sm" className="w-44 bg-white" aria-label="Assign selected to SDR">
            <UserPlus className="size-3.5" aria-hidden />
            <SelectValue placeholder="Assign to…" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(assigneeItems).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {isStaff && (
        <Button
          size="sm"
          variant="outline"
          className="bg-white text-red-700"
          onClick={() => {
            if (window.confirm(`Delete ${ids.length} lead(s)? This cannot be undone.`)) run({ action: "delete", ids }, "deleted");
          }}
        >
          <Trash2 aria-hidden /> Delete
        </Button>
      )}
      {bulk.isPending && <Loader2 className="size-4 animate-spin" aria-label="Working" />}
      <Button size="sm" variant="ghost" className="ml-auto" onClick={onDone}>
        <X aria-hidden /> Clear
      </Button>
    </div>
  );
}
