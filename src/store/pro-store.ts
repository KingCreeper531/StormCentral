/**
 * Professional-mode workspace settings (saved on this device): the panel
 * layout, what each pane shows, the loop, and the analysis tool in use.
 * The fast-changing shared view (camera, loop index, cursor) lives on the
 * sync bus instead (lib/pro/sync.ts) so it never re-renders React.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { modelToday } from "@/lib/forecast-source-ids";
import { isLayerId } from "@/lib/pro/layers/saved";
import { isProProductId, type ProProductId } from "@/lib/pro/products";
import { WEAKEST_AIR } from "@/lib/pro/wind/wind-look";
import { DEFAULT_SRV_MOTION, SRV_SOURCES, type SrvMotionSetting } from "@/lib/pro/storm-tools";
import { TILTS, type TiltPrefix } from "@/lib/radar/products";
import { COMPARE_MODELS, DEFAULT_COMPARE, ENSEMBLES } from "@/lib/weather/meteogram";
import type { LatLon } from "@/lib/geo";
import type { Ring } from "@/lib/warngen/geometry";
import { WARN_PRODUCTS, type WarnBasis, type WarnKind, type WarnThreat } from "@/lib/warngen/products";
import { deviceStorage } from "./shared-storage";

export const LAYOUTS = ["1x1", "1x2", "2x2", "3x3"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const PANE_COUNT: Record<Layout, number> = { "1x1": 1, "1x2": 2, "2x2": 4, "3x3": 9 };

export interface PaneConfig {
  id: string;
  product: ProProductId;
  /** NEXRAD site (ICAO) for single-site products; null follows the workspace site. */
  site: string | null;
  tilt: TiltPrefix;
  /** Level II products: the elevation angle (degrees) to show. */
  elev: number;
  opacity: number;
  warnings: boolean;
  cells: boolean;
  /** Cloud-free satellite pictures of the ground in place of the plain basemap. */
  satelliteMap: boolean;
  /** Range rings around the panel's radar site (their spacing and bearing lines are the radar map's, settable here too). */
  rings: boolean;
  /** Decoded radar: each gate's highest value over the loop (lib/pro/nexrad/trail.ts). */
  trail: boolean;
  /** A radar layer in place of the product (a saved one's id, or a ready-made one's); `product` is what it goes back to. */
  layer?: string | null;
}

export type ProTool = "inspect" | "sounding" | "meteogram" | "xsect" | "vector" | "toa" | "warngen" | "volume";

/** The 3D volume view's settings (components/pro/volume-panel). */
export interface Volume3dSettings {
  /** Reflectivity shown from (dBZ). */
  threshold: number;
  /** How far around the spot (km). */
  radiusKm: (typeof VOLUME_RADII)[number];
  /** Heights drawn this many times taller than life (1–5, in halves). */
  exaggeration: number;
  /** The model's 0 °C and −20 °C levels. */
  levels: boolean;
  /** Fill the gaps between tilts where both have echo (off: the tilts as scanned). */
  fill: boolean;
  /** Shaded surfaces at reflectivity thresholds, or every gate as a point. */
  view: "surfaces" | "points";
  /** The reflectivity shells (three): threshold (dBZ), opacity (0–1) and whether it's shown. */
  shells: { dbz: number; opacity: number; on: boolean }[];
  /** Inbound and outbound velocity shells, at ± `velocityMs`. */
  velocity: boolean;
  velocityMs: number;
  /** The wind inside the storm from two radars. Never saved: it loads tens of megabytes, so it's off each time. */
  wind: boolean;
  /** Its arrows' height (km above sea level), whether the storm's own motion is taken out of them, and the speed its shells of rising and sinking air are drawn at. */
  windKm: number;
  windRelative: boolean;
  windMs: number;
  /** County lines on the ground. */
  counties: boolean;
}
export const VOLUME_RADII = [30, 60, 100] as const;
export const DEFAULT_VOLUME3D: Volume3dSettings = {
  threshold: 25,
  radiusKm: 60,
  exaggeration: 2,
  levels: true,
  fill: true,
  view: "surfaces",
  // A see-through 30 dBZ shell, the 50 dBZ core inside it and 60 dBZ at its heart.
  shells: [
    { dbz: 30, opacity: 0.3, on: true },
    { dbz: 50, opacity: 0.6, on: true },
    { dbz: 60, opacity: 1, on: true },
  ],
  velocity: false,
  velocityMs: 20,
  wind: false,
  windKm: 3,
  windRelative: true,
  windMs: 8,
  counties: true,
};

