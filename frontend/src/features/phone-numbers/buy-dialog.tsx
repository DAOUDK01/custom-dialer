"use client";

import { Loader2, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatUsNumber } from "@/features/calling/phone-number";
import { cn } from "@/lib/utils";
import { searchAvailable, usePurchaseNumber, type AvailableNumber } from "./api";

/** Search the provider's inventory and buy one number. */
export function BuyNumberDialog({ onDone }: { onDone: () => void }) {
  const purchase = usePurchaseNumber();
  const [areaCode, setAreaCode] = useState("");
  const [region, setRegion] = useState("");
  const [contains, setContains] = useState("");
  const [results, setResults] = useState<AvailableNumber[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<AvailableNumber | null>(null);
  const [label, setLabel] = useState("");
  const [monthlyCost, setMonthlyCost] = useState("");

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    setPicked(null);
    try {
      setResults(await searchAvailable({ areaCode: areaCode || undefined, region: region || undefined, contains: contains || undefined }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const buy = () => {
    if (!picked) return;
    purchase.mutate(
      {
        number: picked.number,
        label: label.trim() || undefined,
        locality: picked.locality ?? undefined,
        region: picked.region ?? undefined,
        monthlyCost: Number(monthlyCost) || 0,
      },
      {
        onSuccess: () => {
          toast.success(`Bought ${formatUsNumber(picked.number)}`);
          onDone();
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "Purchase failed"),
      },
    );
  };

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Buy a number</DialogTitle>
        <DialogDescription>Local US numbers from SignalWire. Buying charges your SignalWire account.</DialogDescription>
      </DialogHeader>
      <form onSubmit={search} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
        <label className="text-xs text-muted-foreground">
          Area code
          <Input inputMode="numeric" maxLength={3} placeholder="305" value={areaCode} onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="text-xs text-muted-foreground">
          State
          <Input maxLength={2} placeholder="FL" value={region} onChange={(e) => setRegion(e.target.value.replace(/[^a-z]/gi, "").toUpperCase())} />
        </label>
        <label className="text-xs text-muted-foreground">
          Contains
          <Input inputMode="numeric" maxLength={7} value={contains} onChange={(e) => setContains(e.target.value.replace(/\D/g, ""))} />
        </label>
        <Button type="submit" variant="outline" disabled={searching}>
          {searching ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
          Search
        </Button>
      </form>
      {results && (
        <div className="max-h-56 overflow-y-auto rounded-lg ring-1 ring-slate-200" role="radiogroup" aria-label="Available numbers">
          {results.length === 0 && <p className="p-3 text-sm text-muted-foreground">No numbers found. Try another area code.</p>}
          {results.map((r) => (
            <button
              key={r.number}
              type="button"
              role="radio"
              aria-checked={picked?.number === r.number}
              onClick={() => setPicked(r)}
              className={cn("flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-slate-50", picked?.number === r.number && "bg-indigo-50")}
            >
              <span className="font-mono">{formatUsNumber(r.number)}</span>
              <span className="text-muted-foreground">{[r.locality, r.region].filter(Boolean).join(", ")}</span>
            </button>
          ))}
        </div>
      )}
      {picked && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground">
            Label (optional)
            <Input maxLength={80} placeholder="e.g. Florida campaign" value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">
            Monthly cost (USD)
            <Input inputMode="decimal" placeholder="0.00" value={monthlyCost} onChange={(e) => setMonthlyCost(e.target.value.replace(/[^\d.]/g, ""))} />
          </label>
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={!picked || purchase.isPending} onClick={buy}>
          {purchase.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Buy {picked ? formatUsNumber(picked.number) : "number"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
