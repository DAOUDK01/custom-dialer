"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { clockIn, PAKISTAN_TZ, timezoneLabel, todayIn } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useClosers, useSlots, type Slot } from "./api";

const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${d}T00:00:00Z`));

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * Choose a closer and one of their free slots. Times are shown in the
 * prospect's zone, with Pakistan time beside them.
 */
export function SlotPicker({
  prospectTz,
  closerId,
  onCloserChange,
  value,
  onChange,
}: {
  prospectTz: string;
  closerId: string | null;
  onCloserChange: (id: string) => void;
  value: Slot | null;
  onChange: (slot: Slot) => void;
}) {
  const closers = useClosers();
  const closer = closers.data?.find((c) => c.id === closerId) ?? null;
  const [from, setFrom] = useState<string | undefined>(undefined);
  const slots = useSlots(closerId, from, 7);
  const start = from ?? (closer ? todayIn(closer.timezone) : undefined);

  const byDay = new Map<string, Slot[]>();
  for (const s of slots.data?.slots ?? []) {
    const day = todayIn(prospectTz, new Date(s.startsAt));
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }

  return (
    <div className="space-y-3">
      <Select
        items={Object.fromEntries((closers.data ?? []).map((c) => [c.id, c.name]))}
        value={closerId}
        onValueChange={(v) => {
          if (!v) return;
          onCloserChange(v as string);
          setFrom(undefined);
        }}
      >
        <SelectTrigger className="w-full" aria-label="Closer">
          <SelectValue placeholder="Choose a closer" />
        </SelectTrigger>
        <SelectContent>
          {(closers.data ?? []).map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {closers.data?.length === 0 && <p className="text-sm text-muted-foreground">No closers yet. A manager adds them on the Calendar page.</p>}

      {closer && start && (
        <>
          <div className="flex items-center justify-between text-sm">
            <Button size="icon-sm" variant="ghost" aria-label="Previous week" disabled={start <= todayIn(closer.timezone)} onClick={() => setFrom(addDays(start, -7))}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-muted-foreground">
              Times in prospect&apos;s zone ({timezoneLabel(prospectTz)}) · PKT
            </span>
            <Button size="icon-sm" variant="ghost" aria-label="Next week" onClick={() => setFrom(addDays(start, 7))}>
              <ChevronRight aria-hidden />
            </Button>
          </div>
          {slots.isPending ? (
            <Loader2 className="mx-auto animate-spin text-muted-foreground" aria-label="Loading slots" />
          ) : byDay.size === 0 ? (
            <p className="text-sm text-muted-foreground">No free time this week. Try the next week.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto" role="radiogroup" aria-label="Free slots">
              {[...byDay.entries()].map(([day, list]) => (
                <div key={day}>
                  <p className="mb-1 text-xs font-medium text-slate-600">{dayLabel(day)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((s) => (
                      <button
                        key={s.startsAt}
                        type="button"
                        role="radio"
                        aria-checked={value?.startsAt === s.startsAt}
                        onClick={() => onChange(s)}
                        className={cn(
                          "rounded-md px-2 py-1 text-xs ring-1",
                          value?.startsAt === s.startsAt ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white ring-slate-200 hover:bg-indigo-50",
                        )}
                      >
                        {clockIn(prospectTz, s.startsAt)}
                        <span className="ml-1 opacity-70">({clockIn(PAKISTAN_TZ, s.startsAt)} PKT)</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
