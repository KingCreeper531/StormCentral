"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, getVersion, Map as MlMap, NavigationControl, setWorkerUrl, type PaddingOptions, type StyleSpecification } from "maplibre-gl";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { haversineKm, type BBox } from "@/lib/geo";
import { PageMode } from "@/hooks/poll-as";
import { useDrawn } from "@/hooks/use-drawn";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { GraphicsWatch, type Graphics } from "@/lib/map/graphics";
import { restWhenLeft } from "@/lib/map/rest";
import { useLang, useT } from "@/lib/i18n/use-t";
import { takeEarly } from "@/lib/early";
import { dressStyle, SLOTS, type DressedStyle, type NamedPlace } from "@/lib/map/dress";
import { withBasemapKey } from "@/lib/map/basemap-key";
import type { StreetKind } from "@/lib/map/street-lines";
import { clampPadding, type Padding } from "@/lib/map/padding";
import { stands, startPitch } from "@/lib/map/stands";
import { basemapUrl, groundOf, isDarkBasemap, mapWorkerUrl, MAX_PITCH, plainStyle, resolveBasemap, tilts, type BaseLayer, type MapStyle } from "@/lib/map/style";
import { ownMapOn } from "@/lib/own-map/switch";
import { cn } from "@/lib/utils";
import { viewToKeep } from "@/store/storm-3d-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { BasemapStyle, loadTerrain, loadTilt } from "./basemap-style";
import type { AddonsParts } from "@/store/addons-store";
import { ADDONS } from "@/store/late";
import { useFrom, useLate } from "@/store/late-store";
import { usePart } from "@/hooks/use-part";
import { untilThere } from "@/lib/until-there";
import { dropStill, endStill, layStill, stillOf } from "./map-still";
import { loadOwnMap } from "./own-map-code";

export { SLOTS };

// Asked for until it's there: nothing on the map would say that somebody's layers are missing.
const loadPluginLayers = untilThere(() => import("./layers/plugin-layers").then((m) => m.PluginLayers));
/** The layers of the plugins somebody has. Their code comes with the first plugin. */
function Plugins() {
  const some = useFrom(useLate<AddonsParts>(ADDONS)?.store, (s) => s.plugins.length > 0, false);
  const { Part } = usePart(loadPluginLayers, some);
  return Part ? <Part /> : null;
}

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
  /** The county lines are drawn over the radar in place of the basemap's (set by StreetLinesLayer). */
  countiesOver: boolean;
  setCountiesOver: (on: boolean) => void;
}

type LoadedMap = Pick<MapCtx, "map" | "font" | "basemap" | "baseLayers" | "dark">;
const NO_LAYERS: ReadonlySet<string> = new Set();
const UNLOADED: LoadedMap = { map: null, font: [], basemap: NO_LAYERS, baseLayers: [], dark: true };
const Ctx = createContext<MapCtx>({ ...UNLOADED, satellite: false, setSatellite: () => {}, countiesOver: false, setCountiesOver: () => {} });

/**
 * True while the map still has a style. React may run the MapView's cleanup
 * (map.remove()) before its children's, so layer cleanups must check this.
 */
export const mapAlive = (map: MlMap | null): map is MlMap => !!map && !!(map as unknown as { style?: unknown }).style;
export const useMapContext = () => useContext(Ctx);

let workerConfigured = false;

/** The map glides to a new centre up to this far away, and goes straight to one farther off. */
const GLIDE_KM = 150;

/** The basemaps' styles as they came, by address: the next map of that look has it at once. */
const styles = new Map<string, StyleSpecification>();
async function loadStyle(url: string, signal: AbortSignal): Promise<StyleSpecification> {
  const kept = styles.get(url);
  if (kept) return kept;
  const address = withBasemapKey(url, BASEMAP_KEY);
  const res = (await takeEarly(address, signal)) ?? (await fetch(address, { signal }));
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const style = (await res.json()) as StyleSpecification;
  if (!Array.isArray(style?.layers) || !style.sources) throw new Error(`No map style at ${url}`);
  styles.set(url, style);
  return style;
}

