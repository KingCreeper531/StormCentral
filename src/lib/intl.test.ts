import { describe, expect, it } from "vitest";
import { dateFormat } from "./intl";

const noon = Date.UTC(2026, 0, 1, 18);

describe("dateFormat", () => {
  it("makes one formatter for the same wish, and another for each different one", () => {
    const chicago = dateFormat("en-US", { timeZone: "America/Chicago", hour: "numeric" });
    expect(dateFormat("en-US", { timeZone: "America/Chicago", hour: "numeric" })).toBe(chicago);
    expect(dateFormat("en-US", { timeZone: "America/New_York", hour: "numeric" }).format(noon)).not.toBe(chicago.format(noon));
    expect(dateFormat("es-US", { timeZone: "America/Chicago", weekday: "long" }).format(noon)).toBe("jueves");
    expect(dateFormat("en-US", { timeZone: "America/Chicago", weekday: "long" }).format(noon)).toBe("Thursday");
  });

  it("doesn't keep one for the device's own zone, which can change", () => {
    expect(dateFormat("en-US", { hour: "numeric" })).not.toBe(dateFormat("en-US", { hour: "numeric" }));
  });

  it("throws for an unknown zone, every time", () => {
    for (let i = 0; i < 2; i++) expect(() => dateFormat("en-US", { timeZone: "Nowhere/Town" })).toThrow(RangeError);
  });
});
