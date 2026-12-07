import { describe, expect, it } from "vitest";
import { isStudioOpen } from "../../template-sources/the-cel-studio/src/lib/status";

describe("studio open status", () => {
  // 2026-12-08 is a Tuesday; Lisbon is UTC+0 in December.
  it("is open inside weekday hours in the studio's time zone", () => {
    expect(isStudioOpen(new Date("2026-12-08T11:00:00Z"), "Europe/Lisbon", 10, 18)).toBe(true);
  });
  it("is closed after hours", () => {
    expect(isStudioOpen(new Date("2026-12-08T19:30:00Z"), "Europe/Lisbon", 10, 18)).toBe(false);
  });
  it("is closed at weekends", () => {
    expect(isStudioOpen(new Date("2026-12-12T11:00:00Z"), "Europe/Lisbon", 10, 18)).toBe(false);
  });
  it("uses the studio's zone, not the visitor's", () => {
    // 17:30 UTC is 18:30 in Berlin (closed there) but 17:30 in Lisbon (open).
    expect(isStudioOpen(new Date("2026-12-08T17:30:00Z"), "Europe/Lisbon", 10, 18)).toBe(true);
    expect(isStudioOpen(new Date("2026-12-08T17:30:00Z"), "Europe/Berlin", 10, 18)).toBe(false);
  });
});
