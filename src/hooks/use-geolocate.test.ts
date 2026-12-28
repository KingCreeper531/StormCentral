import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { destination, type LatLon } from "@/lib/geo";
import { DEFAULT_LOCATION, useAppStore, type AppLocation } from "@/store/app-store";
import { qk } from "./queries";
import { useGeolocate } from "./use-geolocate";

vi.mock("@/lib/api/open-meteo", async (real) => ({ ...(await real<typeof import("@/lib/api/open-meteo")>()), reverseGeocode: () => named }));

let named: Promise<string> = Promise.resolve("Norman, OK");

const HERE: AppLocation = { lat: 35.22171, lon: -97.44512, name: "My location", source: "gps" };

/** Taps "My location" at `before` with the phone at `fix`. */
async function tap(before: AppLocation, fix: LatLon): Promise<AppLocation> {
  vi.stubGlobal("navigator", {
    geolocation: {
      watchPosition: (ok: PositionCallback) => {
        queueMicrotask(() => ok({ coords: { latitude: fix.lat, longitude: fix.lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition));
        return 1;
      },
      clearWatch: () => {},
    },
  });
  useAppStore.setState({ location: before });
  let locate: ReturnType<typeof useGeolocate>["locate"] | undefined;
  const Button = () => {
    locate = useGeolocate().locate;
    return null;
  };
  renderToString(createElement(Button));
  expect(await locate!()).toBe(true);
  await new Promise((r) => setTimeout(r));
  return useAppStore.getState().location;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState({ location: DEFAULT_LOCATION });
  named = Promise.resolve("Norman, OK");
});

it("asks for nothing anew when the phone lies where it lay", async () => {
  const after = await tap(HERE, destination(HERE, 70, 0.06));
  expect(qk.localAlerts(after)).toEqual(qk.localAlerts(HERE));
  expect(after.name).toBe("Norman, OK");
});

it("sets the place before it has a name, and the name follows only while it's still the place", async () => {
  let say: (name: string) => void = () => {};
  named = new Promise((r) => (say = r));
  const street = destination(HERE, 70, 0.3);
  expect(await tap(DEFAULT_LOCATION, street)).toMatchObject({ ...street, name: "My location", source: "gps" });
  say("Moore, OK");
  await new Promise((r) => setTimeout(r));
  expect(useAppStore.getState().location).toMatchObject({ ...street, name: "Moore, OK" });
  named = new Promise((r) => (say = r));
  await tap(DEFAULT_LOCATION, street);
  const picked: AppLocation = { lat: 40, lon: -90, name: "Elsewhere", source: "search" };
  useAppStore.setState({ location: picked });
  say("Moore, OK");
  await new Promise((r) => setTimeout(r));
  expect(useAppStore.getState().location).toBe(picked);
});

it("has no name where nobody knows one", async () => {
  named = Promise.reject(new Error("no answer"));
  expect((await tap(DEFAULT_LOCATION, destination(HERE, 70, 0.3))).name).toBe("My location");
});

it("moves with the phone, and away from a place that was picked", async () => {
  const street = destination(HERE, 70, 0.3);
  expect(await tap(HERE, street)).toMatchObject(street);
  const near = destination(HERE, 70, 0.06);
  expect(await tap({ ...HERE, source: "search" }, near)).toMatchObject({ ...near, source: "gps" });
});
