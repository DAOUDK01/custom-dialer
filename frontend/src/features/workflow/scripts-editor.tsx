"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useCampaigns } from "@/features/crm/api";
import { useDeleteScript, useSaveScript, useScripts, type Script } from "./api";

const NONE = "none";
const PLACEHOLDERS = ["{{contactName}}", "{{firstName}}", "{{businessName}}", "{{agentName}}", "{{city}}", "{{state}}"];

/** Scripts list (left) and editor (right). Read-only for SDRs. */
export function ScriptsEditor() {
  const me = useCurrentUser();
  const canEdit = me.role === "ADMIN" || (me.role === "MANAGER" && me.managerPermissions.includes("MANAGE_SCRIPTS"));
  const scripts = useScripts(undefined, canEdit);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const list = scripts.data ?? [];
  const current = selected === "new" ? null : (list.find((s) => s.id === selected) ?? list[0] ?? null);

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <Card>
        <CardContent className="space-y-1 pt-4">
          {canEdit && (
            <Button size="sm" variant="outline" className="mb-2 w-full" onClick={() => setSelected("new")}>
              <Plus aria-hidden /> New script
            </Button>
          )}
          {scripts.isPending && <Loader2 className="mx-auto animate-spin text-muted-foreground" aria-label="Loading" />}
          {list.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelected(s.id)}
              className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${current?.id === s.id && selected !== "new" ? "bg-indigo-50 text-indigo-800" : "hover:bg-slate-50"}`}
            >
              <span className="font-medium">{s.name}</span>
              <span className="block text-xs text-muted-foreground">
                {s.campaign?.name ?? "All campaigns"}
                {!s.isActive && " · inactive"}
              </span>
            </button>
          ))}
          {!scripts.isPending && list.length === 0 && <p className="text-sm text-muted-foreground">No scripts yet.</p>}
        </CardContent>
      </Card>
      {canEdit ? (
        selected === "new" || current ? (
          <ScriptForm key={selected === "new" ? "new" : current!.id} script={selected === "new" ? null : current} onSaved={(id) => setSelected(id)} />
        ) : null
      ) : current ? (
        <Card>
          <CardHeader>
            <CardTitle>{current.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="whitespace-pre-wrap">{current.body}</p>
            {current.objections.map((o, i) => (
              <div key={i} className="rounded-md bg-slate-50 p-2 ring-1 ring-slate-200">
                <p className="font-medium">“{o.objection}”</p>
                <p className="whitespace-pre-wrap text-slate-700">{o.response}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ScriptForm({ script, onSaved }: { script: Script | null; onSaved: (id: string | null) => void }) {
  const campaigns = useCampaigns();
  const save = useSaveScript();
  const remove = useDeleteScript();
  const [name, setName] = useState(script?.name ?? "");
  const [campaignId, setCampaignId] = useState(script?.campaignId ?? NONE);
  const [body, setBody] = useState(script?.body ?? "");
  const [isActive, setIsActive] = useState(script?.isActive ?? true);
  const [objections, setObjections] = useState(script?.objections ?? []);

  const submit = () =>
    save.mutate(
      {
        id: script?.id,
        payload: {
          name: name.trim(),
          campaignId: campaignId === NONE ? null : campaignId,
          body,
          isActive,
          objections: objections.filter((o) => o.objection.trim() && o.response.trim()),
        },
      },
      {
        onSuccess: (s) => {
          toast.success("Script saved");
          onSaved(s.id);
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
      },
    );

  const campaignItems = { [NONE]: "All campaigns", ...Object.fromEntries((campaigns.data ?? []).map((c) => [c.id, c.name])) };

  return (
    <Card>
      <CardContent className="space-y-4 pt-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted-foreground">Name</span>
            <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="text-sm">
            <span className="mb-1 block text-xs text-muted-foreground">Campaign</span>
            <Select items={campaignItems} value={campaignId} onValueChange={(v) => v && setCampaignId(v as string)}>
              <SelectTrigger className="w-full" aria-label="Campaign">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(campaignItems).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex h-8 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-indigo-600" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
          </label>
        </div>
        <div>
          <span className="mb-1 block text-xs text-muted-foreground">Script</span>
          <textarea
            aria-label="Script"
            className="min-h-64 w-full rounded-lg border px-3 py-2 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            maxLength={20000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <p className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
            Placeholders:
            {PLACEHOLDERS.map((p) => (
              <button key={p} type="button" onClick={() => setBody((b) => b + p)}>
                <Badge variant="outline" className="font-mono">{p}</Badge>
              </button>
            ))}
            and any custom field key.
          </p>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Objection handling</legend>
          {objections.map((o, i) => (
            <div key={i} className="grid gap-2 rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200 sm:grid-cols-[1fr_2fr_auto]">
              <Input aria-label="Objection" placeholder="Objection" value={o.objection} onChange={(e) => setObjections((l) => l.map((x, j) => (j === i ? { ...x, objection: e.target.value } : x)))} />
              <textarea
                aria-label="Response"
                placeholder="Response"
                className="min-h-8 rounded-lg border bg-white px-2.5 py-1 text-sm"
                value={o.response}
                onChange={(e) => setObjections((l) => l.map((x, j) => (j === i ? { ...x, response: e.target.value } : x)))}
              />
              <Button size="icon-sm" variant="ghost" aria-label="Remove objection" onClick={() => setObjections((l) => l.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setObjections((l) => [...l, { objection: "", response: "" }])}>
            <Plus aria-hidden /> Add objection
          </Button>
        </fieldset>
        <div className="flex justify-between gap-2">
          {script ? (
            <Button
              variant="ghost"
              className="text-red-700"
              onClick={() => remove.mutate(script.id, { onSuccess: () => onSaved(null), onError: (e) => toast.error(e.message) })}
            >
              <Trash2 aria-hidden /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button disabled={!name.trim() || save.isPending} onClick={submit}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save script
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
