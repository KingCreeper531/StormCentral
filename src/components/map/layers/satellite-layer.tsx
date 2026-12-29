"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_SLOTS,
  nearestSlot,
  pickSatellite,
  SATELLITE_ATTRIBUTION,
  gibsLevels,
  satelliteSlot,
  SLOT_MS,
  satelliteLabel,
  satelliteLayerName,
  satelliteTileUrl,
  type GoesSat,
  type SatBand,
} from "@/lib/radar/satellite";
import { satelliteSeesAny } from "@/lib/radar/satellite-sight";
import { newestAt, picturesFor, slotsToAsk } from "@/lib/radar/satellite-there";
import type { PlaceZone } from "@/lib/clock";
import { useT } from "@/lib/i18n/use-t";
import { useSatelliteThere } from "@/hooks/use-satellite-there";
import type { LayerSaid } from "@/components/radar/loop-context";
import { usePageHidden } from "@/hooks/use-page-hidden";
import { throughGoes } from "@/lib/radar/goes-client";
import { saidNote } from "./said-note";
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

/** Tiles that failed are asked for again after this long, each time a little later. */
export const TILE_RETRY_MS = [30_000, 60_000, 120_000, 300_000] as const;
/** So long after a move the picture may still be filling up before that is said. */
export const FILLING_MS = 2_500;

interface Square {
  x: number;
  y: number;
  z: number;
}
/** What MapLibre says of a tile. */
interface TileEvent {
  sourceId?: string;
  tile?: { state?: string; tileID?: { canonical: Square } };
}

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
  /** The pictures with at least one tile in, and the tiles that failed of each. */
  private readonly came = new Set<number>();
  private readonly failed = new Map<number, Map<string, TileEvent["tile"]>>();
  private told: SatelliteShown | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private tries = 0;
  private filling: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly map: MlMap,
    private readonly band: SatBand,
    private readonly sat: GoesSat,
    private readonly onShown: (shown: SatelliteShown) => void,
  ) {
    map.on("sourcedata", this.onData);
    map.on("idle", this.onData);
    map.on("error", this.onError);
    map.on("moveend", this.onMoved);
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
    this.map.off("moveend", this.onMoved);
    if (this.retry) clearTimeout(this.retry);
    this.filled();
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

  /** What is on screen. After a move the picture keeps its name for a moment while it fills up: a bare map with a time on it would pass for a clear sky. */
  private tell(late = false) {
    const v = this.visible;
    if (v === null) return;
    let now: SatelliteShown = "loading";
    if (this.loaded(v)) now = v;
    else if (this.failed.has(v) && !this.holding) now = "failed";
    if (now !== "loading") this.filled();
    else if (this.told === v && !this.failed.has(v) && !late) {
      this.filling ??= setTimeout(() => {
        this.filling = null;
        this.tell(true);
      }, FILLING_MS);
      return;
    }
    // While it's tried again it hasn't come yet.
    if (now === this.told || (now === "loading" && this.told === "failed")) return;
    this.told = now;
    this.onShown(now);
  }

  private filled() {
    if (this.filling) clearTimeout(this.filling);
    this.filling = null;
  }

  private add(slot: number) {
    const source = this.src(slot);
    this.map.addSource(source, {
      type: "raster",
      tiles: [throughGoes(satelliteTileUrl(this.band, this.sat, slot), this.band === "infrared")],
      tileSize: 256,
      maxzoom: gibsLevels(satelliteLayerName(this.band, this.sat)),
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
    const { sourceId, tile } = e as TileEvent;
    const slot = tile ? this.slotOf(sourceId) : undefined;
    if (slot !== undefined && tile?.state === "loaded") {
      this.came.add(slot);
      const failed = this.failed.get(slot);
      failed?.delete(keyOf(tile));
      if (failed && !failed.size) {
        this.failed.delete(slot);
        if (!this.failed.size) this.tries = 0;
        return this.apply();
      }
    }
    if (this.holding) this.apply();
    else this.tell();
  };

  private readonly onError = (e: object) => {
    const { sourceId, tile } = e as TileEvent;
    const slot = this.slotOf(sourceId);
    if (slot === undefined) return;
    this.failed.set(slot, (this.failed.get(slot) ?? new Map()).set(keyOf(tile), tile));
    this.apply();
    this.retry ??= setTimeout(() => {
      this.retry = null;
      if (!this.failed.size) return;
      this.tries++;
      this.again();
    }, TILE_RETRY_MS[Math.min(this.tries, TILE_RETRY_MS.length - 1)]);
  };

  /** Some of those that failed may be out of view now: asked for again, only those still in it answer. */
  private readonly onMoved = () => {
    if (!this.failed.size) return;
    this.again();
    this.failed.clear();
    this.tell();
  };

  /** Ask for what failed again, and for nothing else: MapLibre alone would leave it empty. */
  private again() {
    if (this.destroyed || !mapAlive(this.map)) return;
    for (const [slot, tiles] of this.failed) {
      const at = [...tiles.values()].flatMap((t) => t?.tileID?.canonical ?? []);
      if (at.length && this.map.getSource(this.src(slot))) this.map.refreshTiles(this.src(slot), at);
      // As in lib/radar/photo-again: MapLibre takes it for one that is only out of date and has a picture to draw meanwhile.
      for (const t of tiles.values()) if (t?.state === "expired") t.state = "loading";
    }
  }
}

const keyOf = (tile: TileEvent["tile"]) => {
  const at = tile?.tileID?.canonical;
  return at ? `${at.z}/${at.x}/${at.y}` : "";
};

/**
 * GOES satellite imagery beneath everything else on the map, looping in step
 * with the radar. Picks GOES-East or GOES-West from the view centre, and shows
 * only pictures NASA really has (lib/radar/satellite-there).
 * Infrared is gray: NASA's own colors would pass for a radar's.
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
  const fit = picturesFor(wanted, have, MAX_SLOTS);
  // Without a loop there's one picture: when it fails, the one before it comes as a spare.
  const [spareOf, setSpareOf] = useState<number | null>(null);
  if (shown === "failed" && fit.length === 1 && spareOf !== fit[0]) setSpareOf(fit[0]!);
  const spare = fit.length === 1 && spareOf === fit[0] ? newestAt(have, fit[0]! - SLOT_MS) : null;
  const slotKey = (spare === null ? fit : [spare, ...fit]).join(",");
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
  // Small phones have room for the first half of it only; the rest is in the key.
  const high = !failed && none !== "loading" && band === "infrared";
  const more = failed || none === "loading" ? null : t("Clouds, not rain.");
  const whiter = high ? t("Whiter means higher.") : null;
  useEffect(
    () =>
      say.current?.(
        saidNote({
          text,
          failed,
          more: more && (
            <span className="block">
              {more} {whiter && <span className="max-[24rem]:hidden">{whiter}</span>}
            </span>
          ),
        }),
      ),
    [text, failed, more, whiter],
  );
  useEffect(() => () => say.current?.(null), []);

  return null;
}
