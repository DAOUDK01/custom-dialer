"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { RoleGate } from "@/components/role-gate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useOverview, type Overview, type Range } from "@/features/reports/api";
import { Leaderboard, RangeTabs } from "@/features/reports/overview";

function toCsv(d: Overview): string {
  const head = ["Name", "Role", "Team", "Dials", "Connected", "Talk seconds", "Interested", "Appointments", "Target"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = d.byUser.map((u) =>
    [`${u.user.firstName} ${u.user.lastName}`, u.user.role, u.user.team, u.dials, u.connected, u.talkSeconds, u.interested, u.appointments, u.target].map(esc).join(","),
  );
  return [head.map(esc).join(","), ...rows].join("\r\n");
}

export default function ReportsPage() {
  const [range, setRange] = useState<Range>("week");
  const overview = useOverview(range);
  const d = overview.data;

  const download = () => {
    if (!d) return;
    const url = URL.createObjectURL(new Blob([toCsv(d)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sdr-report-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <RoleGate role={["ADMIN", "MANAGER"]}>
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
            <p className="text-sm text-muted-foreground">Calling performance per person.</p>
          </div>
          <div className="flex items-center gap-2">
            <RangeTabs value={range} onChange={setRange} />
            <Button variant="outline" disabled={!d} onClick={download}>
              <Download aria-hidden /> CSV
            </Button>
          </div>
        </header>
        <Card>
          <CardContent>{overview.isPending ? <Loader2 className="mx-auto my-8 animate-spin" aria-label="Loading" /> : d && <Leaderboard data={d} />}</CardContent>
        </Card>
      </div>
    </RoleGate>
  );
}
