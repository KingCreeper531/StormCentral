"use client";

import { useEffect } from "react";
import { isModeId, MODES_WITH_ARCHIVE, type ModeId } from "@/modes/registry";
import { archiveTime, isoMinute } from "@/lib/radar/archive";
import { isExample } from "@/lib/first-visit";
import { NAMELESS } from "@/lib/place-name";
import { useAppStore, type AppLocation } from "@/store/app-store";

/** Rounded as the query string holds it (-0 and 0 alike). */
const at4 = (v: number) => Number(v.toFixed(4));

/**
 * The place in the query string, or null when there is none or it's the
 * persisted place: reloading the page keeps that one and its source, so My
 * location stays My location and keeps following you. A link to anywhere
 * else opens there. "My location" in a link was the sender's: whoever opens it is told the coordinates, not that a
 * warning there is at their place.
 */
export function urlLocation(sp: URLSearchParams, current: AppLocation): AppLocation | null {
  // An empty value would read as 0 (the Gulf of Guinea).
  const lat = sp.get("lat") ? Number(sp.get("lat")) : NaN;
  const lon = sp.get("lon") ? Number(sp.get("lon")) : NaN;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  if (at4(lat) === at4(current.lat) && at4(lon) === at4(current.lon)) return null;
  const name = sp.get("name")?.slice(0, 80);
  return { lat, lon, name: name && name !== NAMELESS ? name : `${lat.toFixed(2)}, ${lon.toFixed(2)}`, source: "url" };
}

/** The query string for what's on screen, on top of what the address already holds. */
export function viewQuery(s: { mode: ModeId; location: AppLocation; archiveAt: number | null }, current = ""): string {
  const sp = new URLSearchParams(current);
  sp.set("mode", s.mode);
  sp.set("lat", s.location.lat.toFixed(4));
  sp.set("lon", s.location.lon.toFixed(4));
  if (s.location.name === NAMELESS) sp.delete("name");
  else sp.set("name", s.location.name);
  if (s.archiveAt != null) sp.set("at", isoMinute(s.archiveAt));
  else sp.delete("at");
  return sp.toString();
}

/** Runs `open` once the saved settings are read, at once if they are. */
function onceRestored(open: () => void): (() => void) | undefined {
  if (useAppStore.getState().hydrated) return open(), undefined;
  const stop = useAppStore.subscribe((s) => {
    if (!s.hydrated) return;
    stop();
    open();
  });
  return stop;
}

/**
 * Two-way sync between the store and the query string (?mode=&lat=&lon=&name=,
 * and &at= while looking back at the radar archive) so any view is shareable.
 * Uses history.replaceState — no router re-render. `linked`: the visit began at a link to a place (lib/first-visit), so
 * the place the app starts with is what somebody was sent to see, not an example.
 */
export function useUrlSync(linked = false) {
  const hydrated = useAppStore((s) => s.hydrated);

  // URL → store (once, as soon as the saved settings are restored; URL wins). In the same moment: drawn in between, a
  // link to the radar showed Daily first.
  useEffect(() => onceRestored(() => {
    const sp = new URLSearchParams(window.location.search);
    const { setMode, setLocation, setArchiveAt } = useAppStore.getState();
    const mode = sp.get("mode");
    if (isModeId(mode)) setMode(mode);
    const start = useAppStore.getState().location;
    const loc = urlLocation(sp, start) ?? (linked && isExample(start) ? { ...start, source: "url" as const } : null);
    if (loc) setLocation(loc);
    const at = archiveTime(sp.get("at"));
    // Broadcast's Pro view can leave the archive on without changing the mode; the other modes can't show or end it.
    if (!MODES_WITH_ARCHIVE.has(useAppStore.getState().mode)) setArchiveAt(null);
    else if (at != null) setArchiveAt(at);
    // The plain address opens Daily for everyone else, so when it shows another mode here (the logo, a bookmark), it says so.
    // So does a link to the Pro workspace that opened the radar.
    const s = useAppStore.getState();
    if (mode ? isModeId(mode) && s.mode !== mode : s.mode !== "daily") window.history.replaceState(window.history.state, "", `${window.location.pathname}?${viewQuery(s, window.location.search)}`);
  }), [linked]);

  // store → URL
  useEffect(() => {
    if (!hydrated) return;
    return useAppStore.subscribe((s, prev) => {
      if (s.mode === prev.mode && s.location === prev.location && s.archiveAt === prev.archiveAt) return;
      window.history.replaceState(window.history.state, "", `${window.location.pathname}?${viewQuery(s, window.location.search)}`);
    });
  }, [hydrated]);
}
