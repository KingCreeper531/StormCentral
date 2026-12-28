import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAlertsStore } from "@/store/alerts-store";
import { DEFAULT_LOCATION, useAppStore, type AppLocation } from "@/store/app-store";
import { nameLater } from "./names-later";

const naming = vi.hoisted(() => ({ answer: (() => Promise.resolve("")) as () => Promise<string>, asked: [] as number[][] }));
vi.mock("@/lib/api/place-names", () => ({
  reverseGeocode: (lat: number, lon: number) => {
    naming.asked.push([lat, lon]);
    return naming.answer();
  },
}));

const HERE: AppLocation = { lat: 35.340012, lon: -97.490034, name: "My location", source: "gps" };
const saved = { id: "a", name: "My location", lat: 35.34, lon: -97.49 };
const home = { id: "b", name: "Home", lat: 35.34, lon: -97.49 };
const KEY = "35.34,-97.49";
let back: () => void;
let stop: () => void;
const names = () => [useAppStore.getState().location.name, ...useAlertsStore.getState().places.map((p) => p.name)];

beforeEach(() => {
  vi.useFakeTimers();
  naming.asked = [];
  vi.stubGlobal("window", { addEventListener: (_: string, f: () => void) => (back = f), removeEventListener: () => (back = () => {}) });
  useAppStore.setState({ location: HERE });
  useAlertsStore.setState({ places: [saved, home] });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useAppStore.setState({ location: DEFAULT_LOCATION });
  useAlertsStore.setState({ places: [] });
});

it("gives a nameless place its town's name, on screen and where it was saved, and leaves a name of one's own", async () => {
  naming.answer = () => Promise.resolve("Moore, OK");
  stop = nameLater(KEY);
  await vi.advanceTimersByTimeAsync(9_000);
  expect(naming.asked).toEqual([]);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(naming.asked).toEqual([[35.34, -97.49]]);
  expect(names()).toEqual(["Moore, OK", "Moore, OK", "Home"]);
  // Where the phone is stays as exact as it was: its warnings aren't asked for anew.
  expect(useAppStore.getState().location).toEqual({ ...HERE, name: "Moore, OK" });
});

it("asks a few times, and again when the connection is back", async () => {
  naming.answer = () => Promise.reject(new Error("no answer"));
  stop = nameLater(KEY);
  await vi.advanceTimersByTimeAsync(3_600_000);
  expect(naming.asked).toHaveLength(5);
  expect(names()).toEqual(["My location", "My location", "Home"]);
  naming.answer = () => Promise.resolve("Moore, OK");
  back();
  await vi.advanceTimersByTimeAsync(0);
  expect(names()).toEqual(["Moore, OK", "Moore, OK", "Home"]);
});

it("names a saved place by its coordinates where there is no town", async () => {
  naming.answer = () => Promise.resolve("My location");
  stop = nameLater(KEY);
  await vi.advanceTimersByTimeAsync(11_000);
  expect(names()).toEqual(["My location", "35.34, -97.49", "Home"]);
});

it("leaves a place alone that was picked in the meantime", async () => {
  naming.answer = () => new Promise((r) => setTimeout(r, 5_000, "Moore, OK"));
  stop = nameLater(KEY);
  await vi.advanceTimersByTimeAsync(11_000);
  const tulsa: AppLocation = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" };
  useAppStore.setState({ location: tulsa });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(useAppStore.getState().location).toBe(tulsa);
});
