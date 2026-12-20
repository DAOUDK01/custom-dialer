"use client";

import { Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { cn } from "@/lib/utils";
import { useTaskCounts, useTasks, type TaskQuery } from "./api";
import { TaskForm } from "./task-dialog";
import { TaskList } from "./task-list";

type View = "mine" | "team" | "today" | "upcoming" | "overdue" | "completed";

const VIEWS: { key: View; label: string; query: TaskQuery; staffOnly?: boolean }[] = [
  { key: "today", label: "Today", query: { scope: "mine", view: "today" } },
  { key: "overdue", label: "Overdue", query: { scope: "mine", view: "overdue" } },
  { key: "upcoming", label: "Upcoming", query: { scope: "mine", view: "upcoming" } },
  { key: "mine", label: "My tasks", query: { scope: "mine", view: "all" } },
  { key: "team", label: "Team tasks", query: { scope: "team", view: "all" }, staffOnly: true },
  { key: "completed", label: "Completed", query: { scope: "mine", view: "completed" } },
];

const EMPTY: Record<View, string> = {
  today: "Nothing due today.",
  overdue: "Nothing overdue. Well done.",
  upcoming: "Nothing scheduled ahead.",
  mine: "No open tasks.",
  team: "Your team has no open tasks.",
  completed: "No completed tasks yet.",
};

export function TasksBoard() {
  const me = useCurrentUser();
  const staff = me.role !== "AGENT";
  const [view, setView] = useState<View>("today");
  const [creating, setCreating] = useState(false);
  const counts = useTaskCounts();
  const current = VIEWS.find((v) => v.key === view)!;
  const tasks = useTasks(current.query);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Task views">
          {VIEWS.filter((v) => !v.staffOnly || staff).map((v) => {
            const n = counts.data?.[v.key as keyof NonNullable<typeof counts.data>];
            return (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={view === v.key}
                onClick={() => setView(v.key)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm ring-1",
                  view === v.key ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white ring-slate-200 hover:bg-slate-50",
                )}
              >
                {v.label}
                {n !== undefined && v.key !== "completed" && n > 0 && (
                  <span className={cn("ml-1.5 rounded-full px-1.5 text-xs", v.key === "overdue" && view !== v.key ? "bg-red-100 text-red-800" : "bg-black/10")}>{n}</span>
                )}
              </button>
            );
          })}
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New task
        </Button>
      </div>
      <Card>
        <CardContent>
          {tasks.isPending ? (
            <Loader2 className="mx-auto my-8 animate-spin text-muted-foreground" aria-label="Loading" />
          ) : tasks.isError ? (
            <p className="py-6 text-sm text-red-700">{tasks.error.message}</p>
          ) : (
            <TaskList tasks={tasks.data} empty={EMPTY[view]} />
          )}
        </CardContent>
      </Card>
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating && <TaskForm task={null} onDone={() => setCreating(false)} />}
      </Dialog>
    </div>
  );
}
