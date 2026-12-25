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
vi.mock("@/hooks/queries", () => ({ readWarningsFirst: () => {} }));
vi.mock("@/lib/theme", async (real) => ({ ...(await real<object>()), applyTheme: () => {}, applyCustomVars: () => {}, resolveTheme: () => "dark", restoreBootTheme: () => {} }));

const NORMAN = { lat: 35.2226, lon: -97.4395, name: "Norman, OK", source: "default" };
const on = { places: [], settings: { enabled: true, level: "warnings", watchCurrent: true }, rules: [] };

afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear();
});

/** One visit with what the device has from the last one: whose the place is, and whether they're still asked, before and after `then`. */
async function visit(then?: (alerts: { setState: (s: object) => void }) => void) {
  vi.resetModules();
  const page = barePage();
  Object.assign(window, { localStorage, location: { search: "" }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), dispatchEvent() {} });
  Object.assign(document, { documentElement: { dataset: {}, style: {}, classList: { toggle() {} } }, visibilityState: "visible" });
  const { Providers } = await import("./providers");
  const { useAppStore } = await import("@/store/app-store");
  const { useAlertsStore } = await import("@/store/alerts-store");
  const { askForPlace, isExample } = await import("@/lib/first-visit");
  const says = () => {
    const { location, placeAsked: asked } = useAppStore.getState();
    return { example: isExample(location), asks: askForPlace({ location, asked, linked: false }) };
  };
  const root = createRoot(page);
  await act(async () => root.render(createElement(Providers, null, null)));
  const start = says();
  if (then) await act(async () => then(useAlertsStore));
  const end = says();
  await act(async () => root.unmount());
  return { start, end };
}
const store = (name: string, state: object) => saved.set(name, JSON.stringify({ state, version: 1 }));

const ASKED = { example: true, asks: true };
const THEIRS = { example: false, asks: false };

describe("the place the app starts with", () => {
  it("stays an example, and the question stays, when notifications are switched on before it's answered: also on the next visits", async () => {
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: ASKED, end: ASKED });
    expect((await visit()).end).toEqual(ASKED);
  });

  it("is theirs who come back from before there was a question with notifications on", async () => {
    store("stormcentral:v1", { location: NORMAN });
    store("stormcentral:alerts:v1", on);
    expect((await visit()).start).toEqual(THEIRS);
  });

  it("isn't when they had none, and switch them on now", async () => {
    store("stormcentral:v1", { location: NORMAN });
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: ASKED, end: ASKED });
    expect((await visit()).end).toEqual(ASKED);
  });

  it("is theirs as soon as they save it, or have notifications on after closing the question", async () => {
    expect((await visit((alerts) => alerts.setState({ places: [{ id: "a", name: "Norman", lat: 35.22, lon: -97.44 }] }))).end).toEqual(THEIRS);
    saved.clear();
    store("stormcentral:v1", { location: NORMAN, placeAsked: true });
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: { example: true, asks: false }, end: THEIRS });
  });
});
