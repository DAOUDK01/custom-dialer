import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { leadsKey } from "@/features/crm/api";
import { apiFetch } from "@/lib/api-client";

export interface WeeklyHour {
  day: number;
  start: string;
  end: string;
}

export interface Closer {
  id: string;
  name: string;
  email: string | null;
  userId: string | null;
  timezone: string;
  weeklyHours: WeeklyHour[];
  meetingMinutes: number;
  bufferMinutes: number;
  isActive: boolean;
}

export type AppointmentStatus = "SCHEDULED" | "COMPLETED" | "NO_SHOW" | "CANCELLED";

export interface Appointment {
  id: string;
  leadId: string;
  closerId: string;
  bookedById: string | null;
  startsAt: string;
  endsAt: string;
  prospectTimezone: string;
  status: AppointmentStatus;
  notes: string | null;
  meetingUrl: string | null;
  cancelReason: string | null;
  rescheduledCount: number;
  closer: { id: string; name: string; timezone: string };
  lead: { id: string; businessName: string | null; contactName: string | null; phone: string; timezone: string };
}

export interface Slot {
  startsAt: string;
  endsAt: string;
}

function qs(params: Record<string, unknown>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return `?${p.toString()}`;
}

export function useClosers(includeInactive = false) {
  return useQuery({
    queryKey: ["closers", includeInactive],
    queryFn: () => apiFetch<Closer[]>(`/closers${qs({ includeInactive })}`),
    staleTime: 60_000,
  });
}

export function useSaveCloser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: Partial<Omit<Closer, "id">> }) =>
      id ? apiFetch<Closer>(`/closers/${id}`, { method: "PATCH", json: payload }) : apiFetch<Closer>("/closers", { method: "POST", json: payload }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["closers"] }),
  });
}

export function useSlots(closerId: string | null, from: string | undefined, days = 7) {
  return useQuery({
    queryKey: ["slots", closerId, from, days],
    queryFn: () => apiFetch<{ slots: Slot[] }>(`/calendar/slots${qs({ closerId, from, days })}`),
    enabled: !!closerId,
  });
}

export function useAppointments(q: { from?: string; to?: string; closerId?: string; leadId?: string; includeCancelled?: boolean }) {
  return useQuery({
    queryKey: ["appointments", q],
    queryFn: () => apiFetch<Appointment[]>(`/appointments${qs(q)}`),
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["appointments"] }),
      qc.invalidateQueries({ queryKey: ["slots"] }),
      qc.invalidateQueries({ queryKey: leadsKey }),
    ]);
}

export function useBook() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { leadId: string; closerId: string; startsAt: string; notes?: string; meetingUrl?: string; allowOutsideHours?: boolean }) =>
      apiFetch<Appointment>("/appointments", { method: "POST", json: body }),
    onSuccess: invalidate,
  });
}

export function useUpdateAppointment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; startsAt?: string; closerId?: string; status?: "SCHEDULED" | "COMPLETED" | "NO_SHOW"; notes?: string | null }) =>
      apiFetch<Appointment>(`/appointments/${id}`, { method: "PATCH", json: body }),
    onSuccess: invalidate,
  });
}

export function useCancelAppointment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => apiFetch<Appointment>(`/appointments/${id}/cancel`, { method: "POST", json: { reason } }),
    onSuccess: invalidate,
  });
}
