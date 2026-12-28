import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { WIDE_PAGE } from "./use-media-query";

it("has the same wide page in the classes as in the code", () => {
  const css = readFileSync(path.resolve(import.meta.dirname, "../app/globals.css"), "utf8");
  expect(css).toContain(`@custom-variant md {\n  @media ${WIDE_PAGE} {`);
  // The practice may load nothing from the app, so it has the words itself.
  expect(readFileSync(path.resolve(import.meta.dirname, "../components/practice/practice.tsx"), "utf8")).toContain(`const WIDE = "${WIDE_PAGE}"`);
});
