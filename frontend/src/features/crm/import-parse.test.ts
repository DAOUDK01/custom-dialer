import { describe, expect, it } from "vitest";
import { buildRows, guessMappings, parseCsv } from "./import-parse";

describe("lead sheet parsing", () => {
  it("parses CSV with a BOM, quotes and blank lines", () => {
    const sheet = parseCsv('\uFEFFCompany,Phone,"Notes, misc"\n"Acme, Inc",512-555-0101,hi\n\n,,\nBeta,602 555 0102,\n');
    expect(sheet.headers).toEqual(["Company", "Phone", "Notes, misc"]);
    expect(sheet.rows).toEqual([
      ["Acme, Inc", "512-555-0101", "hi"],
      ["Beta", "602 555 0102", ""],
    ]);
  });

  it("guesses standard, existing custom and new custom columns", () => {
    const m = guessMappings(["Company Name", "Phone Number", "First_Name", "Last Name", "Annual Revenue", "Employees", ""], [
      { key: "annual_revenue", label: "Annual revenue" },
    ]);
    expect(m).toEqual(["businessName", "phone", "firstName", "lastName", "cf:annual_revenue", "new", ""]);
  });

  it("builds rows: joins first and last name, collects custom fields, skips ignored columns", () => {
    const rows = buildRows(
      { headers: ["a", "b", "c", "d", "e", "f"], rows: [["Acme", "5125550101", "Jane", "Roe", "1M", "x"]] },
      ["businessName", "phone", "firstName", "lastName", "cf:annual_revenue", ""],
      {},
    );
    expect(rows).toEqual([
      { businessName: "Acme", phone: "5125550101", contactName: "Jane Roe", customFields: { annual_revenue: "1M" } },
    ]);
  });

  it("maps new custom columns to the keys the server created", () => {
    const rows = buildRows({ headers: ["Phone", "Employees"], rows: [["5125550101", "12"]] }, ["phone", "new"], { 1: "employees" });
    expect(rows[0]).toEqual({ phone: "5125550101", customFields: { employees: "12" } });
  });
});
