import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
/** Drawn to the size of a map, a chart or a TV picture, or a dense workstation: not reading text. */
const OWN_SIZES = ["broadcast", "charts", "map", "pro"];

it("sizes text and its lines in rem, so they follow the browser's text size", () => {
  const fixed = (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".tsx") && !OWN_SIZES.includes(f.split(path.sep)[0]!))
    .flatMap((f) => (readFileSync(path.join(root, f), "utf8").match(/(?:text|leading)-\[[\d.]+px\]/g) ?? []).map((c) => `${f}: ${c}`));
  expect(fixed).toEqual([]);
});