const clampNum = (v: unknown, lo: number, hi: number, step: number, d: number) => (typeof v === "number" && v >= lo && v <= hi ? Math.round(v / step) * step : d);

function normalizeVolume3d(raw: unknown): Volume3dSettings {
  const v = (raw ?? {}) as Partial<Volume3dSettings>;
  const d = DEFAULT_VOLUME3D;
  const shells = Array.isArray(v.shells) ? v.shells : [];
  return {
    threshold: clampNum(v.threshold, 0, 70, 5, d.threshold),
    radiusKm: (VOLUME_RADII as readonly number[]).includes(v.radiusKm as number) ? (v.radiusKm as Volume3dSettings["radiusKm"]) : d.radiusKm,
    exaggeration: clampNum(v.exaggeration, 1, 5, 0.5, d.exaggeration),
    levels: v.levels !== false,
    fill: v.fill !== false,
    view: v.view === "points" ? "points" : "surfaces",
    shells: d.shells.map((s, i) => {
      const x = (shells[i] ?? {}) as Partial<Volume3dSettings["shells"][number]>;
      return { dbz: clampNum(x.dbz, 20, 70, 5, s.dbz), opacity: clampNum(x.opacity, 0.1, 1, 0.05, s.opacity), on: typeof x.on === "boolean" ? x.on : s.on };
    }),
    velocity: v.velocity === true,
    velocityMs: clampNum(v.velocityMs, 5, 50, 1, d.velocityMs),
    wind: v.wind === true,
    windKm: clampNum(v.windKm, 0.5, 15, 0.5, d.windKm),
    windRelative: v.windRelative !== false,
    windMs: clampNum(v.windMs, WEAKEST_AIR, 30, 1, d.windMs),
    counties: v.counties !== false,
  };
}

/**
 * The WarnGen editor's draft (this session only). The storm is the storm
 * vector's picks; the polygon is drawn from its track until a corner is
 * dragged, after which `polygon` holds the edited shape.
 */
export interface WarnDraft {
  kind: WarnKind;
  minutes: number;
  basis: WarnBasis;
  hail: number;
  wind: number;
  tornadoPossible: boolean;
  threat: WarnThreat;
  notes: string;
  /** Hand-edited polygon; null = drawn from the storm's track. */
  polygon: Ring | null;
  /** Typed-in motion (toward, knots) replacing the picked track; null = from the picks. */
  motion: { headingDeg: number; speedKt: number } | null;
  /** Updating this issued warning (its id) instead of issuing a new one. */
  editing: string | null;
}

export const newDraft = (kind: WarnKind = "SVR"): WarnDraft => ({
  kind,
  minutes: WARN_PRODUCTS[kind].defaultMinutes,
  basis: "radar",
  hail: kind === "SVR" ? 1 : 0,
  wind: kind === "SVR" ? 60 : 0,
  tornadoPossible: false,
  threat: "base",
  notes: "",
  polygon: null,
  motion: null,
  editing: null,
});

/**
 * A radar layer (lib/pro/layers) being made, changed or looked at: one panel
 * shows it as it is now, saved or not. What's done with it is in
 * layer-draft.ts.
 */
export interface LayerDraft {
  /** The panel that shows it, and whether it does right now (off: what the panel is set to). */
  pane: string;
  on: boolean;
  /** What it's saved under: a layer that's there already, or the one it will be. */
  id: string;
  code: string;
  /** The code before anything was changed. */
  start: string;
  /** The last code without a mistake. */
  good: string;
  /** From a link, and not kept yet. */
  shared: boolean;
  view: "sliders" | "code";
}

/** Two clicks on storm centroids at two loop times. */
export interface StormVector {
  a: LatLon & { t: number };
  b: (LatLon & { t: number }) | null;
}

