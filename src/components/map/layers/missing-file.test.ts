import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, Fragment, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { LayerPart } from "./layer-part";

vi.mock("@/lib/file-gone", () => ({ fileGone: async () => false }));

let at: Element;
beforeEach(() => {
  at = barePage();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** All code of the app. */
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [path.join(dir, f.name)] : []));

it("leaves the map and its warnings standing when the file of a layer that's switched on doesn't come, and draws it once it does", async () => {
  let there = false;
  const on: string[] = [];
  /** Says when it's on the page and when it's gone. */
  const Shown = ({ name }: { name: string }) => {
    useEffect(() => {
      on.push(name);
      return () => void on.splice(on.indexOf(name), 1);
    }, [name]);
    return null;
  };
  const Photos = () => createElement(Shown, { name: "photos" });
  const load = vi.fn(async () => {
    if (!there) throw new Error("Failed to load chunk");
    return Photos;
  });
  const root = createRoot(at);
  await act(async () => root.render(createElement(Fragment, null, createElement(Shown, { name: "warnings" }), createElement(LayerPart, { load, props: {} }))));
  expect(load).toHaveBeenCalled();
  expect(on).toEqual(["warnings"]);
  there = true;
  await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000));
  expect(on).toEqual(["warnings", "photos"]);
  await act(async () => root.unmount());
});

it("has no part anywhere that takes the page along when its file doesn't come", () => {
  // next/dynamic and React.lazy throw while they're drawn: hooks/use-part and LayerPart don't.
  const bare = files("src").filter((f) => /from "next\/dynamic"|\blazy\(/.test(readFileSync(f, "utf8")));
  expect(bare).toEqual([]);
});
