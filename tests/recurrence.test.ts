import { describe, expect, it } from "vitest";
import { occurrence } from "../server/recurrence";
describe("local-time recurrence", () => {
  it("preserves wall time across spring daylight saving", () => {
    expect(
      occurrence("2026-03-01T14:00:00Z", "America/New_York", "weekly", 1),
    ).toBe("2026-03-08T13:00:00.000Z");
  });
  it("constrains monthly dates to the end of the month", () => {
    expect(occurrence("2026-01-31T09:00:00Z", "UTC", "monthly", 1)).toBe(
      "2026-02-28T09:00:00.000Z",
    );
    expect(occurrence("2026-01-31T09:00:00Z", "UTC", "monthly", 2)).toBe(
      "2026-03-31T09:00:00.000Z",
    );
  });
});
