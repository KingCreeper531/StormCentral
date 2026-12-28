"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_SLOTS,
  nearestSlot,
  pickSatellite,
  SATELLITE_ATTRIBUTION,
  satelliteMaxzoom,
  satelliteSlot,
  satelliteLabel,
  satelliteLayerName,
  satelliteTileUrl,
  type GoesSat,
  type SatBand,
} from "@/lib/radar/satellite";
import { picturesFor, satelliteSeesAny, slotsToAsk } from "@/lib/radar/satellite-there";
import type { PlaceZone } from "@/lib/clock";
import { useT } from "@/lib/i18n/use-t";
import { useSatelliteThere } from "@/hooks/use-satellite-there";
import type { LayerSaid } from "@/components/radar/loop-context";
import { usePageHidden } from "@/hooks/use-page-hidden";
import { throughGoes } from "./goes-protocol";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { RELEASE_HIDDEN_MS } from "./radar-layer";

interface Props {
  band: SatBand;
  /** Radar loop frame times (epoch ms); their satellite images are prefetched. */
  times: readonly number[];
  /** Time to show: the current radar frame's, or `Date.now()` without a loop. */
  current: number;
  opacity?: number;
  timeZone: PlaceZone;
  /** What there is to say of it: the picture on screen with its time, or that there is none. Null when it goes. */
  onSay?: (said: LayerSaid | null) => void;
}

/** What the pool has on screen: a picture that is all in (its time), one still loading, or one that didn't come. */
export type SatelliteShown = number | "loading" | "failed";

/** A picture that failed is asked for again after this long. */
export const PICTURE_RETRY_MS = 30_000;

/**
 * The same pre-buffered stack as the radar (lib/radar/layer-manager.ts), cut
 * down: one raster source + layer per 10-minute satellite slot, all at zero
 * opacity so their tiles load ahead of time, and the current one flipped on.
 * A flip waits until the new slot's tiles are in, so the loop never shows
 * half-drawn imagery; until then the previous image stays up. MapLibre calls a
 * picture that failed "loaded" too, so what came and what didn't is kept here,
 * and what didn't is asked for again while the nearest good one stands in.
 */
export class SatellitePool {
  private slots: number[] = [];
  private visible: number | null = null;
  private current = NaN;
  private opacity = 0.75;
  private holding = false;
  private destroyed = false;
  /** The pictures with at least one tile in, those with one that failed, and those that were all in on screen. */
  private readonly came = new Set<number>();
  private readonly failed = new Set<number>();
  private told: SatelliteShown | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly map: MlMap,
    private readonly band: SatBand,
    private readonly sat: GoesSat,
    private readonly onShown: (shown: SatelliteShown) => void,
  ) {
    map.on("sourcedata", this.onData);
    map.on("idle", this.onData);
    map.on("error", this.onError);
  }

  /**
   * Reconcile the stack with `slots` (oldest → newest) and show the slot for
   * `current`. Existing slots are never re-created.
   */
  update(slots: readonly number[], current: number, opacity: number) {
    if (this.destroyed) return;
    const keep = new Set(slots);
    for (const s of this.slots) if (!keep.has(s)) this.remove(s);
    // Newest first, so the latest image's tiles are requested first. Checking the
    // map (not our list) also restores slots a style reload wiped out.
    for (let i = slots.length - 1; i >= 0; i--) if (!this.map.getSource(this.src(slots[i]!))) this.add(slots[i]!);
    this.slots = [...slots];
    if (this.visible !== null && !keep.has(this.visible)) this.visible = null;
    this.current = current;
    this.opacity = opacity;
    this.apply();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.map.off("sourcedata", this.onData);
    this.map.off("idle", this.onData);
    this.map.off("error", this.onError);
    if (this.retry) clearTimeout(this.retry);
    if (mapAlive(this.map)) for (const s of this.slots) this.remove(s);
    this.slots = [];
    this.visible = null;
  }

  private apply() {
    if (this.destroyed || !Number.isFinite(this.current)) return;
    const good = this.slots.filter((s) => !this.failed.has(s));
    const want = nearestSlot(good.length ? good : this.slots, satelliteSlot(this.current));
    const prev = this.visible;
    let next = prev;
    if (want !== prev && (prev === null || want === null || this.loaded(want))) next = want;
    this.holding = next !== want;
    if (next !== null) this.paint(next, this.opacity);
    if (prev !== null && prev !== next) this.paint(prev, 0);
    this.visible = next;
    this.tell();
  }

  /** A picture that was all in stays so while the map moves and more of it loads: only a failure takes that back. */
  private tell() {
    const v = this.visible;
    if (v === null) return;
    // Another one is on its way for it.
    const broken = this.failed.has(v) && !this.holding;
    const now: SatelliteShown = broken ? "failed" : !this.failed.has(v) && (this.told === v || this.loaded(v)) ? v : "loading";
    // While it's tried again it hasn't come yet.
    if (now === this.told || (now === "loading" && this.told === "failed")) return;
    this.told = now;
    this.onShown(now);
  }

  private add(slot: number) {
    const source = this.src(slot);
    this.map.addSource(source, {
      type: "raster",
      tiles: [throughGoes(satelliteTileUrl(this.band, this.sat, slot))],
      tileSize: 256,
      maxzoom: satelliteMaxzoom(this.band),
      attribution: SATELLITE_ATTRIBUTION,
    });
    this.map.addLayer(
      {
        id: this.lyr(slot),
        type: "raster",
        source,
        paint: {
          "raster-opacity": 0,
          "raster-opacity-transition": { duration: 0, delay: 0 },
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
          // Band 13 is grey everywhere: stretch it so warm ground sinks toward
          // the near-black basemap and cold cloud tops stand out.
          ...(this.band === "infrared" && { "raster-contrast": 0.25 }),
        },
      },
      this.map.getLayer(SLOTS.satellite) ? SLOTS.satellite : undefined,
    );
  }

  private remove(slot: number) {
    this.came.delete(slot);
    this.failed.delete(slot);
    if (this.map.getLayer(this.lyr(slot))) this.map.removeLayer(this.lyr(slot));
    if (this.map.getSource(this.src(slot))) this.map.removeSource(this.src(slot));
  }

  private paint(slot: number, opacity: number) {
    if (this.map.getLayer(this.lyr(slot))) this.map.setPaintProperty(this.lyr(slot), "raster-opacity", opacity);
  }

  private loaded(slot: number) {
    if (!this.map.getSource(this.src(slot)) || !this.came.has(slot) || this.failed.has(slot)) return false;
    try {
      return this.map.isSourceLoaded(this.src(slot));
    } catch {
      return false;
    }
  }

  private src(slot: number) {
    return `goes-src-${this.band}-${this.sat}-${slot}`;
  }

  private lyr(slot: number) {
    return `goes-lyr-${this.band}-${this.sat}-${slot}`;
  }

  private slotOf(sourceId: string | undefined) {
    return this.slots.find((s) => this.src(s) === sourceId);
  }

  /** Re-check a held flip, and what is told, as tiles arrive. */
  private readonly onData = (e: object) => {
    const { sourceId, tile } = e as { sourceId?: string; tile?: unknown };
    const slot = tile ? this.slotOf(sourceId) : undefined;
    if (slot !== undefined) this.came.add(slot);
    if (this.holding) this.apply();
    else this.tell();
  };

  private readonly onError = (e: object) => {
    const slot = this.slotOf((e as { sourceId?: string }).sourceId);
    if (slot === undefined) return;
    this.failed.add(slot);
    this.apply();
    this.retry ??= setTimeout(this.again, PICTURE_RETRY_MS);
  };

  /** What failed is added anew: MapLibre alone would leave it empty. */
  private readonly again = () => {
    this.retry = null;
    if (this.destroyed || !mapAlive(this.map)) return;
    for (const s of [...this.failed]) {
      this.remove(s);
      this.add(s);
    }
    this.apply();
  };
}

