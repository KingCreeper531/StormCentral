import { describe, expect, it } from "vitest";
import { ES } from "../i18n/es";
import { BY_CLOUD, CLEAR, CLOUDY, isSky, moreCloud, MOSTLY_CLEAR, MOSTLY_CLOUDY, PARTLY_CLOUDY, skyCode, withSky } from "./sky";
import { CANADA_SKY } from "../canada-city";
import { describeCode, iconName } from "./wmo";

describe("the word for how much cloud there is", () => {
  it("goes by the National Weather Service's eighths", () => {
    const word = (eighths: number) => describeCode(skyCode(eighths * 12.5)).label;
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(word)).toEqual(["Clear", "Clear", "Mostly clear", "Mostly clear", "Partly cloudy", "Partly cloudy", "Mostly cloudy", "Mostly cloudy", "Overcast"]);
  });
  it("never has less cloud in it when there is more", () => {
    for (let p = 1; p <= 100; p++) expect(moreCloud([skyCode(p), skyCode(p - 1)])).toBe(skyCode(p));
    BY_CLOUD.forEach((a, i) => BY_CLOUD.forEach((b, j) => expect(moreCloud([a, b]), `${a} ${b}`).toBe(BY_CLOUD[Math.max(i, j)])));
    expect([moreCloud([CLOUDY, 45, CLEAR]), moreCloud([])]).toEqual([45, undefined]);
  });
  it("changes only a sky, and only where the amount is known", () => {
    expect(withSky(PARTLY_CLOUDY, 70)).toBe(MOSTLY_CLOUDY);
    expect(withSky(CLOUDY, 82)).toBe(MOSTLY_CLOUDY);
    expect(withSky(CLOUDY, 95)).toBe(CLOUDY);
    expect(withSky(MOSTLY_CLEAR, 5)).toBe(CLEAR);
    expect([withSky(PARTLY_CLOUDY, null), withSky(null, 70)]).toEqual([PARTLY_CLOUDY, null]);
    for (const code of [45, 51, 61, 71, 95, 36]) expect(withSky(code, 70), String(code)).toBe(code);
  });
  it("has a word in both languages and a picture for each", () => {
    for (const code of BY_CLOUD) {
      const { label } = describeCode(code);
      expect(label).not.toBe("—");
      expect(ES[label], label).toBeTruthy();
      for (const day of [true, false]) expect(iconName(code, day)).toMatch(/^(clear|cloudy)/);
      expect(iconName(code, true, { gustMs: 20 })).toBe("wind");
    }
    expect(new Set(BY_CLOUD.map((c) => ES[describeCode(c).label])).size).toBe(BY_CLOUD.length);
  });
  it("comes in Canada from the page's own picture", () => {
    expect([3, 33, 2, 32, 1, 10, 0].map((i) => describeCode(CANADA_SKY[i]).label)).toEqual(["Mostly cloudy", "Mostly cloudy", "Partly cloudy", "Partly cloudy", "Mostly clear", "Overcast", "Clear"]);
    expect(Object.values(CANADA_SKY).every(isSky)).toBe(true);
  });
});
