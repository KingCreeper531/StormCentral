import { beforeAll, expect, it } from "vitest";
import { knownIn48 } from "@/lib/us-outline";
import { touchesWarned } from "./world-warnings-layer";

/** What a computer's map shows around a place at zoom 7. */
const around = (lat: number, lon: number) => ({ west: lon - 4, east: lon + 4, south: lat - 2.5, north: lat + 2.5 });

beforeAll(async () => void (await knownIn48(31.76, -106.49)));

it("asks for the warnings wherever a country is in view that has them", () => {
  const there = { juarez: [31.69, -106.42], tijuana: [32.51, -117.04], monterrey: [25.67, -100.31], chihuahua: [28.63, -106.08], hermosillo: [29.07, -110.96], berlin: [52.52, 13.4], quito: [-0.18, -78.47], wellington: [-41.29, 174.78], reykjavik: [64.15, -21.94], tokyo: [35.68, 139.7] } as const;
  for (const [name, [lat, lon]] of Object.entries(there)) expect([name, touchesWarned(around(lat, lon))]).toEqual([name, true]);
});
it("and for nothing where only the US, Canada, or a country without them is", () => {
  const ours = { norman: [35.2, -97.4], denver: [39.74, -104.99], detroit: [42.33, -83.05], seattle: [47.6, -122.33], toronto: [43.65, -79.38], winnipeg: [49.9, -97.1], anchorage: [61.2, -149.9], honolulu: [21.3, -157.86], boston: [42.36, -71.06], miami: [25.76, -80.19] } as const;
  for (const [name, [lat, lon]] of Object.entries(ours)) expect([name, touchesWarned(around(lat, lon))]).toEqual([name, false]);
});
