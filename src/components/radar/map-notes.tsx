"use client";

import { CircleAlert } from "lucide-react";
import { Fragment, memo, useEffect } from "react";
import { useIntlTimes } from "@/hooks/radar-queries";
import { useCanRecolor } from "@/hooks/use-safe-colors";
import { useFarRadars } from "@/hooks/use-far-radars";
import { useIn48 } from "@/hooks/use-in48";
import { useT } from "@/lib/i18n/use-t";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { isStriped } from "@/lib/radar/frames";
import { lower48InView, MOSAIC_AREAS, seenWell } from "@/lib/radar/areas";
import { farState, INTL_RADARS, intlMinutes, intlRadarsInView, isIntlRadarId } from "@/lib/radar/intl";
import { lookedAt, noRadarSees } from "@/lib/radar/unseen";
import { REACH_KM } from "@/lib/radar/areas";
import { haversineKm } from "@/lib/geo";
import { SCAN_NOTE_ZOOM } from "@/lib/radar/scan-words";
import { surgeShown, wetsRoads } from "@/lib/surge/when";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { untilIn } from "@/lib/weather/view";
import { LayerPart } from "../map/layers/layer-part";
import { floodKey } from "./flood-code";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { ToldOnce, type OnceNote } from "../ui/told-once";
import { useLoop } from "./loop-context";
import { NextHour } from "./next-hour-parts";
import type { RadarData } from "./use-radar-data";
import { OwnMapLine } from "./own-map-parts";

/** With very large text it would cover the little map there is. */
const NOTE = "overlay flex items-start gap-2 px-3 py-2 text-[min(0.75rem,16px)] leading-[1.33] text-ink-2";

const sickRadarNote = () => import("./sick-radar-note").then((m) => m.SickRadarNote);
const outlookLegend = () => import("./outlook-legend").then((m) => m.OutlookLegend);
const snowLegend = () => import("./snow-legend").then((m) => m.SnowLegend);
/** Nothing of its own to say once the satellite map's code is here (radar-map draws with it): only that it's late or didn't come. */
const photosThere = () => import("../map/layers/satellite-map-layer").then(() => () => null);
/** The same of the layers in ./few-parts, and of lightning and reports beside them: without a word a map that has none of them would read as "nothing here". */
const fewThere = () => Promise.all([import("./few-parts"), import("./feed-marks")]).then(() => () => null);
/** Of lightning and reports alone, which most have on. Not before there is a map (`bbox`): asked for here, they would take a slow line away from it. */
const marksThere = () => import("./feed-marks").then(() => () => null);
/** What only a close look needs. */
const scanNote = () => import("./scan-note").then((m) => m.ScanNote);
const groundNote = () => import("./scan-note").then((m) => m.GroundNote);
const waveLegend = () => import("./wave-legend").then((m) => m.WaveLegend);
/** It says which day the map shows, and leads back to now: <LayerPart> asks for it again until it's there, or offers to reload once the server has it no more. */
export const archiveStrip = () => import("./archive-strip").then((m) => m.ArchiveStrip);
const modelFieldBar = () => import("./model-field-parts").then((m) => m.ModelFieldBar);

/** A translated template with React nodes in its `{placeholders}` (styled text inside a sentence). */
function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((s, i) => (i % 2 ? <Fragment key={i}>{parts[s] ?? `{${s}}`}</Fragment> : s));
}

/** What the flood zones' patterns mean (flood-key), for who has them on. */
export function FloodZonesKey(props: { data: RadarData; variant?: "card" | "line" | "key" }) {
  const t = useT();
  const says = { loading: t("Loading flood zones"), failed: t("Flood zones didn't load. Trying again."), card: props.variant === "line" ? undefined : "overlay px-2.5 py-2" };
  return <LayerPart load={floodKey} on={props.data.layers.showFlood} props={props} says={says} />;
}

const lostNote = () => import("./few-parts").then((m) => m.LostNote);
const noScans = () => import("./few-parts").then((m) => m.NoScans);
const surgeKey = () => import("./few-parts").then((m) => m.SurgeKey);

