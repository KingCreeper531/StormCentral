import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { EngineIO } from "@/lib/alerting/engine";
import type { AppNotification, WatchConfig } from "@/lib/alerting/types";
import type { WeatherAlert } from "@/lib/api/types";
import type { useAppStore as App } from "@/store/app-store";

// A phone on the place's own time, as most are.
vi.hoisted(() => void (process.env.TZ = "America/Chicago"));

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
vi.mock("@/hooks/queries", () => ({ readWarningsFirst: () => {}, showKeptWarnings: () => {}, useSession: () => ({ data: null }) }));
vi.mock("@/lib/theme", async (real) => ({ ...(await real<object>()), applyTheme: () => {}, applyCustomVars: () => {}, resolveTheme: () => "dark", restoreBootTheme: () => {} }));

const NORMAN = { lat: 35.2226, lon: -97.4395, name: "Norman, OK", source: "default" };
const on = { places: [], settings: { enabled: true, level: "warnings", watchCurrent: true }, rules: [] };

/** Wipes the device. */
const anew = () => (saved.clear(), device.clear(), (shown.length = 0));
afterEach(() => {
  vi.unstubAllGlobals();
  anew();
});

/** What the checks look at, on the page, on the phone and at our server: from the last visit. */
let watched: string[] = [];
/** The notifications the device has shown, with a tornado warning on in Norman and one in Boston, and what it remembers of them. */
const shown: { title: string; body: string }[] = [];
const device = new Map<string, string>();
const NOW = Date.parse("2026-05-21T01:00:00Z");
const tornado = (area: string) => ({ id: area, event: "Tornado Warning", headline: `For ${area} County`, tags: [], sent: "2026-05-20T19:50:00-05:00", expires: "2026-05-20T20:32:00-05:00", ends: "2026-05-20T20:32:00-05:00", areaDesc: area, description: "", rank: 90 }) as unknown as WeatherAlert;

