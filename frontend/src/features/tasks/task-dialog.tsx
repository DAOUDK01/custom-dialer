"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAssignees } from "@/features/crm/api";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useSaveTask, type Recurrence, type Task, type TaskPriority } from "./api";

const PRIORITIES: Record<TaskPriority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };
const RECURRENCES: Record<Recurrence, string> = { NONE: "One time", DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month" };
const REMINDERS: Record<string, string> = { none: "No reminder", "0": "At due time", "10": "10 min before", "15": "15 min before", "60": "1 hour before", "1440": "1 day before" };

/** "2026-01-15T10:00" in the viewer's zone for <input type="datetime-local">. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Pick({ label, value, items, onChange }: { label: string; value: string; items: Record<string, string>; onChange: (v: string) => void }) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v !== null && onChange(v as string)}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(items).map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Create or edit a task. Render inside a <Dialog>, keyed by task id so it starts fresh. */
export function TaskForm({ task, leadId, onDone }: { task: Task | null; leadId?: string; onDone: () => void }) {
  const me = useCurrentUser();
  const assignees = useAssignees();
  const save = useSaveTask();
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? me.id);
  const [due, setDue] = useState(toLocalInput(task?.dueAt ?? null));
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "MEDIUM");
  const [recurrence, setRecurrence] = useState<Recurrence>(task?.recurrence ?? "NONE");
  const [reminder, setReminder] = useState(
    task ? (task.reminderAt && task.dueAt ? String((new Date(task.dueAt).getTime() - new Date(task.reminderAt).getTime()) / 60_000) : "none") : "15",
  );
  const [checklist, setChecklist] = useState(task?.checklist ?? []);

  const people = { [me.id]: `Me (${me.firstName})`, ...Object.fromEntries(assignees.data.map((a) => [a.id, a.name])) };
  if (task?.assignee && !people[task.assigneeId]) people[task.assigneeId] = `${task.assignee.firstName} ${task.assignee.lastName}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        id: task?.id,
        payload: {
          title: title.trim(),
          description: description.trim() || null,
          assigneeId,
          dueAt: due ? new Date(due).toISOString() : null,
          priority,
          recurrence,
          remindMinutesBefore: reminder === "none" ? null : Number(reminder),
          checklist: checklist.filter((c) => c.text.trim()),
          ...(!task && leadId ? { leadId } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(task ? "Task saved" : "Task created");
          onDone();
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save the task"),
      },
    );
  };

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{task ? (task.type === "FOLLOW_UP" ? "Edit callback" : "Edit task") : "New task"}</DialogTitle>
        <DialogDescription>{task?.lead ? `Lead: ${task.lead.businessName ?? task.lead.contactName ?? task.lead.phone}` : "Due times are in your own time zone."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit}>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="task-title">Task</FieldLabel>
            <Input id="task-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="task-desc">Description</FieldLabel>
            <textarea
              id="task-desc"
              className="min-h-16 w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Assigned to</FieldLabel>
              <Pick label="Assigned to" value={assigneeId} items={people} onChange={setAssigneeId} />
            </Field>
            <Field>
              <FieldLabel htmlFor="task-due">Deadline</FieldLabel>
              <Input id="task-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Priority</FieldLabel>
              <Pick label="Priority" value={priority} items={PRIORITIES} onChange={(v) => setPriority(v as TaskPriority)} />
            </Field>
            <Field>
              <FieldLabel>Reminder</FieldLabel>
              <Pick label="Reminder" value={reminder} items={REMINDERS} onChange={setReminder} />
            </Field>
            {task?.type !== "FOLLOW_UP" && (
              <Field>
                <FieldLabel>Repeats</FieldLabel>
                <Pick label="Repeats" value={recurrence} items={RECURRENCES} onChange={(v) => setRecurrence(v as Recurrence)} />
              </Field>
            )}
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Checklist</legend>
            <ul className="space-y-1">
              {checklist.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-indigo-600"
                    aria-label={`Done: ${c.text}`}
                    checked={c.done}
                    onChange={(e) => setChecklist((l) => l.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))}
                  />
                  <Input aria-label="Checklist item" value={c.text} maxLength={300} onChange={(e) => setChecklist((l) => l.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove item" onClick={() => setChecklist((l) => l.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            <Button type="button" size="sm" variant="ghost" onClick={() => setChecklist((l) => [...l, { text: "", done: false }])}>
              <Plus aria-hidden /> Add item
            </Button>
          </fieldset>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim() || save.isPending || (recurrence !== "NONE" && !due)}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
