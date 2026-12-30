"use client";

import type { PlaceZone } from "@/lib/clock";
import type { Map as MlMap } from "maplibre-gl";
import Link from "@/components/ui/link";
import { STILL, useMediaQuery } from "@/hooks/use-media-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFeed } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useMapAlerts } from "@/hooks/use-map-alerts";
import type { OpeningModel } from "@/hooks/use-opening";
import { useRadarLoop, type RadarLoop } from "@/hooks/use-radar-loop";
import { useSafeLoop } from "@/hooks/use-safe-loop";
import type { PostDto } from "@/lib/community";
import { badgeFor, isGenericPlace } from "@/lib/spotter-rank";
import { dataSaver } from "@/lib/connection";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { mayAlert } from "@/lib/report-check";
import { checkLabel } from "@/lib/report-check-text";
import { areaAt } from "@/lib/radar/areas";
import type { TvsDetection } from "@/lib/tvs-marks";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { nearbyFeed } from "../community/nearby-feed";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { ReportMarkIcon } from "../map/layers/report-mark-icon";
import { BesideRadarLayers } from "../map/layers/beside-radar-layer";
import { RadarLayer } from "../map/layers/radar-layer";
import { ReportsLayer } from "../map/layers/reports-layer";
import { StormMarksLayer } from "../map/layers/storm-marks-layer";
import { TvsLayer } from "../map/layers/tvs-layer";
import { useWarningFrame } from "../map/layers/use-warning-frame";
import { UserMarker } from "../map/layers/user-marker";
import { LayerPart } from "../map/layers/layer-part";
import { WarningsLayer } from "../map/layers/warnings-layer";
import { WideViewButton } from "../map/layers/wide-view-button";
import { mapAlive, MapView } from "../map/map-view";
import { Frames, OpenRadar, PlayButton, RadarBar, useScanWords } from "./radar-bar";

const floodTicks = () => import("../map/layers/flood-ticks").then((m) => m.FloodTicks);

/** As Daily's map always opened: the region around the place. */
const ZOOM = 6;
/** The report on the map is about this storm: from the last half hour, and close enough to be on its way or over it. */
const SPOTTER_MS = 30 * 60_000;
const SPOTTER_KM = 40;
const NONE: PostDto[] = [];
const NO_ROTATIONS: TvsDetection[] = [];

/** The place and some 15 km around it, for a view of the storms near it. */
function around({ lat, lon }: LatLon): PolygonalGeometry {
  const y = 15 / 111;
  const x = y / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return { type: "Polygon", coordinates: [[[lon - x, lat - y], [lon + x, lat - y], [lon + x, lat + y], [lon - x, lat + y], [lon - x, lat - y]]] };
}

/** Plays only while it can be seen: scrolled away it stops, and goes on where it was unless the person had stopped it. */
function useInView(loop: RadarLoop) {
  const ref = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const live = useRef(loop);
  const resume = useRef(false);
  useEffect(() => {
    live.current = loop;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => e && setAway(!e.isIntersecting), { rootMargin: "80px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (away) {
      resume.current = live.current.playing;
      if (resume.current) live.current.pause();
    } else if (resume.current) {
      resume.current = false;
      live.current.play();
    }
  }, [away]);
  return ref;
}

/** The map's own credits box, opened from the bar under it. */
function useCredits(map: MlMap | null) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (map) map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.toggle("maplibregl-compact-show", open);
  }, [map, open]);
  return map ? { open, toggle: () => setOpen((o) => !o) } : null;
}

