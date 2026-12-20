"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { stageColor } from "./stage-colors";
import type { Stage } from "./types";

/** Colored stage dropdown used in the sheet, the lead screen and the after-call panel. */
export function StagePicker({
  stage,
  stages,
  onChange,
  disabled,
  className,
}: {
  stage: Pick<Stage, "id" | "name" | "color"> | null;
  stages: Stage[];
  onChange: (stageId: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const items = Object.fromEntries(stages.map((s) => [s.id, s.name]));
  if (stage && !items[stage.id]) items[stage.id] = stage.name;
  const color = stageColor(stage?.color ?? "slate");

  return (
    <Select items={items} value={stage?.id ?? null} onValueChange={(v) => v && v !== stage?.id && onChange(v as string)} disabled={disabled}>
      <SelectTrigger size="sm" className={cn("w-full rounded-full border-0 text-xs font-medium ring-1", color.badge, className)} aria-label="Stage">
        <SelectValue placeholder="Stage" />
      </SelectTrigger>
      <SelectContent>
        {stages.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            <span className={cn("size-2 rounded-full", stageColor(s.color).dot)} aria-hidden />
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
