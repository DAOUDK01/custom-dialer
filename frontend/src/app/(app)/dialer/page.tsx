"use client";

import { Dialer } from "@/features/calling/dialer";

/** Browser calling, for admins and agents alike. */
export default function DialerPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Dialer</h1>
        <p className="text-sm text-muted-foreground">
          Call US numbers from your browser. Use a headset; keep this page open during calls.
        </p>
      </header>
      <Dialer />
    </div>
  );
}