/** One visit with what the device has from the last one: whose the place is, and whether they're still asked, before and after `then`. */
async function visit(then?: (alerts: { setState: (s: object) => void }, close: () => void, app: typeof App, notifyMe: (on: boolean) => void) => void) {
  vi.resetModules();
  const page = barePage();
  Object.assign(window, { localStorage, location: { search: "" }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), dispatchEvent() {} });
  Object.assign(document, { documentElement: { dataset: {}, style: {}, classList: { toggle() {} } }, visibilityState: "visible" });
  const { Providers } = await import("./providers");
  const { useAppStore } = await import("@/store/app-store");
  const { useAlertsStore } = await import("@/store/alerts-store");
  const { useWatchConfig } = await import("@/components/alerts/alert-checks");
  const { notifyMe } = await import("@/components/alerts/notify-me");
  const { checkWarnings } = await import("@/lib/alerting/engine");
  const { watchedPlaces } = await import("@/lib/alerting/watch");
  const { askForPlace, isExample } = await import("@/lib/first-visit");
  const says = () => {
    const { location, placeAsked: asked } = useAppStore.getState();
    return { example: isExample(location), asks: askForPlace({ location, asked, linked: false }) };
  };
  let cfg: WatchConfig | null = null;
  const Watching = () => {
    cfg = useWatchConfig();
    watched = cfg ? watchedPlaces(cfg).map((p) => p.name) : [];
    return null;
  };
  const root = createRoot(page);
  await act(async () => root.render(createElement(Providers, null, createElement(Watching))));
  const start = says();
  if (then) await act(async () => then(useAlertsStore, () => useAppStore.getState().setPlaceAsked(), useAppStore, notifyMe));
  const end = says();
  await checkWarnings(cfg!, {
    now: () => NOW,
    kvGet: (k: string) => device.get(k) ?? null,
    kvSet: (k: string, v: string) => void device.set(k, v),
    fetchAlerts: async (lat: number) => [tornado(lat > 40 ? "Suffolk" : "Cleveland")],
    notify: async ({ title, body }: AppNotification) => void shown.push({ title, body }),
  } as unknown as EngineIO);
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
    expect([watched, shown]).toEqual([[], []]);
  });

  it("stays one when the question is closed, with notifications on before or after that: also on the next visits", async () => {
    const steps = [
      (alerts: { setState: (s: object) => void }, close: () => void) => (alerts.setState({ settings: on.settings }), close()),
      (alerts: { setState: (s: object) => void }, close: () => void) => (close(), alerts.setState({ settings: on.settings })),
    ];
    for (const then of steps) {
      anew();
      expect(await visit(then)).toEqual({ start: ASKED, end: CLOSED });
      expect(watched).toEqual([]);
      for (let next = 0; next < 2; next++) expect(await visit()).toEqual({ start: CLOSED, end: CLOSED });
      expect([watched, shown]).toEqual([[], []]);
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

  const FOR_NORMAN = { title: "Norman, OK: Tornado Warning", body: "Until 8:32 PM. If you're there: take cover now. For Cleveland County. Is this your place? Say where you are." };
  // With no word of the question, closed, and unanswered.
  const KINDS = [[{}, ASKED], [{ placeAsked: true }, CLOSED], [{ placeAsked: false }, ASKED]] as const;

  it.each(KINDS)("goes on having its warnings sent, by its name and never as theirs, when notifications were on (%o)", async (asked, still) => {
    store("stormcentral:v1", { location: NORMAN, ...asked });
    store("stormcentral:alerts:v1", on);
    expect(await twice()).toEqual([still, still]);
    expect(watched).toEqual(["Norman, OK"]);
    expect(shown).toEqual([FOR_NORMAN]);
  });

  it.each(KINDS)("until they choose one: then only that has its warnings sent (%o)", async (asked) => {
    store("stormcentral:v1", { location: NORMAN, ...asked });
    store("stormcentral:alerts:v1", on);
    await visit((_, __, app) => app.getState().setLocation({ name: "Boston, MA", lat: 42.36, lon: -71.06, source: "search" }));
    expect(await visit()).toEqual({ start: THEIRS, end: THEIRS });
    expect(watched).toEqual(["Boston, MA"]);
    expect(shown.map((n) => n.title)).toEqual(["Tornado Warning: Boston, MA"]);
  });

  it("until they say that they live there: then it's told as theirs", async () => {
    store("stormcentral:v1", { location: NORMAN });
    store("stormcentral:alerts:v1", on);
    await visit((_, __, app) => app.getState().setLocation({ ...app.getState().location, source: "search" }));
    expect((await visit()).end).toEqual(THEIRS);
    expect(shown.map((n) => n.title)).toEqual(["Tornado Warning: Norman, OK"]);
  });

  it("until they switch notifications off: switched on again, they need a place", async () => {
    store("stormcentral:v1", { location: NORMAN });
    store("stormcentral:alerts:v1", on);
    await visit((_, __, ___, notifyMe) => notifyMe(false));
    await visit((_, __, ___, notifyMe) => notifyMe(true));
    await visit();
    expect([watched, shown]).toEqual([[], []]);
  });

  it("is theirs when they had saved it, with or without the question", async () => {
    for (const asked of [{}, { placeAsked: false }, { placeAsked: true }]) {
      anew();
      store("stormcentral:v1", { location: NORMAN, ...asked });
      store("stormcentral:alerts:v1", { ...on, places: [HOME], settings: { ...on.settings, enabled: false } });
      expect(await twice()).toEqual([THEIRS, THEIRS]);
    }
  });

  it("is an example when they had no notifications, and switch them on now", async () => {
    store("stormcentral:v1", { location: NORMAN });
    expect(await visit((alerts) => alerts.setState({ settings: on.settings }))).toEqual({ start: ASKED, end: ASKED });
    expect((await visit()).end).toEqual(ASKED);
    expect([watched, shown]).toEqual([[], []]);
  });
});
