"use client";

import { Loader2, StickyNote } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWhen } from "@/lib/time";
import { useAddNote, useLeadNotes } from "./api";

/** Notes saved instantly to the lead, e.g. while the prospect is talking. */
export function QuickNotes({ leadId }: { leadId: string }) {
  const notes = useLeadNotes(leadId);
  const add = useAddNote(leadId);
  const [text, setText] = useState("");

  const submit = () => {
    if (!text.trim()) return;
    add.mutate(text.trim(), {
      onSuccess: () => setText(""),
      onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the note"),
    });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <StickyNote className="size-4" aria-hidden /> Quick notes
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <textarea
          aria-label="New note"
          className="min-h-16 w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          placeholder="Type a note… (Ctrl+Enter saves)"
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
          }}
        />
        <Button size="sm" disabled={!text.trim() || add.isPending} onClick={submit}>
          {add.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Save note
        </Button>
        <ul className="max-h-48 space-y-2 overflow-y-auto">
          {(notes.data ?? []).slice(0, 5).map((n) => (
            <li key={n.id} className="rounded-md bg-slate-50 px-2.5 py-1.5 text-sm">
              <p className="text-xs text-muted-foreground">
                {formatWhen(n.createdAt)}
                {n.author && ` · ${n.author.firstName}`}
              </p>
              <p className="whitespace-pre-wrap">{n.body}</p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
