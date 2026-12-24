import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_LOCATION, useAppStore, type AppLocation } from "@/store/app-store";
import { followPhone } from "./location-follower";

const naming = vi.hoisted(() => ({ answer: (() => Promise.resolve("")) as () => Promise<string> }));
vi.mock("@/lib/api/open-meteo", () => ({ reverseGeocode: () => naming.answer() }));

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

it("leaves a place alone that was picked before the name came", async () => {
  nameAfter(10_000);
  arrive(DALLAS);
  await vi.advanceTimersByTimeAsync(5_000);
  const tulsa: AppLocation = { lat: 36.154, lon: -95.9928, name: "Tulsa, Oklahoma", source: "search" };
  useAppStore.setState({ location: tulsa });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(place()).toEqual(tulsa);
});
