"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAssignees, useCampaigns, useCreateLead } from "./api";

const FIELDS = [
  ["businessName", "Business name"],
  ["contactName", "Contact name"],
  ["phone", "Phone (required)"],
  ["email", "Email"],
  ["website", "Website"],
  ["city", "City"],
  ["state", "State"],
] as const;

/** Adds one lead by hand (sheets go through the import wizard). */
export function NewLeadForm() {
  const router = useRouter();
  const campaigns = useCampaigns();
  const assignees = useAssignees();
  const create = useCreateLead();
  const [campaignId, setCampaignId] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});

  const campaignItems = { "": "Choose a campaign…", ...Object.fromEntries((campaigns.data ?? []).map((c) => [c.id, c.name])) };
  const assigneeItems = { "": "Unassigned", ...Object.fromEntries(assignees.data.map((a) => [a.id, a.name])) };

  return (
    <Card>
      <CardContent className="pt-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body: Record<string, unknown> = { campaignId, assignedToId: assignedToId || null };
            for (const [k, v] of Object.entries(values)) if (v.trim()) body[k] = v.trim();
            create.mutate(body, {
              onSuccess: (lead) => {
                toast.success("Lead added");
                router.push(`/leads/${lead.id}`);
              },
              onError: (err) => toast.error(err instanceof Error ? err.message : "Could not add the lead"),
            });
          }}
        >
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Campaign</FieldLabel>
              <Select items={campaignItems} value={campaignId} onValueChange={(v) => setCampaignId((v as string) ?? "")}>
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
            </Field>
            <Field>
              <FieldLabel>SDR</FieldLabel>
              <Select items={assigneeItems} value={assignedToId} onValueChange={(v) => setAssignedToId((v as string) ?? "")}>
                <SelectTrigger className="w-full" aria-label="SDR">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(assigneeItems).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {FIELDS.map(([key, label]) => (
              <Field key={key}>
                <FieldLabel htmlFor={`nl-${key}`}>{label}</FieldLabel>
                <Input
                  id={`nl-${key}`}
                  type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                  required={key === "phone"}
                  value={values[key] ?? ""}
                  onChange={(e) => setValues((s) => ({ ...s, [key]: e.target.value }))}
                />
              </Field>
            ))}
          </FieldGroup>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button type="submit" disabled={!campaignId || !values.phone?.trim() || create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Add lead
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
