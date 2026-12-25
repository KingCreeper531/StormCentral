import { expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { warnedInPicture } from "./sick-radar-client";

it("knows of warnings in a radar's picture, however far the place is", () => {
  const box = (lon: number, lat: number) => ({ id: `${lon}`, event: "Tornado Warning", geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + 0.3, lat], [lon + 0.3, lat + 0.3], [lon, lat]]] } }) as unknown as WeatherAlert;
  expect(warnedInPicture("KFWS", [box(-97.3, 32.7)])).toBe(true);
  expect(warnedInPicture("KFWS", [box(-101.9, 35.2)])).toBe(false);
  expect(warnedInPicture("NONE", [box(-97.3, 32.7)])).toBe(false);
});
