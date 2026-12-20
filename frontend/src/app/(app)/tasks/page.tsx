"use client";

import { TasksBoard } from "@/features/tasks/tasks-board";

export default function TasksPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Tasks</h1>
        <p className="text-sm text-muted-foreground">Callbacks and to-dos. Callbacks show the prospect&apos;s local time and Pakistan time.</p>
      </header>
      <TasksBoard />
    </div>
  );
}
