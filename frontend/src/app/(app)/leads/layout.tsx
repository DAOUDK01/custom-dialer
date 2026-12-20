"use client";

import { SoftphoneProvider } from "@/features/workflow/softphone-provider";

/** One phone line for all lead pages, so moving between leads keeps it connected. */
export default function LeadsLayout({ children }: { children: React.ReactNode }) {
  return <SoftphoneProvider>{children}</SoftphoneProvider>;
}