/** What the storm surge map's colors mean (surge-key), while there is one: not before the map itself (`bbox`). */
export function SurgeMapKey({ data: d, variant }: { data: RadarData; variant?: "card" | "line" | "key" }) {
  const t = useT();
  const kind = d.archived ? "off" : surgeShown(d.layers.surge, d.alerts.all);
  const says = { loading: t("Loading the map key"), failed: t("The map key couldn't load. Trying again."), card: variant === "line" ? undefined : "overlay px-2.5 py-2" };
  return <LayerPart load={surgeKey} on={!!d.bbox && kind !== "off"} urgent props={{ data: d, kind, variant }} says={says} />;
}

const unseenNote = () => import("./few-parts").then((m) => m.UnseenNote);

const cloudsKey = () => import("./few-parts").then((m) => m.CloudsKey);
/** What the satellite's grays mean. */
export const CloudsKey = ({ data: d }: { data: RadarData }) => <LayerPart load={cloudsKey} on={d.layers.satellite !== "off"} props={{ band: d.layers.satellite }} />;

const roadsNote = () => import("./few-parts").then((m) => m.RoadsNote);
/** That not every road that floods is marked. Those marks are on the map, so not before there is one (`bbox`). */
export const RoadsNote = ({ data: d, variant }: { data: RadarData; variant?: "card" | "line" | "key" }) => <LayerPart load={roadsNote} on={!!d.bbox && !d.archived && d.alerts.all.some(wetsRoads)} props={{ variant }} />;

/** The outlook's and the snow map's own legends, while those layers are on: few have them on. */
export function LayerLegends({ data: d }: { data: RadarData }) {
  const t = useT();
  const { layers, radar, archived, outlook, loc } = d;
  const says = { loading: t("Loading the map key"), failed: t("The map key couldn't load. Trying again."), card: "overlay px-2.5 py-2" };
  const outside = useIn48(loc) === false;
  return (
    <>
      {layers.showOutlook && (outlook.data?.features.length ?? 0) > 0 && <LayerPart load={outlookLegend} props={{ kind: radar.outlookKind, features: outlook.data?.features ?? [], outside }} says={says} />}
      {layers.showNextHour && <NextHour as="legend" data={d} />}
      {!archived && radar.snow !== "off" && <LayerPart load={snowLegend} props={{ map: radar.snow, threshold: radar.snowThreshold, outside }} says={says} />}
    </>
  );
}

/** The map has one of NOAA's pictures, or is getting it. */
const hasOurs = (loop: ReturnType<typeof useLoop>["loop"]) => !loop.foreign && (!!loop.area || loop.frames.length > 0);

/** Other countries' radar on the part of the map in view. */
const abroadIn = (b: RadarData["bbox"]) => intlRadarsInView(b && [b.west, b.south, b.east, b.north]);

