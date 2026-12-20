"use client";

import { CalendarPlus, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Lead } from "@/features/crm/types";
import { dateTimeIn, PAKISTAN_TZ } from "@/lib/time";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useAppointments, useBook, useCancelAppointment, useUpdateAppointment, type Appointment, type Slot } from "./api";
import { SlotPicker } from "./slot-picker";

export const STATUS_STYLE: Record<Appointment["status"], string> = {
  SCHEDULED: "bg-indigo-100 text-indigo-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  NO_SHOW: "bg-amber-100 text-amber-900",
  CANCELLED: "bg-slate-100 text-slate-600 line-through",
};
export const STATUS_LABEL: Record<Appointment["status"], string> = { SCHEDULED: "Scheduled", COMPLETED: "Held", NO_SHOW: "No-show", CANCELLED: "Cancelled" };

/** Book (or move) an appointment. Render inside a <Dialog>. */
export function BookDialog({ lead, appointment, onDone }: { lead: Pick<Lead, "id" | "timezone" | "businessName" | "contactName">; appointment?: Appointment; onDone: () => void }) {
  const book = useBook();
  const update = useUpdateAppointment();
  const [closerId, setCloserId] = useState<string | null>(appointment?.closerId ?? null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState(appointment?.notes ?? "");
  const [meetingUrl, setMeetingUrl] = useState(appointment?.meetingUrl ?? "");
  const pending = book.isPending || update.isPending;

  const submit = () => {
    if (!closerId || !slot) return;
    const done = {
      onSuccess: () => {
        toast.success(appointment ? "Appointment moved" : "Appointment booked");
        onDone();
      },
      onError: (e: Error) => toast.error(e.message),
    };
    if (appointment) update.mutate({ id: appointment.id, closerId, startsAt: slot.startsAt }, done);
    else book.mutate({ leadId: lead.id, closerId, startsAt: slot.startsAt, notes: notes.trim() || undefined, meetingUrl: meetingUrl.trim() || undefined }, done);
  };

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{appointment ? "Reschedule appointment" : "Book an appointment"}</DialogTitle>
        <DialogDescription>{lead.businessName ?? lead.contactName}</DialogDescription>
      </DialogHeader>
      <SlotPicker prospectTz={lead.timezone} closerId={closerId} onCloserChange={setCloserId} value={slot} onChange={setSlot} />
      {!appointment && (
        <div className="grid gap-2">
          <Input aria-label="Meeting link (optional)" placeholder="Meeting link (optional)" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} />
          <textarea
            aria-label="Notes for the closer"
            placeholder="Notes for the closer"
            className="min-h-16 rounded-lg border px-2.5 py-1.5 text-sm"
            maxLength={5000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      )}
      {slot && (
        <p className="text-sm text-slate-700">
          Prospect: {dateTimeIn(lead.timezone, slot.startsAt)} → Pakistan: {dateTimeIn(PAKISTAN_TZ, slot.startsAt)}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={!slot || pending} onClick={submit}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {appointment ? "Move appointment" : "Book"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function AppointmentActions({ a, onReschedule }: { a: Appointment; onReschedule: () => void }) {
  const update = useUpdateAppointment();
  const cancel = useCancelAppointment();
  const now = useNow();
  if (a.status !== "SCHEDULED") return null;
  const err = { onError: (e: Error) => toast.error(e.message) };
  const past = new Date(a.startsAt).getTime() < now;
  return (
    <div className="flex flex-wrap gap-1">
      {past ? (
        <>
          <Button size="xs" variant="outline" onClick={() => update.mutate({ id: a.id, status: "COMPLETED" }, err)}>
            Held
          </Button>
          <Button size="xs" variant="outline" onClick={() => update.mutate({ id: a.id, status: "NO_SHOW" }, err)}>
            No-show
          </Button>
        </>
      ) : (
        <Button size="xs" variant="outline" onClick={onReschedule}>
          Reschedule
        </Button>
      )}
      <Button size="xs" variant="ghost" className="text-red-700" onClick={() => cancel.mutate({ id: a.id }, err)}>
        Cancel
      </Button>
    </div>
  );
}

/** Appointments card in the lead's "Tasks & appointments" tab. */
export function LeadAppointments({ lead }: { lead: Lead }) {
  const appointments = useAppointments({ leadId: lead.id, includeCancelled: true });
  const [booking, setBooking] = useState(false);
  const [moving, setMoving] = useState<Appointment | null>(null);
  const list = appointments.data ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardTitle className="text-base">Appointments</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setBooking(true)}>
          <CalendarPlus aria-hidden /> Book
        </Button>
      </CardHeader>
      <CardContent>
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No appointments yet.</p>
        ) : (
          <ul className="divide-y">
            {list.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                <div>
                  <p className={cn("font-medium", a.status === "CANCELLED" && "text-muted-foreground line-through")}>
                    {dateTimeIn(a.prospectTimezone, a.startsAt)} <span className="font-normal text-muted-foreground">· {dateTimeIn(PAKISTAN_TZ, a.startsAt)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    with {a.closer.name}
                    {a.rescheduledCount > 0 && ` · moved ${a.rescheduledCount}×`}
                    {a.cancelReason && ` · ${a.cancelReason}`}
                  </p>
                  {a.meetingUrl && (
                    <a href={a.meetingUrl} target="_blank" rel="noreferrer" className="text-xs text-indigo-700 hover:underline">
                      Meeting link
                    </a>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge className={STATUS_STYLE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                  <AppointmentActions a={a} onReschedule={() => setMoving(a)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog open={booking} onOpenChange={setBooking}>
        {booking && <BookDialog lead={lead} onDone={() => setBooking(false)} />}
      </Dialog>
      <Dialog open={moving !== null} onOpenChange={(o) => !o && setMoving(null)}>
        {moving && <BookDialog key={moving.id} lead={lead} appointment={moving} onDone={() => setMoving(null)} />}
      </Dialog>
    </Card>
  );
}