/** The basemap gets this long before the map goes on without it, so that a warning is drawn. It's still taken when it comes later. */
const PLAIN_AFTER_MS = 3_000;
/** After this long it's given up, and asked for anew. */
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
  /** The map may tilt for 3D terrain and buildings when the map style asks for them. */
  allow3d?: boolean;
  className?: string;
  children?: React.ReactNode;
  onViewChange?: (bbox: BBox, zoom: number) => void;
  onReady?: (map: MlMap) => void;
  /** The map is made and nothing of it has been drawn: the time to say where it opens. */
  onMap?: (map: MlMap) => void;
  /** False: no zoom buttons and no credits on the map. The page has its own (Radar, broadcast mode), and must show the credits. */
  controls?: boolean;
  /** Changes how the basemap looks here only, from the style the person chose. A stable function. */
  restyle?: (style: MapStyle, dark: boolean) => MapStyle;
  /** The place a UserMarker names on this map: the basemap leaves its own name for it out from the start. */
  town?: NamedPlace | null;
  /** The lines a StreetLinesLayer draws on this map: there from the start too. */
  streets?: readonly StreetKind[];
  /** What covers the map's edges, for the time before `onReady`: the first thing drawn is in the right place. */
  padding?: Padding;
  /** Stands in for the map until that has drawn something (opening-picture), and fills in its background then. `dressed` comes a moment later. */
  opening?: (map: MlMap, dressed: DressedStyle | null) => React.ReactNode;
}

