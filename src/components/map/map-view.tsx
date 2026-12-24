"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, getVersion, Map as MlMap, NavigationControl, setWorkerUrl, type PaddingOptions, type StyleSpecification } from "maplibre-gl";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { haversineKm, type BBox } from "@/lib/geo";
import { PageMode } from "@/hooks/poll-as";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { restWhenLeft } from "@/lib/map/rest";
import { useLang, useT } from "@/lib/i18n/use-t";
import { withBasemapKey } from "@/lib/map/basemap-key";
import { basemapUrl, isDarkBasemap, MAX_PITCH, namesAboveGround, plainStyle, resolveBasemap, startPitch, type BaseLayer, type MapStyle } from "@/lib/map/style";
import { ownStyle } from "@/lib/own-map/style";
import { ownMapOn } from "@/lib/own-map/switch";
import { cn } from "@/lib/utils";
import { useMapStyleStore } from "@/store/map-style-store";
import { BasemapStyle } from "./basemap-style";
import { PluginLayers } from "./layers/plugin-layers";
import { ownMapThere, startOwnMap, watchOwnMap } from "./own-map-protocol";

/**
 * Z-order slots. Our layers insert *before* a slot marker, so stacking is
 * deterministic no matter which layer component mounts first. Data layers sit
 * beneath the basemap's labels (place names stay readable over radar);
 * interactive markers sit on top of everything.
 */
export const SLOTS = {
  /** Plugin imagery that stands in for the basemap, under the GOES clouds. */
  base: "slot-base",
  satellite: "slot-satellite",
  outlook: "slot-outlook",
  heat: "slot-heat",
  radar: "slot-radar",
  /** Thin lines of streets and houses over the radar, then FEMA's flood zones, then the signs of hospitals, airports and schools. */
  streets: "slot-streets",
  flood: "slot-flood",
  signs: "slot-signs",
  tropical: "slot-tropical",
  warnings: "slot-warnings",
  tracks: "slot-tracks",
  sites: "slot-sites",
  cells: "slot-cells",
  stormReports: "slot-storm-reports",
  reports: "slot-reports",
  /** Our own estimate's arrows, over every report. */
  marks: "slot-marks",
  /** Where a radar detected rotation: over everything else the map draws, so nothing but debris hides it. */
  tvs: "slot-tvs",
  /** Tornado debris (Pro): the more serious sign, over the detected rotation it comes with. */
  debris: "slot-debris",
} as const;
const BELOW_LABELS = [SLOTS.base, SLOTS.satellite, SLOTS.outlook, SLOTS.heat, SLOTS.radar, SLOTS.streets, SLOTS.flood, SLOTS.signs, SLOTS.tropical, SLOTS.warnings] as const;
const ABOVE_LABELS = [SLOTS.tracks, SLOTS.sites, SLOTS.cells, SLOTS.stormReports, SLOTS.reports, SLOTS.marks, SLOTS.tvs, SLOTS.debris] as const;

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const BASEMAP_KEY = process.env.NEXT_PUBLIC_CARTO_KEY;

interface MapCtx {
  map: MlMap | null;
  /** A text-font stack that exists on the basemap's glyph server. */
  font: string[];
  /** The basemap style's own layers (everything that was there before ours). */
  basemap: ReadonlySet<string>;
  /** Those layers as the style was loaded, before any restyling (lib/map/style). */
  baseLayers: readonly BaseLayer[];
  /** The dark basemap is on screen. */
  dark: boolean;
  /** The satellite map stands in for the basemap's area fills (set by SatelliteMapLayer). */
  satellite: boolean;
  setSatellite: (on: boolean) => void;
}

type LoadedMap = Pick<MapCtx, "map" | "font" | "basemap" | "baseLayers" | "dark">;
const NO_LAYERS: ReadonlySet<string> = new Set();
const UNLOADED: LoadedMap = { map: null, font: [], basemap: NO_LAYERS, baseLayers: [], dark: true };
const Ctx = createContext<MapCtx>({ ...UNLOADED, satellite: false, setSatellite: () => {} });

/**
 * True while the map still has a style. React may run the MapView's cleanup
 * (map.remove()) before its children's, so layer cleanups must check this.
 */
export const mapAlive = (map: MlMap | null): map is MlMap => !!map && !!(map as unknown as { style?: unknown }).style;
export const useMapContext = () => useContext(Ctx);

let workerConfigured = false;

/** The map glides to a new centre up to this far away, and goes straight to one farther off. */
const GLIDE_KM = 150;

