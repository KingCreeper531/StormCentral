import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { type Crossing, crossingWords, inFloods } from "./crossings";
import { CROSSINGS_FILE } from "./crossings-file";

const basse: Crossing = { lon: -98.4834, lat: 29.49006, road: "Basse Rd", creek: "Olmos Creek", often: false };
const box = (w: number, s: number, e: number, n: number) => ({ geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const VIEW = { west: -99, south: 29, east: -98, north: 30 };

it("only inside an open flood warning or watch, and in view", () => {
  expect(inFloods([basse], [box(-98.6, 29.4, -98.4, 29.6)], VIEW)).toEqual([basse]);
  expect(inFloods([basse], [box(-98.4, 29.4, -98.2, 29.6)], VIEW)).toEqual([]);
  expect(inFloods([basse], [], VIEW)).toEqual([]);
  expect(inFloods([basse], [{ geometry: null }], VIEW)).toEqual([]);
  expect(inFloods([basse], [box(-98.6, 29.4, -98.4, 29.6)], { ...VIEW, north: 29.2 })).toEqual([]);
});

describe("the words", () => {
  it("name the road and the creek, as far as they're known", () => {
    const t = translator("en");
    expect(crossingWords({ ...basse, often: true }, t)).toBe("Often under water: Basse Rd at Olmos Creek");
    expect(crossingWords(basse, t)).toBe("Goes under water in some floods: Basse Rd at Olmos Creek");
    expect(crossingWords({ ...basse, creek: "" }, t)).toBe("Goes under water in some floods: Basse Rd");
    expect(crossingWords({ ...basse, road: "" }, t)).toBe("Goes under water in some floods: a road at Olmos Creek");
    expect(crossingWords({ ...basse, road: "", creek: "" }, t)).toBe("Goes under water in some floods: this crossing");
  });
  it("in Spanish", () => expect(crossingWords({ ...basse, often: true }, translator("es"))).toBe("Se inunda a menudo: Basse Rd en Olmos Creek"));
});

it("the list is there under its name, whole and in the US", () => {
  const file = `public${CROSSINGS_FILE}`;
  expect(existsSync(file)).toBe(true);
  const rows = JSON.parse(readFileSync(file, "utf8")) as [number, number, string, string, number][];
  expect(rows.length).toBeGreaterThan(2_500);
  for (const [lon, lat, road, creek, often] of rows) {
    expect(lon > -180 && lon < -64 && lat > 17 && lat < 72).toBe(true);
    expect([typeof road, typeof creek, often === 0 || often === 1]).toEqual(["string", "string", true]);
  }
  expect(rows.find((r) => r[2] === "Basse Rd")).toEqual([-98.4834, 29.49006, "Basse Rd", "Olmos Creek", 0]);
});
