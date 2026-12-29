import { beforeEach, expect, it } from "vitest";
import { watchedPlaces } from "@/lib/alerting/watch";
import { useUsOnly } from "@/lib/native/us-only";
import { DEFAULT_ALERT_SETTINGS, useAlertsStore } from "@/store/alerts-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { DEFAULT_LOCATION, useAppStore, type AppLocation } from "@/store/app-store";
import { adoptPlace, changeAlerts, keepMyPlace, noneCome, notifyMe, placesNow, warnHere } from "./notify-me";

const BOSTON: AppLocation = { name: "Boston, MA", lat: 42.3589, lon: -71.0601, country: "US", source: "search" };
const PEORIA: AppLocation = { name: "Peoria, IL", lat: 40.6938, lon: -89.5894, country: "US", source: "search" };
const settings = () => ({ ...useAlertsStore.getState().settings, ...useMyPlaceStore.getState() });
const NONE = { home: undefined, follow: undefined };
/** The page opens with what was saved, and a link may have led elsewhere since. */
const open = (saved: Partial<typeof DEFAULT_ALERT_SETTINGS>, began: AppLocation, now = began) => {
  useAlertsStore.setState({ places: [], rules: [], settings: { ...DEFAULT_ALERT_SETTINGS, ...saved } });
  useMyPlaceStore.setState({ home: undefined, follow: undefined });
  useAppStore.setState({ began, location: now });
  adoptPlace();
  keepMyPlace();
};
beforeEach(() => useAppStore.setState({ began: undefined, location: DEFAULT_LOCATION }));

it("the update: the town they had becomes their own, also when a link has led elsewhere, and the screen's stays watched", () => {
  open({ enabled: true }, BOSTON, { ...PEORIA, source: "url" });
  expect(settings()).toMatchObject({ enabled: true, watchCurrent: true, follow: true, home: { name: "Boston, MA", adopted: true } });
  // Once: the next visit begins elsewhere.
  useAppStore.setState({ began: PEORIA, location: PEORIA });
  adoptPlace();
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
  // Off and on again takes nothing away.
  notifyMe(false);
  notifyMe(true);
  expect(settings()).toMatchObject({ follow: true, home: { name: "Boston, MA" } });
});

it("the update with only the example, or with that switch off, or with nothing on", () => {
  open({ enabled: true }, DEFAULT_LOCATION);
  expect(settings()).toMatchObject({ follow: true });
  expect(settings().home).toBeUndefined();
  useAppStore.setState({ location: BOSTON });
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
  open({ enabled: true, watchCurrent: false }, BOSTON);
  expect(settings()).toEqual({ ...DEFAULT_ALERT_SETTINGS, ...NONE, enabled: true, watchCurrent: false });
  open({}, BOSTON);
  expect(settings()).toEqual({ ...DEFAULT_ALERT_SETTINGS, ...NONE });
});

it("turned on from now on: for the town on the screen, and only that", () => {
  open({}, BOSTON);
  notifyMe(true);
  expect(settings()).toMatchObject({ enabled: true, follow: false, home: { name: "Boston, MA" } });
  // Chosen by themselves: there's nothing to tell.
  expect(settings().home).not.toHaveProperty("adopted");
  useAppStore.setState({ location: PEORIA });
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
});

it("so does another notification that turns them on, and the place's own switch", () => {
  open({}, BOSTON);
  changeAlerts({ rain: { enabled: true, leadMin: 30 } });
  expect(settings()).toMatchObject({ enabled: true, follow: false, home: { name: "Boston, MA" } });
  open({ enabled: true, watchCurrent: false }, BOSTON);
  changeAlerts({ watchCurrent: true });
  expect(settings()).toMatchObject({ follow: false, home: { name: "Boston, MA" } });
});

it("on with only the example, then somebody's link: that town isn't theirs, the one they choose is", () => {
  open({}, DEFAULT_LOCATION);
  notifyMe(true);
  useAppStore.setState({ location: { ...PEORIA, source: "url" } });
  keepMyPlace();
  expect(settings().home).toBeUndefined();
  useAppStore.setState({ location: BOSTON });
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
});

