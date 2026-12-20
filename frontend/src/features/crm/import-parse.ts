import Papa from "papaparse";

export interface ParsedSheet {
  headers: string[];
  rows: string[][];
}

/** Standard lead columns a sheet column can be mapped to. */
export const STANDARD_TARGETS = [
  { value: "businessName", label: "Business name" },
  { value: "contactName", label: "Contact name" },
  { value: "firstName", label: "Contact first name" },
  { value: "lastName", label: "Contact last name" },
  { value: "title", label: "Contact title" },
  { value: "phone", label: "Phone (required)" },
  { value: "altPhones", label: "Other phones" },
  { value: "email", label: "Email" },
  { value: "website", label: "Website" },
  { value: "address", label: "Address" },
  { value: "city", label: "City" },
  { value: "state", label: "State" },
  { value: "zip", label: "ZIP" },
  { value: "timezone", label: "Time zone" },
  { value: "decisionMakerName", label: "Decision maker name" },
  { value: "decisionMakerTitle", label: "Decision maker title" },
  { value: "decisionMakerEmail", label: "Decision maker email" },
  { value: "decisionMakerPhone", label: "Decision maker phone" },
] as const;

/** "" = ignore, a standard target, "cf:<key>" = existing custom field, "new" = create a custom field. */
export type Mapping = string;

const ALIASES: Record<string, string[]> = {
  businessName: ["business", "business name", "company", "company name", "organization", "account", "account name", "name of business"],
  contactName: ["contact", "contact name", "full name", "name", "owner", "owner name"],
  firstName: ["first name", "firstname", "first"],
  lastName: ["last name", "lastname", "last", "surname"],
  title: ["title", "job title", "position", "role"],
  phone: ["phone", "phone number", "telephone", "tel", "mobile", "cell", "primary phone", "business phone", "number", "phone 1"],
  altPhones: ["other phone", "alt phone", "alternate phone", "phone 2", "secondary phone", "other phones"],
  email: ["email", "e-mail", "email address", "mail"],
  website: ["website", "web", "url", "site", "domain"],
  address: ["address", "street", "street address", "address 1", "address line 1"],
  city: ["city", "town"],
  state: ["state", "st", "province", "region"],
  zip: ["zip", "zip code", "zipcode", "postal code", "postcode"],
  timezone: ["timezone", "time zone", "tz"],
  decisionMakerName: ["decision maker", "decision maker name", "dm", "dm name"],
  decisionMakerTitle: ["decision maker title", "dm title"],
  decisionMakerEmail: ["decision maker email", "dm email"],
  decisionMakerPhone: ["decision maker phone", "dm phone"],
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
}

/** First guess at what each column is: a standard field, an existing custom field, or a new custom field. */
export function guessMappings(headers: string[], customFields: { key: string; label: string }[]): Mapping[] {
  const used = new Set<string>();
  return headers.map((h) => {
    const n = norm(h);
    if (!n) return "";
    for (const [target, aliases] of Object.entries(ALIASES)) {
      if (!used.has(target) && aliases.includes(n)) {
        used.add(target);
        return target;
      }
    }
    const custom = customFields.find((f) => norm(f.label) === n || f.key === n.replace(/ /g, "_"));
    if (custom) return `cf:${custom.key}`;
    return "new";
  });
}

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

/** Drops fully empty rows and trailing empty columns. */
function tidy(raw: unknown[][]): ParsedSheet {
  const rows = raw.map((r) => r.map(cellToString)).filter((r) => r.some((c) => c !== ""));
  if (rows.length === 0) return { headers: [], rows: [] };
  const width = Math.max(...rows.map((r) => r.length));
  const pad = rows.map((r) => [...r, ...Array(width - r.length).fill("")]);
  const [headerRow, ...body] = pad;
  const headers = headerRow.map((h, i) => h || `Column ${i + 1}`);
  return { headers, rows: body };
}

export function parseCsv(text: string): ParsedSheet {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  return tidy(result.data);
}

export async function parseFile(file: File): Promise<ParsedSheet> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv") {
    return parseCsv(await file.text());
  }
  if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) {
    const { readSheet } = await import("read-excel-file/browser");
    return tidy((await readSheet(file)) as unknown[][]);
  }
  throw new Error("Upload a .csv or .xlsx file (for an old .xls file, save it as .xlsx first)");
}

/**
 * Turns sheet rows into import rows using the mappings. First and last name
 * columns are joined into the contact name when there is no full-name column.
 */
export function buildRows(sheet: ParsedSheet, mappings: Mapping[], newFieldKeys: Record<number, string>): Record<string, unknown>[] {
  return sheet.rows.map((cells) => {
    const row: Record<string, unknown> = {};
    const custom: Record<string, string> = {};
    let first = "";
    let last = "";
    mappings.forEach((m, i) => {
      const value = cells[i] ?? "";
      if (!m || value === "") return;
      if (m === "firstName") first = value;
      else if (m === "lastName") last = value;
      else if (m === "new") {
        if (newFieldKeys[i]) custom[newFieldKeys[i]] = value;
      } else if (m.startsWith("cf:")) custom[m.slice(3)] = value;
      else row[m] = value;
    });
    if (!row.contactName && (first || last)) row.contactName = `${first} ${last}`.trim();
    if (Object.keys(custom).length) row.customFields = custom;
    return row;
  });
}
