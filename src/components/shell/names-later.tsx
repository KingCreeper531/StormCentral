"use client";

import { useEffect } from "react";
import { reverseGeocode } from "@/lib/api/place-names";
import { NAMELESS } from "@/lib/nameless";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";

/** Whoever has just taken a place is still asking for its name themselves (hooks/use-geolocate). */
const FIRST_MS = 10_000;
const AGAIN_MS = 60_000;
const TRIES = 5;

type Spot = { lat: number; lon: number; name: string };

/** As a saved place holds it (4 decimals): the place on screen, saved, is one spot and one question. */
const at4 = (v: number) => Number(v.toFixed(4));
const spotKey = (p: Spot) => `${at4(p.lat)},${at4(p.lon)}`;
const isNameless = (p: Spot) => p.name === NAMELESS;

/** Gives the spot's name to the place on screen and to the saved ones, where they still have none. */
function give(key: string, name: string) {
  const is = (p: Spot) => isNameless(p) && spotKey(p) === key;
  const { location, setLocation } = useAppStore.getState();
  if (name !== NAMELESS && is(location)) setLocation({ ...location, name });
  const { home } = useMyPlaceStore.getState();
  if (name !== NAMELESS && home && is(home)) useMyPlaceStore.setState({ home: { ...home, name } });
  // At sea there's no town. "My location" would be wrong for a saved place as soon as its person is somewhere else.
  const saved = name === NAMELESS ? key.split(",").map((v) => Number(v).toFixed(2)).join(", ") : name.slice(0, 80);
  if (useAlertsStore.getState().places.some(is)) useAlertsStore.setState((s) => ({ places: s.places.map((p) => (is(p) ? { ...p, name: saved } : p)) }));
}

/** Asks for a spot's name a few times, and anew whenever the connection is back, until the function it gives back is called. */
export function nameLater(key: string): () => void {
  const [lat, lon] = key.split(",").map(Number) as [number, number];
  let live = true;
  let timer: ReturnType<typeof setTimeout>;
  const ask = (left: number) => {
    clearTimeout(timer);
    reverseGeocode(lat, lon, undefined, true).then(
      (name) => live && give(key, name),
      () => {
        if (live && left > 1) timer = setTimeout(ask, AGAIN_MS, left - 1);
      },
    );
  };
  const anew = () => ask(TRIES);
  timer = setTimeout(anew, FIRST_MS);
  window.addEventListener("online", anew);
  return () => {
    live = false;
    clearTimeout(timer);
    window.removeEventListener("online", anew);
  };
}

/** Headless. A place taken while its town's name couldn't be had would stay "My location" for good, in its notifications too. */
export function NamesLater() {
  const here = useAppStore((s) => s.location);
  const places = useAlertsStore((s) => s.places);
  const home = useMyPlaceStore((s) => s.home);
  const keys = [...new Set([here, ...(home ? [home] : []), ...places].filter(isNameless).map(spotKey))].join(" ");
  useEffect(() => {
    const stops = keys ? keys.split(" ").map(nameLater) : [];
    return () => stops.forEach((stop) => stop());
  }, [keys]);
  return null;
}
