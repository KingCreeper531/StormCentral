import { describe, expect, it } from "vitest";
import { exitsFrom } from "./exits-style";

describe("from where the exits of the interstates show", () => {
  it("comes farther out for the sudden storms whose warnings name exits", () => {
    for (const event of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Snow Squall Warning", "Dust Storm Warning"]) expect(exitsFrom(event), event).toBe(10.5);
  });
  it("stays close in for a river's flood, a day of wind and without a warning", () => {
    for (const event of ["Flood Warning", "High Wind Warning", "Tornado Watch", undefined]) expect(exitsFrom(event), event).toBe(12);
  });
});
