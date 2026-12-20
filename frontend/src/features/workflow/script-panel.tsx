"use client";

import { FileText } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/auth-provider";
import type { Lead } from "@/features/crm/types";
import { useScripts } from "./api";

/** Fills {{contactName}}, {{businessName}}, {{agentName}}, {{city}}, {{state}} and custom field keys. */
export function renderScript(body: string, lead: Lead, agentName: string): string {
  const values: Record<string, string> = {
    contactName: lead.contactName ?? "there",
    firstName: lead.contactName?.split(" ")[0] ?? "there",
    businessName: lead.businessName ?? "your business",
    agentName,
    city: lead.city ?? "",
    state: lead.state ?? "",
    decisionMakerName: lead.decisionMakerName ?? "",
  };
  for (const [k, v] of Object.entries(lead.customFields ?? {})) if (v !== null) values[k] = String(v);
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => values[key] ?? m);
}

/** Calling script and objection handling, next to the dialer. */
export function ScriptPanel({ lead }: { lead: Lead }) {
  const me = useCurrentUser();
  const scripts = useScripts(lead.campaignId);
  const [chosen, setChosen] = useState<string | null>(null);
  const list = scripts.data ?? [];
  // Campaign-specific scripts come first.
  const script = list.find((s) => s.id === chosen) ?? list[0];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="size-4" aria-hidden /> Script
        </CardTitle>
        {list.length > 1 && (
          <Select items={Object.fromEntries(list.map((s) => [s.id, s.name]))} value={script?.id ?? null} onValueChange={(v) => v && setChosen(v as string)}>
            <SelectTrigger size="sm" className="w-48" aria-label="Script">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {list.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </CardHeader>
      <CardContent>
        {!script ? (
          <p className="text-sm text-muted-foreground">No script for this campaign yet. Managers add them under Scripts.</p>
        ) : (
          <div className="space-y-3">
            <div className="max-h-72 overflow-y-auto rounded-lg bg-amber-50/60 p-3 text-sm leading-relaxed whitespace-pre-wrap ring-1 ring-amber-200">
              {renderScript(script.body, lead, me.firstName)}
            </div>
            {script.objections.length > 0 && (
              <div>
                <h4 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Objection handling</h4>
                <ul className="space-y-1">
                  {script.objections.map((o, i) => (
                    <li key={i}>
                      <details className="rounded-md bg-slate-50 px-3 py-1.5 text-sm ring-1 ring-slate-200">
                        <summary className="cursor-pointer font-medium">“{o.objection}”</summary>
                        <p className="mt-1 whitespace-pre-wrap text-slate-700">{renderScript(o.response, lead, me.firstName)}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
