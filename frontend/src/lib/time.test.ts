import { describe, expect, it } from "vitest";
import { isCallingTime, partsIn, zonedTimeToUtc } from "./time";

describe("time helpers", () => {
  it("converts a prospect's local time to an instant across DST", () => {
    expect(zonedTimeToUtc("2026-01-15", "10:00", "America/New_York").toISOString()).toBe("2026-01-15T15:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-15", "10:00", "America/New_York").toISOString()).toBe("2026-07-15T14:00:00.000Z");
    const pk = partsIn("Asia/Karachi", zonedTimeToUtc("2026-07-15", "10:00", "America/New_York"));
    expect([pk.hour, pk.minute]).toEqual([19, 0]);
  });

  it("checks calling hours in the prospect's zone", () => {
    const at = new Date("2026-01-15T15:00:00Z"); // Thu 10:00 New York, 07:00 Los Angeles
    const w = { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5] };
    expect(isCallingTime("America/New_York", w, at)).toBe(true);
    expect(isCallingTime("America/Los_Angeles", w, at)).toBe(false);
  });
});

describe("zone names", () => {
  it("labels Pakistan time PKT", async () => {
    const { clockIn, dateTimeIn } = await import("./time");
    expect(clockIn("Asia/Karachi", "2026-01-15T15:00:00Z")).toBe("8:00 PM PKT");
    expect(dateTimeIn("Asia/Karachi", "2026-01-15T15:00:00Z")).toBe("Thu, Jan 15, 8:00 PM PKT");
    expect(clockIn("America/New_York", "2026-01-15T15:00:00Z")).toBe("10:00 AM EST");
  });
});
