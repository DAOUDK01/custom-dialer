"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { useTasks } from "@/features/tasks/api";
import { TaskForm } from "@/features/tasks/task-dialog";
import { TaskList } from "@/features/tasks/task-list";

/** Tab 3: the lead's pending and past follow-ups, its tasks, and (below) its appointments. */
export function TasksTab({ leadId, children }: { leadId: string; children?: React.ReactNode }) {
  const tasks = useTasks({ leadId });
  const [creating, setCreating] = useState(false);
  const all = tasks.data ?? [];
  const open = (t: (typeof all)[number]) => t.status === "OPEN" || t.status === "IN_PROGRESS";

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="pb-0">
          <CardTitle className="text-base">Pending follow-ups</CardTitle>
        </CardHeader>
        <CardContent>
          <TaskList showLead={false} tasks={all.filter((t) => t.type === "FOLLOW_UP" && open(t))} empty="No callback scheduled. Schedule one from the after-call panel." />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-0">
          <CardTitle className="text-base">Tasks</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Task
          </Button>
        </CardHeader>
        <CardContent>
          <TaskList showLead={false} tasks={all.filter((t) => t.type === "TASK" && open(t))} empty="No open tasks for this lead." />
        </CardContent>
      </Card>
      {children}
      <Card>
        <CardHeader className="pb-0">
          <CardTitle className="text-base">Previous follow-ups and tasks</CardTitle>
        </CardHeader>
        <CardContent>
          <TaskList showLead={false} tasks={all.filter((t) => !open(t))} empty="Nothing completed yet." />
        </CardContent>
      </Card>
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating && <TaskForm task={null} leadId={leadId} onDone={() => setCreating(false)} />}
      </Dialog>
    </div>
  );
}
