"use client";

import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useTeams } from "@/features/teams/api";
import { TIMEZONE_OPTIONS, timezoneLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useCampaigns, useSaveCampaign, useSaveFields, useSaveStages, type CampaignPayload } from "./api";
import { STAGE_COLOR_NAMES, stageColor } from "./stage-colors";
import type { Campaign, LeadFieldType, StageKind } from "./types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const KIND_LABELS: Record<StageKind, string> = {
  OPEN: "Open",
  BOOKED: "Appointment",
  WON: "Won",
  LOST: "Lost",
  DNC: "Do not contact",
};
const FIELD_TYPES: Record<LeadFieldType, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  EMAIL: "Email",
  PHONE: "Phone",
  URL: "Link",
  SELECT: "Choice list",
};

function message(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong";
}

function MiniSelect({ label, value, items, onChange, className }: { label: string; value: string; items: Record<string, string>; onChange: (v: string) => void; className?: string }) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v !== null && onChange(v as string)}>
      <SelectTrigger size="sm" className={cn("w-full", className)} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Campaigns, their pipelines and custom lead columns. */
export function CampaignSettings() {
  const campaigns = useCampaigns(true);
  const [editing, setEditing] = useState<Campaign | "new" | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = campaigns.data?.find((c) => c.id === selectedId) ?? campaigns.data?.[0];

  if (campaigns.isPending) return <Loader2 className="mx-auto mt-10 animate-spin text-muted-foreground" aria-label="Loading" />;

  return (
    <div className="grid gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
      <Card className="h-fit">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Campaigns</CardTitle>
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New
          </Button>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1">
            {campaigns.data?.length === 0 && <li className="text-sm text-muted-foreground">No campaigns yet.</li>}
            {campaigns.data?.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100",
                    selected?.id === c.id && "bg-slate-100 font-medium",
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    {!c.isActive && <Badge variant="outline">Paused</Badge>}
                    {c._count.leads}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {selected && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between">
              <div>
                <CardTitle className="text-base">{selected.name}</CardTitle>
                <CardDescription>
                  {selected.team ? `Team ${selected.team.name}` : "Shared with all managers"} · {timezoneLabel(selected.timezone)} · calls{" "}
                  {selected.callingHoursStart}–{selected.callingHoursEnd} lead local time,{" "}
                  {selected.callingDays.map((d) => DAYS[d - 1]).join(", ")}
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditing(selected)}>
                <Pencil aria-hidden /> Edit
              </Button>
            </CardHeader>
          </Card>
          <StagesEditor key={`s-${selected.id}-${selected.updatedAt}-${selected.stages.length}`} campaign={selected} />
          <FieldsEditor key={`f-${selected.id}-${selected.fields.map((f) => f.id).join()}`} campaign={selected} />
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && (
          <CampaignForm
            key={editing === "new" ? "new" : editing.id}
            campaign={editing === "new" ? null : editing}
            onDone={(c) => {
              setEditing(null);
              if (c) setSelectedId(c.id);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function CampaignForm({ campaign, onDone }: { campaign: Campaign | null; onDone: (c?: Campaign) => void }) {
  const me = useCurrentUser();
  const teams = useTeams();
  const save = useSaveCampaign();
  const [v, setV] = useState<CampaignPayload>({
    name: campaign?.name ?? "",
    description: campaign?.description ?? null,
    teamId: campaign?.teamId ?? (me.role === "MANAGER" && teams.data?.length === 1 ? teams.data[0].id : null),
    timezone: campaign?.timezone ?? "America/New_York",
    callingHoursStart: campaign?.callingHoursStart ?? "09:00",
    callingHoursEnd: campaign?.callingHoursEnd ?? "18:00",
    callingDays: campaign?.callingDays ?? [1, 2, 3, 4, 5],
    isActive: campaign?.isActive ?? true,
  });
  const set = <K extends keyof CampaignPayload>(k: K, val: CampaignPayload[K]) => setV((s) => ({ ...s, [k]: val }));

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{campaign ? "Edit campaign" : "New campaign"}</DialogTitle>
        <DialogDescription>New campaigns start with the standard pipeline; change it afterwards.</DialogDescription>
      </DialogHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(
            { id: campaign?.id, payload: { ...v, name: v.name.trim(), description: v.description?.trim() || null } },
            {
              onSuccess: (c) => {
                toast.success(campaign ? "Campaign saved" : "Campaign created");
                onDone(c);
              },
              onError: (err) => toast.error(message(err)),
            },
          );
        }}
      >
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="c-name">Name</FieldLabel>
            <Input id="c-name" required maxLength={120} value={v.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="c-desc">Description</FieldLabel>
            <Input id="c-desc" maxLength={500} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Team</FieldLabel>
              <MiniSelect
                label="Team"
                value={v.teamId ?? ""}
                onChange={(t) => set("teamId", t || null)}
                items={{ "": "Shared (all managers)", ...Object.fromEntries((teams.data ?? []).map((t) => [t.id, t.name])) }}
              />
            </Field>
            <Field>
              <FieldLabel>Target time zone</FieldLabel>
              <MiniSelect
                label="Target time zone"
                value={v.timezone}
                onChange={(t) => set("timezone", t)}
                items={Object.fromEntries(TIMEZONE_OPTIONS.map((t) => [t.value, t.label]))}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="c-start">Calling from (lead&apos;s local time)</FieldLabel>
              <Input id="c-start" type="time" value={v.callingHoursStart} onChange={(e) => set("callingHoursStart", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="c-end">Calling until</FieldLabel>
              <Input id="c-end" type="time" value={v.callingHoursEnd} onChange={(e) => set("callingHoursEnd", e.target.value)} />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Calling days</legend>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => {
                const on = v.callingDays.includes(i + 1);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("callingDays", on ? v.callingDays.filter((x) => x !== i + 1) : [...v.callingDays, i + 1])}
                    className={cn("rounded-md px-2.5 py-1 text-xs ring-1", on ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white ring-slate-300")}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={v.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            Active (paused campaigns are hidden from SDRs&apos; calling lists)
          </label>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button type="button" variant="outline" onClick={() => onDone()}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending || !v.name.trim() || v.callingDays.length === 0}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function StagesEditor({ campaign }: { campaign: Campaign }) {
  const save = useSaveStages();
  const [stages, setStages] = useState(campaign.stages.map((s) => ({ id: s.id as string | undefined, name: s.name, color: s.color, kind: s.kind })));
  const dirty = JSON.stringify(stages) !== JSON.stringify(campaign.stages.map((s) => ({ id: s.id, name: s.name, color: s.color, kind: s.kind })));
  const patch = (i: number, p: Partial<(typeof stages)[number]>) => setStages((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pipeline stages</CardTitle>
        <CardDescription>The order here is the order of the Kanban columns. Leads in a removed stage move to the first stage.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {stages.map((s, i) => (
          <div key={s.id ?? `new-${i}`} className="grid grid-cols-[minmax(9rem,1fr)_8rem_9rem_auto] items-center gap-2">
            <div className="flex items-center gap-2">
              <span className={cn("size-3 shrink-0 rounded-full", stageColor(s.color).dot)} aria-hidden />
              <Input aria-label="Stage name" value={s.name} maxLength={60} onChange={(e) => patch(i, { name: e.target.value })} />
            </div>
            <MiniSelect label="Color" value={s.color} onChange={(c) => patch(i, { color: c })} items={Object.fromEntries(STAGE_COLOR_NAMES.map((c) => [c, c]))} />
            <MiniSelect label="Meaning" value={s.kind} onChange={(k) => patch(i, { kind: k as StageKind })} items={KIND_LABELS} />
            <div className="flex">
              <Button size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => setStages((l) => move(l, i, -1))}>
                <ArrowUp aria-hidden />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => setStages((l) => move(l, i, 1))}>
                <ArrowDown aria-hidden />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${s.name}`} disabled={stages.length === 1} onClick={() => setStages((l) => l.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={() => setStages((l) => [...l, { id: undefined, name: `Stage ${l.length + 1}`, color: "slate", kind: "OPEN" }])}>
            <Plus aria-hidden /> Add stage
          </Button>
          <Button
            size="sm"
            disabled={!dirty || save.isPending || stages.some((s) => !s.name.trim())}
            onClick={() =>
              save.mutate(
                { id: campaign.id, stages: stages.map((s) => ({ ...s, name: s.name.trim() })) },
                { onSuccess: () => toast.success("Pipeline saved"), onError: (e) => toast.error(message(e)) },
              )
            }
          >
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save pipeline
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function FieldsEditor({ campaign }: { campaign: Campaign }) {
  const save = useSaveFields();
  const initial = campaign.fields.map((f) => ({
    id: f.id as string | undefined,
    label: f.label,
    type: f.type,
    options: f.options.join(", "),
    showOnCard: f.showOnCard,
  }));
  const [fields, setFields] = useState(initial);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);
  const patch = (i: number, p: Partial<(typeof fields)[number]>) => setFields((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Custom lead columns</CardTitle>
        <CardDescription>Extra columns for this campaign&apos;s leads (any number). Values of a removed column stay stored.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {fields.length === 0 && <p className="text-sm text-muted-foreground">None yet. Columns are also created while importing a sheet.</p>}
        {fields.map((f, i) => (
          <div key={f.id ?? `new-${i}`} className="grid grid-cols-[minmax(9rem,1fr)_9rem_auto_auto] items-center gap-2">
            <div className="space-y-1">
              <Input aria-label="Column name" value={f.label} maxLength={80} onChange={(e) => patch(i, { label: e.target.value })} />
              {f.type === "SELECT" && (
                <Input aria-label="Choices, separated by commas" placeholder="Choices, separated by commas" value={f.options} onChange={(e) => patch(i, { options: e.target.value })} />
              )}
            </div>
            <MiniSelect label="Type" value={f.type} onChange={(t) => patch(i, { type: t as LeadFieldType })} items={FIELD_TYPES} />
            <label className="flex items-center gap-1 text-xs whitespace-nowrap">
              <input type="checkbox" className="size-4 accent-indigo-600" checked={f.showOnCard} onChange={(e) => patch(i, { showOnCard: e.target.checked })} />
              Show on card
            </label>
            <div className="flex">
              <Button size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => setFields((l) => move(l, i, -1))}>
                <ArrowUp aria-hidden />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${f.label}`} onClick={() => setFields((l) => l.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={() => setFields((l) => [...l, { id: undefined, label: "", type: "TEXT", options: "", showOnCard: false }])}>
            <Plus aria-hidden /> Add column
          </Button>
          <Button
            size="sm"
            disabled={!dirty || save.isPending || fields.some((f) => !f.label.trim())}
            onClick={() =>
              save.mutate(
                {
                  id: campaign.id,
                  fields: fields.map((f) => ({
                    id: f.id,
                    label: f.label.trim(),
                    type: f.type,
                    showOnCard: f.showOnCard,
                    options: f.options.split(",").map((o) => o.trim()).filter(Boolean),
                  })),
                },
                { onSuccess: () => toast.success("Columns saved"), onError: (e) => toast.error(message(e)) },
              )
            }
          >
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save columns
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
