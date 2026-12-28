import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { shortCredits, splitCredits } from "./credits";

it("names the living map's sources in one short line on an exported picture", () => {
  const layer = readFileSync(path.resolve(import.meta.dirname, "../../components/map/layers/living-layer.tsx"), "utf8");
  // The credit as the layer writes it, so that a change there is noticed here.
  const long = /const CREDIT = `([^`]+)`/.exec(layer)![1]!;
  const line = `© OpenStreetMap contributors | ${long}`;
  expect(shortCredits(splitCredits(line))).toEqual(["© OpenStreetMap contributors", "Living map: NOAA, NASA, Mapzen"]);
});
