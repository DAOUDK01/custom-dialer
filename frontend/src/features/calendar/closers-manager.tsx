"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TIMEZONE_OPTIONS, timezoneLabel } from "@/lib/time";
import { useClosers, useSaveCloser, type Closer, type WeeklyHour } from "./api";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Closers and their weekly availability (staff with campaign rights). */
export function ClosersManager() {
  const closers = useClosers(true);
  const [editing, setEditing] = useState<Closer | "new" | null>(null);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base">Closers</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
          <Plus aria-hidden /> Closer
        </Button>
      </CardHeader>
      <CardContent>
        {closers.isPending && <Loader2 className="animate-spin text-muted-foreground" aria-label="Loading" />}
        <ul className="divide-y text-sm">
          {(closers.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium">
                  {c.name} {!c.isActive && <Badge variant="outline">inactive</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {summary(c.weeklyHours)} · {timezoneLabel(c.timezone)} · {c.meetingMinutes} min
                  {c.bufferMinutes > 0 && ` + ${c.bufferMinutes} min buffer`}
                </p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
                <Pencil aria-hidden />
              </Button>
            </li>
          ))}
          {closers.data?.length === 0 && <li className="py-2 text-muted-foreground">Add the people prospects get booked with.</li>}
        </ul>
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <CloserForm key={editing === "new" ? "new" : editing.id} closer={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </Card>
  );
}

function summary(hours: WeeklyHour[]): string {
  if (hours.length === 0) return "No hours set";
  const days = [...new Set(hours.map((h) => h.day))].sort((a, b) => a - b).map((d) => DAYS[d - 1]);
  return `${days.join(", ")} ${hours[0].start}–${hours[0].end}`;
}

function CloserForm({ closer, onDone }: { closer: Closer | null; onDone: () => void }) {
  const save = useSaveCloser();
  const [name, setName] = useState(closer?.name ?? "");
  const [email, setEmail] = useState(closer?.email ?? "");
  const [timezone, setTimezone] = useState(closer?.timezone ?? "America/New_York");
  const [meeting, setMeeting] = useState(String(closer?.meetingMinutes ?? 30));
  const [buffer, setBuffer] = useState(String(closer?.bufferMinutes ?? 0));
  const [isActive, setIsActive] = useState(closer?.isActive ?? true);
  const [hours, setHours] = useState<Record<number, { on: boolean; start: string; end: string }>>(() =>
    Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7].map((d) => {
        const h = closer ? closer.weeklyHours.find((x) => x.day === d) : d <= 5 ? { start: "09:00", end: "17:00" } : undefined;
        return [d, { on: !!h, start: h?.start ?? "09:00", end: h?.end ?? "17:00" }];
      }),
    ),
  );

  const submit = () =>
    save.mutate(
      {
        id: closer?.id,
        payload: {
          name: name.trim(),
          email: email.trim() || null,
          timezone,
          meetingMinutes: Number(meeting),
          bufferMinutes: Number(buffer),
          isActive,
          weeklyHours: Object.entries(hours)
            .filter(([, h]) => h.on)
            .map(([d, h]) => ({ day: Number(d), start: h.start, end: h.end })),
        },
      },
      {
        onSuccess: () => {
          toast.success("Closer saved");
          onDone();
        },
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{closer ? `Edit ${closer.name}` : "New closer"}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground">
          Name
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="text-xs text-muted-foreground">
          Email
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="text-xs text-muted-foreground">
          Time zone of the hours
          <Select items={Object.fromEntries(TIMEZONE_OPTIONS.map((t) => [t.value, t.label]))} value={timezone} onValueChange={(v) => v && setTimezone(v as string)}>
            <SelectTrigger className="w-full" aria-label="Time zone">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIMEZONE_OPTIONS.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground">
            Meeting (min)
            <Input inputMode="numeric" value={meeting} onChange={(e) => setMeeting(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="text-xs text-muted-foreground">
            Buffer (min)
            <Input inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value.replace(/\D/g, ""))} />
          </label>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="mb-1 text-sm font-medium">Weekly availability</legend>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <div key={d} className="flex items-center gap-2 text-sm">
            <label className="flex w-16 items-center gap-1.5">
              <input
                type="checkbox"
                className="accent-indigo-600"
                checked={hours[d].on}
                onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], on: e.target.checked } }))}
              />
              {DAYS[d - 1]}
            </label>
            <Input type="time" aria-label={`${DAYS[d - 1]} start`} className="w-28" disabled={!hours[d].on} value={hours[d].start} onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], start: e.target.value } }))} />
            <span>–</span>
            <Input type="time" aria-label={`${DAYS[d - 1]} end`} className="w-28" disabled={!hours[d].on} value={hours[d].end} onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], end: e.target.value } }))} />
          </div>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-indigo-600" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Taking bookings
      </label>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={!name.trim() || save.isPending || !Number(meeting)} onClick={submit}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
