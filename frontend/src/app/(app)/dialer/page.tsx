"use client";

import { Dialer } from "@/features/calling/dialer";
import { SessionStart } from "@/features/workflow/session-start";

/** Calling sessions over lead lists, plus the manual keypad dialer. */
export default function DialerPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Dialer</h1>
        <p className="text-sm text-muted-foreground">
          Work through your leads, or dial any US number below. Use a headset; keep the page open during calls.
        </p>
      </header>
      <SessionStart />
      <section aria-labelledby="manual-dial">
        <h2 id="manual-dial" className="mb-2 text-sm font-medium text-muted-foreground">
          Manual dial
        </h2>
        <Dialer />
      </section>
    </div>
  );
}
