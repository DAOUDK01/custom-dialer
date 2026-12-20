"use client";

import { Building2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useUpdateLead } from "@/features/crm/api";
import { EditableCell } from "@/features/crm/editable-cell";
import type { Campaign, Lead, LeadUpdate } from "@/features/crm/types";
import { timezoneLabel } from "@/lib/time";

type Row = { key: keyof LeadUpdate; label: string; value: string | null };

/**
 * Business, contact and decision-maker details, editable in place during the
 * call (each field saves on Enter or when leaving it).
 */
export function LeadInfo({ lead, campaign }: { lead: Lead; campaign: Campaign | undefined }) {
  const update = useUpdateLead(campaign);
  const save = (patch: LeadUpdate) =>
    update.mutate({ id: lead.id, patch }, { onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save") });
  const text = (v: string) => (v.trim() === "" ? null : v.trim());

  const business: Row[] = [
    { key: "businessName", label: "Business", value: lead.businessName },
    { key: "website", label: "Website", value: lead.website },
    { key: "address", label: "Address", value: lead.address },
    { key: "city", label: "City", value: lead.city },
    { key: "state", label: "State", value: lead.state },
    { key: "zip", label: "ZIP", value: lead.zip },
  ];
  const contact: Row[] = [
    { key: "contactName", label: "Contact", value: lead.contactName },
    { key: "title", label: "Title", value: lead.title },
    { key: "email", label: "Email", value: lead.email },
    { key: "decisionMakerName", label: "Decision maker", value: lead.decisionMakerName },
    { key: "decisionMakerTitle", label: "DM title", value: lead.decisionMakerTitle },
    { key: "decisionMakerEmail", label: "DM email", value: lead.decisionMakerEmail },
    { key: "decisionMakerPhone", label: "DM phone", value: lead.decisionMakerPhone },
  ];

  const rows = (list: Row[]) => (
    <dl className="divide-y text-sm">
      {list.map((r) => (
        <div key={r.key} className="grid grid-cols-[7rem_1fr] items-center">
          <dt className="text-xs text-muted-foreground">{r.label}</dt>
          <dd>
            <EditableCell value={r.value ?? ""} label={r.label} onCommit={(v) => save({ [r.key]: text(v) } as LeadUpdate)} />
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Building2 className="size-4" aria-hidden /> Business
          </CardTitle>
        </CardHeader>
        <CardContent>{rows(business)}</CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            <UserRound className="size-4" aria-hidden /> Contact
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rows(contact)}
          <div className="grid grid-cols-[7rem_1fr] items-center border-t text-sm">
            <span className="text-xs text-muted-foreground">Phones</span>
            <EditableCell
              label="Other phones (comma separated)"
              value={lead.altPhones.join(", ")}
              onCommit={(v) =>
                save({
                  altPhones: v
                    .split(/[,;]/)
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Main phone {lead.phone} · {timezoneLabel(lead.timezone)}</p>
        </CardContent>
      </Card>
      {campaign && campaign.fields.length > 0 && (
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-sm">More</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              {campaign.fields.map((f) => (
                <div key={f.key} className="grid grid-cols-[7rem_1fr] items-center">
                  <dt className="truncate text-xs text-muted-foreground" title={f.label}>
                    {f.label}
                  </dt>
                  <dd>
                    <EditableCell
                      label={f.label}
                      value={lead.customFields?.[f.key] == null ? "" : String(lead.customFields[f.key])}
                      onCommit={(v) => save({ customFields: { [f.key]: v.trim() === "" ? null : v.trim() } })}
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
