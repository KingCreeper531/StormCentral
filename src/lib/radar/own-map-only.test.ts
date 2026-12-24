import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Our own radar map moves storms to where they should be right now. That is an estimate, and it must never get into
 * rain totals, alerts, the strongest echo or anything else someone may save or act on: only the files below may read it.
 */
const MAY = [
  "app/api/radar/joined/route.ts",
  "app/api/health/route.ts",
  "app/api/radar/joined/[site]/[file]/route.ts",
  "app/api/radar/joined/scores/route.ts",
  "components/map/layers/joined-radar-layer.tsx",
  // Only the layer's name, to put NOAA's pictures under it.
  "components/map/layers/radar-layer.tsx",
  "components/radar/own-map.tsx",
  "lib/radar/joined-client.ts",
  "lib/radar/joined-layer.ts",
  "lib/radar/joined-view.ts",
  "lib/server/joined.ts",
  "store/own-map-store.ts",
];

describe("our own radar map", () => {
  it("is only read by its own layer and the words around it", () => {
    const src = path.resolve(import.meta.dirname, "../..");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    // The switch that hides it says nothing about any storm.
    const uses = files.filter((f) => {
      const text = readFileSync(path.join(src, f), "utf8").replace('import { OWN_MAP_HIDDEN } from "@/lib/radar/joined";', "");
      return /from "[^"]*\/joined(-view|-client)?"/.test(text);
    });
    expect(uses.map((f) => f.replaceAll("\\", "/")).sort()).toEqual([...MAY].sort());
  });
});
