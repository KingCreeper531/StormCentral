"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useListOld } from "@/hooks/use-list-old";
import { NONE_MS } from "@/lib/none";
import { tellsNone } from "@/lib/none-told";
import { useCallback, useMemo, useState } from "react";
import { useCanadaWarnings, useLocalAlerts } from "@/hooks/queries";
import { useOutlook } from "@/hooks/use-outlook";
import { useChasers, useChaserStreams, useRadarProducts, useReportsInView, useStormReports, useTropical, useTyphoons } from "@/hooks/radar-queries";
import type { AutoOutlookState } from "@/hooks/use-auto-outlook";
import type { NextHourState } from "@/hooks/use-next-hour";
import { useAviationAdvisories, useAviationMetars } from "@/hooks/use-aviation";
import { useLiveCells } from "@/hooks/use-live-cells";
import { useHere, useMapAlerts } from "@/hooks/use-map-alerts";
import type { NowcastMap } from "@/hooks/use-nowcast";
import { useBuoys, useWaveGrid } from "@/hooks/use-marine";
import { useNow } from "@/hooks/use-now";
import { usePlaceUnknown } from "@/hooks/use-place-unknown";
import { usePlaceZone } from "@/hooks/use-place-zone";
import { useOutlineHere } from "@/hooks/use-in48";
import type { RadarLoopOptions } from "@/hooks/use-radar-loop";
import { useWebcams } from "@/hooks/use-webcams";
import { allAsked, neighboursInReach } from "@/lib/abroad";
import { nearAlerts } from "@/lib/near-alerts";
import { warnedByCanada } from "@/lib/canada";
import { inEffect } from "@/lib/alerts";
import { reportsInAlert, type AlertReports } from "@/lib/alert-reports";
import type { WeatherAlert } from "@/lib/api/types";
import { canadaWarnings } from "@/lib/broadcast/warnings";
import { liveFor, liveIndex, type LiveChaserStream } from "@/lib/chaser-streams";
import { MAX_VIEW_POSTS } from "@/lib/community";
import { dataSaver } from "@/lib/connection";
import type { BBox, LatLon } from "@/lib/geo";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { useT } from "@/lib/i18n/use-t";
import { boxAround, holdsBox, LSR_HOURS, nearbyReports } from "@/lib/nearby-reports";
import { MODEL_OFF } from "@/lib/model-fields/state";
import { checkedLine, FRESH_MS } from "@/lib/opening";
import { knownAt, OLD_MS } from "@/lib/warnings-age";
import { iemSiteId } from "@/lib/radar/frames";
import { FAMILIES, familiesAvailable, resolveTilts, siteProducts } from "@/lib/radar/products";
import { noRadarSees } from "@/lib/radar/unseen";
import { getSite, nearestSites } from "@/lib/radar/site-utils";
import { tvsCells } from "@/lib/tvs-marks";
import { useAppStore, type RadarSettings } from "@/store/app-store";
import type { BroadcastSigns } from "@/store/broadcast-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { useSickNow } from "@/store/sick-radar-store";
import { mapAlive } from "../map/map-context";
import { trueTime } from "@/lib/feeds/true-time";
import { advisoryStands } from "@/lib/feeds/typhoons-parse";
import { inTyphoonWaters } from "@/lib/radar/beyond";
import type { RankedAlert } from "./alert-list";

const NO_ALERTS: WeatherAlert[] = [];

const NEXT_HOUR_OFF: NextHourState = { status: "off", map: null };
const AUTO_OFF: AutoOutlookState = { status: "off", outlook: null, areas: [] };
const AUTO_COMING: AutoOutlookState = { ...AUTO_OFF, status: "loading" };

/** What an archived moment doesn't have: only the national mosaic, warnings and storm reports go back. */
const NOT_ARCHIVED = {
  satellite: "off",
  showOutlook: false,
  showAutoOutlook: false,
  showNextHour: false,
  showReports: false,
  showCells: false,
  showTvs: false,
  showTropical: false,
  showChasers: false,
  showCams: false,
  showBuoys: false,
  showWaves: false,
  showAviation: false,
  showLightning: false,
  showSites: false,
  intlRadar: false,
  modelField: "off",
} as const;

/** The switches Broadcast mode has of its own for the map's small signs: it hands them in, so that Radar starts without its settings. */
export interface AirSigns {
  signs: BroadcastSigns;
  setSigns: (patch: Partial<BroadcastSigns>) => void;
}

