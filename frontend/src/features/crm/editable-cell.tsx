"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A sheet cell: shows text; click, Enter or F2 turns it into an input. Enter
 * or leaving the cell saves, Escape cancels. Nothing is sent if unchanged.
 */
export function EditableCell({
  value,
  label,
  onCommit,
  className,
}: {
  value: string;
  label: string;
  onCommit: (value: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };

  if (draft !== null) {
    return (
      <input
        autoFocus
        aria-label={label}
        className="h-8 w-full bg-white px-2 text-sm outline-2 -outline-offset-2 outline-indigo-500"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    );
  }
  return (
    <button
      type="button"
      title={value || `Edit ${label}`}
      aria-label={`${label}: ${value || "empty"}. Click to edit`}
      className={cn("block h-8 w-full truncate px-2 text-left hover:bg-indigo-50/60 focus-visible:outline-2 focus-visible:outline-indigo-500", className)}
      onClick={() => setDraft(value)}
      onKeyDown={(e) => {
        if (e.key === "F2") setDraft(value);
      }}
    >
      {value || <span className="text-slate-300">—</span>}
    </button>
  );
}
