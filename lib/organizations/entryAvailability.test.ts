import { describe, expect, it } from "vitest";
import { resolveEntryAvailability } from "./entryAvailability";

describe("resolveEntryAvailability", () => {
  it("requires an active recipient and explicit opening", () => {
    expect(resolveEntryAvailability("claimed")).toBe("checking");
    expect(resolveEntryAvailability("claimed", false)).toBe("closed");
    expect(resolveEntryAvailability("claimed", true)).toBe("available");
    expect(resolveEntryAvailability("frozen", true)).toBe("frozen");
    expect(resolveEntryAvailability(null, true)).toBe("unclaimed");
  });

  it("returns unclaimed for unclaimed organizations", () => {
    expect(resolveEntryAvailability("unclaimed")).toBe("unclaimed");
  });

  it("returns frozen for frozen organizations", () => {
    expect(resolveEntryAvailability("frozen")).toBe("frozen");
  });

  it("returns unclaimed when claim status is not yet known (null)", () => {
    expect(resolveEntryAvailability(null)).toBe("unclaimed");
  });
});