/** The basemap gets this long to answer before the map goes on without it. */
const BASEMAP_TIMEOUT_MS = 12_000;
/** While the plain map stands in: when the basemap is first asked for again, the waits after that, and how long each try may take. */
const PROBE_SOON_MS = 5_000;
const PROBE_FIRST_MS = 30_000;
const PROBE_MAX_MS = 5 * 60_000;
const PROBE_TIMEOUT_MS = 60_000;

/**
 * MapLibre needs WebGL 2. Some machines don't have it (blocklisted GPU drivers,
 * VMs, remote desktop sessions) and the map constructor throws there, so probe
 * once and show a notice instead of taking the whole page down.
 */
let webgl2: boolean | undefined;
function hasWebGL2() {
  if (webgl2 === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext(); // release the probe's context
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}
const noSubscribe = () => () => {};

interface Props {
  center: { lat: number; lon: number };
  zoom?: number;
  interactive?: boolean;
  /** Re-centre when `center` changes (otherwise only the initial centre is used). */
  follow?: boolean;
  /** The map may tilt for 3D terrain when the map style asks for it. */
  allow3d?: boolean;
  className?: string;
  children?: React.ReactNode;
  onViewChange?: (bbox: BBox, zoom: number) => void;
  onReady?: (map: MlMap) => void;
  /** False: no zoom buttons and no credits on the map. The page has its own (Radar, broadcast mode), and must show the credits. */
  controls?: boolean;
  /** Changes how the basemap looks here only, from the style the person chose. A stable function. */
  restyle?: (style: MapStyle, dark: boolean) => MapStyle;
}

export function MapView({ center, zoom = 6.5, interactive = true, follow = true, allow3d = false, className, children, onViewChange, onReady, controls = true, restyle }: Props) {
  const t = useT();
  const container = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<LoadedMap>(UNLOADED);
  const [satellite, setSatellite] = useState(false);
  const ctx = useMemo<MapCtx>(() => ({ ...loaded, satellite, setSatellite }), [loaded, satellite]);
  const supported = useSyncExternalStore(noSubscribe, hasWebGL2, () => true);
  // A theme or basemap switch rebuilds the map on the new style, keeping the view; layers re-add themselves.
  const theme = useResolvedTheme();
  // The app's own map (lib/own-map), or the basemap company's. A key of one's own for MapTiler comes first.
  const own = useSyncExternalStore(noSubscribe, ownMapOn, () => false) && !MAPTILER_KEY;
  const basemapId = resolveBasemap(useMapStyleStore((s) => s.style.basemap), theme);
  const lang = useLang();
  const ownLang = own ? lang : null;
  /** Counts up to build the map again, for the real basemap after a plain stand-in. */
  const [attempt, setAttempt] = useState(0);
  /** The basemap a probe got while the plain one stood in, so the rebuilt map doesn't have to load it again. */
  const probed = useRef<{ url: string; style: StyleSpecification } | null>(null);
  /** Neither the tiles of our own map nor those that stand in for them can be had. */
  const ownGone = useRef(false);
  const page = useContext(PageMode);
  useEffect(() => (loaded.map && page ? restWhenLeft(loaded.map, page) : undefined), [loaded.map, page]);
  const viewCb = useRef(onViewChange);
  const readyCb = useRef(onReady);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    viewCb.current = onViewChange;
    readyCb.current = onReady;
    zoomRef.current = zoom;
  });
  /** The previous map's camera: a rebuilt map picks up where it was, not at the starting view. */
  const lastView = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number; /** It was in 3D. */ tiltable: boolean; padding: PaddingOptions } | null>(null);
  /** The centre last flown to. Only a new one moves the map (not a zoom change, nor a rebuilt map). */
  const followed = useRef(center);

  useEffect(() => {
    if (!container.current || !supported) return;
    if (!workerConfigured) {
      // MapLibre v6 resolves its worker relative to import.meta.url, which
      // bundlers rewrite; serve the vendored copy instead (see scripts/).
      setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);
      workerConfigured = true;
    }
    const tilted = allow3d && interactive && useMapStyleStore.getState().style.terrain3d;
    const view = lastView.current;
    const styleUrl = basemapUrl(basemapId, MAPTILER_KEY);
    if (ownLang) startOwnMap();
    // Our own style is in the app, there's nothing to wait for. Without any tiles to draw with it, the plain one is better.
    const ownLook = ownLang && ownStyle({ look: basemapId, lang: ownLang, origin: window.location.origin });
    const noTiles = !!ownLook && ownGone.current;
    let map: MlMap;
    try {
      map = new MlMap({
        container: container.current,
        style: noTiles ? plainStyle(isDarkBasemap(basemapId)) : ownLook ?? (probed.current?.url === styleUrl ? probed.current.style : styleUrl),
        center: view?.center ?? [center.lon, center.lat],
        zoom: view?.zoom ?? zoom,
        bearing: view?.bearing ?? 0,
        interactive,
        attributionControl: false,
        ...(BASEMAP_KEY && { transformRequest: (url: string) => ({ url: withBasemapKey(url, BASEMAP_KEY) }) }),
        // The map's own words, in the app's language.
        locale: {
          "Map.Title": t("Map"),
          "NavigationControl.ZoomIn": t("Zoom in"),
          "NavigationControl.ZoomOut": t("Zoom out"),
          "AttributionControl.ToggleAttribution": t("Map credits"),
          "Popup.Close": t("Close"),
          "CooperativeGesturesHandler.MobileHelpText": t("Use two fingers to move the map"),
          "CooperativeGesturesHandler.WindowsHelpText": t("Use {key} + scroll to zoom the map", { key: "Ctrl" }),
          "CooperativeGesturesHandler.MacHelpText": t("Use {key} + scroll to zoom the map", { key: "⌘" }),
        },
        dragRotate: false,
        touchPitch: false,
        // Flat unless 3D terrain is on (BasemapStyle unlocks tilting); starting tilted means
        // the first fly to the location keeps the tilt instead of cutting it short.
        ...(tilted ? { pitch: startPitch(view), maxPitch: MAX_PITCH } : { maxPitch: 0 }),
        // Bounded per-source cache of tiles off screen: with one source per radar
        // frame (up to 20+ in a loop) this is what keeps GPU memory flat during
        // long loops and after panning around. 48 here meant about a thousand
        // idle radar tiles held across a loop; the service worker keeps tiles on
        // disk, so going back to an area reloads them without the network.
        maxTileCacheSize: 16,
        fadeDuration: 0,
        cancelPendingTileRequestsWhileZooming: true,
      });
    } catch (err) {
      // The probe passed but context creation still failed (e.g. GPU process crash).
      console.error("[map] could not start:", err);
      return;
    }
    // The same padding as before keeps that centre at the same place on screen.
    if (view) map.setPadding(view.padding);
    // Attribution is always the compact (i) button. A non-interactive preview
    // runs its own transport along the bottom edge, so its button sits top-right.
    // Added before the zoom buttons so those stack above it.
    if (controls) map.addControl(new AttributionControl({ compact: true }), interactive ? "bottom-right" : "top-right");
    // Zoom buttons are for mouse users; touch devices pinch, and on phones the
    // control would only collide with the bottom sheet and tab bar.
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (controls && interactive && !coarse) map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");

    // MapLibre switches the control to compact mode, expanded, the first time an
    // attributed source appears. For the basemap that can be before 'load'; for
    // the radar it's well after. Collapse it at that moment (one time only), so
    // it never covers overlays. Later taps on the (i) button are left alone.
    const attrib = map.getContainer().querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    let attribWatch: MutationObserver | null = null;
    const collapseAttrib = () => {
      if (!attrib?.classList.contains("maplibregl-compact")) return false;
      attrib.classList.remove("maplibregl-compact-show");
      return true;
    };
    if (attrib && !collapseAttrib()) {
      attribWatch = new MutationObserver(() => {
        if (collapseAttrib()) attribWatch?.disconnect();
      });
      attribWatch.observe(attrib, { attributes: true, attributeFilter: ["class"] });
    }

    // The basemap's server is down, blocked or out of reach: radar and warnings go on a plain map instead of none at
    // all. The real one is asked for again after a moment, then less and less often, and when the connection comes back;
    // the map is only rebuilt once it's here.
    let styled = false;
    let probe: AbortController | null = null;
    let probeTimer: ReturnType<typeof setTimeout> | undefined;
    let nextProbe = PROBE_FIRST_MS;
    const probeBasemap = async () => {
      if (probe) return;
      clearTimeout(probeTimer);
      const ctl = (probe = new AbortController());
      const tooLong = setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS);
      const style = ownLook
        ? await ownMapThere(ctl.signal).then((there) => (there ? ownLook : null))
        : await fetch(withBasemapKey(styleUrl, BASEMAP_KEY), { signal: ctl.signal }).then(
            (r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : null),
            () => null,
          ).catch(() => null);
      clearTimeout(tooLong);
      if (probe !== ctl) return; // this map is gone
      probe = null;
      if (style) {
        if (ownLook) ownGone.current = false;
        else probed.current = { url: styleUrl, style };
        setAttempt((n) => n + 1);
        return;
      }
      probeTimer = setTimeout(probeBasemap, nextProbe);
      nextProbe = Math.min(nextProbe * 2, PROBE_MAX_MS);
    };
    const probeSoon = () => {
      probeTimer = setTimeout(probeBasemap, PROBE_SOON_MS);
      window.addEventListener("online", probeBasemap);
    };
    const goPlain = () => {
      if (styled) return;
      styled = true;
      map.setStyle(plainStyle(isDarkBasemap(basemapId)), { diff: false });
      probeSoon();
    };
    const basemapTimer = setTimeout(goPlain, BASEMAP_TIMEOUT_MS);
    // Only until there's a style: later errors (missing tiles, say) belong to the layers.
    const onStyleError = (e: { error: unknown }) => {
      console.error("[map] basemap:", e.error);
      goPlain();
    };
    map.once("styledata", () => {
      styled = true;
      clearTimeout(basemapTimer);
      map.off("error", onStyleError);
    });
    map.on("error", onStyleError);
    if (noTiles) probeSoon();
    const unwatch =
      ownLook && !noTiles
        ? watchOwnMap(map, () => {
            ownGone.current = true;
            setAttempt((n) => n + 1);
          })
        : undefined;

    const emitView = () => {
      const b = map.getBounds();
      viewCb.current?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, map.getZoom());
    };

    // As soon as there's a style. The `load` event waits for the basemap's tiles, and never comes if their server doesn't
    // answer: radar and warnings mustn't wait for that.
    map.once("style.load", () => {
      const style = map.getStyle() as StyleSpecification;
      const basemap = new Set(style.layers.map((l) => l.id));
      // Copied before anything restyles them (BasemapStyle works from these originals).
      const baseLayers = structuredClone(style.layers) as BaseLayer[];
      const names = namesAboveGround(style.layers);
      for (const id of names.early) map.moveLayer(id, names.next);
      const firstName = names.early[0] ?? names.next;
      const fontLayer = style.layers.find((l) => l.type === "symbol" && Array.isArray((l.layout as Record<string, unknown> | undefined)?.["text-font"]));
      const font = ((fontLayer?.layout as Record<string, unknown> | undefined)?.["text-font"] as string[] | undefined) ?? ["Open Sans Regular"];
      const marker = (id: string) => ({ id, type: "background" as const, layout: { visibility: "none" as const }, paint: { "background-opacity": 0 } });
      for (const id of BELOW_LABELS) map.addLayer(marker(id), firstName);
      for (const id of ABOVE_LABELS) map.addLayer(marker(id));
      setLoaded({ map, font, basemap, baseLayers, dark: isDarkBasemap(basemapId) });
      readyCb.current?.(map);
      emitView();
    });
    map.on("moveend", emitView);
    map.on("resize", emitView);

    return () => {
      unwatch?.();
      attribWatch?.disconnect();
      clearTimeout(basemapTimer);
      clearTimeout(probeTimer);
      const running = probe;
      probe = null;
      running?.abort();
      window.removeEventListener("online", probeBasemap);
      const c = map.getCenter();
      lastView.current = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), tiltable: map.getMaxPitch() > 0, padding: map.getPadding() };
      setLoaded(UNLOADED);
      setSatellite(false);
      map.remove();
    };
    // The map is created once per style; centre changes are applied imperatively below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, supported, basemapId, attempt, ownLang]);

  useEffect(() => {
    const map = ctx.map;
    if (!map || !follow) return;
    if (followed.current.lat === center.lat && followed.current.lon === center.lon) return;
    followed.current = { lat: center.lat, lon: center.lon };
    const to = { center: [center.lon, center.lat] as [number, number], zoom: Math.max(map.getZoom(), zoomRef.current) };
    const c = map.getCenter();
    // Straight there: flying across the country takes seconds, and loads radar for everywhere on the way.
    if (haversineKm({ lat: c.lat, lon: c.lng }, center) > GLIDE_KM) map.jumpTo(to);
    else map.easeTo({ ...to, duration: 500 });
  }, [ctx.map, center, follow]);

  return (
    <Ctx.Provider value={ctx}>
      {/* MapLibre forces `position: relative` on its container, so size it via a wrapper. */}
      <div className={cn("absolute inset-0", className)}>
        <div ref={container} className="h-full w-full" />
        {!supported && (
          <p className="absolute inset-0 grid place-items-center p-4 text-center text-[13px] text-ink-3">
            {t("The map needs WebGL 2, which isn't available on this device. Forecasts and warnings still work.")}
          </p>
        )}
      </div>
      {ctx.map && <BasemapStyle allow3d={allow3d && interactive} restyle={restyle} />}
      {ctx.map && children}
      {ctx.map && interactive && <PluginLayers />}
    </Ctx.Provider>
  );
}