export function MapView({ center, zoom = 6.5, interactive = true, follow = true, allow3d = false, className, children, onViewChange, onReady, onMap, controls = true, restyle, town = null, streets, padding, opening }: Props) {
  const t = useT();
  const container = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<LoadedMap>(UNLOADED);
  const [satellite, setSatellite] = useState(false);
  const [countiesOver, setCountiesOver] = useState(() => !!streets?.includes("county"));
  const ctx = useMemo<MapCtx>(() => ({ ...loaded, satellite, setSatellite, countiesOver, setCountiesOver }), [loaded, satellite, countiesOver]);
  const supported = useSyncExternalStore(noSubscribe, hasWebGL2, () => true);
  // Building a map takes a phone half a second or more: the page around it, with any warning, is seen before, and can be tapped.
  const drawn = useDrawn();
  // Taken away, the map goes at once and a new one takes its place: nobody sees one that came back wrong (lib/map/graphics).
  const [graphics, setGraphics] = useState<Graphics>("fine");
  /** Counts the maps let go: the next word may come before React has drawn this one, and the old map would stay. */
  const [losses, setLosses] = useState(0);
  const watch = useRef<GraphicsWatch>(null);
  useEffect(() => {
    const w = (watch.current = new GraphicsWatch((g) => {
      setGraphics(g);
      if (g !== "fine") setLosses((n) => n + 1);
    }));
    return w.stop;
  }, []);
  // A theme or basemap switch rebuilds the map on the new style, keeping the view; layers re-add themselves.
  const theme = useResolvedTheme();
  // The app's own map (lib/own-map), or the basemap company's. A key of one's own for MapTiler comes first.
  const own = useSyncExternalStore(noSubscribe, ownMapOn, () => false) && !MAPTILER_KEY;
  const basemapId = resolveBasemap(useMapStyleStore((s) => s.style.basemap), theme);
  const lang = useLang();
  const ownLang = own ? lang : null;
  const ground = useMapStyleStore((s) => groundOf(basemapId, restyle?.(s.style, isDarkBasemap(basemapId)) ?? s.style));
  /** Counts up to build the map again, for the real basemap after a plain stand-in. */
  const [attempt, setAttempt] = useState(0);
  /** The map from its first moment on, and its style once that's here. */
  const [early, setEarly] = useState<{ map: MlMap; dressed: DressedStyle | null } | null>(null);
  const look = useRef({ restyle, town, streets, clear: !!opening });
  /** Neither the tiles of our own map nor those that stand in for them can be had. */
  const ownGone = useRef(false);
  /** The last map's picture, while the next one with other land is made (./map-still). */
  const still = useRef<HTMLCanvasElement | null>(null);
  const page = useContext(PageMode);
  useEffect(() => (loaded.map && page ? restWhenLeft(loaded.map, page) : undefined), [loaded.map, page]);
  const viewCb = useRef(onViewChange);
  const readyCb = useRef(onReady);
  const mapCb = useRef(onMap);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    viewCb.current = onViewChange;
    readyCb.current = onReady;
    mapCb.current = onMap;
    zoomRef.current = zoom;
    look.current = { restyle, town, streets, clear: !!opening };
  });
  /** The previous map's camera: a rebuilt map picks up where it was, not at the starting view. */
  const lastView = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number; /** It was in 3D. */ tiltable: boolean; padding: PaddingOptions } | null>(null);
  /** The centre last flown to. Only a new one moves the map (not a zoom change, nor a rebuilt map). */
  const followed = useRef(center);

  useEffect(() => {
    if (!container.current || !supported || !drawn || graphics !== "fine") return;
    if (!workerConfigured) {
      setWorkerUrl(mapWorkerUrl(getVersion()));
      workerConfigured = true;
    }
    const saved = useMapStyleStore.getState().style;
    const chosen = look.current.restyle?.(saved, isDarkBasemap(basemapId)) ?? saved;
    const tilted = allow3d && interactive && tilts(chosen);
    if (tilted) void loadTilt();
    if (tilted && chosen.terrain3d) void loadTerrain();
    const view = lastView.current;
    const up = stands(chosen, view?.zoom ?? zoom);
    const styleUrl = basemapUrl(basemapId, MAPTILER_KEY);
    const noTiles = !!ownLang && ownGone.current;
    let map: MlMap;
    try {
      map = new MlMap({
        container: container.current,
        center: view?.center ?? [center.lon, center.lat],
        zoom: view?.zoom ?? zoom,
        // Nobody could turn a flat map back.
        bearing: (tilted && view?.bearing) || 0,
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
        // Flat unless something is in 3D (BasemapStyle unlocks tilting); starting tilted means
        // the first fly to the location keeps the tilt instead of cutting it short.
        ...(tilted ? { pitch: startPitch(view, up), maxPitch: MAX_PITCH } : { maxPitch: 0 }),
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
      container.current.replaceChildren();
      watch.current?.failed();
      return;
    }
    map.once("webglcontextlost", () => {
      // Its layers and the page may still ask it to draw: there's nothing left to draw with.
      map.triggerRepaint = () => {};
      // The browser gives them back to this map too, which is no longer there: a device has only a few to give.
      const canvas = map.getCanvas();
      canvas.addEventListener("webglcontextrestored", () => canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(), { once: true });
      watch.current?.lost();
    });
    if (still.current) layStill(map, still.current);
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

    // Its style comes with everything the page would change about it at once (lib/map/dress), and unchecked: it was
    // checked when it was made, and that takes a phone a while.
    const dark = isDarkBasemap(basemapId);
    let dressed: DressedStyle;
    const dress = (raw: StyleSpecification) => {
      const chosen = useMapStyleStore.getState().style;
      dressed = dressStyle(raw, { style: look.current.restyle?.(chosen, dark) ?? chosen, dark, town: look.current.town, streets: look.current.streets, clear: look.current.clear });
      // What stands in for the map first: its requests are out before the style holds the page up.
      flushSync(() => setEarly({ map, dressed }));
      map.setStyle(dressed.style, { diff: false, validate: false });
    };
    mapCb.current?.(map);
    setEarly({ map, dressed: null });

    // The basemap's server is down, blocked or out of reach: radar and warnings go on a plain map instead of none at
    // all. The real one is asked for again after a moment, then less and less often, and when the connection comes back;
    // the map is only rebuilt once it's here.
    let styled = false;
    /** The plain map stands in. */
    let plain = false;
    /** Something of the map has been on the screen. */
    let shown = false;
    /** The same map again, with other land. */
    const rebuild = () => {
      // A picture of its own stands in for a radar map.
      still.current = shown && !look.current.clear ? stillOf(map) : null;
      // With it, or what's drawn on the map would still be put on the old one if that has only just loaded.
      setLoaded(UNLOADED);
      setAttempt((n) => n + 1);
    };
    let probe: AbortController | null = null;
    let probeTimer: ReturnType<typeof setTimeout> | undefined;
    let nextProbe = PROBE_FIRST_MS;
    const probeBasemap = async () => {
      if (probe) return;
      clearTimeout(probeTimer);
      const ctl = (probe = new AbortController());
      const tooLong = setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS);
      const there = ownLang
        ? await loadOwnMap().then((m) => (m.startOwnMap(), m.ownMapThere(ctl.signal)), () => false)
        : await loadStyle(styleUrl, ctl.signal).then(
            () => true,
            () => false,
          );
      clearTimeout(tooLong);
      if (probe !== ctl) return; // this map is gone
      probe = null;
      if (there) {
        if (ownLang) ownGone.current = false;
        rebuild();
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
      styled = plain = true;
      dress(plainStyle(dark) as StyleSpecification);
    };
    /** Neither the map nor its next try waits for this one any longer. */
    let over = false;
    const giveUp = () => {
      if (over) return;
      over = true;
      clearTimeout(basemapTimer);
      clearTimeout(plainTimer);
      asked.abort();
      goPlain();
      probeSoon();
    };
    const asked = new AbortController();
    const plainTimer = setTimeout(goPlain, PLAIN_AFTER_MS);
    const basemapTimer = setTimeout(giveUp, BASEMAP_TIMEOUT_MS);
    let unwatch: (() => void) | undefined;
    /** Our own style is in the app. */
    const ownLook = async (lang: NonNullable<typeof ownLang>) => {
      const m = await loadOwnMap();
      if (!styled) {
        m.startOwnMap();
        // Another map has found out already: this one isn't begun with it only to be thrown away.
        if (m.ownMapGone()) throw new Error("none of its tiles come");
        unwatch = m.watchOwnMap(map, () => {
          ownGone.current = true;
          rebuild();
        });
      }
      return m.ownStyle({ look: basemapId, lang, origin: window.location.origin });
    };
    // Without any tiles to draw with our own style, the plain one is better.
    const coming = noTiles ? Promise.resolve(plainStyle(dark) as StyleSpecification) : ownLang ? ownLook(ownLang) : loadStyle(styleUrl, asked.signal);
    coming.then(
      (raw) => {
        if (over) return;
        over = true;
        clearTimeout(basemapTimer);
        clearTimeout(plainTimer);
        if (plain) return rebuild(); // It's kept (loadStyle), and there at once for the next map.
        styled = true;
        dress(raw);
      },
      (err) => {
        if (over) return;
        console.error("[map] basemap:", err);
        giveUp();
      },
    );
    if (noTiles) probeSoon();

    const emitView = () => {
      const b = map.getBounds();
      viewCb.current?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, map.getZoom());
    };

    // As soon as there's a style. The `load` event waits for the basemap's tiles, and never comes if their server doesn't
    // answer: radar and warnings mustn't wait for that.
    watch.current?.built();
    map.once("style.load", () => {
      map.once("render", () => (shown = true));
      const { baseLayers, font } = dressed;
      setLoaded({ map, font, basemap: new Set(baseLayers.map((l) => l.id)), baseLayers, dark });
      readyCb.current?.(map);
      emitView();
    });
    map.on("moveend", emitView);
    map.on("resize", emitView);

    return () => {
      unwatch?.();
      attribWatch?.disconnect();
      styled = over = true;
      asked.abort();
      clearTimeout(basemapTimer);
      clearTimeout(plainTimer);
      clearTimeout(probeTimer);
      const running = probe;
      probe = null;
      running?.abort();
      window.removeEventListener("online", probeBasemap);
      const { center: c, padding, ...seen } = viewToKeep(map);
      lastView.current = { ...seen, center: [c.lng, c.lat], tiltable: map.getMaxPitch() > 0, padding };
      setLoaded(UNLOADED);
      setEarly(null);
      setSatellite(false);
      map.remove();
    };
    // The map is created once per style; centre changes are applied imperatively below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, supported, drawn, basemapId, attempt, ownLang, graphics, losses]);

  // After the effects of everything on the map: its layers are there.
  useEffect(() => {
    if (!loaded.map || !still.current) return;
    endStill(loaded.map, still.current);
    still.current = null;
  }, [loaded.map]);

  useEffect(() => {
    const map = ctx.map;
    if (!map || !follow) return;
    if (followed.current.lat === center.lat && followed.current.lon === center.lon) return;
    followed.current = { lat: center.lat, lon: center.lon };
    dropStill(map);
    const to = { center: [center.lon, center.lat] as [number, number], zoom: Math.max(map.getZoom(), zoomRef.current) };
    const c = map.getCenter();
    // Straight there: flying across the country takes seconds, and loads radar for everywhere on the way.
    if (haversineKm({ lat: c.lat, lon: c.lng }, center) > GLIDE_KM) map.jumpTo(to);
    else map.easeTo({ ...to, duration: 500 });
  }, [ctx.map, center, follow]);

  // From `onReady` on the page moves the map itself.
  const unready = loaded.map ? null : early?.map;
  useEffect(() => {
    if (!unready || !padding || lastView.current) return;
    const { clientWidth: w, clientHeight: h } = unready.getContainer();
    unready.setPadding(clampPadding(padding, w, h));
  }, [unready, padding]);

  return (
    <Ctx.Provider value={ctx}>
      {/* MapLibre forces `position: relative` on its container, so size it via a wrapper. */}
      <div className={cn("absolute inset-0", className)}>
        <div ref={container} className="h-full w-full" style={{ background: ground }} />
        {graphics !== "fine" && supported && (
          // Clear of what a phone's radar has along the map's top.
          <div className="absolute inset-0 grid place-content-center justify-items-center p-4 pt-[calc(var(--slab-h,0px)_+_1rem)] text-center text-[13px] text-ink-2">
            {graphics === "gone" ? (
              // On a ground of its own: the page's light words can't be read on a light map.
              <div className="grid max-w-72 justify-items-center gap-3 rounded-[var(--radius-panel)] border border-line-strong bg-surface-2 p-4 text-ink">
                <p role="status">{t("The map stopped working. Forecasts and warnings still work.")}</p>
                <button type="button" onClick={() => watch.current?.tryAgain()} className="min-h-11 rounded-[var(--radius-control)] border border-line-strong bg-surface-3 px-4 text-sm font-semibold">
                  {t("Try again")}
                </button>
              </div>
            ) : (
              <p className="label animate-[air-in_0.3s_0.5s_both] rounded-md bg-surface-2 px-2.5 py-1.5">{t("Loading map")}</p>
            )}
          </div>
        )}
        {!supported && (
          <div className="absolute inset-0 grid place-items-center p-4 pt-[calc(var(--slab-h,0px)_+_1rem)] text-center text-[13px]">
            <p className="max-w-72 rounded-[var(--radius-panel)] border border-line-strong bg-surface-2 p-4 text-ink">
              {t("The map needs WebGL 2, which isn't available on this device. Forecasts and warnings still work.")}
            </p>
          </div>
        )}
      </div>
      {early && opening?.(early.map, early.dressed)}
      {ctx.map && <BasemapStyle allow3d={allow3d && interactive} restyle={restyle} />}
      {ctx.map && children}
      {ctx.map && interactive && <Plugins />}
    </Ctx.Provider>
  );
}
