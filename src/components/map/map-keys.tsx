"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useFormat } from "@/hooks/use-format";
import { bearingDeg, compassWord, haversineKm, type LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { placeInSentence } from "@/lib/opening";
import { measure } from "@/lib/range-rings";
import { bearingLabel } from "@/lib/range-words";
import { atSide } from "@/lib/weather/say-time";
import { useAppStore } from "@/store/app-store";
import { Told } from "../ui/told";
import { mapAlive } from "./map-view";

/** What an arrow moves the map by (px) and for how long (ms): MapLibre's own, for when the map has the keyboard. */
const STEP_PX = 100;
const STEP_MS = 300;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-STEP_PX, 0], ArrowRight: [STEP_PX, 0], ArrowUp: [0, -STEP_PX], ArrowDown: [0, STEP_PX] };
const ZOOMS: Record<string, number> = { "+": 1, "=": 1, "-": -1 };

/** The map's middle: where it is on the earth, and on the map's box (px), which isn't its center where something covers a side. */
export interface Middle {
  at: LatLon;
  x: number;
  y: number;
}

const middleOf = (map: MlMap): Middle => {
  const c = map.getCenter();
  const { x, y } = map.project(c);
  return { at: { lat: c.lat, lon: c.wrap().lng }, x, y };
};

/** The nearest thing to a mouse's click for the keyboard: a card's keys move the map under a cross in its middle. */
export interface MapKeys {
  map: MlMap | null;
  /** The card that has the keyboard. */
  box: RefObject<HTMLElement | null>;
  /** Enter or Space, on the card itself: on one of its buttons they press that. */
  onPoint: (at: LatLon) => void;
  onBack: (middle: LatLon) => void;
  onEnd: () => void;
}

/** The map's middle while the keyboard is used in `box`; null before that, and as soon as a mouse or a finger takes over. */
export function useMapKeys({ map, box, ...does }: MapKeys): Middle | null {
  const [on, setOn] = useState(false);
  const [middle, setMiddle] = useState<Middle | null>(null);
  const act = useRef(does);
  useEffect(() => {
    act.current = does;
  });

  useEffect(() => {
    const el = box.current;
    if (!el || !mapAlive(map)) return;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const arrow = !e.shiftKey && ARROWS[e.key];
      const zoom = ZOOMS[e.key];
      const own = e.target === el;
      if (arrow) {
        // From one of its buttons too, and then Enter is for the point.
        if (!own) el.focus({ preventScroll: true });
        map.panBy(arrow, { duration: STEP_MS }, { originalEvent: e });
      } else if (zoom) map.zoomTo(Math.round(map.getZoom()) + zoom, { duration: STEP_MS }, { originalEvent: e });
      else if (own && (e.key === "Enter" || e.key === " ")) {
        // The press that opened the card, still held, isn't a point.
        if (!e.repeat) act.current.onPoint(middleOf(map).at);
      } else if (e.key === "Backspace") act.current.onBack(middleOf(map).at);
      else if (e.key === "Escape") act.current.onEnd();
      else return;
      e.preventDefault();
      setOn(true);
    };
    // Opened with the keyboard: the cross is there before the first key. Not on a touch screen, where a tap can look the same.
    const seen = () => {
      if (el.matches(":focus-visible") && window.matchMedia("(pointer: fine)").matches) setOn(true);
    };
    const other = (e: PointerEvent) => {
      // The browser sends moves for a mouse that lies still, when something under it changes.
      if (e.type === "pointerdown" || e.movementX || e.movementY) setOn(false);
    };
    seen();
    el.addEventListener("focus", seen);
    el.addEventListener("keydown", down);
    window.addEventListener("pointermove", other);
    window.addEventListener("pointerdown", other, true);
    return () => {
      el.removeEventListener("focus", seen);
      el.removeEventListener("keydown", down);
      window.removeEventListener("pointermove", other);
      window.removeEventListener("pointerdown", other, true);
    };
  }, [map, box]);

  useEffect(() => {
    if (!on || !mapAlive(map)) return;
    const follow = () => setMiddle(middleOf(map));
    follow();
    map.on("move", follow);
    map.on("resize", follow);
    return () => {
      map.off("move", follow);
      map.off("resize", follow);
    };
  }, [on, map]);
  return on ? middle : null;
}

/** The cross in the map's middle, readable on every color of the radar. */
export function MapCross({ x, y }: { x: number; y: number }) {
  const arms = "M14 2v9M14 17v9M2 14h9M17 14h9";
  return (
    <svg data-map-cross aria-hidden width={28} height={28} fill="none" strokeLinecap="round" className="pointer-events-none absolute z-[34]" style={{ left: x - 14, top: y - 14 }}>
      <path d={arms} stroke="#000" strokeWidth={5} />
      <path d={arms} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

/** From the cross's middle to the end of its arms. */
const CROSS_PX = 14;
const noChanges = () => () => {};

/** What the keys do, written in the card (`into`) while it has them, and told once. Where the map is so small that the line would lie on the cross (`over` its map), it's only told. */
export function KeyLine({ into, over, x, y, children }: { into: RefObject<HTMLElement | null>; over: MlMap; x: number; y: number; children: string }) {
  const slot = useSyncExternalStore(noChanges, () => into.current, () => null);
  const line = useRef<HTMLParagraphElement>(null);
  // Each time: the card grows with what's measured, too.
  useLayoutEffect(() => {
    const p = line.current;
    if (!p) return;
    p.hidden = false;
    const card = p.closest(".map-card")!.getBoundingClientRect();
    const map = over.getContainer().getBoundingClientRect();
    const cross = { x: map.left + x, y: map.top + y };
    p.hidden = cross.x > card.left - CROSS_PX && cross.x < card.right + CROSS_PX && cross.y > card.top - CROSS_PX && cross.y < card.bottom + CROSS_PX;
  });
  return (
    <>
      {slot && createPortal(<p ref={line} aria-hidden data-map-keys className="max-w-[17rem] text-xs leading-4 text-ink-2">{children}</p>, slot)}
      <Told>{children}</Told>
    </>
  );
}

/** What a screen reader is told of the points. */
export function usePointWords() {
  const t = useT();
  const fmt = useFormat();
  const loc = useAppStore((s) => s.location);
  /** "14.3 mi at 45° NE" */
  const between = (a: LatLon, b: LatLon) => {
    const m = measure(a, b);
    return t("{distance} at {bearing} {compass}", { distance: fmt.distanceKm(m.km), bearing: bearingLabel(m.bearing), compass: t(m.compass) });
  };
  return {
    keys: t("Arrows move the map, Enter sets a point, Backspace takes it back, Escape ends"),
    between,
    /** Where a spot is, from the place the page is about. */
    where: (p: LatLon) => {
      const km = haversineKm(loc, p);
      if (km < 0.5) return loc.name;
      const vars = { distance: fmt.distanceKm(km), side: atSide(t(compassWord(bearingDeg(loc, p))), t) };
      const near = placeInSentence(loc.name);
      return near ? t("{distance} {side} of {place}", { ...vars, place: near }) : t("{distance} {side} of your place", vars);
    },
    set: (n: number, from?: LatLon | null, to?: LatLon) =>
      from && to ? t(n === 2 ? "Point 2, {distance} from the first" : "Point {n}, {distance} from the last one", { n, distance: fmt.distanceKm(haversineKm(from, to)) }) : t("Point {n} is set", { n }),
    back: (n: number) => t("Point {n} was taken back", { n }),
  };
}
