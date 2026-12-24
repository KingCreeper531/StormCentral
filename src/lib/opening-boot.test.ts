import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askWarningsFirst, qk } from "@/hooks/queries";
import { urlLocation } from "@/hooks/use-url-sync";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { openingBootScript } from "./opening-boot";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" as const };

/** Runs the script as the page's head would. `saved` is what lies in storage. */
function boot({ search = "", path = "/", saved = null, blocked = false }: { search?: string; path?: string; saved?: string | null; blocked?: boolean } = {}) {
  const window: { __early?: Record<string, unknown> } = {};
  const asked: string[] = [];
  const getItem = () => {
    if (blocked) throw new Error("The operation is insecure.");
    return saved;
  };
  const fetch = (url: string) => (asked.push(url), Promise.resolve(new Response("{}")));
  new Function("localStorage", "window", "location", "fetch", openingBootScript({ ask: true }))({ getItem }, window, { pathname: path, search }, fetch);
  expect(Object.keys(window.__early ?? {})).toEqual(asked);
  return asked;
}
const at = (location: object) => JSON.stringify({ state: { location }, version: 1 });

/** What the app asks the weather service for a place, rounded as hooks/queries does. */
async function appAsks(loc: { lat: number; lon: number }) {
  const asked: string[] = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", (url: string) => (asked.push(url), Promise.resolve(Response.json({ features: [] }))));
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  // Fresh each time: it remembers an answer for a minute.
  vi.resetModules();
  const { alertsFeed } = await import("./feeds/alerts");
  await alertsFeed.load(new URLSearchParams({ lat: `${r3(loc.lat)}`, lon: `${r3(loc.lon)}` }));
  vi.unstubAllGlobals();
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

describe("the head's script asks for the warnings", () => {
  it("of the place that opens, at the address the app uses", async () => {
    expect(boot({ saved: at(TULSA) })).toEqual(await appAsks(TULSA));
    expect(boot()).toEqual(await appAsks(DEFAULT_LOCATION));
    for (const loc of [{ lat: 40, lon: -100.0005 }, { lat: 35.00049, lon: -97.9996 }, { lat: -14.2756, lon: -170.702 }]) expect(boot({ saved: at(loc) })).toEqual(await appAsks(loc));
  });

  it("of the place in the address, as the app reads it", async () => {
    for (const search of ["?lat=30.4383&lon=-84.2807&name=Tallahassee", "?lat=36.15401&lon=-95.99279", "?lat=99&lon=0", "?lat=&lon=", "?mode=severe"]) {
      const loc = urlLocation(new URLSearchParams(search), TULSA) ?? TULSA;
      expect(boot({ search, saved: at(TULSA) }), search).toEqual(await appAsks(loc));
    }
  });

  it("only where a page opens with them, and never breaks it", () => {
    expect(boot({ path: "/settings" })).toEqual([]);
    expect(boot({ search: "?mode=severe&at=2011-04-27T22:10Z" })).toEqual([]);
    expect(boot({ blocked: true })).toHaveLength(1);
    expect(boot({ saved: "not json" })).toHaveLength(1);
    expect(openingBootScript({ ask: false })).toBe("");
  });
});

it("the page then asks for that same place, not for the saved one behind a link", async () => {
  useAppStore.setState({ location: TULSA });
  for (const [pathname, search] of [["/", ""], ["/", "?lat=30.4383&lon=-84.2807&name=Tallahassee"], ["/settings", "?lat=30.4383&lon=-84.2807"]] as const) {
    vi.stubGlobal("window", { location: { pathname, search } });
    vi.stubGlobal("fetch", () => Promise.reject(new Error("not in this test")));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await askWarningsFirst(client);
    const opens = (pathname === "/" && urlLocation(new URLSearchParams(search), TULSA)) || TULSA;
    expect(client.getQueryCache().getAll().map((q) => q.queryKey)).toEqual([qk.localAlerts(opens)]);
  }
  useAppStore.setState({ location: DEFAULT_LOCATION });
});
