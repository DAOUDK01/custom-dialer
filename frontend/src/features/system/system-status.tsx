"use client";

import { Database, RefreshCw, Server, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { publicConfig } from "@/lib/config";
import { useLiveness, useReadiness } from "./api";

type Tone = "up" | "down" | "unknown";

function StatusBadge({ tone }: { tone: Tone }) {
  const label = { up: "Operational", down: "Unavailable", unknown: "Unknown" }[tone];
  const cls = {
    up: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
    down: "bg-red-100 text-red-800 ring-red-600/20",
    unknown: "bg-zinc-100 text-zinc-700 ring-zinc-500/20",
  }[tone];
  return (
    <Badge variant="outline" className={`ring-1 ring-inset ${cls}`}>
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${tone === "up" ? "bg-emerald-500" : tone === "down" ? "bg-red-500" : "bg-zinc-400"}`}
      />
      {label}
    </Badge>
  );
}

function StatusCard({
  icon: Icon,
  title,
  description,
  tone,
  loading,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  tone: Tone;
  loading: boolean;
  detail?: string;
}) {
  return (
    <Card className="shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-slate-100 p-2 text-slate-700">
            <Icon className="size-5" aria-hidden />
          </div>
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
        {loading ? <Skeleton className="h-5 w-24" /> : <StatusBadge tone={tone} />}
      </CardHeader>
      {detail && !loading && (
        <CardContent>
          <p className="font-mono text-xs text-muted-foreground">{detail}</p>
        </CardContent>
      )}
    </Card>
  );
}

export function SystemStatus() {
  const live = useLiveness();
  const ready = useReadiness();

  const apiTone: Tone = live.isSuccess ? "up" : live.isError ? "down" : "unknown";
  const db = ready.data?.dependencies?.database;
  const dbTone: Tone = db ? (db.status === "up" ? "up" : "down") : "unknown";

  const refresh = () => {
    void live.refetch();
    void ready.refetch();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">System status</h2>
          <p className="text-sm text-muted-foreground">
            API endpoint: <span className="font-mono">{publicConfig.apiUrl}</span>
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={live.isFetching || ready.isFetching}>
          <RefreshCw className={live.isFetching || ready.isFetching ? "animate-spin" : ""} aria-hidden />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <StatusCard
          icon={Server}
          title="API server"
          description="NestJS backend liveness"
          tone={apiTone}
          loading={live.isPending}
          detail={
            live.data
              ? `${live.data.service} · up ${live.data.uptimeSeconds}s`
              : live.error
                ? live.error.message
                : undefined
          }
        />
        <StatusCard
          icon={Database}
          title="Database"
          description="PostgreSQL via Prisma"
          tone={live.isError ? "unknown" : dbTone}
          loading={ready.isPending && !live.isError}
          detail={
            live.isError
              ? "API unreachable, database status unknown"
              : db?.status === "down"
                ? (db.message?.trim() || "Not reachable")
                : db?.status === "up"
                  ? "Connected"
                  : ready.error?.message
          }
        />
      </div>
    </div>
  );
}
