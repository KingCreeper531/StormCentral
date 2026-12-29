import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAlertsStore } from "@/store/alerts-store";
import { DEFAULT_LOCATION, useAppStore, type AppLocation } from "@/store/app-store";
import { followPhone } from "./follow-phone";

const naming = vi.hoisted(() => ({ answer: (() => Promise.resolve("")) as () => Promise<string> }));
vi.mock("@/lib/api/place-names", () => ({ reverseGeocode: () => naming.answer() }));

const OKLAHOMA_CITY: AppLocation = { lat: 35.4676, lon: -97.5164, name: "Oklahoma City, OK", source: "gps" };
const DALLAS = { lat: 32.7767, lon: -96.797 };
const place = () => useAppStore.getState().location;
let arrive: (at: { lat: number; lon: number }) => void;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", {
    geolocation: {
      watchPosition: (ok: PositionCallback) => {
        arrive = ({ lat, lon }) => ok({ coords: { latitude: lat, longitude: lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition);
        return 1;
      },
      clearWatch: () => {},
    },
  });
  useAppStore.setState({ location: OKLAHOMA_CITY });
  stop = followPhone();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useAppStore.setState({ location: DEFAULT_LOCATION });
});
const nameAfter = (ms: number) => (naming.answer = () => new Promise((r) => setTimeout(r, ms, "Dallas, TX")));

it("moves on after 4 seconds without the name, which follows", async () => {
  nameAfter(15_000);
  arrive(DALLAS);
  await vi.advanceTimersByTimeAsync(3_900);
  expect(place()).toEqual(OKLAHOMA_CITY);
  await vi.advanceTimersByTimeAsync(200);
  expect(place()).toEqual({ ...DALLAS, name: "My location", source: "gps" });
  await vi.advanceTimersByTimeAsync(11_000);
  expect(place()).toEqual({ ...DALLAS, name: "Dallas, TX", source: "gps" });
});

it("moves on when no name can be had", async () => {
  naming.answer = () => new Promise((_, fail) => setTimeout(fail, 20_000, new Error("too slow")));
  arrive(DALLAS);
  await vi.advanceTimersByTimeAsync(25_000);
  expect(place()).toEqual({ ...DALLAS, name: "My location", source: "gps" });
});

it("doesn't carry the old town's name along on a drive without names", async () => {
  naming.answer = () => Promise.reject(new Error("no names"));
  // Hops of 3.2 km to the south, one a minute.
  for (let i = 1; i <= 4; i++) {
    await vi.advanceTimersByTimeAsync(61_000);
    arrive({ lat: OKLAHOMA_CITY.lat - i * 0.029, lon: OKLAHOMA_CITY.lon });
    await vi.advanceTimersByTimeAsync(100);
    expect(place().lat).toBeCloseTo(OKLAHOMA_CITY.lat - i * 0.029, 4);
    expect(place().name).toBe(i < 4 ? "Oklahoma City, OK" : "My location");
  }
  // The next name counts from where it was given.
  naming.answer = () => Promise.resolve("Norman, OK");
  await vi.advanceTimersByTimeAsync(61_000);
  arrive({ lat: 35.22, lon: -97.44 });
  await vi.advanceTimersByTimeAsync(100);
  naming.answer = () => Promise.reject(new Error("no names"));
  await vi.advanceTimersByTimeAsync(61_000);
  arrive({ lat: 35.18, lon: -97.44 });
  await vi.advanceTimersByTimeAsync(100);
  expect(place().name).toBe("Norman, OK");
});

it("leaves a place alone that was picked before the name came", async () => {
  nameAfter(10_000);
  arrive(DALLAS);
  await vi.advanceTimersByTimeAsync(5_000);
  const tulsa: AppLocation = { lat: 36.154, lon: -95.9928, name: "Tulsa, Oklahoma", source: "search" };
  useAppStore.setState({ location: tulsa });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(place()).toEqual(tulsa);
});

it("moves one's own place while another town is on the screen, and leaves that alone", async () => {
  const tulsa: AppLocation = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" };
  useAppStore.setState({ location: tulsa });
  const { settings } = useAlertsStore.getState();
  const own = () => useAlertsStore.getState().settings.home;
  useAlertsStore.setState({ settings: { ...settings, home: { ...OKLAHOMA_CITY, at: Date.now() } } });
  nameAfter(100);
  arrive(DALLAS);
  await vi.advanceTimersByTimeAsync(200);
  expect(own()).toEqual({ ...DALLAS, name: "Dallas, TX", source: "gps", at: Date.now() - 100 });
  // Lying still, it's noted that it is still there.
  const before = own()!.at;
  await vi.advanceTimersByTimeAsync(2 * 3_600_000);
  arrive(DALLAS);
  expect(own()!.at).toBeGreaterThan(before + 3_600_000);
  // A town isn't moved.
  useAlertsStore.setState({ settings: { ...settings, home: { ...tulsa, at: 1 } } });
  arrive(OKLAHOMA_CITY);
  await vi.advanceTimersByTimeAsync(200);
  expect(own()).toEqual({ ...tulsa, at: 1 });
  expect(place()).toEqual(tulsa);
  useAlertsStore.setState({ settings });
});