/** The newest report from someone nearby, over the map of a storm, with what backs it up so far. */
function SpotterNote({ post: p, now }: { post: PostDto; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const min = Math.max(0, Math.round((now - p.createdAt) / 60_000));
  const who = t(badgeFor(p.author).name);
  const distance = fmt.distanceKm(p.distanceKm);
  const standing = p.nws ? "Confirmed by NWS" : p.check ? checkLabel(p.check) : null;
  const small = [isGenericPlace(p.place) ? null : p.place, standing && t(standing)].filter(Boolean).map((s) => `${s}. `).join("");
  return (
    <Link
      href="/community"
      {...MAP_OVERLAY}
      className="absolute bottom-[1.125rem] left-5 z-10 hidden w-[21.125rem] max-w-[calc(100%-2.5rem)] grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2.5 rounded-[calc(var(--radius-panel)-4px)] border border-frame-line bg-frame py-[0.6875rem] pr-3.5 pl-3 text-[0.84375rem] leading-[1.125rem] text-frame-ink hover:bg-frame-2 @min-[40rem]:grid print:hidden"
    >
      <span className="[--color-surface-1:var(--color-frame)]">
        <ReportMarkIcon post={p.category} size={24} />
      </span>
      <span className="min-w-0">
        <b className="block font-[650] text-pretty">{min < 1 ? t("{who}, {distance} away, just now", { who, distance }) : t("{who}, {distance} away, {n} min ago", { who, distance, n: min })}</b>
        <span className="line-clamp-3 break-words">{p.body}</span>
        <small className="mt-[3px] block text-[0.78125rem] leading-[1.0625rem] text-frame-ink-2">
          {small}
          {t("Not an official warning.")}
        </small>
      </span>
    </Link>
  );
}

/**
 * Daily's live map with its bar: the national radar as a loop, every warning
 * on the map, and, under a warning, the storms' arrows and the newest report
 * from nearby. It opens on the warning over the place, else on the region.
 * Fills its box.
 */
export default function RadarStage({
  model: m,
  now,
  timeZone,
  storm,
  chips = false,
  spotters,
}: {
  model: OpeningModel;
  now: number;
  timeZone?: PlaceZone;
  /** Under a warning or an approaching storm: arrows, report and the bar in the frame's colours. */
  storm: boolean;
  /** A phone's small map on a quiet day: time and buttons on the map instead of a bar. */
  chips?: boolean;
  /** The newest report from nearby goes on the map: the page shows them (it has asked for them already), and there's room beside the arrows. */
  spotters: boolean;
}) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const setMode = useAppStore((s) => s.setMode);
  const showRotation = useAppStore((s) => s.showRotation);
  const router = useRouter();
  const alerts = useMapAlerts().all;
  const [map, setMap] = useState<MlMap | null>(null);
  const [saver] = useState(dataSaver);
  const still = useMediaQuery(STILL);
  const whole = useRadarLoop({ site: null, product: "N0Q", over: { map, place: loc }, frameCount: 10, speed: 1, crossfade: true, saves: saver, autoplay: !still });
  // The map may reach a radar at its edge: at the place there's none all the same, and no time that says otherwise.
  const seen = useMemo(() => areaAt(loc) !== null, [loc]);
  const loop: RadarLoop = seen ? whole : { ...whole, frames: [], index: 0, playing: false, isLoading: false, unavailable: "nowhere" };
  const painted = useSafeLoop(loop, "reflectivity");
  const box = useInView(loop);
  const credits = useCredits(chips ? null : map);
  const place = useMemo(() => ({ lat: loc.lat, lon: loc.lon }), [loc.lat, loc.lon]);
  const town = useMemo(() => ({ ...place, name: loc.name }), [place, loc.name]);
  // Storms on their way without a warning: just as close, or their dashed arrows would be specks beside the place.
  const near = useMemo(() => (m.lead || !m.marks.length ? null : { id: `storms ${place.lat},${place.lon}`, geometry: around(place) }), [m.lead, m.marks.length, place]);
  const frame = useWarningFrame({ map, alert: m.lead ?? near, place, marks: m.marks, now: m.marksAt, openingZoom: ZOOM, movable: false });
  const radiusKm = useAppStore((s) => s.radiusKm);
  const feed = useFeed(nearbyFeed(loc, radiusKm), spotters && storm);
  const newest = spotters && storm ? feed.data?.pages[0]?.posts.filter((p) => !p.hidden && mayAlert(p, now) && now - p.createdAt < SPOTTER_MS && (p.distanceKm ?? Infinity) <= SPOTTER_KM).sort((a, b) => b.createdAt - a.createdAt)[0] : undefined;
  const posts = useMemo(() => (newest ? [newest] : NONE), [newest]);
  // This page doesn't load every storm cell: the ones that come near the place are what it knows of.
  const showTvs = useAppStore((s) => s.radar.showTvs);
  const safeColors = useAppStore((s) => s.radar.safeColors);
  const rotations = useMemo(() => (showTvs ? m.marks.flatMap(({ cell, tvs, scan }): TvsDetection[] => (cell && tvs && scan ? [{ id: cell, tvs, ...scan }] : [])) : NO_ROTATIONS), [showTvs, m.marks]);
  const open = () => setMode("severe");
  const buttons = useRef<HTMLDivElement>(null);
  // The buttons on the small map cover its lower edge: the place stands in the middle of what is free.
  useEffect(() => {
    if (!map || !chips) return;
    map.setPadding({ top: 0, right: 0, bottom: (buttons.current?.offsetHeight ?? 44) + 4, left: 0 });
    return () => {
      if (mapAlive(map)) map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    };
  }, [map, chips]);
  const words = useScanWords(loop, now, timeZone);

  return (
    <section ref={box} aria-label={t("Radar preview")} className="flex size-full min-w-0 flex-col">
      <div
        className={cn(
          "@container relative min-h-0 flex-1 overflow-hidden bg-surface-2",
          // The bar has the button for the credits; without a bar the map keeps its own.
          !chips && "md:[&_.maplibregl-ctrl-attrib:not(.maplibregl-compact-show)]:hidden md:[&_.maplibregl-ctrl-attrib-button]:hidden",
        )}
      >
        <MapView center={loc} zoom={ZOOM} interactive={false} town={town} onReady={setMap}>
          <BesideRadarLayers loop={painted} opacity={0.8} />
          <RadarLayer {...painted.drawn} opacity={0.8} crisp={false} crossfadeMs={loop.crossfadeMs} onStatus={loop.onStatus} newestOnly={loop.newestOnly} going={loop.going} gray={loop.old?.look === "gray"} />
          <WarningsLayer alerts={alerts} selectedId={null} onSelect={open} />
          <LayerPart load={floodTicks} on={safeColors} props={{ alerts }} />
          {posts.length > 0 && <ReportsLayer posts={posts} now={now} storms={m.marks} rotations={rotations} onSelect={() => router.push("/community")} />}
          <StormMarksLayer marks={m.marks} place={place} now={m.marksAt} area={m.lead?.geometry} avoid={posts} detections={rotations} />
          {rotations.length > 0 && <TvsLayer detections={rotations} marks={m.marks} place={place} onSelect={(id) => showRotation(id)} />}
          <UserMarker lat={loc.lat} lon={loc.lon} storms={m.marks} />
        </MapView>
        {newest && <SpotterNote post={newest} now={now} />}
        {!chips && <WideViewButton view={frame.view} onWide={frame.showWide} onWarning={frame.showWarning} back={near ? t("Storm area") : undefined} className="absolute right-4 bottom-4 z-10 max-md:hidden" />}
        {chips && <Frames loop={loop} now={now} timeZone={timeZone} thin className="absolute inset-x-0 bottom-0 z-10" />}
        {chips && (
          <div ref={buttons} className="pointer-events-none absolute inset-x-2.5 bottom-3 z-10 flex flex-wrap items-center gap-2 [&>*]:pointer-events-auto">
            {/* With more to say while a picture has holes, it wraps in the room it has: the buttons stay where a finger goes for them. */}
            <p {...MAP_OVERLAY} className={cn("mr-auto min-w-min rounded-[var(--radius-control)] bg-surface-1/85 px-1.5 py-0.5 text-[0.84375rem] leading-[1.125rem] text-ink", loop.holes?.size && "grow basis-0")} title={words.source ?? undefined}>
              <b className={cn("font-[650] tabular", !words.none && "whitespace-nowrap")}>{words.time}</b> <span className={cn("text-ink-2", !loop.holes?.size && "whitespace-nowrap")}>{words.age}</span>
              {words.source && <span className="sr-only">, {words.source}</span>}
            </p>
            <div {...MAP_OVERLAY} className="on-frame flex flex-wrap gap-2 bg-transparent!">
              <PlayButton loop={loop} className="size-11 border border-frame-line bg-frame! text-frame-ink!" iconClass="size-5" />
              <OpenRadar onOpen={open} className="h-11 border-frame-line bg-frame! hover:bg-frame-2!" />
            </div>
          </div>
        )}
      </div>
      {!chips && <RadarBar loop={loop} now={now} timeZone={timeZone} onOpen={open} credits={credits} framed={storm} />}
    </section>
  );
}
