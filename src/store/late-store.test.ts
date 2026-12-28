import { act, createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Root } from "react-dom/client";
import { barePage } from "@/hooks/test-page";
import { ADDONS } from "./late";
import { arrived, isComing, useFrom, useLate, type Late } from "./late-store";

const store = () => {
  let state = { hydrated: false, on: false };
  const told = new Set<() => void>();
  const setState = (p: Partial<typeof state>) => {
    state = { ...state, ...p };
    told.forEach((f) => f());
  };
  return { getState: () => state, setState, subscribe: (f: () => void) => (told.add(f), () => void told.delete(f)) };
};
let root: Root;
let seen: boolean[];
let saved: string | null;
let onStorage: ((e: object) => void) | undefined;
let n = 0;
const page = (late: Late) => act(async () => root.render(createElement(() => (seen.push(useFrom(useLate<ReturnType<typeof store>>(late), (s) => s.on, false)), null))));
const late = (load: Late["load"]): Late => ({ name: `late-${++n}`, load, needed: (s) => s.includes("on") });

beforeEach(async () => {
  seen = [];
  saved = null;
  const el = barePage();
  Object.assign(window, { localStorage: { getItem: () => saved }, addEventListener: (type: string, fn: (e: object) => void) => type === "storage" && (onStorage = fn), removeEventListener: () => {} });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("gets a store's code for who has something going on in it, and for nobody else", async () => {
  const load = vi.fn(async () => {});
  await page(late(load));
  expect(load).not.toHaveBeenCalled();
  saved = "off";
  await page(late(load));
  expect(load).not.toHaveBeenCalled();
  saved = "on";
  await page(late(load));
  expect(load).toHaveBeenCalledOnce();
});

it("gets it when another tab switches it on", async () => {
  const load = vi.fn(async () => {});
  const it = late(load);
  await page(it);
  onStorage!({ key: "something else", newValue: "on" });
  expect(load).not.toHaveBeenCalled();
  onStorage!({ key: it.name, newValue: "on" });
  expect(load).toHaveBeenCalledOnce();
});

it("follows the store from when it arrives, with whatever brought it", async () => {
  const it = late(async () => {});
  await page(it);
  const s = store();
  await act(async () => arrived(it.name, s, s));
  expect(s.getState().hydrated).toBe(true);
  await act(async () => s.setState({ on: true }));
  expect(seen.at(-1)).toBe(true);
});

it("says that a store's code is still to come only where somebody needs it", async () => {
  const it = late(async () => {});
  expect(isComing(it)).toBe(false);
  saved = "off";
  expect(isComing(it)).toBe(false);
  saved = "on";
  expect(isComing(it)).toBe(true);
  const s = store();
  await act(async () => arrived(it.name, s, s));
  expect(isComing(it)).toBe(false);
});

it("needs the add-ons' code with a theme or a plugin, not with the empty lists that everybody has", () => {
  const as = (state: object) => JSON.stringify({ state: { themes: [], activeTheme: null, plugins: [], ...state }, version: 1 });
  expect(ADDONS.needed(as({}))).toBe(false);
  expect(ADDONS.needed(as({ themes: [{ id: "x", type: "theme", base: "dark", colors: {} }] }))).toBe(true);
  expect(ADDONS.needed(as({ plugins: [{ id: "y", type: "plugin", layers: [] }] }))).toBe(true);
});
