"use client";

import { ScriptsEditor } from "@/features/workflow/scripts-editor";

export default function ScriptsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Scripts</h1>
        <p className="text-sm text-muted-foreground">Calling scripts and objection handling, shown beside the dialer on every lead.</p>
      </header>
      <ScriptsEditor />
    </div>
  );
}
