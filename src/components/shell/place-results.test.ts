import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { Place } from "@/lib/api/open-meteo";
import { MAX_PLACES, useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { PlaceResults } from "./place-results";

const answers = vi.hoisted(() => new Map<string, (found: unknown[]) => void>());
vi.mock("@/lib/api/open-meteo-more", () => ({ PLACE_HOSTS: [], reverseGeocode: vi.fn(), searchPlaces: (term: string) => new Promise((found) => answers.set(term, found)) }));

const place = (name: string, region: string, lat: number) => ({ id: `${name}${region}`, name, region, country: "United States", countryCode: "US", lat, lon: -71 }) as unknown as Place;
const BOSTON = place("Boston", "Massachusetts", 42.36);
const OTHER = place("Bostonia", "California", 32.81);

interface Fiber {
  memoizedProps: { role?: string; "aria-label"?: string; "aria-selected"?: boolean; onPointerDown?: (e: object) => void; onClickCapture?: (e: object) => void; onClick?: (e?: object) => void } | null;
  child: Fiber | null;
  sibling: Fiber | null;
}
const windowHears = new Map<string, () => void>();
let page: Element;
let root: ReturnType<typeof createRoot>;
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

type Props = NonNullable<Fiber["memoizedProps"]>;
/** What's on the page with this role, as React has it. */
const all = (role: string) => every((p) => p.role === role);
const find = (is: (p: Props) => boolean) => every(is)[0]!;
function every(is: (p: Props) => boolean): Props[] {
  const start = Object.entries(page).find(([k]) => k.startsWith("__reactContainer$"))![1] as Fiber & { stateNode: { current: Fiber } };
  const found: NonNullable<Fiber["memoizedProps"]>[] = [];
  const walk = (f: Fiber | null) => {
    for (; f; f = f.sibling) {
      if (f.memoizedProps && is(f.memoizedProps)) found.push(f.memoizedProps);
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
const on = (i: number) => ({ target: i, currentTarget: { querySelectorAll: () => rows().map((_, n) => ({ contains: (el: unknown) => el === n })) } });
/** A finger or a mouse button goes down on a row. */
const down = (i: number, button = 0) => act(async () => all("listbox")[0]!.onPointerDown!({ button, ...on(i) }));
/** And is lifted there. The click goes through the list first. */
const up = async (i: number) => {
  await act(async () => windowHears.get("pointerup")?.());
  await click(i);
};
const click = (i: number, detail = 1) =>
  act(async () => {
    let goesOn = true;
    all("listbox")[0]!.onClickCapture!({ detail, stopPropagation: () => void (goesOn = false), ...on(i) });
    if (goesOn) all("option")[i]!.onClick!();
  });
const tap = async (i: number) => {
  await down(i);
  await up(i);
};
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

describe("the last places chosen", () => {
  const at = (name: string, lat: number) => ({ name, lat, lon: -71, country: "US", source: "search" as const });
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    useAlertsStore.setState({ places: [] });
  });
  /** The search is opened anew. */
  const again = async () => {
    await act(async () => root.unmount());
    root = createRoot(page);
    await type("");
  };

  it("lead back to one's own town after a look at another", async () => {
    useAppStore.setState({ location: at("Peoria, IL", 40.7) });
    await type("boston");
    await answer("boston", [BOSTON]);
    await key("Enter");
    expect(chosen()).toBe("Boston, MA");
    await again();
    // Not the place on screen, and Enter still takes the first row.
    expect(rows()).toEqual([expect.stringContaining("current location"), expect.stringContaining("Peoria, IL")]);
    await wait(1000);
    await down(1);
    await up(1);
    expect(useAppStore.getState().location).toMatchObject({ name: "Peoria, IL", lat: 40.7, source: "search" });
    await again();
    expect(rows()[1]).toContain("Boston, MA");
  });

  it("are there once: not when they're saved, nor while something is typed", async () => {
    kept.set("stormcentral:recent-places", JSON.stringify([at("Peoria, IL", 40.7), at("Boston, MA", 42.36)]));
    useAlertsStore.setState({ places: [{ id: "1", ...at("Home", 42.36) }] });
    await type("");
    expect(rows().slice(1)).toEqual([expect.stringContaining("Home"), expect.stringContaining("Peoria, IL")]);
    await type("peo");
    expect(rows()).toEqual([]);
    useAlertsStore.setState({ places: [] });
  });
});

describe("the last places chosen, taken out again", () => {
  const at = (name: string, lat: number) => ({ name, lat, lon: -71, country: "US" });
  const kept = new Map<string, string>();
  const left = () => (JSON.parse(kept.get("stormcentral:recent-places")!) as { name: string }[]).map((p) => p.name);
  beforeEach(async () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    // Boston is saved: it isn't among those shown, but it's in the list.
    kept.set("stormcentral:recent-places", JSON.stringify([at("Peoria, IL", 40.7), at("Tulsa, OK", 36.1), at("Boston, MA", 42.36)]));
    useAlertsStore.setState({ places: [{ id: "1", ...at("Boston, MA", 42.36) }] });
    await type("");
  });
  afterEach(() => useAlertsStore.setState({ places: [] }));
  const button = (label: string) => act(async () => (find((p) => p["aria-label"] === label) as unknown as { onClick: (e: object) => void }).onClick({ stopPropagation() {} }));

  it("by Delete on the marked row, and only on one of them", async () => {
    await key("ArrowDown");
    await key("Delete");
    expect(rows()).toHaveLength(4);
    await key("ArrowDown");
    await key("Delete");
    expect(rows()).toEqual([expect.stringContaining("current location"), "Boston, MA", "Tulsa, OK"]);
    expect(left()).toEqual(["Tulsa, OK", "Boston, MA"]);
    expect(status()).toContain("Peoria, IL was removed");
    expect(closed).not.toHaveBeenCalled();
  });

  it("one by its button, all by theirs, and what's saved stays", async () => {
    await button("Remove Tulsa, OK from recent places");
    expect(left()).toEqual(["Peoria, IL", "Boston, MA"]);
    await button("Clear all recent places");
    expect(left()).toEqual([]);
    expect(rows()).toEqual([expect.stringContaining("current location"), "Boston, MA"]);
    expect(useAlertsStore.getState().places).toHaveLength(1);
    expect(chosen()).toBe("Norman, OK");
  });
});

describe("1. rows from earlier letters stand there dimmed, and only a press takes one", () => {
  it("stay until the answer comes, and a press finds what is seen", async () => {
    await waiting([BOSTON]);
    expect(dimmed()).toEqual([MASS]);
    await down(0);
    await up(0);
    expect(useAppStore.getState().location).toMatchObject({ name: "Boston, MA", source: "search" });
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
    expect(chosen()).toBe("Boston, MA");
  });

  it("make room for the answer, and its rows are marked as ever", async () => {
    await waiting();
    await key("ArrowDown");
    await answer("boston", [BOSTON, OTHER]);
    expect([rows().length, dimmed(), marked()]).toEqual([2, [], [MASS]]);
    await key("ArrowDown");
    expect(marked()).toEqual([CALIFORNIA]);
    await key("Enter");
    expect(chosen()).toBe("Bostonia, CA");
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
    expect(chosen()).toBe("Boston, MA");
  });

  it("and is there after it, when the press chose nothing", async () => {
    await waiting([BOSTON]);
    await down(0);
    await answer("boston", [OTHER, BOSTON]);
    await act(async () => (windowHears.get("pointerup")!(), void (await vi.advanceTimersByTimeAsync(150))));
    expect(rows()).toHaveLength(2);
  });

  /** The first row held Boston until just now. */
  const changed = async () => {
    await waiting([BOSTON, OTHER]);
    await wait(1000);
    await answer("boston", [OTHER, BOSTON]);
  };

  it("a press on a row that held another place a moment before only marks it, and so does the second one of a double tap", async () => {
    await changed();
    await key("ArrowDown");
    await wait(600);
    for (let taps = 0; taps < 2; taps++) {
      await tap(0);
      expect([chosen(), closed.mock.calls.length, marked()]).toEqual(["Norman, OK", 0, [CALIFORNIA]]);
      await wait(200);
    }
    await wait(200);
    await tap(0);
    expect(chosen()).toBe("Bostonia, CA");
  });

  it.each([100, 200, 300, 450, 600])("taps every %d ms end in a choice about a second after the change", async (every) => {
    await changed();
    const start = performance.now();
    do {
      await wait(every);
      await tap(0);
    } while (chosen() === "Norman, OK" && performance.now() - start < 5000);
    expect(chosen()).toBe("Bostonia, CA");
    expect(performance.now() - start).toBeLessThanOrEqual(1050 + every);
  });

  it("Enter takes the row that such a press marked", async () => {
    await changed();
    await wait(300);
    await tap(1);
    await key("Enter");
    expect(chosen()).toBe("Boston, MA");
  });

  it("a click that comes late, on another place than was pressed, only marks it; a screen reader's needs no press", async () => {
    await waiting([BOSTON, OTHER]);
    await wait(1000);
    await down(0);
    await answer("boston", [OTHER, BOSTON]);
    await act(async () => (windowHears.get("pointerup")!(), void (await vi.advanceTimersByTimeAsync(150))));
    await click(0);
    expect([chosen(), marked()]).toEqual(["Norman, OK", [CALIFORNIA]]);
    await down(1);
    await click(0, 0);
    expect(chosen()).toBe("Bostonia, CA");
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

it("says it when there's no room for one more saved place", async () => {
  useAlertsStore.setState({ places: Array.from({ length: MAX_PLACES }, (_, i) => ({ id: `${i}`, name: `Town ${i}`, lat: 30 + i, lon: -100 })) });
  await type("bosto");
  await answer("bosto", [BOSTON]);
  await act(async () => find((p) => p["aria-label"] === "Save Boston, MA").onClick!({ stopPropagation() {} }));
  expect(useAlertsStore.getState().places).toHaveLength(MAX_PLACES);
  expect(status()).toBe("Up to 10 places");
  await type("boston");
  expect(status()).not.toContain("Up to");
  useAlertsStore.setState({ places: [] });
});

it.each(["near me", "Current Location", "cerca de mí"])("offers the phone's own position for %s", async (typed) => {
  await type(typed);
  await answer(typed, []);
  expect(rows()).toEqual([expect.stringContaining("Use my current location")]);
  expect([marked().length, status()]).toEqual([1, ""]);
});

it.each([["i-80", true], ["US 1", true], ["Route 66", true], ["New Jersey Turnpike", true], ["Interlaken", false]])("says of a road that it's no one place: %s", async (typed, road) => {
  await type(typed);
  await answer(typed, []);
  expect(status()).toBe(road ? "A road runs through many places. Type a town on it." : `No places match “${typed}”.`);
});

describe("3. Enter means the marked row, or what is typed now", () => {
  it("waits for the answer, and takes its first", async () => {
    await waiting();
    await key("Enter");
    await answer("boston", [BOSTON, OTHER]);
    expect(chosen()).toBe("Boston, MA");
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
