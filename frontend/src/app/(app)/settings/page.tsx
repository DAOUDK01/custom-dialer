"use client";

import { RoleGate } from "@/components/role-gate";
import { CampaignSettings } from "@/features/crm/campaign-settings";

export default function SettingsPage() {
  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">Campaigns, calling hours, pipeline stages and lead columns.</p>
        </header>
        <CampaignSettings />
      </div>
    </RoleGate>
  );
}