/** The radar's settings and their setter. On air, Broadcast mode's own switches stand in for the radar page's. */
function useRadarSettings(air: AirSigns | undefined): { radar: RadarSettings; setRadar: (patch: Partial<RadarSettings>) => void } {
  const own = useAppStore((s) => s.radar);
  const setOwn = useAppStore((s) => s.setRadar);
  const { signs, setSigns } = air ?? {};
  const radar = useMemo(() => (signs ? { ...own, ...signs } : own), [own, signs]);
  const setRadar = useCallback(
    (patch: Partial<RadarSettings>) => {
      if (!signs || !setSigns) return setOwn(patch);
      const mine = Object.entries(patch).filter(([k]) => k in signs);
      if (mine.length) setSigns(Object.fromEntries(mine));
      const rest = Object.entries(patch).filter(([k]) => !(k in signs));
      if (rest.length) setOwn(Object.fromEntries(rest), true);
    },
    [setOwn, setSigns, signs],
  );
  return { radar, setRadar };
}

/** Whether the map draws warnings. The radar shows the spotters' without the NWS's; on air "NWS warnings" off leaves only the one that leads. */
export const warningsDrawn = (radar: RadarSettings, onAir: boolean) => radar.showWarnings || (!onAir && radar.showSpotterWarnings);

/** The storm reports inside a warning; a list of warnings asks for each one more than once. */
function reportLookup(reports: StormReport[], now: number): (a: WeatherAlert) => AlertReports {
  const cache = new Map<string, AlertReports>();
  return (a) => {
    let r = cache.get(a.id);
    if (!r) cache.set(a.id, (r = reportsInAlert(a, reports, now)));
    return r;
  };
}

/** Posts this old are asked for again (useReportsInView). */
const POSTS_MS = 2 * 60_000;

/**
 * The spotters' posts in view, and the ones near the place: the list keeps those while the map looks somewhere else.
 * With the place's surroundings in view the first answer has them all, and there's no second request every time.
 */
function usePosts(bbox: BBox | null, loc: LatLon, radiusKm: number, on: boolean, now: number) {
  const home = useMemo(() => boxAround(loc, radiusKm), [loc, radiusKm]);
  const inView = useReportsInView(bbox, on);
  const both = !!bbox && holdsBox(bbox, home) && (inView.data?.length ?? 0) < MAX_VIEW_POSTS;
  const own = useReportsInView(home, on && !both);
  // Just back from somewhere else, the view still has that place's posts.
  const near = both && !(inView.isPlaceholderData && now - trueTime(own.dataUpdatedAt) < POSTS_MS) ? inView : own;
  return { inView, near };
}

/** As far as a radar sees at all. */
const REACH_KM = 460;

/** Which radar and product the loop shows, from the settings and what the radars actually have. */
function useProduct(archived: boolean) {
  const loc = useAppStore((s) => s.location);
  const radar = useAppStore((s) => s.radar);
  // The archive has no single-site tiles (Professional mode has the radars' own volumes).
  const nearest = useMemo(() => nearestSites(loc, 1)[0]!, [loc]);
  // At Pago Pago the nearest is Hawaii's: its picture alone would be an empty map. One the person picked is theirs to see.
  const farOff = !getSite(radar.site) && nearest.distanceKm > REACH_KM;
  const isSite = radar.source === "site" && !archived && !farOff;
  // What the site (or, on the mosaic, the one a product button switches to: the person's own choice, else the nearest) actually has.
  const productSite = useMemo(() => getSite(radar.site) ?? nearest, [radar.site, nearest]);
  const site = isSite ? productSite : null;
  const products = useRadarProducts(iemSiteId(productSite.icao));
  const available = useMemo(() => siteProducts(productSite.icao, products.data?.products), [productSite.icao, products.data]);
  // A saved product the site no longer has (dual-pol that IEM stopped publishing) falls back to reflectivity.
  const radarFamily = familiesAvailable(available).includes(radar.family) ? radar.family : "reflectivity";
  const tilts = isSite ? resolveTilts(radarFamily, available) : [];
  const tilt = tilts.find((x) => x.prefix === radar.tilt) ?? tilts[0];
  return {
    isSite,
    site,
    /** The radar the other products switch to from the national mosaic. */
    productSite,
    /** None of the U.S. radars reaches the place, and none was picked. */
    farOff,
    /** Nor does any other country's on the map. */
    unseen: farOff && noRadarSees(loc, radar.intlRadar),
    available,
    family: isSite ? radarFamily : ("reflectivity" as const),
    productCode: isSite ? (tilt?.code ?? `N0${FAMILIES[radarFamily].letters[0]}`) : "N0Q",
  };
}

/**
 * Everything the radar page shows except the loop itself: the settings as they apply right now, the product, the
 * warnings, and each overlay's data. Nothing here changes from one radar frame to the next.
 */
