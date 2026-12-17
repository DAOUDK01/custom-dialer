import { PhoneCall } from "lucide-react";
import { SystemStatus } from "@/features/system/system-status";

/**
 * Phase 1 landing page: confirms the frontend runs and can reach the API and
 * database. Replaced by the login screen and role dashboards in Phase 2.
 */
export default function Home() {
  return (
    <div className="flex flex-1">
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-950 p-6 text-slate-100 md:flex">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-indigo-500 p-1.5">
            <PhoneCall className="size-4" aria-hidden />
          </div>
          <span className="font-semibold tracking-tight">Business Dialer</span>
        </div>
        <p className="mt-auto text-xs text-slate-400">Phase 1 · Foundation</p>
      </aside>

      <main className="flex-1 bg-slate-50 p-6 md:p-10">
        <div className="mx-auto max-w-4xl space-y-8">
          <header>
            <h1 className="text-2xl font-semibold tracking-tight">Welcome</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              The CRM and calling workspace is being set up. Sign-in arrives in the next phase.
            </p>
          </header>
          <SystemStatus />
        </div>
      </main>
    </div>
  );
}
