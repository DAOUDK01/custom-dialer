"use client";

import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TIMEZONE_OPTIONS, todayIso } from "@/lib/time";
import { useAssignees, useCampaigns, useImportLeads, useSaveFields, type ImportPayload } from "./api";
import { buildRows, guessMappings, parseFile, STANDARD_TARGETS, type Mapping, type ParsedSheet } from "./import-parse";
import type { Campaign, ImportReport } from "./types";

const MAX_ROWS = 10_000;

function Pick({
  label,
  value,
  onChange,
  items,
  className = "w-full",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select items={Object.fromEntries(items.map((i) => [i.value, i.label]))} value={value} onValueChange={(v) => onChange((v as string | null) ?? "")}>
      <SelectTrigger className={className} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Upload → map columns → choose campaign, list date, duplicates and SDRs →
 * check (dry run) → import. The file is parsed in the browser; only the
 * mapped rows are sent to the API.
 */
/** `initialCampaignId`: the campaign picked on Lead Lists, preselected here. */
export function ImportWizard({ initialCampaignId = "" }: { initialCampaignId?: string }) {
  const campaigns = useCampaigns();
  const assignees = useAssignees();
  const saveFields = useSaveFields();
  const importLeads = useImportLeads();

  const [fileName, setFileName] = useState("");
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [parsing, setParsing] = useState(false);
  const [campaignId, setCampaignId] = useState(initialCampaignId);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [batchName, setBatchName] = useState("");
  const [listDate, setListDate] = useState(todayIso());
  const [timezone, setTimezone] = useState("");
  const [duplicates, setDuplicates] = useState<"skip" | "import">("skip");
  const [assignMode, setAssignMode] = useState<"none" | "single" | "roundRobin">("none");
  const [assignTo, setAssignTo] = useState<string[]>([]);
  const [check, setCheck] = useState<ImportReport | null>(null);
  const [result, setResult] = useState<ImportReport | null>(null);

  const campaign: Campaign | undefined = campaigns.data?.find((c) => c.id === campaignId);
  const targets = useMemo(
    () => [
      { value: "", label: "— Don't import —" },
      ...STANDARD_TARGETS,
      ...(campaign?.fields ?? []).map((f) => ({ value: `cf:${f.key}`, label: `Custom: ${f.label}` })),
      { value: "new", label: "+ New custom column" },
    ],
    [campaign],
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setCheck(null);
    setResult(null);
    try {
      const parsed = await parseFile(file);
      if (parsed.rows.length === 0) throw new Error("The sheet has no data rows under its header row");
      if (parsed.rows.length > MAX_ROWS) throw new Error(`The sheet has ${parsed.rows.length} rows; upload at most ${MAX_ROWS} at a time`);
      setSheet(parsed);
      setFileName(file.name);
      setBatchName(file.name.replace(/\.[^.]+$/, ""));
      setMappings(guessMappings(parsed.headers, campaign?.fields ?? []));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setParsing(false);
    }
  };

  const onCampaign = (id: string) => {
    setCampaignId(id);
    setCheck(null);
    const c = campaigns.data?.find((x) => x.id === id);
    if (sheet && c) setMappings(guessMappings(sheet.headers, c.fields));
  };

  const hasPhone = mappings.includes("phone");
  const ready = !!sheet && !!campaign && hasPhone && !!batchName.trim() && (assignMode === "none" || assignTo.length > 0);

  /** Creates the "new custom column" fields first, so their keys exist. */
  async function ensureNewFields(): Promise<Record<number, string>> {
    if (!campaign || !sheet) return {};
    const newIdx = mappings.flatMap((m, i) => (m === "new" ? [i] : []));
    if (newIdx.length === 0) return {};
    const existing = campaign.fields.map((f) => ({ id: f.id, label: f.label, type: f.type, options: f.options, showOnCard: f.showOnCard }));
    const taken = new Set(campaign.fields.map((f) => f.label.toLowerCase()));
    const added = newIdx.filter((i) => !taken.has(sheet.headers[i].toLowerCase()));
    const updated = await saveFields.mutateAsync({
      id: campaign.id,
      fields: [...existing, ...added.map((i) => ({ label: sheet.headers[i].slice(0, 80), type: "TEXT", options: [], showOnCard: false }))],
    });
    const byLabel = new Map(updated.fields.map((f) => [f.label.toLowerCase(), f.key]));
    return Object.fromEntries(newIdx.map((i) => [i, byLabel.get(sheet.headers[i].slice(0, 80).toLowerCase()) ?? ""]));
  }

  async function run(dryRun: boolean) {
    if (!sheet || !campaign) return;
    try {
      const keys = dryRun ? Object.fromEntries(mappings.flatMap((m, i) => (m === "new" ? [[i, `__new_${i}`]] : []))) : await ensureNewFields();
      const payload: ImportPayload = {
        campaignId: campaign.id,
        batchName: batchName.trim(),
        fileName,
        listDate,
        timezone: timezone || undefined,
        duplicates,
        dryRun,
        assign: { mode: assignMode, userIds: assignMode === "none" ? [] : assignTo },
        rows: buildRows(sheet, mappings, keys),
      };
      const report = await importLeads.mutateAsync(payload);
      if (dryRun) setCheck(report);
      else {
        setResult(report);
        toast.success(`${report.imported} leads imported`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    }
  }

  if (result) {
    return (
      <Card>
        <CardContent className="space-y-4 py-10 text-center">
          <CheckCircle2 className="mx-auto size-10 text-emerald-600" aria-hidden />
          <p className="text-lg font-medium">{result.imported.toLocaleString()} leads imported into {campaign?.name}</p>
          <ReportSummary report={result} duplicatesMode={duplicates} />
          <div className="flex justify-center gap-2">
            <Button nativeButton={false} render={<Link href={`/leads?campaignId=${campaignId}${result.batchId ? `&batchId=${result.batchId}` : ""}`} />}>Open the leads</Button>
            <Button
              variant="outline"
              onClick={() => {
                setResult(null);
                setCheck(null);
                setSheet(null);
              }}
            >
              Import another sheet
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Sheet and campaign</CardTitle>
          <CardDescription>Excel (.xlsx) or CSV, with a header row. Up to {MAX_ROWS.toLocaleString()} rows per upload.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="lead-file">File</FieldLabel>
              <label
                htmlFor="lead-file"
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-slate-50 px-4 py-3 text-sm hover:bg-slate-100"
              >
                {parsing ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-5 text-emerald-700" aria-hidden />}
                <span className="truncate">{sheet ? `${fileName} · ${sheet.rows.length.toLocaleString()} rows` : "Choose a file…"}</span>
                <Upload className="ml-auto size-4 text-muted-foreground" aria-hidden />
              </label>
              <input id="lead-file" type="file" accept=".csv,.xlsx,.xlsm,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </Field>
            <Field>
              <FieldLabel>Campaign</FieldLabel>
              <Pick
                label="Campaign"
                value={campaign ? campaignId : ""}
                onChange={onCampaign}
                items={[{ value: "", label: "Choose a campaign…" }, ...(campaigns.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
              />
              {campaigns.data?.length === 0 && (
                <FieldDescription>
                  No campaigns yet: create one in <Link href="/settings" className="underline">Settings</Link>.
                </FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {sheet && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Map the columns</CardTitle>
            <CardDescription>
              Each sheet column becomes a lead field, a custom column, or is skipped. A phone column is required.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3">Sheet column</th>
                  <th className="py-1 pr-3">Imports as</th>
                  <th className="py-1">Sample values</th>
                </tr>
              </thead>
              <tbody>
                {sheet.headers.map((h, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1.5 pr-3 font-medium">{h}</td>
                    <td className="w-64 py-1.5 pr-3">
                      <Pick
                        label={`Map column ${h}`}
                        value={mappings[i] ?? ""}
                        onChange={(v) => {
                          setCheck(null);
                          setMappings((m) => m.map((x, j) => (j === i ? v : x)));
                        }}
                        items={targets}
                      />
                    </td>
                    <td className="max-w-xs truncate py-1.5 text-muted-foreground">
                      {sheet.rows
                        .slice(0, 3)
                        .map((r) => r[i])
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!hasPhone && <p className="mt-3 text-sm text-red-700">Map one column to “Phone”.</p>}
          </CardContent>
        </Card>
      )}

      {sheet && campaign && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. List, time zone and assignment</CardTitle>
            <CardDescription>The list date places the leads in a month and week (e.g. “{campaign.name}: January — Week 2”).</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="batch-name">List name</FieldLabel>
                <Input id="batch-name" value={batchName} maxLength={120} onChange={(e) => setBatchName(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="list-date">List date</FieldLabel>
                <Input id="list-date" type="date" value={listDate} onChange={(e) => setListDate(e.target.value || todayIso())} />
              </Field>
              <Field>
                <FieldLabel>Target time zone</FieldLabel>
                <Pick
                  label="Target time zone"
                  value={timezone}
                  onChange={setTimezone}
                  items={[{ value: "", label: `Campaign default (${campaign.timezone})` }, ...TIMEZONE_OPTIONS]}
                />
                <FieldDescription>Used when a row has no time zone column and no known US state.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Duplicates</FieldLabel>
                <Pick
                  label="Duplicates"
                  value={duplicates}
                  onChange={(v) => setDuplicates(v as "skip" | "import")}
                  items={[
                    { value: "skip", label: "Skip phones already in the CRM or repeated" },
                    { value: "import", label: "Import them anyway" },
                  ]}
                />
              </Field>
              <Field>
                <FieldLabel>Assign to SDRs</FieldLabel>
                <Pick
                  label="Assignment"
                  value={assignMode}
                  onChange={(v) => {
                    setAssignMode(v as typeof assignMode);
                    setAssignTo([]);
                  }}
                  items={[
                    { value: "none", label: "Leave unassigned (assign later)" },
                    { value: "single", label: "All to one SDR" },
                    { value: "roundRobin", label: "Split evenly between SDRs" },
                  ]}
                />
              </Field>
              {assignMode !== "none" && (
                <Field>
                  <FieldLabel>{assignMode === "single" ? "SDR" : "SDRs"}</FieldLabel>
                  {assignMode === "single" ? (
                    <Pick
                      label="SDR"
                      value={assignTo[0] ?? ""}
                      onChange={(v) => setAssignTo(v ? [v] : [])}
                      items={[{ value: "", label: "Choose…" }, ...assignees.data.map((a) => ({ value: a.id, label: a.name }))]}
                    />
                  ) : (
                    <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2 text-sm">
                      {assignees.data.map((a) => (
                        <label key={a.id} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-indigo-600"
                            checked={assignTo.includes(a.id)}
                            onChange={(e) => setAssignTo((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))}
                          />
                          {a.name}
                        </label>
                      ))}
                      {assignees.data.length === 0 && <p className="text-muted-foreground">No SDRs available.</p>}
                    </div>
                  )}
                </Field>
              )}
            </FieldGroup>
          </CardContent>
        </Card>
      )}

      {sheet && campaign && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">4. Check and import</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Preview sheet={sheet} mappings={mappings} targets={targets} />
            {check && <ReportSummary report={check} duplicatesMode={duplicates} detailed />}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={!ready || importLeads.isPending} onClick={() => void run(true)}>
                {importLeads.isPending && importLeads.variables?.dryRun && <Loader2 className="animate-spin" aria-hidden />}
                Check for duplicates and errors
              </Button>
              <Button disabled={!ready || importLeads.isPending} onClick={() => void run(false)}>
                {importLeads.isPending && !importLeads.variables?.dryRun && <Loader2 className="animate-spin" aria-hidden />}
                Import {check ? `${check.imported.toLocaleString()} leads` : "leads"} into {campaign.name}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {ready
                ? "The check is optional and changes nothing; duplicates are handled the same way on import."
                : !hasPhone
                  ? "Map one column to Phone (required) to continue."
                  : !batchName.trim()
                    ? "Give the list a name to continue."
                    : "Choose the SDRs to assign the leads to, or leave them unassigned."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Preview({ sheet, mappings, targets }: { sheet: ParsedSheet; mappings: Mapping[]; targets: { value: string; label: string }[] }) {
  const cols = mappings.flatMap((m, i) => (m ? [i] : []));
  const label = (m: string, i: number) => (m === "new" ? `${sheet.headers[i]} (new)` : (targets.find((t) => t.value === m)?.label ?? m));
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-left">
          <tr>
            <th className="px-2 py-1.5">#</th>
            {cols.map((i) => (
              <th key={i} className="px-2 py-1.5 whitespace-nowrap">
                {label(mappings[i], i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.slice(0, 8).map((r, n) => (
            <tr key={n} className="border-t">
              <td className="px-2 py-1 text-muted-foreground">{n + 1}</td>
              {cols.map((i) => (
                <td key={i} className="max-w-48 truncate px-2 py-1">
                  {r[i]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sheet.rows.length > 8 && <p className="px-2 py-1 text-xs text-muted-foreground">…and {sheet.rows.length - 8} more rows</p>}
    </div>
  );
}

function ReportSummary({ report, duplicatesMode, detailed = false }: { report: ImportReport; duplicatesMode: "skip" | "import"; detailed?: boolean }) {
  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
      <ul className="flex flex-wrap gap-x-6 gap-y-1">
        <li>
          Rows: <strong>{report.total}</strong>
        </li>
        <li>
          {detailed ? "Will import" : "Imported"}: <strong className="text-emerald-700">{report.imported}</strong>
        </li>
        <li>
          Duplicates: <strong className="text-amber-700">{report.duplicates.length}</strong>
          {report.duplicates.length > 0 && ` (${duplicatesMode === "skip" ? "skipped" : "imported anyway"})`}
        </li>
        <li>
          Invalid: <strong className="text-red-700">{report.invalid.length}</strong>
        </li>
      </ul>
      {detailed && report.invalid.length > 0 && (
        <details>
          <summary className="cursor-pointer text-red-700">Rows that cannot be imported</summary>
          <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
            {report.invalid.slice(0, 200).map((r) => (
              <li key={r.row}>
                Row {r.row}: {r.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {detailed && report.duplicates.length > 0 && (
        <details>
          <summary className="cursor-pointer text-amber-700">Duplicate phones</summary>
          <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
            {report.duplicates.slice(0, 200).map((d) => (
              <li key={d.row}>
                Row {d.row}: {d.phone} — {d.inFile ? "repeated in this sheet" : "already in the CRM"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
