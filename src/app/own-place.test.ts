import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";

const saved = vi.hoisted(() => {
  const saved = new Map<string, string>();
  const localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true });
  return saved;
});
// What the page starts besides its settings.
vi.mock("@/components/alerts/alert-watcher", () => ({ AlertWatcher: () => null }));
vi.mock("@/components/alerts/push-keeper", () => ({ PushKeeper: () => null, pushConcerns: () => false }));
vi.mock("@/components/shell/clock-watcher", () => ({ ClockWatcher: () => null }));
vi.mock("@/components/shell/desktop-tray-sync", () => ({ DesktopTraySync: () => null }));
vi.mock("@/components/shell/location-follower", () => ({ LocationFollower: () => null }));
vi.mock("@/components/community/chaser-beacon-when-sharing", () => ({ ChaserBeaconWhenSharing: () => null }));
vi.mock("@/hooks/queries", () => ({ readWarningsFirst: () => {}, useSession: () => ({ data: null }) }));
vi.mock("@/lib/theme", async (real) => ({ ...(await real<object>()), applyTheme: () => {}, applyCustomVars: () => {}, resolveTheme: () => "dark", restoreBootTheme: () => {} }));

const NORMAN = { lat: 35.2226, lon: -97.4395, name: "Norman, OK", source: "default" };
const on = { places: [], settings: { enabled: true, level: "warnings", watchCurrent: true }, rules: [] };

afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear();
});

/** What the checks look at, on the page, on the phone and at our server: from the last visit. */
let watched: string[] = [];

/** One visit with what the device has from the last one: whose the place is, and whether they're still asked, before and after `then`. */
async function visit(then?: (alerts: { setState: (s: object) => void }, close: () => void) => void) {
  vi.resetModules();
  const page = barePage();
  Object.assign(window, { localStorage, location: { search: "" }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), dispatchEvent() {} });
  Object.assign(document, { documentElement: { dataset: {}, style: {}, classList: { toggle() {} } }, visibilityState: "visible" });
  const { Providers } = await import("./providers");
  const { useAppStore } = await import("@/store/app-store");
  const { useAlertsStore } = await import("@/store/alerts-store");
  const { useWatchConfig } = await import("@/components/alerts/alert-checks");
  const { watchedPlaces } = await import("@/lib/alerting/watch");
  const { askForPlace, isExample } = await import("@/lib/first-visit");
  const says = () => {
    const { location, placeAsked: asked } = useAppStore.getState();
    return { example: isExample(location), asks: askForPlace({ location, asked, linked: false }) };
  };
  const Watching = () => {
    const cfg = useWatchConfig();
    watched = cfg ? watchedPlaces(cfg).map((p) => p.name) : [];
    return null;
  };
  const root = createRoot(page);
  await act(async () => root.render(createElement(Providers, null, createElement(Watching))));
  const start = says();
  if (then) await act(async () => then(useAlertsStore, () => useAppStore.getState().setPlaceAsked()));
  const end = says();
  await act(async () => root.unmount());
  return { start, end };
}
const store = (name: string, state: object) => saved.set(name, JSON.stringify({ state, version: 1 }));

const ASKED = { example: true, asks: true };
const CLOSED = { example: true, asks: false };
const THEIRS = { example: false, asks: false };
const HOME = { id: "a", name: "Norman", lat: 35.22, lon: -97.44 };

describe("the place the app starts with", () => {
  it("stays an example, and the question stays, when notifications are switched on before it's answered: also on the next visits", async () => {
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: ASKED, end: ASKED });
    expect((await visit()).end).toEqual(ASKED);
    expect(watched).toEqual([]);
  });

  it("stays one when the question is closed, with notifications on before or after that: also on the next visits", async () => {
    const steps = [
      (alerts: { setState: (s: object) => void }, close: () => void) => (alerts.setState({ settings: on.settings }), close()),
      (alerts: { setState: (s: object) => void }, close: () => void) => (close(), alerts.setState({ settings: on.settings })),
    ];
    for (const then of steps) {
      saved.clear();
      expect(await visit(then)).toEqual({ start: ASKED, end: CLOSED });
      expect(watched).toEqual([]);
      for (let next = 0; next < 2; next++) expect(await visit()).toEqual({ start: CLOSED, end: CLOSED });
      expect(watched).toEqual([]);
    }
  });

  it("is theirs as soon as they save it", async () => {
    expect((await visit((alerts) => alerts.setState({ places: [HOME] }))).end).toEqual(THEIRS);
    expect(watched).toEqual(["Norman"]);
  });
});

// Two visits: what the first makes of old settings is all that the second has.
describe("the place of somebody who comes back with settings from before", () => {
  const twice = async () => [(await visit()).end, (await visit()).end];

  it("is theirs when they had notifications on before there was a question", async () => {
    store("stormcentral:v1", { location: NORMAN });
    store("stormcentral:alerts:v1", on);
    expect(await twice()).toEqual([THEIRS, THEIRS]);
    expect(watched).toEqual(["Norman, OK"]);
    // Also when they switch them off later.
    await visit((alerts) => alerts.setState({ settings: { ...on.settings, enabled: false } }));
    expect((await visit()).end).toEqual(THEIRS);
  });

  it("is theirs when they had saved it, with or without the question", async () => {
    for (const asked of [{}, { placeAsked: false }, { placeAsked: true }]) {
      saved.clear();
      store("stormcentral:v1", { location: NORMAN, ...asked });
      store("stormcentral:alerts:v1", { ...on, places: [HOME], settings: { ...on.settings, enabled: false } });
      expect(await twice()).toEqual([THEIRS, THEIRS]);
    }
  });

  it("is an example when they had closed the question, or left it, with notifications on", async () => {
    for (const [placeAsked, still] of [[true, CLOSED], [false, ASKED]] as const) {
      saved.clear();
      store("stormcentral:v1", { location: NORMAN, placeAsked });
      store("stormcentral:alerts:v1", on);
      expect(await twice()).toEqual([still, still]);
      expect(watched).toEqual([]);
    }
  });

  it("is an example when they had no notifications, and switch them on now", async () => {
    store("stormcentral:v1", { location: NORMAN });
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: ASKED, end: ASKED });
    expect((await visit()).end).toEqual(ASKED);
    expect(watched).toEqual([]);
  });
});
