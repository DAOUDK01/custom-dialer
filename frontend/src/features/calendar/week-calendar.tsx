"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { clockIn, dateTimeIn, PAKISTAN_TZ } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useAppointments, useClosers, type Appointment } from "./api";
import { AppointmentActions, BookDialog, STATUS_LABEL, STATUS_STYLE } from "./lead-appointments";

const ALL = "all";

/** Monday 00:00 (viewer's local time) of the week containing `d`. */
function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - wd);
  return x;
}

/** One week of appointments, by day, in the viewer's time (Pakistan for the SDR floor). */
export function WeekCalendar() {
  const [start, setStart] = useState(() => weekStart(new Date()));
  const [closerId, setCloserId] = useState(ALL);
  const [moving, setMoving] = useState<Appointment | null>(null);
  const closers = useClosers();
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const appointments = useAppointments({ from: start.toISOString(), to: end.toISOString(), closerId: closerId === ALL ? undefined : closerId });
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const today = new Date().toDateString();
  const label = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="outline" aria-label="Previous week" onClick={() => setStart(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7))}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setStart(weekStart(new Date()))}>
            This week
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Next week" onClick={() => setStart(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7))}>
            <ChevronRight aria-hidden />
          </Button>
          <span className="ml-2 text-sm font-medium">
            {label.format(days[0])} – {label.format(days[6])}
          </span>
        </div>
        <Select
          items={{ [ALL]: "All closers", ...Object.fromEntries((closers.data ?? []).map((c) => [c.id, c.name])) }}
          value={closerId}
          onValueChange={(v) => v && setCloserId(v as string)}
        >
          <SelectTrigger className="w-48" aria-label="Closer">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All closers</SelectItem>
            {(closers.data ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2 md:grid-cols-7">
        {days.map((d) => {
          const list = (appointments.data ?? []).filter((a) => new Date(a.startsAt).toDateString() === d.toDateString());
          return (
            <section key={d.toISOString()} className={cn("min-h-40 rounded-lg bg-white p-2 ring-1 ring-slate-200", d.toDateString() === today && "ring-2 ring-indigo-400")}>
              <h3 className="mb-2 text-xs font-semibold text-slate-600">
                {new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric" }).format(d)}
              </h3>
              <ul className="space-y-1.5">
                {list.map((a) => (
                  <li key={a.id} className={cn("rounded-md p-1.5 text-xs", STATUS_STYLE[a.status])}>
                    <p className="font-semibold">{clockIn(Intl.DateTimeFormat().resolvedOptions().timeZone, a.startsAt)}</p>
                    <Link href={`/leads/${a.leadId}?tab=tasks`} className="block truncate hover:underline" title={dateTimeIn(a.prospectTimezone, a.startsAt)}>
                      {a.lead.businessName ?? a.lead.contactName ?? a.lead.phone}
                    </Link>
                    <p className="truncate opacity-80">
                      {a.closer.name} · {STATUS_LABEL[a.status]}
                    </p>
                    <p className="opacity-70">Prospect {clockIn(a.prospectTimezone, a.startsAt)}</p>
                    <div className="mt-1">
                      <AppointmentActions a={a} onReschedule={() => setMoving(a)} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Times in your own zone{Intl.DateTimeFormat().resolvedOptions().timeZone === PAKISTAN_TZ ? " (PKT)" : ""}. Hover a lead for the prospect&apos;s time.</p>
      <Dialog open={moving !== null} onOpenChange={(o) => !o && setMoving(null)}>
        {moving && <BookDialog key={moving.id} lead={{ ...moving.lead, id: moving.leadId }} appointment={moving} onDone={() => setMoving(null)} />}
      </Dialog>
    </div>
  );
}