/** Where the map has no radar, or not all of it: an empty map mustn't pass for dry weather. */
function CoverageNote({ data: d, brief }: { data: RadarData; /** A phone under a warning: the map there is has to show it. */ brief: boolean }) {
  const t = useT();
  const { loop } = useLoop();
  const { loc, bbox, placeName } = d;
  const at = [loc.lon, loc.lat, loc.lon, loc.lat] as const;
  // Dragged away from the place, the middle of the map is what is looked at: a corner with radar says nothing of it.
  const { inView, eye } = lookedAt(loc, bbox);
  const unseen = noRadarSees(eye, d.layers.intlRadar);
  const { site } = d.product;
  const known = useFarRadars(d.layers.intlRadar && bbox ? [bbox.west, bbox.south, bbox.east, bbox.north] : null);
  // Another radar's picture is on the map: then one that's missing from abroad isn't "the radar here".
  const drawn = hasOurs(loop);
  const nowhere = known === "here" && (loop.unavailable === "nowhere" || (!loop.unavailable && !loop.isLoading && !!bbox && unseen));
  // One radar was picked, and what is looked at lies past its picture.
  const past = !nowhere && !loop.unavailable && !!site && !!bbox && haversineKm(site, eye) > REACH_KM;
  const blind = nowhere || past;
  const far = loop.area && inView && !blind && !seenWell(loc) && !(d.layers.intlRadar && intlRadarsInView(at).length > 0);
  const list = (names: string[]) => new Intl.ListFormat(t.locale).format(names.map((n) => t(n)));
  const names = (ids: readonly (keyof typeof MOSAIC_AREAS)[]) => list(ids.map((id) => MOSAIC_AREAS[id].name));
  // Only other countries' radar here, and none of it is in.
  const abroad = loop.foreign ? abroadIn(bbox) : [];
  const lists = useIntlTimes(abroad.map((r) => r.id), intlMinutes(loop.drawn.frames.map((f) => (f.forecast ? Number.NaN : f.time))));
  const abroadFailed = abroad.length > 0 && lists.every((q) => q.isError || (q.isSuccess && !q.data.times.length));
  // Where the browser can't repaint pictures, the layer leaves Canada's out (intl-radar-layer).
  const canRecolor = useCanRecolor();
  const unpainted = !canRecolor && d.layers.intlRadar ? abroadIn(bbox).filter((r) => r.beyondNoaa) : [];
  /** What one picture of the loop can't show. `about`: which of these it is, whatever its words. `ear`: for who can't see the stripes. */
  const lacks = (f: (typeof loop.frames)[number] | undefined): (OnceNote & { ear?: string }) | null => {
    // The model ends near the border; our estimate goes as far as NOAA's radar.
    const inCanada = !f?.nowcast && loop.area === "conus" && inView && !lower48InView(at);
    // Our estimate has all but those it couldn't work out; the model has the lower 48 only.
    const left = f?.nowcast ? loop.without : f?.forecast ? [...loop.beside.map((b) => b.id), ...(inCanada ? ["eccc"] : [])] : [];
    const others = left.flatMap((id) => (id in MOSAIC_AREAS ? [MOSAIC_AREAS[id as keyof typeof MOSAIC_AREAS].name] : isIntlRadarId(id) ? [INTL_RADARS[id].country] : []));
    if (others.length) return { about: `left ${others.join()}`, text: t("The forecast on the map leaves out {places}.", { places: list(others) }) };
    if (f?.forecast && !f.nowcast && loop.pastNoaa) return { about: "edge", text: t("Past the edge of NOAA's radar the map has no forecast.") };
    return isStriped(f) ? { about: "striped", text: brief ? t("Striped: unknown. It may rain.") : t("Striped: what moves in there comes from beyond what the radar shows. It may rain."), ear: t("Part of the estimate is unknown. It may rain there.") } : null;
  };
  const short = t("No radar here. It may rain.");
  const text =
    known !== "here" && !drawn
      ? known === "failed" ? t("The radar here can't be shown right now.") : t("Loading radar")
      :
    // What isn't in the archive says nothing of the weather then.
    loop.unavailable === "no-archive" || (blind && d.archived)
        ? t("The radar archive has the lower 48 states only.")
        : blind
          ? short
          : far
            ? t("The nearest radar is too far from {place} to see most of the rain there.", { place: placeName })
          : abroadFailed
            ? t("The radar for {places} couldn't be loaded.", { places: list(abroad.map((r) => r.country)) })
          : unpainted.length
            ? t("The radar for {places} couldn't be loaded.", { places: list(unpainted.map((r) => r.country)) })
          : loop.missing.length
            ? t("The radar for {places} couldn't be loaded.", { places: names(loop.missing) })
          // Which countries they'd be is in the file that didn't come. (Canada's own note says it for Canada.)
          : known === "failed" && farState() === "failed" && !abroadIn(bbox).length
            ? t("Other countries' radar couldn't be loaded.")
            : null;
  const seen = text ?? lacks(loop.frames[loop.index])?.text;
  // These come and go with the pictures. Spoken where they stand they'd be heard again on every pass of the loop, also
  // under a tornado warning: a screen reader is told once, by the whole loop.
  const told = text ? [] : [...new Map(loop.frames.flatMap((f) => lacks(f) ?? []).map((n) => [n.about, { about: `${n.about} ${loc.lat},${loc.lon}`, text: n.ear ?? n.text }])).values()];
  return (
    <>
      <ToldOnce notes={told} />
      {seen && !(blind && !brief && !d.archived) && (
        // Under a warning with very large text, on the smallest phones and held sideways, no room is left beside the place: then it's only read out.
        <p role={text ? "status" : undefined} className={cn(NOTE, brief && "max-[15rem]:px-[10px] max-[15rem]:py-[6px] max-[11rem]:sr-only [@media(max-height:13.5rem)]:sr-only")}>
          <CircleAlert className={cn("mt-px size-3.5 shrink-0 text-caution", brief && "max-[15rem]:hidden")} aria-hidden />
          <span>{seen}</span>
        </p>
      )}
      <LayerPart
        load={unseenNote}
        on={!brief && !d.archived && !!(blind || far)}
        props={{ data: d, eye, far: !!far, past, none: !!loop.unavailable }}
        says={blind ? { loading: short, failed: short, card: "overlay px-2.5 py-2" } : undefined}
      />
    </>
  );
}