export interface ProState {
  layout: Layout;
  panes: PaneConfig[];
  /** The workspace radar site (ICAO) single-site panes use unless they pick their own; null = nearest to your location. */
  site: string | null;
  frames: number;
  /** Loop speed multiplier (1 = the radar mode's normal pace). */
  speed: 0.5 | 1 | 2;
  tool: ProTool;
  volume3d: Volume3dSettings;
  setVolume3d: (patch: Partial<Volume3dSettings>) => void;
  vector: StormVector | null;
  /** Points of interest for the time-of-arrival fan (besides your location and saved places). */
  toaPoints: (LatLon & { name: string })[];
  warnDraft: WarnDraft;
  layerDraft: LayerDraft | null;
  /** The toolbar's Guide button (the optional tour and reference); people who don't want it can hide it. */
  guideButton: boolean;
  /** Level II velocity panes unfold aliased (folded) velocities (lib/pro/nexrad/dealias.ts). */
  dealias: boolean;
  /** The storm motion Level II storm-relative velocity panels take out. */
  srvMotion: SrvMotionSetting;
  /** The meteogram's models (Open-Meteo ids) and ensemble. */
  meteogramModels: string[];
  meteogramEnsemble: string;
  setLayout: (l: Layout) => void;
  setPane: (id: string, patch: Partial<Omit<PaneConfig, "id">>) => void;
  setSite: (icao: string | null) => void;
  setFrames: (n: number) => void;
  setSpeed: (s: ProState["speed"]) => void;
  setTool: (t: ProTool) => void;
  setVector: (v: StormVector | null) => void;
  addToaPoint: (p: LatLon & { name: string }) => void;
  clearToaPoints: () => void;
  setWarnDraft: (patch: Partial<WarnDraft> | ((d: WarnDraft) => Partial<WarnDraft>)) => void;
  resetWarnDraft: (kind?: WarnKind) => void;
  setLayerDraft: (draft: LayerDraft | null) => void;
  setGuideButton: (on: boolean) => void;
  setDealias: (on: boolean) => void;
  setSrvMotion: (patch: Partial<SrvMotionSetting>) => void;
  setMeteogramModels: (ids: string[]) => void;
  setMeteogramEnsemble: (id: string) => void;
}

/** 2×2 opens on products every site has (super-res REF/VEL from NOAA, SRV, MRMS); dual-pol fills out the 3×3. */
const DEFAULT_PRODUCTS: ProProductId[] = ["ref", "vel", "srv", "cref", "cc", "zdr", "hc", "sat-ir", "eet"];

export function defaultPanes(): PaneConfig[] {
  return DEFAULT_PRODUCTS.map((product, i) => ({ id: `p${i + 1}`, product, site: null, tilt: "N0", elev: 0.5, opacity: 0.85, warnings: true, cells: false, satelliteMap: false, rings: false, trail: false }));
}

const TILT_SET = new Set<string>(TILTS.map((t) => t.prefix));
const isCompareModel = (id: unknown): id is string => COMPARE_MODELS.some((m) => m.id === id);
const isEnsemble = (id: unknown): id is string => ENSEMBLES.some((e) => e.id === id);

function normalizeSrvMotion(raw: unknown): SrvMotionSetting {
  const m = (raw ?? {}) as Partial<SrvMotionSetting>;
  const d = DEFAULT_SRV_MOTION;
  return {
    source: (SRV_SOURCES as readonly string[]).includes(m.source as string) ? (m.source as SrvMotionSetting["source"]) : d.source,
    fromDeg: typeof m.fromDeg === "number" && Number.isFinite(m.fromDeg) ? ((Math.round(m.fromDeg) % 360) + 360) % 360 : d.fromDeg,
    speedKt: typeof m.speedKt === "number" && Number.isFinite(m.speedKt) ? Math.min(150, Math.max(0, Math.round(m.speedKt))) : d.speedKt,
  };
}

function normalizePanes(raw: unknown): PaneConfig[] {
  const base = defaultPanes();
  if (!Array.isArray(raw)) return base;
  return base.map((d, i) => {
    const p = raw[i] as Partial<PaneConfig> | undefined;
    if (!p || typeof p !== "object") return d;
    return {
      id: d.id,
      product: isProProductId(p.product) ? p.product : d.product,
      site: typeof p.site === "string" && /^[A-Z]{4}$/.test(p.site) ? p.site : null,
      tilt: typeof p.tilt === "string" && TILT_SET.has(p.tilt) ? (p.tilt as TiltPrefix) : d.tilt,
      elev: typeof p.elev === "number" && p.elev >= 0 && p.elev <= 20 ? p.elev : d.elev,
      opacity: typeof p.opacity === "number" ? Math.min(1, Math.max(0.1, p.opacity)) : d.opacity,
      warnings: typeof p.warnings === "boolean" ? p.warnings : d.warnings,
      cells: typeof p.cells === "boolean" ? p.cells : d.cells,
      satelliteMap: typeof p.satelliteMap === "boolean" ? p.satelliteMap : d.satelliteMap,
      rings: typeof p.rings === "boolean" ? p.rings : d.rings,
      trail: typeof p.trail === "boolean" ? p.trail : d.trail,
      ...(isLayerId(p.layer) && { layer: p.layer }),
    };
  });
}

