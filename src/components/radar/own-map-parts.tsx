"use client";

import { later } from "../ui/later";

/** What the page shows of our own radar map. Its drawing and loading aren't in the page's first load, only its few words are. */

/** The line at the foot of the map. */
export const OwnMapLine = later(() => import("./own-map-line").then((m) => m.OwnMapLine));
/** Whose map it is, in the legend. */
export const OwnMapCaption = later(() => import("./own-map-line").then((m) => m.OwnMapCaption));
/** The switch in the radar's settings, and what the map's key says about it. */
export const OwnMapToggle = later(() => import("./own-map-switch").then((m) => m.OwnMapToggle));
export const OwnMapNote = later(() => import("./own-map-switch").then((m) => m.OwnMapNote));
