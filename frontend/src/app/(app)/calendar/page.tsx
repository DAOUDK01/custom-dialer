"use client";

import { useCurrentUser } from "@/features/auth/auth-provider";
import { ClosersManager } from "@/features/calendar/closers-manager";
import { WeekCalendar } from "@/features/calendar/week-calendar";

export default function CalendarPage() {
  const me = useCurrentUser();
  const canManage = me.role === "ADMIN" || (me.role === "MANAGER" && me.managerPermissions.includes("MANAGE_CAMPAIGNS"));
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <p className="text-sm text-muted-foreground">Appointments with closers. Book them from a lead&apos;s “Tasks &amp; appointments” tab.</p>
      </header>
      <WeekCalendar />
      {canManage && <ClosersManager />}
    </div>
  );
}
