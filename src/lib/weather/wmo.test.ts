import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeCode, iconName } from "./wmo";

const STEADY = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 68, 71, 73, 75];
const ALL = [0, 1, 2, 3, 36, 45, 48, ...STEADY, 77, 80, 81, 82, 85, 86, 95, 96, 99];

describe("weather pictures", () => {
  it("shows no sun or moon beside steady rain, drizzle or snow: it falls from a covered sky", () => {
    for (const code of STEADY) expect(iconName(code, true), describeCode(code).label).toBe(iconName(code, false));
    expect(iconName(61, true)).toBe("rainy-1");
    expect(iconName(80, true)).toBe("rainy-1-day");
    expect(iconName(85, false)).toBe("snowy-1-night");
  });

  it("has a file for every code, moving and still, by day and by night", () => {
    for (const code of ALL)
      for (const day of [true, false])
        for (const how of ["animated", "static"]) expect(existsSync(`public/icons/weather/${how}/${iconName(code, day)}.svg`), `${how} ${iconName(code, day)}`).toBe(true);
  });
});
