import { describe, expect, it } from "vitest";
import { in48States } from "../us-outline";
import { inTyphoonWaters, seesLightning } from "./beyond";

const at = {
  honolulu: { lat: 21.31, lon: -157.86 },
  sanJuan: { lat: 18.47, lon: -66.11 },
  guam: { lat: 13.47, lon: 144.75 },
  anchorage: { lat: 61.22, lon: -149.9 },
  juneau: { lat: 58.3, lon: -134.4 },
  windsor: { lat: 42.31, lon: -83.04 },
  vancouver: { lat: 49.28, lon: -123.12 },
  tijuana: { lat: 32.52, lon: -117.03 },
  juarez: { lat: 31.69, lon: -106.42 },
};
const inside = { detroit: { lat: 42.33, lon: -83.05 }, elPaso: { lat: 31.77, lon: -106.48 }, sanDiego: { lat: 32.72, lon: -117.16 }, miami: { lat: 25.76, lon: -80.19 } };

describe("what the layers don't reach", () => {
  it("the lower 48's maps end at its border", async () => {
    for (const [name, p] of Object.entries(at)) expect(await in48States(p.lat, p.lon), name).toBe(false);
    for (const [name, p] of Object.entries(inside)) expect(await in48States(p.lat, p.lon), name).toBe(true);
  });
  it("the lightning satellites see everywhere but most of Alaska and Guam", () => {
    const blind = Object.entries({ ...at, ...inside }).filter(([, p]) => !seesLightning(p)).map(([name]) => name);
    expect(blind).toEqual(["guam", "anchorage", "juneau"]);
  });
  it("only Guam is among typhoons", () => {
    expect(Object.entries(at).filter(([, p]) => inTyphoonWaters(p)).map(([name]) => name)).toEqual(["guam"]);
  });
});