it("off at home, then turned on where another town's name stands: that town is the one watched, and refused it's as before", () => {
  open({}, PEORIA);
  useMyPlaceStore.setState({ home: { ...BOSTON, at: 1 }, follow: false });
  const back = warnHere();
  notifyMe(true);
  expect(watchedPlaces({ settings: useAlertsStore.getState().settings, places: placesNow().places }).map((p) => p.name)).toEqual(["Peoria, IL"]);
  expect(settings().home).toMatchObject({ name: "Peoria, IL" });
  back();
  notifyMe(false);
  expect(settings()).toMatchObject({ enabled: false, home: { name: "Boston, MA" } });
});

const GPS = { ...BOSTON, name: "My location", source: "gps" as const, at: 1 };
const watched = () => watchedPlaces({ settings: useAlertsStore.getState().settings, places: placesNow().places }).map((p) => p.name);

it.each([[true], [false]])("the place that goes along with the phone stays one's own when another town is turned on (on before: %s): that one is saved, and refused it's gone again", (enabled) => {
  open({ enabled }, PEORIA);
  useMyPlaceStore.setState({ home: GPS, follow: false });
  const back = warnHere();
  notifyMe(true);
  expect(settings().home).toEqual(GPS);
  expect(watched().sort()).toEqual(["My location", "Peoria, IL"]);
  back();
  expect(settings().home).toEqual(GPS);
  expect(useAlertsStore.getState().places).toEqual([]);
});

it("beside it, one that's saved already stays saved after a refusal, and with ten saved nothing is added or lost", () => {
  open({}, PEORIA);
  useMyPlaceStore.setState({ home: GPS, follow: false });
  const had = useAlertsStore.getState().addPlace(PEORIA)!;
  warnHere()();
  expect(useAlertsStore.getState().places).toEqual([had]);
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, name: `T${i}`, lat: 30 + i, lon: -100 }));
  useAlertsStore.setState({ places: ten });
  warnHere()();
  expect([useAlertsStore.getState().places, settings().home]).toEqual([ten, GPS]);
});

it("refused where one's own place was switched off: it's off again after that", () => {
  for (const [home, at] of [[{ ...BOSTON, at: 1 }, PEORIA], [GPS, BOSTON]] as const) {
    open({ enabled: true, watchCurrent: false }, at);
    useMyPlaceStore.setState({ home });
    const back = warnHere();
    expect(settings().watchCurrent).toBe(true);
    back();
    expect(settings()).toMatchObject({ watchCurrent: false, home });
  }
});

it("a place where nobody warns never becomes one's own: not by the update, nor later, and the next town does", () => {
  const paris: AppLocation = { name: "Paris, France", lat: 48.85, lon: 2.35, country: "FR", source: "search" };
  open({ enabled: true }, paris);
  expect(settings()).toMatchObject({ follow: true, home: undefined });
  // The screen is watched as before.
  expect(placesNow().places.map((p) => p.name)).toEqual(["Paris, France"]);
  useAppStore.setState({ location: BOSTON });
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
  // One that was taken before it was known.
  useMyPlaceStore.setState({ home: { ...paris, at: 1 } });
  keepMyPlace();
  expect(settings().home).toMatchObject({ name: "Boston, MA" });
});

it.each([[true, undefined], [false, "Toronto, ON"], [null, "Toronto, ON"]])("a place in Canada on an app that asks only the US (%s) doesn't become one's own, and any other in the US does", (usOnly, name) => {
  useUsOnly.setState({ usOnly });
  const toronto: AppLocation = { name: "Toronto, ON", lat: 43.65, lon: -79.38, country: "CA", source: "search" };
  open({ enabled: true }, toronto);
  expect(settings().home?.name).toBe(name);
  // The screen is watched as before, and what was taken before it was known goes.
  expect(placesNow().places.map((p) => p.name)).toContain("Toronto, ON");
  useMyPlaceStore.setState({ home: { ...toronto, at: 1 } });
  keepMyPlace();
  expect(settings().home?.name).toBe(name);
  for (const p of [BOSTON, PEORIA, { lat: 42.331, lon: -83.046 }, { lat: 61.2, lon: -149.9 }, { lat: 18.4, lon: -66.1 }]) expect(noneCome(p), JSON.stringify(p)).toBe(false);
  expect(noneCome({ lat: 48.85, lon: 2.35 })).toBe(true);
  useUsOnly.setState({ usOnly: null });
});
