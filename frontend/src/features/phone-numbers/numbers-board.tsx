"use client";

import { ChevronDown, ChevronRight, Download, Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { formatDuration, formatUsNumber } from "@/features/calling/phone-number";
import { useAssignees } from "@/features/crm/api";
import { OUTCOME_LABELS } from "@/features/crm/types";
import { useCalls } from "@/features/workflow/api";
import { formatWhen } from "@/lib/time";
import { BuyNumberDialog } from "./buy-dialog";
import {
  useImportNumbers,
  usePhoneNumbers,
  useReleaseNumber,
  useSetAssignees,
  useSetCallRate,
  useUpdateNumber,
  type NumberUsage,
  type PhoneNumberRow,
} from "./api";

const usd = (n: number) => `$${n.toFixed(2)}`;

export function NumbersBoard() {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const canBuy = isAdmin || me.managerPermissions.includes("PURCHASE_NUMBERS");
  const canAssign = isAdmin || me.managerPermissions.includes("ASSIGN_NUMBERS");
  const [days, setDays] = useState(30);
  const [showReleased, setShowReleased] = useState(false);
  const numbers = usePhoneNumbers(days, showReleased);
  const importOwned = useImportNumbers();
  const [buying, setBuying] = useState(false);
  const [assigning, setAssigning] = useState<PhoneNumberRow | null>(null);
  const [releasing, setReleasing] = useState<PhoneNumberRow | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const data = numbers.data;
  const items = data?.items ?? [];
  const active = items.filter((n) => n.status === "ACTIVE");
  const totals = {
    monthly: active.reduce((s, n) => s + n.monthlyCost, 0),
    calls: items.reduce((s, n) => s + n.usage.calls, 0) + (data?.companyLine?.usage.calls ?? 0),
    callCost: items.reduce((s, n) => s + n.usage.callCost, 0) + (data?.companyLine?.usage.callCost ?? 0),
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Active numbers" value={String(active.length)} />
        <Stat label={`Calls (${days} days)`} value={String(totals.calls)} />
        <Stat label="Number rental / month" value={usd(totals.monthly)} />
        <Stat label={`Call cost est. (${days} days)`} value={usd(totals.callCost)} hint={data ? `at ${usd(data.callRatePerMinute)}/min` : undefined} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          {[7, 30, 90].map((d) => (
            <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>
              {d} days
            </Button>
          ))}
          <label className="ml-2 flex items-center gap-1.5 text-muted-foreground">
            <input type="checkbox" className="accent-indigo-600" checked={showReleased} onChange={(e) => setShowReleased(e.target.checked)} />
            Show released
          </label>
        </div>
        <div className="flex gap-2">
          {isAdmin && <CallRateButton current={data?.callRatePerMinute ?? 0} />}
          {isAdmin && (
            <Button
              variant="outline"
              disabled={importOwned.isPending}
              onClick={() =>
                importOwned.mutate(undefined, {
                  onSuccess: (r) => toast.success(r.imported ? `Imported ${r.imported} number(s)` : "All SignalWire numbers are already listed"),
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              {importOwned.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
              Import from SignalWire
            </Button>
          )}
          {canBuy && (
            <Button onClick={() => setBuying(true)}>
              <Plus aria-hidden /> Buy number
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="px-0">
          {numbers.isPending ? (
            <Loader2 className="mx-auto my-8 animate-spin text-muted-foreground" aria-label="Loading" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Number</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Assigned to</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Talk time</TableHead>
                  <TableHead>Last used</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.companyLine && (
                  <TableRow>
                    <TableCell />
                    <TableCell>
                      <p className="font-mono">{formatUsNumber(data.companyLine.number)}</p>
                      <p className="text-xs text-muted-foreground">Company line (used by anyone without an assigned number)</p>
                    </TableCell>
                    <TableCell>
                      <Availability inUseBy={data.companyLine.inUseBy} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">Everyone unassigned</TableCell>
                    <UsageCells usage={data.companyLine.usage} />
                    <TableCell className="text-right">{usd(data.companyLine.usage.callCost)}</TableCell>
                    <TableCell />
                  </TableRow>
                )}
                {items.map((n) => (
                  <Fragment key={n.id}>
                    <TableRow className={n.status === "RELEASED" ? "opacity-60" : undefined}>
                      <TableCell>
                        <Button size="icon-sm" variant="ghost" aria-expanded={open === n.id} aria-label={`Call history of ${n.number}`} onClick={() => setOpen(open === n.id ? null : n.id)}>
                          {open === n.id ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <p className="font-mono">{formatUsNumber(n.number)}</p>
                        <LabelEditor row={n} editable={canAssign && n.status === "ACTIVE"} />
                      </TableCell>
                      <TableCell>{n.status === "RELEASED" ? <Badge variant="outline">Released</Badge> : <Availability inUseBy={n.inUseBy} />}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          {n.assignees.map((a) => (
                            <Badge key={a.id} variant="secondary">
                              {a.firstName} {a.lastName}
                            </Badge>
                          ))}
                          {n.assignees.length === 0 && n.status === "ACTIVE" && <span className="text-xs text-muted-foreground">Nobody</span>}
                          {canAssign && n.status === "ACTIVE" && (
                            <Button size="icon-xs" variant="ghost" aria-label={`Assign ${n.number}`} onClick={() => setAssigning(n)}>
                              <UserPlus aria-hidden />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                      <UsageCells usage={n.usage} />
                      <TableCell className="text-right">
                        {usd(n.usage.callCost)}
                        <span className="block text-xs text-muted-foreground">+ {usd(n.monthlyCost)}/mo</span>
                      </TableCell>
                      <TableCell>
                        {isAdmin && n.status === "ACTIVE" && (
                          <Button size="icon-sm" variant="ghost" aria-label={`Release ${n.number}`} onClick={() => setReleasing(n)}>
                            <Trash2 aria-hidden />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {open === n.id && (
                      <TableRow>
                        <TableCell colSpan={9} className="bg-slate-50">
                          <NumberHistory number={n.number} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
                {items.length === 0 && !data?.companyLine && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                      No numbers yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={buying} onOpenChange={setBuying}>
        {buying && <BuyNumberDialog onDone={() => setBuying(false)} />}
      </Dialog>
      <Dialog open={assigning !== null} onOpenChange={(o) => !o && setAssigning(null)}>
        {assigning && <AssignDialog key={assigning.id} row={assigning} onDone={() => setAssigning(null)} />}
      </Dialog>
      <Dialog open={releasing !== null} onOpenChange={(o) => !o && setReleasing(null)}>
        {releasing && <ReleaseDialog row={releasing} onDone={() => setReleasing(null)} />}
      </Dialog>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Availability({ inUseBy }: { inUseBy: { id: string; firstName: string }[] }) {
  return inUseBy.length > 0 ? (
    <Badge className="bg-amber-100 text-amber-900">On a call · {inUseBy.map((u) => u.firstName).join(", ")}</Badge>
  ) : (
    <Badge className="bg-emerald-100 text-emerald-800">Available</Badge>
  );
}

function UsageCells({ usage }: { usage: NumberUsage }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">
        {usage.calls}
        <span className="block text-xs text-muted-foreground">{usage.connected} connected</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatDuration(usage.talkSeconds)}</TableCell>
      <TableCell className="text-xs text-muted-foreground">{usage.lastUsedAt ? formatWhen(usage.lastUsedAt) : "—"}</TableCell>
    </>
  );
}

function LabelEditor({ row, editable }: { row: PhoneNumberRow; editable: boolean }) {
  const update = useUpdateNumber();
  const place = [row.locality, row.region].filter(Boolean).join(", ");
  if (!editable) return <p className="text-xs text-muted-foreground">{[row.label, place].filter(Boolean).join(" · ")}</p>;
  return (
    <input
      aria-label={`Label for ${row.number}`}
      className="w-full rounded bg-transparent text-xs text-muted-foreground outline-none hover:bg-slate-100 focus:bg-white focus:ring-1 focus:ring-indigo-300"
      defaultValue={row.label ?? ""}
      placeholder={place || "Add a label"}
      maxLength={80}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (v !== (row.label ?? "")) update.mutate({ id: row.id, label: v || null }, { onError: (err) => toast.error(err.message) });
      }}
    />
  );
}

function NumberHistory({ number }: { number: string }) {
  const calls = useCalls({ fromNumber: number });
  if (calls.isPending) return <Loader2 className="animate-spin text-muted-foreground" aria-label="Loading" />;
  const list = calls.data?.items ?? [];
  if (list.length === 0) return <p className="text-sm text-muted-foreground">No calls from this number yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {list.map((c) => (
        <li key={c.id} className="flex flex-wrap gap-x-3">
          <span className="w-40 text-muted-foreground">{formatWhen(c.startedAt)}</span>
          <span className="w-32">{c.user ? `${c.user.firstName} ${c.user.lastName}` : ""}</span>
          <span className="w-36 font-mono">{formatUsNumber(c.toNumber)}</span>
          <span className="w-16 tabular-nums">{c.durationSec ? formatDuration(c.durationSec) : "—"}</span>
          <span>{c.outcome ? OUTCOME_LABELS[c.outcome] : c.status.toLowerCase()}</span>
        </li>
      ))}
    </ul>
  );
}

function AssignDialog({ row, onDone }: { row: PhoneNumberRow; onDone: () => void }) {
  const people = useAssignees();
  const save = useSetAssignees();
  const [selected, setSelected] = useState(() => new Set(row.assignees.map((a) => a.id)));
  const known = new Set(people.data.map((p) => p.id));
  const others = row.assignees.filter((a) => !known.has(a.id));

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Who calls from {formatUsNumber(row.number)}?</DialogTitle>
        <DialogDescription>SDRs pick among their assigned numbers before calling.</DialogDescription>
      </DialogHeader>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {people.data.map((p) => (
          <li key={p.id}>
            <label className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                className="size-4 accent-indigo-600"
                checked={selected.has(p.id)}
                onChange={(e) =>
                  setSelected((s) => {
                    const next = new Set(s);
                    if (e.target.checked) next.add(p.id);
                    else next.delete(p.id);
                    return next;
                  })
                }
              />
              {p.name}
            </label>
          </li>
        ))}
        {others.map((a) => (
          <li key={a.id} className="px-2 py-1 text-sm text-muted-foreground">
            {a.firstName} {a.lastName} (another team)
          </li>
        ))}
      </ul>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              { id: row.id, userIds: [...selected] },
              {
                onSuccess: () => {
                  toast.success("Assignments saved");
                  onDone();
                },
                onError: (e) => toast.error(e.message),
              },
            )
          }
        >
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function ReleaseDialog({ row, onDone }: { row: PhoneNumberRow; onDone: () => void }) {
  const release = useReleaseNumber();
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Release {formatUsNumber(row.number)}?</DialogTitle>
        <DialogDescription>
          The number goes back to SignalWire and stops costing rent. You may not be able to get it back. Its call history stays.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button
          variant="destructive"
          disabled={release.isPending}
          onClick={() =>
            release.mutate(row.id, {
              onSuccess: () => {
                toast.success("Number released");
                onDone();
              },
              onError: (e) => toast.error(e.message),
            })
          }
        >
          Release number
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function CallRateButton({ current }: { current: number }) {
  const setRate = useSetCallRate();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        variant="outline"
        onClick={() => {
          setValue(String(current));
          setOpen(true);
        }}
      >
        Rate {usd(current)}/min
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Calling rate</DialogTitle>
          <DialogDescription>Your SignalWire price per outbound minute, used to estimate call costs.</DialogDescription>
        </DialogHeader>
        <Input inputMode="decimal" aria-label="USD per minute" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))} />
        <DialogFooter>
          <Button
            disabled={setRate.isPending || value === "" || Number.isNaN(Number(value))}
            onClick={() => setRate.mutate(Number(value), { onSuccess: () => setOpen(false), onError: (e) => toast.error(e.message) })}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