/** The saved picks that still exist. Null when none was saved, or none of them is left (NOAA ended the NAM in November 2026). */
function keptModels(saved: unknown): string[] | null {
  if (!Array.isArray(saved)) return null;
  // The European model is asked for at its full resolution now, under another name.
  const kept = [...new Set(saved.map((m) => (typeof m === "string" ? modelToday(m) : m)))].filter(isCompareModel);
  return kept.length || !saved.length ? kept : null;
}

export const useProStore = create<ProState>()(
  persist(
    (set) => ({
      layout: "2x2",
      panes: defaultPanes(),
      site: null,
      frames: 10,
      speed: 1,
      tool: "inspect",
      vector: null,
      toaPoints: [],
      warnDraft: newDraft(),
      layerDraft: null,
      guideButton: true,
      dealias: true,
      srvMotion: DEFAULT_SRV_MOTION,
      meteogramModels: DEFAULT_COMPARE,
      meteogramEnsemble: ENSEMBLES[0]!.id,
      volume3d: DEFAULT_VOLUME3D,
      setVolume3d: (patch) => set((s) => ({ volume3d: normalizeVolume3d({ ...s.volume3d, ...patch }) })),
      setLayout: (layout) => set({ layout }),
      setPane: (id, patch) => set((s) => ({ panes: s.panes.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      setSite: (site) => set({ site }),
      setFrames: (frames) => set({ frames: Math.min(20, Math.max(4, Math.round(frames))) }),
      setSpeed: (speed) => set({ speed }),
      setTool: (tool) => set({ tool }),
      setVector: (vector) => set({ vector }),
      addToaPoint: (p) => set((s) => ({ toaPoints: [...s.toaPoints, p].slice(-8) })),
      clearToaPoints: () => set({ toaPoints: [] }),
      setWarnDraft: (patch) => set((s) => ({ warnDraft: { ...s.warnDraft, ...(typeof patch === "function" ? patch(s.warnDraft) : patch) } })),
      resetWarnDraft: (kind) => set((s) => ({ warnDraft: newDraft(kind ?? s.warnDraft.kind) })),
      setLayerDraft: (layerDraft) => set({ layerDraft }),
      setGuideButton: (guideButton) => set({ guideButton }),
      setDealias: (dealias) => set({ dealias }),
      setSrvMotion: (patch) => set((s) => ({ srvMotion: normalizeSrvMotion({ ...s.srvMotion, ...patch }) })),
      setMeteogramModels: (ids) => set({ meteogramModels: ids.filter(isCompareModel) }),
      setMeteogramEnsemble: (id) => set({ meteogramEnsemble: isEnsemble(id) ? id : ENSEMBLES[0]!.id }),
    }),
    {
      name: "stormcentral:pro",
      version: 1,
      storage: deviceStorage(),
      partialize: (s) => ({
        layout: s.layout,
        panes: s.panes,
        site: s.site,
        frames: s.frames,
        speed: s.speed,
        guideButton: s.guideButton,
        dealias: s.dealias,
        srvMotion: s.srvMotion,
        meteogramModels: s.meteogramModels,
        meteogramEnsemble: s.meteogramEnsemble,
        volume3d: { ...s.volume3d, wind: false },
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ProState>;
        return {
          ...current,
          layout: (LAYOUTS as readonly string[]).includes(p.layout as string) ? (p.layout as Layout) : current.layout,
          panes: normalizePanes(p.panes),
          site: typeof p.site === "string" && /^[A-Z]{4}$/.test(p.site) ? p.site : null,
          frames: typeof p.frames === "number" ? Math.min(20, Math.max(4, Math.round(p.frames))) : current.frames,
          speed: p.speed === 0.5 || p.speed === 2 ? p.speed : 1,
          guideButton: p.guideButton !== false,
          dealias: p.dealias !== false,
          srvMotion: normalizeSrvMotion(p.srvMotion),
          meteogramModels: keptModels(p.meteogramModels) ?? current.meteogramModels,
          meteogramEnsemble: isEnsemble(p.meteogramEnsemble) ? p.meteogramEnsemble : current.meteogramEnsemble,
          volume3d: normalizeVolume3d({ ...p.volume3d, wind: false }),
        };
      },
    },
  ),
);
