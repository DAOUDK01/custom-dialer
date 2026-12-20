import { describe, expect, it } from "vitest";
import { formatDuration, formatUsNumber, parseDialNumber } from "./phone-number";

describe("parseDialNumber", () => {
  it.each([
    ["2025550123", "+12025550123"],
    ["(202) 555-0123", "+12025550123"],
    ["202.555.0123", "+12025550123"],
    ["1 202 555 0123", "+12025550123"],
    ["+1 (202) 555-0123", "+12025550123"],
    ["  +12025550123 ", "+12025550123"],
  ])("accepts %s", (input, e164) => {
    expect(parseDialNumber(input)).toEqual({ ok: true, e164 });
  });

  it("refuses non-+1 international numbers", () => {
    expect(parseDialNumber("+44 20 7946 0958")).toEqual({
      ok: false,
      reason: "Only US and Canada (+1) numbers can be called",
    });
    expect(parseDialNumber("+923001234567")).toMatchObject({ ok: false });
  });

  it.each(["", "555-0123", "20255501234", "abc", "1025550123", "2021550123"])("refuses %j", (input) => {
    expect(parseDialNumber(input).ok).toBe(false);
  });
});

describe("formatting", () => {
  it("formats US numbers for display", () => {
    expect(formatUsNumber("+12025550123")).toBe("(202) 555-0123");
    expect(formatUsNumber("+442079460958")).toBe("+442079460958");
  });

  it("formats call durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
  });
});
