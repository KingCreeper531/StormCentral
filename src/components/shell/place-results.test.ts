import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { Place } from "@/lib/api/open-meteo";
import { useAppStore } from "@/store/app-store";
import { PlaceResults } from "./place-results";

const answers = vi.hoisted(() => new Map<string, (found: unknown[]) => void>());
vi.mock("@/lib/api/open-meteo", () => ({ PLACE_HOSTS: [], reverseGeocode: vi.fn(), searchPlaces: (term: string) => new Promise((found) => answers.set(term, found)) }));

const place = (name: string, region: string, lat: number) => ({ id: `${name}${region}`, name, region, country: "United States", countryCode: "US", lat, lon: -71 }) as unknown as Place;
const BOSTON = place("Boston", "Massachusetts", 42.36);
const OTHER = place("Bostonia", "California", 32.81);

interface Fiber {
  memoizedProps: { role?: string; onPointerDown?: () => void; onClick?: () => void } | null;
  child: Fiber | null;
  sibling: Fiber | null;
}
const windowHears = new Map<string, () => void>();
let page: Element;
let root: ReturnType<typeof createRoot>;
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** What's on the page with this role, as React has it. */
function all(role: string): NonNullable<Fiber["memoizedProps"]>[] {
  const start = Object.entries(page).find(([k]) => k.startsWith("__reactContainer$"))![1] as Fiber & { stateNode: { current: Fiber } };
  const found: NonNullable<Fiber["memoizedProps"]>[] = [];
  const walk = (f: Fiber | null) => {
    for (; f; f = f.sibling) {
      if (f.memoizedProps?.role === role) found.push(f.memoizedProps);
      walk(f.child);
    }
  };
  walk(start.stateNode.current);
  // Each row is there twice: the element and the component's own props are the same object only for plain elements.
  return [...new Set(found)];
}
const text = (node: unknown): string => (Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node : node && typeof node === "object" ? text((node as { props?: { children?: unknown } }).props?.children) : "");
const rows = () => all("option").map((p) => text((p as { children?: unknown }).children).trim());
const type = async (term: string) => {
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PlaceResults, { term, entered: false, isTyped: () => true, visit: () => 0, keys: { current: null }, onActive: () => {}, onClose: () => closed() }))));
  // The search waits for the next letter.
  await act(async () => void (await vi.advanceTimersByTimeAsync(130)));
};
const answer = (term: string, found: Place[]) => act(async () => (answers.get(term)!(found), void (await vi.advanceTimersByTimeAsync(10))));
const closed = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  page = barePage();
  Object.assign(window, { addEventListener: (name: string, hear: () => void) => windowHears.set(name, hear), removeEventListener: (name: string) => windowHears.delete(name) });
  Object.assign(document, { head: { appendChild() {} }, querySelector: () => null });
  root = createRoot(page);
  useAppStore.setState({ location: { name: "Norman, OK", lat: 35.2226, lon: -97.4395, source: "default" } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  answers.clear();
  closed.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps what was found while the next letter is looked up, so a press finds a row", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON]);
  expect(rows()).toEqual([expect.stringContaining("Boston")]);
  await type("boston");
  // Its answer is still on the way.
  expect(answers.has("boston")).toBe(true);
  expect(rows()).toEqual([expect.stringContaining("Massachusetts")]);
  await act(async () => all("option")[0]!.onClick!());
  expect(useAppStore.getState().location).toMatchObject({ name: "Boston, Massachusetts", source: "search" });
  expect(closed).toHaveBeenCalledOnce();
});

it("chooses what stood under the finger when it went down, though another answer comes before it's lifted", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON]);
  await type("boston");
  await act(async () => all("listbox")[0]!.onPointerDown!());
  await answer("boston", [OTHER, BOSTON]);
  expect(rows()).toEqual([expect.stringContaining("Massachusetts")]);
  await act(async () => (windowHears.get("pointerup")!(), all("option")[0]!.onClick!()));
  expect(useAppStore.getState().location.name).toBe("Boston, Massachusetts");
});

it("has the new answer once the finger is lifted, also from a press that chose nothing", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON]);
  await type("boston");
  await act(async () => all("listbox")[0]!.onPointerDown!());
  await answer("boston", [OTHER, BOSTON]);
  await act(async () => (windowHears.get("pointerup")!(), void (await vi.advanceTimersByTimeAsync(150))));
  expect(rows()).toHaveLength(2);
});

it("shows nothing of one search under other words", async () => {
  await type("boston");
  await answer("boston", [BOSTON]);
  await type("tulsa");
  expect(rows()).toEqual([]);
});
