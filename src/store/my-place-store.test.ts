import { afterEach, expect, it, vi } from "vitest";

const HOME = { name: "Boston, MA", lat: 42.36, lon: -71.06, country: "US", source: "search", at: 5 };
/** The store as a page finds it with this saved. */
async function saved(state: unknown) {
  vi.resetModules();
  const kept = new Map([["stormcentral:my-place", JSON.stringify({ state, version: 1 })]]);
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, addEventListener() {} });
  return (await import("./my-place-store")).useMyPlaceStore;
}
afterEach(() => void vi.unstubAllGlobals());

it("comes back as it was", async () => {
  const store = await saved({ home: { ...HOME, adopted: true }, follow: true });
  expect(store.getState()).toEqual({ home: { ...HOME, adopted: true }, follow: true });
});

it.each([[{}], ["x"], [5], [[]], [true], [{ ...HOME, lat: 999 }], [{ ...HOME, lon: null }], [{ ...HOME, source: "default" }]])("doesn't take %j for a place", async (home) => {
  const store = await saved({ home, follow: "yes" });
  expect(store.getState()).toEqual({ home: undefined, follow: undefined });
});
