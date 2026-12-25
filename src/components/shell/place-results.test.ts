import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
  memoizedProps: { role?: string; "aria-selected"?: boolean; onPointerDown?: (e: object) => void; onClickCapture?: (e: object) => void; onClick?: () => void } | null;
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
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PlaceResults, { term, entered: false, isTyped: () => true, visit: () => 0, keys, onActive: () => {}, onClose: () => closed() }))));
  // The search waits for the next letter.
  await act(async () => void (await vi.advanceTimersByTimeAsync(130)));
};
const keys: { current: ((e: object) => void) | null } = { current: null };
const key = (name: string) => act(async () => (keys.current!({ key: name, preventDefault() {} }), void (await vi.advanceTimersByTimeAsync(0))));
/** A finger or a mouse button goes down on a row. */
const down = (i: number, button = 0) => act(async () => all("listbox")[0]!.onPointerDown!({ button, target: i, currentTarget: { querySelectorAll: () => rows().map((_, n) => ({ contains: (el: unknown) => el === n })) } }));
/** And is lifted there. The click goes through the list first. */
const up = (i: number) =>
  act(async () => {
    windowHears.get("pointerup")?.();
    let goesOn = true;
    all("listbox")[0]!.onClickCapture!({ stopPropagation: () => void (goesOn = false) });
    if (goesOn) all("option")[i]!.onClick!();
  });
const marked = () => rows().filter((_, i) => all("option")[i]!["aria-selected"]);
const chosen = () => useAppStore.getState().location.name;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const answer = (term: string, found: Place[]) => act(async () => (answers.get(term)!(found), void (await vi.advanceTimersByTimeAsync(10))));
const closed = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  page = barePage();
  Object.assign(window, { addEventListener: (name: string, hear: () => void) => windowHears.set(name, hear), removeEventListener: (name: string) => windowHears.delete(name) });
  Object.assign(document, { head: { appendChild() {} }, querySelector: () => null });
  root = createRoot(page);
  onlineManager.setOnline(true);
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
  await down(0);
  await answer("boston", [OTHER, BOSTON]);
  expect(rows()).toEqual([expect.stringContaining("Massachusetts")]);
  await up(0);
  expect(useAppStore.getState().location.name).toBe("Boston, Massachusetts");
});

it("has the new answer once the finger is lifted, also from a press that chose nothing", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON]);
  await type("boston");
  await down(0);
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

it("takes none of the earlier rows for the answer: not without a connection, nor for Enter", async () => {
  await type("bosto");
  await answer("bosto", [OTHER, BOSTON]);
  expect(marked()).toEqual([expect.stringContaining("California")]);
  onlineManager.setOnline(false);
  await type("boston");
  expect(rows()).toHaveLength(2);
  expect(marked()).toEqual([]);
  expect(text((all("status")[0] as { children?: unknown }).children)).toContain("didn't work");
  await key("Enter");
  expect(chosen()).toBe("Norman, OK");
  // With the answer, what was typed.
  onlineManager.setOnline(true);
  await wait(10);
  await answer("boston", [BOSTON, OTHER]);
  expect(chosen()).toBe("Boston, Massachusetts");
});

it("keeps the rows once an arrow key went to one, until the words change", async () => {
  await type("bosto");
  await answer("bosto", [OTHER, BOSTON]);
  await type("boston");
  await key("ArrowDown");
  await key("ArrowDown");
  expect(marked()).toEqual([expect.stringContaining("Massachusetts")]);
  await answer("boston", [BOSTON, OTHER]);
  expect(marked()).toEqual([expect.stringContaining("Massachusetts")]);
  await key("Enter");
  expect(chosen()).toBe("Boston, Massachusetts");
});

it("chooses nothing with a press on a row that held another place a moment before", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON, OTHER]);
  await type("boston");
  await wait(1000);
  await answer("boston", [OTHER, BOSTON]);
  await wait(200);
  await down(0);
  await up(0);
  expect([chosen(), closed.mock.calls.length]).toEqual(["Norman, OK", 0]);
  await wait(200);
  await down(0);
  await up(0);
  expect(chosen()).toBe("Bostonia, California");
});

it("isn't held by a right click, nor by a press that never ends once other words are typed", async () => {
  await type("bosto");
  await answer("bosto", [BOSTON]);
  for (const button of [2, 0]) {
    await down(0, button);
    await type("tulsa");
    expect(rows()).toEqual([]);
    await type("bosto");
    expect(rows()).toHaveLength(1);
  }
});