/** Comes in one file with the other countries' pictures: when that can't be had, this says so. */
const abroadNote = () => import("../map/layers/intl-radar-part").then((m) => m.OwnRadarNote);

const HOUR_MS = 3_600_000;
/** What the loop can't show, which satellite picture is on, and what of the clouds and the lightning didn't come. These follow the loop. */
function LoopNotes({ data: d, legends, led }: { data: RadarData; legends: boolean; led: boolean }) {
  const t = useT();
  const { loop, said } = useLoop();
  const { product, layers, timeZone, setRadar } = d;
  const { site, isSite, productCode } = product;
  // A phone's map under a warning has to show the place (as ./lost-note does). Pictures from before are told with their time.
  const phoneLed = !legends && led;
  const short = phoneLed && !loop.old;
  // With the first picture that comes, that note takes over from the one that there's none: without a gap, so its file is there by then.
  const none = loop.unavailable === "failed";
  useEffect(() => {
    if (none) lostNote().catch(() => {});
  }, [none]);
  const hours = Math.round((loop.frames[loop.liveCount - 1]?.time ?? 0) / HOUR_MS - (loop.frames[0]?.time ?? 0) / HOUR_MS);
  return (
    <>
      {said.satellite}
      {said.lightning}
      {layers.ownMap && !OWN_MAP_HIDDEN && !loop.unavailable && !loop.foreign && <OwnMapLine now={d.now} caption={!legends} />}
      {site && <LayerPart load={sickRadarNote} props={{ icao: site.icao, alerts: d.alerts, brief: phoneLed, setRadar }} />}
      <CoverageNote data={d} brief={phoneLed} />
      <LayerPart
        load={abroadNote}
        on={layers.intlRadar && !d.archived && abroadIn(d.bbox).length > 0}
        props={{ data: d }}
        says={{
          loading: hasOurs(loop) ? "" : t("Loading radar"),
          failed: t("The radar for {places} couldn't be loaded.", { places: new Intl.ListFormat(t.locale).format(abroadIn(d.bbox).map((r) => t(r.country))) }),
          card: NOTE,
        }}
      />
      {d.cellsOld != null && (
        <p role="status" className={NOTE}>
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          <span>{t("The list of storms is from {time}, too old to show where they are now.", { time: untilIn(timeZone, d.cellsOld, d.now, t) })}</span>
        </p>
      )}
      {loop.newestOnly && !loop.offline && !loop.lost && loop.liveCount > 1 && (
        <p role="status" className="overlay px-2.5 py-1 text-xs text-ink-2">
          {loop.going >= 0 ? t("Loading radar") : hours > 1 ? t("Data saver: press Play to load the last {n} hours.", { n: hours }) : t("Data saver: press Play to load the last hour.")}
        </p>
      )}
      {(loop.lost ?? loop.bare) && !loop.offline && <LayerPart load={lostNote} props={{ frame: (loop.lost ?? loop.bare)!, part: loop.part, led: phoneLed }} />}
      {(loop.offline || loop.old) && loop.liveCount > 0 && (
        <p role="status" className={NOTE}>
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          <span>{loop.old ? loop.old.words(d.now, t) : t("No connection for the radar")}</span>
        </p>
      )}
      {loop.unavailable === "offline" || loop.unavailable === "failed" ? (
        <p role="status" className={cn(NOTE, short && "-translate-y-(--foot-under,0px) py-1")}>
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          {short && <span aria-hidden>{t("Radar pictures missing")}</span>}
          <span className={cn(short && "sr-only")}>{loop.unavailable === "failed" ? t("The radar pictures couldn't be loaded. Trying again automatically.") : loop.old ? loop.old.words(d.now, t) : t("No connection: the radar pictures can't be loaded.")}</span>
        </p>
      ) : loop.error ? (
        <p role="status" className={NOTE}>
          <CircleAlert className="mt-px size-3.5 shrink-0 text-nogo" aria-hidden />
          <span>
            {rich(t("Radar index unavailable for {product}. Try another product or site."), {
              product: (
                <span className="font-mono">
                  {site?.icao ?? t("mosaic")} {productCode}
                </span>
              ),
            })}
          </span>
        </p>
      ) : isSite && site && !loop.isLoading && loop.frames.length === 0 ? (
        <LayerPart load={noScans} props={{ icao: site.icao, setRadar }} />
      ) : null}
    </>
  );
}

