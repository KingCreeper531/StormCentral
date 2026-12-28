import { createElement } from "react";
import { renderToString } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { later } from "./later";

it("draws nothing in place of a part that isn't there, whatever becomes of its file", () => {
  const Never = later<{ a?: number }>(() => Promise.reject(new Error("ChunkLoadError")));
  expect(renderToString(createElement("main", null, createElement(Never), "Tornado Warning"))).toBe("<main>Tornado Warning</main>");
});

it("nothing in the app loads a part in a way that takes the page down when its file doesn't come", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  const unsafe = files.filter((f) => /from "next\/dynamic"|\bReact\.lazy\(|import \{[^}]*\blazy\b[^}]*\} from "react"/.test(fs.readFileSync(path.join(src, f), "utf8")));
  expect(files.length).toBeGreaterThan(500);
  expect(unsafe).toEqual([]);
});
