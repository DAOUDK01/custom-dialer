"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { FullPageSpinner } from "@/components/full-page-spinner";
import { LeadScreen } from "@/features/workflow/lead-screen";

export default function LeadPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <LeadScreen key={id} leadId={id} />
    </Suspense>
  );
}
