import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { barePage } from "./test-page";
import { useMapAsleep, useMapAwake } from "./use-map-asleep";

const src = path.resolve(import.meta.dirname, "..");
/** All files that a file brings in with it, through the ones it imports. */
function brings(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s(?!type\b)[^;]*?from "([^"]+)"/gm)) {
    const base = from!.startsWith("@/") ? path.join(src, from!.slice(2)) : from!.startsWith(".") ? path.resolve(path.dirname(file), from!) : null;
    if (!base) continue;
    const [dir, name] = [path.dirname(base), path.basename(base)];
    const hit = readdirSync(dir).find((f) => f === `${name}.ts` || f === `${name}.tsx`);
    if (hit) brings(path.join(dir, hit), seen);
  }
  return seen;
}

describe("a map that's gone because nobody looks", () => {
  it("has nothing to do with checking for warnings", () => {
    const files = [...brings(path.join(src, "components/alerts/alert-checks.tsx"))].map((f) => path.relative(src, f));
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((f) => /map-view|use-map-asleep|worker-rest|nowcast-client|nowcast-run/.test(f))).toEqual([]);
  });
});

describe("when a map goes", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["it goes after a minute out of sight", "/", false, true],
    ["it stays while something was begun on it", "/", true, false],
    ["it stays on Broadcast's pages, which other programs show from behind", "/broadcast/air", false, false],
  ])("%s", async (_, pathname, begun, goes) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const at = barePage();
    vi.stubGlobal("location", { pathname });
    let [hidden, changed, asleep] = [false, () => {}, false];
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.addEventListener = ((type: string, f: () => void) => type === "visibilitychange" && (changed = f)) as never;
    const Page = () => {
      useMapAwake(begun);
      asleep = useMapAsleep();
      return null;
    };
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(at);
    await act(async () => root.render(createElement(Page)));
    await act(async () => ((hidden = true), changed()));
    await act(async () => void (await vi.advanceTimersByTimeAsync(61_000)));
    expect(asleep).toBe(goes);
    await act(async () => ((hidden = false), changed()));
    expect(asleep).toBe(false);
    await act(async () => root.unmount());
  });
});
