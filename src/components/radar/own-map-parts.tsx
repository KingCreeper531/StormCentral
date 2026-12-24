"use client";

import { usePart } from "@/hooks/use-part";

/** What the page shows of our own radar map. Its drawing and loading aren't in the page's first load, only its few words are: the rest comes when a part is first on screen. */
function later<P extends object>(load: () => Promise<React.ComponentType<P>>) {
  return function Later(props: P) {
    const { Part } = usePart(load);
    return Part ? <Part {...props} /> : null;
  };
}

/** The line at the foot of the map. */
export const OwnMapLine = later(() => import("./own-map-line").then((m) => m.OwnMapLine));
/** The switch in the radar's settings, and what the map's key says about it. */
export const OwnMapToggle = later(() => import("./own-map-switch").then((m) => m.OwnMapToggle));
export const OwnMapNote = later(() => import("./own-map-switch").then((m) => m.OwnMapNote));
