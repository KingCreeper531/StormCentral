import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { Place } from "@/lib/api/open-meteo";
import { useAppStore } from "@/store/app-store";
import { PlaceResults } from "./place-results";

const answers = vi.hoisted(() => new Map<string, (found: unknown[]) => void>());
vi.mock("@/lib/api/open-meteo", () => ({ reverseGeocode: vi.fn() }));
vi.mock("@/lib/api/open-meteo-more", () => ({ PLACE_HOSTS: [], searchPlaces: (term: string) => new Promise((found) => answers.set(term, found)) }));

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

const dimmed = () => rows().filter((_, i) => /opacity-/.test(String((all("option")[i] as { className?: string }).className)));
const status = () => text((all("status")[0] as { children?: unknown }).children);
/** "bosto" is answered, and "boston" is typed: its answer is on the way. */
const waiting = async (earlier = [OTHER, BOSTON]) => {
  await type("bosto");
  await answer("bosto", earlier);
  await type("boston");
  expect(answers.has("boston")).toBe(true);
};
const MASS = expect.stringContaining("Massachusetts");
const CALIFORNIA = expect.stringContaining("California");

describe("1. rows from earlier letters stand there dimmed, and only a press takes one", () => {
  it("stay until the answer comes, and a press finds what is seen", async () => {
    await waiting([BOSTON]);
    expect(dimmed()).toEqual([MASS]);
    await down(0);
    await up(0);
    expect(useAppStore.getState().location).toMatchObject({ name: "Boston, Massachusetts", source: "search" });
    expect(closed).toHaveBeenCalledOnce();
  });

  it("are never marked: not by themselves, by an arrow key or by the mouse", async () => {
    await waiting();
    await key("ArrowDown");
    await act(async () => (all("option")[1] as { onMouseMove?: (e: object) => void }).onMouseMove!({ movementX: 3 }));
    expect(marked()).toEqual([]);
    // Type, Down, Enter: what is typed, not the first of the earlier ones.
    await key("Enter");
    expect(chosen()).toBe("Norman, OK");
    await answer("boston", [BOSTON, OTHER]);
    expect(chosen()).toBe("Boston, Massachusetts");
  });

  it("make room for the answer, and its rows are marked as ever", async () => {
    await waiting();
    await key("ArrowDown");
    await answer("boston", [BOSTON, OTHER]);
    expect([rows().length, dimmed(), marked()]).toEqual([2, [], [MASS]]);
    await key("ArrowDown");
    expect(marked()).toEqual([CALIFORNIA]);
    await key("Enter");
    expect(chosen()).toBe("Bostonia, California");
  });

  it("don't stand under other words, nor under a single letter", async () => {
    await type("boston");
    await answer("boston", [BOSTON]);
    await type("tulsa");
    expect(rows()).toEqual([]);
    await type("boston");
    expect(rows()).toHaveLength(1);
    await type("b");
    expect(rows()).toEqual([]);
  });

  it("aren't taken for the answer without a connection", async () => {
    await type("bosto");
    await answer("bosto", [OTHER, BOSTON]);
    onlineManager.setOnline(false);
    await type("boston");
    expect([marked(), status()]).toEqual([[], expect.stringContaining("didn't work")]);
  });
});

describe("2. what is under a finger doesn't change", () => {
  it("an answer that comes during a press waits for its end", async () => {
    await waiting([BOSTON]);
    await down(0);
    await answer("boston", [OTHER, BOSTON]);
    expect(rows()).toEqual([MASS]);
    await up(0);
    expect(chosen()).toBe("Boston, Massachusetts");
  });

  it("and is there after it, when the press chose nothing", async () => {
    await waiting([BOSTON]);
    await down(0);
    await answer("boston", [OTHER, BOSTON]);
    await act(async () => (windowHears.get("pointerup")!(), void (await vi.advanceTimersByTimeAsync(150))));
    expect(rows()).toHaveLength(2);
  });

  it("a press on a row that held another place a moment before chooses nothing, nor does the second one of a double tap", async () => {
    await waiting([BOSTON, OTHER]);
    await wait(1000);
    await answer("boston", [OTHER, BOSTON]);
    await wait(500);
    for (let taps = 0; taps < 2; taps++) {
      await down(0);
      await up(0);
      expect([chosen(), closed.mock.calls.length]).toEqual(["Norman, OK", 0]);
      await wait(200);
    }
    await wait(750);
    await down(0);
    await up(0);
    expect(chosen()).toBe("Bostonia, California");
  });

  it("a right click holds nothing, nor does a press that never ends once other words are typed", async () => {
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
});

describe("3. Enter means the marked row, or what is typed now", () => {
  it("waits for the answer, and takes its first", async () => {
    await waiting();
    await key("Enter");
    await answer("boston", [BOSTON, OTHER]);
    expect(chosen()).toBe("Boston, Massachusetts");
  });

  it.each([
    ["an arrow key", () => key("ArrowDown")],
    ["a press", () => down(1)],
    ["other words", () => type("bostoni")],
  ])("is forgotten after %s", async (_, then) => {
    await waiting();
    await key("Enter");
    await then();
    await answer("boston", [BOSTON, OTHER]);
    expect(chosen()).toBe("Norman, OK");
  });

  it("does nothing without a connection, and nothing later either", async () => {
    await type("bosto");
    await answer("bosto", [OTHER, BOSTON]);
    onlineManager.setOnline(false);
    await type("boston");
    await key("Enter");
    onlineManager.setOnline(true);
    await wait(10);
    await answer("boston", [BOSTON, OTHER]);
    expect(chosen()).toBe("Norman, OK");
  });
});