export function useRadarData({ map, early = null, chasersOpen, onAir = false, signs, later = true }: { map: MlMap | null; /** What says what's in view before the map is ready. */ early?: NowcastMap | null; /** The Chasers tab is showing. */ chasersOpen: boolean; /** Broadcast mode. */ onAir?: boolean; signs?: AirSigns; /** The model's hours have a place on the time bar. */ later?: boolean }) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const { radar, setRadar } = useRadarSettings(signs);
  const radiusKm = useAppStore((s) => s.radiusKm);
  const placeName = loc.name === "My location" ? t(loc.name) : loc.name;
  // Looking back at the archive: that moment stands in for now everywhere on this page.
  const archiveAt = useAppStore((s) => s.archiveAt);
  const archived = archiveAt != null;
  const liveNow = useNow(30_000);
  const now = archiveAt ?? liveNow;
  /** The settings with what the archive doesn't have switched off. */
  const layers = useMemo(() => (archived ? { ...radar, ...NOT_ARCHIVED } : radar), [archived, radar]);
  // Times read in the selected location's zone, like the rest of the app. While that isn't known (null) they are the
  // device's, and say so.
  const warningZone = usePlaceZone();
  const timeZone = warningZone;
  const [bbox, setBbox] = useState<BBox | null>(null);

  const product = useProduct(archived);
  // Hills carried an hour ahead would look like storms on their way.
  const found = useSickNow((s) => s.radar);
  const sick = found && found.icao === product.site?.icao ? found : null;
  const in3d = useMapStyleStore((s) => s.style.terrain3d);
  const [saver] = useState(dataSaver);
  const loopOptions: RadarLoopOptions = {
    site: product.site?.icao ?? null,
    product: product.productCode,
    over: { map: map ?? early, place: loc, intl: layers.intlRadar },
    frameCount: radar.frames,
    speed: radar.speed,
    // In 3D every step of a fade paints the whole ground anew: there one scan takes the other's place at once.
    crossfade: radar.crossfade && !in3d,
    futureHours: later && radar.future && !product.isSite ? 6 : 0,
    historyMinutes: radar.history === "4h" ? 240 : radar.history === "2h" ? 120 : 0,
    // Extrapolating velocity or dual-pol means nothing: reflectivity only.
    nowcast: { map, enabled: radar.nowcast && product.family === "reflectivity" && !sick?.now, leaveOut: sick?.scans },
    archiveEnd: archiveAt,
    // Paused on air: viewers keep the scan the presenter talks about.
    stays: onAir,
    saves: saver && !archived && !onAir,
  };

  // ── Warnings ──────────────────────────────────────────────────────────────
  // Storm-based warnings plus the watches, advisories, discussions… picked in the layer settings.
  const { national, warnings, drawn: holding, noOutline, lacking, warningsFailed: nationalFailed, warningsOld, hazards, listed, isOver, list, hazardsFailed, spotter, all: mapAlerts } = useMapAlerts(undefined, onAir);
  const local = useLocalAlerts();
  const { here, answered } = useHere(local);
  // An empty list then means "unknown", not "none".
  const placeUnknown = usePlaceUnknown(local, answered, liveNow);
  const warningsFailed = nationalFailed || (!archived && placeUnknown);
  // The place's own list has what the national one can't place: warnings for a whole county or zone.
  const localOld = useListOld(local, liveNow);
  const warningsLoading = !national.data || warningsOld || (!archived && (!answered || localOld));
  // The location's own zone alerts are today's. The national list is asked for more often: what an update in it names is over.
  const localAlerts = useMemo(() => {
    const replaced = new Set(national.data?.alerts.flatMap((a) => a.references ?? []));
    return archived ? [] : inEffect(here, liveNow).filter((a) => !replaced.has(a.id));
  }, [archived, here, liveNow, national.data]);
  // Near the border Canada's own list belongs to what's nearby: the NWS warns for the US only.
  const outline = useOutlineHere();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out again once the outline is here
  const reach = useMemo(() => neighboursInReach(loc, radiusKm), [loc, radiusKm, outline]);
  const canadaList = useCanadaWarnings(reach.canada && !archived);
  const canadian = useMemo(() => (archived ? NO_ALERTS : inEffect(canadaList.data?.alerts ?? NO_ALERTS, liveNow)), [archived, canadaList.data, liveNow]);
  // Where neither the NWS nor Canada warns (Bermuda, Berlin) no list says anything of the place.
  const abroad = !archived && local.data?.covered === false;
  const nobody = abroad && !warnedByCanada(loc, warningZone);
  const canadaAt = trueTime(canadaList.data?.kept?.eccc ?? canadaList.dataUpdatedAt);
  const canadaKnown = canadaList.data?.failed.length === 0 && !canadaList.data.unsure && liveNow - canadaAt <= FRESH_MS;
  // "None" is as old as the oldest of the lists it goes by: from two minutes on it says so, in Daily's words. Of one that never came (0) there's no age.
  const checkedAt = (nws: number) => {
    const at = trueTime(nws);
    const canadas = reach.canada && canadaKnown && canadaAt < at;
    const since = canadas ? canadaAt : at;
    return !archived && nws > 0 && liveNow - since >= OLD_MS && checkedLine(since, { t, now: liveNow }, canadas ? "Environment Canada" : undefined);
  };
  const allChecked = checkedAt(knownAt(national));
  const checked = checkedAt(Math.min(knownAt(national), knownAt(local)));
  const asked = archived || (!nobody && allAsked(reach, canadaKnown));
  // For "all": Canada's storms (and what it warns of in red) with the US's, where Canada is in reach.
  const canada = useMemo(() => (reach.canada && !archived ? { alerts: canadian, storms: canadaWarnings(canadian, liveNow), known: canadaKnown } : null), [reach.canada, archived, canadian, liveNow, canadaKnown]);
  const ranked = useMemo<RankedAlert[]>(() => nearAlerts([...warnings, ...canadian], localAlerts, loc, radiusKm), [warnings, canadian, localAlerts, loc, radiusKm]);
  const allAlerts = useMemo(() => {
    const drawn = [...warnings, ...localAlerts, ...noOutline.filter((a) => !localAlerts.some((b) => b.id === a.id)), ...hazards, ...spotter];
    const have = new Set(drawn.map((a) => a.id));
    return [...drawn, ...canadian.filter((a) => !have.has(a.id))];
  }, [warnings, noOutline, localAlerts, hazards, spotter, canadian]);

  // ── Overlays ──────────────────────────────────────────────────────────────
  const outlook = useOutlook(layers.showOutlook, radar.outlookKind);
  // Got by layer-feeds, whose code comes with the switch. An experiment has no place in the live picture.
  const [autoSaid, setAutoOutlook] = useState<AutoOutlookState | null>(null);
  const autoOutlook = layers.showAutoOutlook && !onAir ? (autoSaid ?? AUTO_COMING) : AUTO_OFF;
  // The part of the map that draws it loads it and says what may be shown (next-hour-map).
  const [nextHour, setNextHour] = useState<NextHourState>(NEXT_HOUR_OFF);
  // Also feeds the spotter reports shown on each warning.
  const lsr = useStormReports(true, LSR_HOURS, archiveAt);
  const lsrList = useMemo(() => lsr.data?.reports ?? [], [lsr.data]);
  const { inView: posts, near: nearPosts } = usePosts(bbox, loc, radiusKm, layers.showReports, liveNow);
  const postList = useMemo(() => posts.data ?? [], [posts.data]);
  const nearby = useMemo(
    () => nearbyReports(layers.showStormReports ? lsrList : [], layers.showReports ? (nearPosts.data ?? []) : [], loc, { radiusKm, now, hours: LSR_HOURS }),
    [layers.showStormReports, layers.showReports, lsrList, nearPosts.data, loc, radiusKm, now],
  );
  const { query: cells, cells: drawnCells, known: allCells, old: cellsOld } = useLiveCells(layers.showCells || layers.showTvs);
  // What the map shows of them: every cell, or only the detected rotations.
  const cellList = useMemo(() => (layers.showCells ? drawnCells : tvsCells(drawnCells)), [layers.showCells, drawnCells]);
  const tropical = useTropical(layers.showTropical);
  // Past 180° the storms are the National Weather Service's in Guam.
  const west = inTyphoonWaters(loc) || (!!bbox && inTyphoonWaters({ lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 }));
  const typhoons = useTyphoons(layers.showTropical && west);
  const tenMinutes = Math.floor(liveNow / 600_000) * 600_000;
  const storms = useMemo(() => {
    const known = tropical.data?.storms ?? [];
    // One that crosses the line can be in both: there with a forecast.
    const names = new Set(known.map((s) => s.name.toLowerCase()));
    return [...known, ...(west ? (typhoons.data?.storms ?? []) : []).filter((s) => !names.has(s.name.toLowerCase()) && advisoryStands(s, tenMinutes))];
  }, [tropical.data, typhoons.data, west, tenMinutes]);
  /** Which of the lists may say "none" when they're empty (lib/none). A past day's answer doesn't get old. */
  const none = {
    cells: tellsNone(cells, liveNow, NONE_MS.cells),
    lsr: tellsNone(lsr, liveNow, archived ? Infinity : NONE_MS.reports),
    // While the map moves, the view's last posts stand in for the next: those had the place's surroundings too, as a rule.
    posts: tellsNone(nearPosts === posts ? { ...posts, isPlaceholderData: false } : nearPosts, liveNow, NONE_MS.reports),
    tropical: tellsNone(tropical, liveNow, NONE_MS.cyclones),
    typhoons: tellsNone(typhoons, liveNow, NONE_MS.cyclones),
  };
  const chasers = useChasers(layers.showChasers);
  const chaserList = useMemo(() => chasers.data?.chasers ?? [], [chasers.data]);
  const webcams = useWebcams(layers.showCams);
  const camList = useMemo(() => webcams.data ?? [], [webcams.data]);
  const buoys = useBuoys(layers.showBuoys);
  const buoyList = useMemo(() => buoys.data?.buoys ?? [], [buoys.data]);
  // The wave forecast covers the view; the slider picks one of its next 48 hours (0 = this hour).
  const waves = useWaveGrid(layers.showWaves ? bbox : null);
  const [waveHour, setWaveHour] = useState(0);
  // Aviation weather: airports in view (by tile) and SIGMETs/AIRMETs.
  const aviation = useAviationMetars(bbox, layers.showAviation);
  const airportList = useMemo(() => aviation.data?.airports ?? [], [aviation.data]);
  const advisories = useAviationAdvisories(layers.showAviation);
  const advisoryList = useMemo(() => advisories.data?.advisories ?? [], [advisories.data]);
  // Forecast fields (wind, temperature, CAPE…) under the radar: fetched only while on, by layer-feeds.
  const [model, setModel] = useState(MODEL_OFF);
  // Live storm chaser streams: the Chasers tab, and LIVE on the chasers layer.
  const streams = useChaserStreams(chasersOpen || layers.showChasers);
  const liveByKey = useMemo(() => liveIndex(streams.data?.live ?? []), [streams.data]);
  const liveOf = useCallback((c: { stream: Parameters<typeof liveFor>[0] }) => liveFor(c.stream, liveByKey), [liveByKey]);
  const chaserForStream = (s: LiveChaserStream) => chaserList.find((c) => liveOf(c)?.videoId === s.videoId) ?? null;

  /** What NWS storm reports say inside a warning, worked out once per answer. */
  const reportsFor = useMemo(() => reportLookup(lsrList, now), [lsrList, now]);

  const zoom = useCallback(() => (map && mapAlive(map) ? map.getZoom() : null), [map]);

  return {
    /** The map's zoom right now, null without a map. */
    zoom,
    loc,
    placeName,
    radiusKm,
    radar,
    setRadar,
    layers,
    archiveAt,
    archived,
    /** Outside the area the National Weather Service covers. */
    abroad,
    /** Another country is within the radius: a list that only has the US lacks its part. */
    overBorder: abroad || reach.canada || reach.others,
    now,
    timeZone,
    warningZone,
    bbox,
    setBbox,
    product,
    loopOptions,
    alerts: { national, warnings, holding, noOutline, lacking: lacking || (!archived && (!!local.data?.unread || (reach.canada && !!canadaList.data?.unsure))), nationalFailed, warningsFailed, warningsLoading, warningsOld, hazardsFailed, partial: !archived && !!local.data?.partial, error: national.error ?? local.error, ranked, allAsked: asked, checked, allChecked, canada, drawn: warningsDrawn(radar, onAir), map: radar.showWarnings ? mapAlerts : spotter, all: allAlerts, listed, isOver, list, reportsFor },
    outlook,
    autoOutlook,
    setAutoOutlook,
    nextHour,
    setNextHour,
    lsr,
    lsrList,
    posts: postList,
    nearPosts,
    nearby,
    cells,
    /** When the list of storm cells was made that is too old to draw (hooks/use-live-cells). */
    cellsOld,
    cellList,
    living: useMapStyleStore((s) => s.style.living),
    /** Every cell that's loaded, for one that was picked before the map stopped showing it. */
    allCells,
    tropical,
    typhoons,
    /** Advisories from Guam that couldn't be read, while its storms are in the list. */
    unreadTyphoons: west ? (typhoons.data?.unread ?? 0) : 0,
    storms,
    none,
    chasers,
    chaserList,
    webcams,
    camList,
    buoyList,
    waves,
    waveHour,
    setWaveHour,
    airportList,
    advisoryList,
    model,
    setModel,
    streams,
    liveOf,
    chaserForStream,
  };
}
export type RadarData = ReturnType<typeof useRadarData>;