/**
 * What belongs to layers that are on, stacked at the foot of the map: legends, the wave and model forecasts' own hour
 * sliders, the archive's date with its steps, and what couldn't be shown.
 */
export const MapNotes = memo(function MapNotes({ data: d, legends, calm = false, led = false, onPickDate, className }: { data: RadarData; /** The outlook's and snow's legends here (phones have them in the Key). */ legends: boolean; /** The map leaves the forecasts' layers out (a red warning on a phone), so their sliders go too. */ calm?: boolean; /** A warning for the place, or a storm on its way: a phone's map has to show both, so the notes on it are short. */ led?: boolean; onPickDate: () => void; className?: string }) {
  const t = useT();
  const { layers, timeZone, waves, model } = d;
  const drawn = useDrawStore((s) => s.open || s.shapes.length > 0);
  const few = drawn || layers.showOutlook || layers.satellite !== "off" || layers.showAviation || layers.showAutoOutlook || (!calm && layers.showWaves) || (!d.archived && !calm && d.radar.snow !== "off");
  const fewComing = (card?: string) => <LayerPart key={+few} load={few ? fewThere : marksThere} on={few || (!!d.bbox && (layers.showLightning || layers.showStormReports || layers.showReports))} props={{}} says={{ loading: t("Loading map layers"), failed: t("Some layers of the map didn't load. Trying again."), card }} />;
  // Asked again with every move of the map, which changes `d`.
  const streets = (brief = false) => <LayerPart load={scanNote} on={(d.zoom() ?? 0) >= SCAN_NOTE_ZOOM} props={{ data: d, brief }} />;
  const ground = (brief = false) => <LayerPart load={groundNote} on={d.radar.satelliteMap} props={{ data: d, brief }} />;
  const photos = (card?: string) => <LayerPart load={photosThere} on={d.radar.satelliteMap} props={{}} says={{ loading: t("Loading satellite photos"), failed: t("Satellite photos didn't load. Trying again."), card }} />;
  return (
    <div
      {...MAP_OVERLAY}
      data-chrome
      data-map-notes
      className={cn("on-frame map-cards pointer-events-none flex min-w-0 flex-col items-start gap-2 empty:hidden [&>*]:pointer-events-auto [&>*]:max-w-full [&>.overlay]:rounded-[9px]", className)}
    >
      {legends && <LayerLegends data={d} />}
      {legends ? (
        <>
          <SurgeMapKey data={d} />
          <RoadsNote data={d} />
          <FloodZonesKey data={d} />
          {photos("overlay px-2.5 py-2")}
          {fewComing("overlay px-2.5 py-2")}
          {ground()}
          {streets()}
        </>
      ) : (
        // A phone's map is small: one box, a line each, and with large text the flood zones' words stay on top.
        <div className="overlay max-h-[24svh] overflow-y-auto px-2 py-1 text-[0.6875rem] leading-[1.35] text-ink-2 tabular empty:hidden">
          <RoadsNote data={d} variant="line" />
          {!calm && <SurgeMapKey data={d} variant="line" />}
          {!calm && <FloodZonesKey data={d} variant="line" />}
          {streets(true)}
          {photos()}
          {fewComing()}
          {ground(true)}
          {!calm && layers.showNextHour && <NextHour as="line" data={d} />}
        </div>
      )}
      <LoopNotes data={d} legends={legends} led={led} />
      {!calm && layers.showWaves && <LayerPart load={waveLegend} props={{ grid: waves.data, hour: d.waveHour, onHour: d.setWaveHour, pending: waves.isLoading, error: waves.error, timeZone }} says={{ loading: t("Loading"), failed: t("The wave forecast couldn't load. Trying again."), card: "overlay px-2.5 py-2" }} />}
      {!calm && layers.modelField !== "off" && <LayerPart load={modelFieldBar} props={{ field: layers.modelField, model, timeZone }} says={{ loading: t("Loading"), failed: t("The model map couldn't load. Trying again."), card: "overlay px-2.5 py-2" }} />}
      <LayerPart load={archiveStrip} on={d.archived} props={{ timeZone, onPick: onPickDate, className: "w-full max-w-sm" }} says={{ loading: t("Radar archive"), failed: t("Radar archive"), card: "overlay px-2.5 py-2" }} />
    </div>
  );
});