/**
 * GOES satellite imagery beneath everything else on the map, looping in step
 * with the radar. Picks GOES-East or GOES-West from the view centre, and shows
 * only pictures NASA really has (lib/radar/satellite-there).
 */
export function SatelliteLayer({ band, times, current, opacity = 0.75, timeZone, onSay }: Props) {
  const { map } = useMapContext();
  const t = useT();
  const [sat, setSat] = useState<GoesSat>(() => (map ? pickSatellite(map.getCenter().lng) : "east"));
  const [sees, setSees] = useState(true);
  const [shown, setShown] = useState<SatelliteShown>("loading");
  const pool = useRef<SatellitePool | null>(null);
  const say = useRef(onSay);
  useEffect(() => {
    say.current = onSay;
  });

  // East/West follows the view (with a little hysteresis at the line).
  useEffect(() => {
    if (!map) return;
    const look = () => {
      const { lng } = map.getCenter();
      const b = map.getBounds();
      setSat((prev) => pickSatellite(lng, prev));
      setSees(satelliteSeesAny(pickSatellite(lng), { west: b.getWest(), east: b.getEast(), south: b.getSouth(), north: b.getNorth() }));
    };
    look();
    map.on("moveend", look);
    return () => {
      map.off("moveend", look);
    };
  }, [map]);

  // Hidden a while, only the image on screen stays loaded (like the radar loop).
  const hidden = usePageHidden(RELEASE_HIDDEN_MS);
  const wanted = hidden ? [current] : [...times, current];
  const { have, known } = useSatelliteThere(sees ? satelliteLayerName(band, sat) : null, slotsToAsk(wanted, MAX_SLOTS));
  // Frame times arrive as a fresh array each render; key on the slots they map to.
  const slotKey = picturesFor(wanted, have, MAX_SLOTS).join(",");
  const slots = useMemo(() => (slotKey ? slotKey.split(",").map(Number) : []), [slotKey]);

  useEffect(() => {
    if (!map) return;
    const p = new SatellitePool(map, band, sat, setShown);
    pool.current = p;
    return () => {
      p.destroy();
      pool.current = null;
      setShown("loading");
    };
  }, [map, band, sat]);

  // Runs on every frame flip: the diff is a few lookups, and it brings back
  // anything a style reload removed.
  useEffect(() => {
    pool.current?.update(slots, current, opacity);
  }, [map, band, sat, slots, current, opacity]);

  // None there of these hours: an empty map isn't a clear sky.
  const none = !slots.length ? (known ? "failed" : "loading") : shown;
  const text = !sees
    ? t("The GOES satellites don't see this part of the map.")
    : none === "failed"
      ? t("The satellites' clouds couldn't be loaded. Trying again.")
      : none === "loading"
        ? t("Loading the satellites' clouds")
        : satelliteLabel(band, none, timeZone, sat, t);
  const failed = !sees || none === "failed";
  useEffect(() => say.current?.({ text, failed }), [text, failed]);
  useEffect(() => () => say.current?.(null), []);

  return null;
}
