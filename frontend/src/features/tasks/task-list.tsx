"use client";

import { CalendarClock, Check, ListChecks, Pencil, Phone, Repeat, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { dateTimeIn, formatWhen, PAKISTAN_TZ } from "@/lib/time";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useDeleteTask, useSaveTask, type Task } from "./api";
import { TaskForm } from "./task-dialog";

const PRIORITY_STYLE: Record<Task["priority"], string> = {
  LOW: "bg-slate-100 text-slate-700",
  MEDIUM: "bg-sky-100 text-sky-800",
  HIGH: "bg-amber-100 text-amber-900",
  URGENT: "bg-red-100 text-red-800",
};

/** Due time; callbacks also show the prospect's own local time. */
export function DueLabel({ task }: { task: Task }) {
  const now = useNow();
  if (!task.dueAt) return <span className="text-muted-foreground">No deadline</span>;
  const overdue = task.status !== "DONE" && new Date(task.dueAt).getTime() < now;
  return (
    <span className={cn(overdue && "font-medium text-red-700")}>
      {task.prospectTimezone && task.prospectTimezone !== PAKISTAN_TZ
        ? `${dateTimeIn(task.prospectTimezone, task.dueAt)} · ${dateTimeIn(PAKISTAN_TZ, task.dueAt)}`
        : formatWhen(task.dueAt)}
      {overdue && " · overdue"}
    </span>
  );
}

export function TaskList({ tasks, empty, showLead = true }: { tasks: Task[]; empty: string; showLead?: boolean }) {
  const me = useCurrentUser();
  const save = useSaveTask();
  const remove = useDeleteTask();
  const [editing, setEditing] = useState<Task | null>(null);

  if (tasks.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;

  return (
    <>
      <ul className="divide-y">
        {tasks.map((t) => {
          const done = t.status === "DONE";
          const checked = t.checklist.filter((c) => c.done).length;
          return (
            <li key={t.id} className="flex items-start gap-3 py-3">
              <button
                type="button"
                aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ring-1",
                  done ? "bg-emerald-600 text-white ring-emerald-600" : "ring-slate-300 hover:bg-emerald-50",
                )}
                onClick={() =>
                  save.mutate(
                    { id: t.id, payload: { status: done ? "OPEN" : "DONE" } },
                    { onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update") },
                  )
                }
              >
                {done && <Check className="size-3" aria-hidden />}
              </button>
              <div className="min-w-0 flex-1 text-sm">
                <p className={cn("font-medium", done && "text-muted-foreground line-through")}>
                  {t.type === "FOLLOW_UP" && <CalendarClock className="mr-1 inline size-3.5 text-violet-600" aria-label="Callback" />}
                  {t.title}
                  {t.recurrence !== "NONE" && <Repeat className="ml-1 inline size-3.5 text-muted-foreground" aria-label={`Repeats ${t.recurrence.toLowerCase()}`} />}
                </p>
                <p className="text-xs text-muted-foreground">
                  <DueLabel task={t} />
                  {t.assignee && t.assigneeId !== me.id && ` · ${t.assignee.firstName} ${t.assignee.lastName}`}
                  {t.createdBy && t.createdBy.id !== t.assigneeId && ` · from ${t.createdBy.firstName}`}
                  {t.checklist.length > 0 && (
                    <span className="ml-1">
                      · <ListChecks className="inline size-3" aria-hidden /> {checked}/{t.checklist.length}
                    </span>
                  )}
                </p>
                {t.description && <p className="mt-0.5 line-clamp-2 text-slate-600">{t.description}</p>}
                {showLead && t.lead && (
                  <Link href={`/leads/${t.lead.id}`} className="text-xs text-indigo-700 hover:underline">
                    {t.lead.businessName ?? t.lead.contactName ?? t.lead.phone}
                  </Link>
                )}
              </div>
              <Badge className={cn("shrink-0", PRIORITY_STYLE[t.priority])}>{t.priority.toLowerCase()}</Badge>
              <div className="flex shrink-0">
                {t.lead && !done && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Call ${t.lead.businessName ?? t.lead.phone}`} nativeButton={false} render={<Link href={`/leads/${t.lead.id}?call=1`} />}>
                    <Phone aria-hidden />
                  </Button>
                )}
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}>
                  <Pencil aria-hidden />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Delete ${t.title}`}
                  onClick={() => remove.mutate(t.id, { onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete") })}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <TaskForm key={editing.id} task={editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}
