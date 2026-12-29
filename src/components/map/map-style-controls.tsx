"use client";

import { RotateCcw } from "lucide-react";
import { useContext, useEffect, useId } from "react";
import { useProSatellite } from "@/hooks/use-pro-satellite";
import { colorName } from "@/lib/color-names";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { useT } from "@/lib/i18n/use-t";
import { changeCounties, DARK_LAND, isDefaultStyle, LEAST_SHADE_IN_3D, LIMITS, type BasemapId, type CountyMode, type LineStyle, type MapStyle, type RoadMode, TERRAIN_SOURCE } from "@/lib/map/style";
import { later } from "../ui/later";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { Button } from "../ui/button";
import { MapPresets } from "./map-presets";
import { PhotoChoice } from "./photo-choice";
import { Found, FoundContext } from "../ui/found";
import { Toggle } from "../ui/toggle";
import { Segmented } from "../ui/segmented";

const RANGE = "block h-9 w-full accent-[var(--color-accent)] pointer-coarse:h-11";

export const LINE_COLORS = ["#ffffff", "#6b7280", "#facc15", "#38bdf8", "#f472b6", "#000000"];
export const ROAD_COLORS = ["#4b5563", "#9ca3af", "#ffffff", "#facc15", "#f97316"];
export const WATER_COLORS = ["#070b12", "#0b1d33", "#1f3b57", "#9cc3e6", "#d6e4f0"];
export const LAND_COLORS = ["#030406", "#111827", "#2a2f38", "#e5e7eb", "#f3eee3"];

/** The land the dark map has by itself (lib/map/night-land). */
const NIGHT = "night";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const times = (n: number) => `×${Number(n.toFixed(2))}`;

/** The basemap's colour (null) or a preset or any colour from the picker. */
function ColorChoice({ label, value, presets, onChange }: { label: string; value: string | null; presets: readonly string[]; onChange: (c: string | null) => void }) {
  const t = useT();
  const custom = value !== null && !presets.includes(value);
  // Each colour is a 24 px dot; under a finger the room around it counts too.
  const hit = "group/swatch relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-full pointer-coarse:size-11";
  const dot = "size-6 rounded-full border-2 pointer-coarse:size-8";
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5 pointer-coarse:gap-0">
      <button
        type="button"
        aria-pressed={value === null}
        onClick={() => onChange(null)}
        className={cn("h-6 rounded-full border px-2 text-[11px] text-ink-2 pointer-coarse:mr-1.5 pointer-coarse:h-11 pointer-coarse:px-3 pointer-coarse:text-[12.5px]", value === null ? "border-ink text-ink" : "border-line hover:border-line-strong")}
      >
        {t("Map's own")}
      </button>
      {presets.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={t("Color {c}", { c: t(colorName(c)) })}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={hit}
        >
          <span aria-hidden className={cn(dot, value === c ? "border-accent" : "border-line")} style={{ background: c }} />
        </button>
      ))}
      <label className={cn(hit, "overflow-hidden has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent")}>
        <span aria-hidden className={cn(dot, custom ? "border-accent" : "border-line")} style={{ background: custom ? value! : "conic-gradient(#f87171, #facc15, #4ade80, #38bdf8, #a78bfa, #f87171)" }} />
        <span className="sr-only">{t("Pick any color")}</span>
        <input type="color" value={value ?? "#ffffff"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

function Slider({ id, label, aside, min, max, step, value, onChange }: { id: string; label: string; aside: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="label">
          {label}
        </label>
        <span className="label tabular">{aside}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className={RANGE} />
    </div>
  );
}

/** Colour and width for a kind of line, shown while it's on. */
function LineDetails({ id, name, line, onChange }: { id: string; name: string; line: Omit<LineStyle, "show">; onChange: (patch: Partial<Omit<LineStyle, "show">>) => void }) {
  const t = useT();
  return (
    <div className="space-y-2 pb-3">
      <ColorChoice label={t("{name} color", { name })} value={line.color} presets={LINE_COLORS} onChange={(color) => onChange({ color })} />
      <Slider id={`${id}-width`} label={t("Line width")} aside={times(line.width)} min={LIMITS.width[0]} max={LIMITS.width[1]} step={0.25} value={line.width} onChange={(width) => onChange({ width })} />
    </div>
  );
}

/** Not between the few rows a search has found. */
function Heading({ children }: { children: React.ReactNode }) {
  if (useContext(FoundContext)) return null;
  return <h4 className="pt-1 text-[12px] font-semibold text-ink-2">{children}</h4>;
}

/** Dark, light or streets: here, and among what a phone's Layers begin with. */
export function BasemapChoice() {
  const t = useT();
  const basemap = useMapStyleStore((s) => s.style.basemap);
  const set = useMapStyleStore((s) => s.setStyle);
  return (
    <div>
      <p className="label mb-1.5">{t("Basemap")}</p>
      <Segmented<BasemapId>
        ariaLabel={t("Basemap")}
        size="sm"
        stretch
        value={basemap}
        onChange={(basemap) => set({ basemap })}
        options={[
          { value: "auto", label: t("Auto"), title: t("Dark or light with the app's theme") },
          { value: "dark", label: t("Dark") },
          { value: "light", label: t("Light") },
          { value: "streets", label: t("Streets") },
        ]}
      />
    </div>
  );
}

/** The switch for the shadows of the 3D buildings, and what they wait for. */
const ShadowsSwitch = later(() => import("./shadows-switch").then((m) => m.ShadowsSwitch));
/** The living map's switch (lib/living), what it is made of, and of when. */
const LivingSwitch = later(() => import("./living-now").then((m) => m.LivingSwitch));

/**
 * The map's look (lib/map/style.ts), for every map in the app: basemap,
 * terrain shading and 3D, borders, roads, labels and colours. Turning on 3D
 * brings its shading along (lib/needs.ts): the slider above it moves.
 */
export function MapStyleControls({ zoom, onAir = false }: { /** The zoom of the map beside the controls, when there is one. */ zoom?: () => number | null; /** For the picture of Broadcast mode, which leaves the small names out (lib/broadcast/map-style.ts). */ onAir?: boolean }) {
  const t = useT();
  const quiet = useId();
  const left = onAir && { blocked: true, noteId: quiet };
  const style = useMapStyleStore((s) => s.style);
  const set = useMapStyleStore((s) => s.setStyle);
  const reset = useMapStyleStore((s) => s.reset);
  const searched = !!useContext(FoundContext);
  const theme = useResolvedTheme();
  const dark = !onAir && (style.basemap === "auto" ? theme === "dark" : style.basemap === "dark");
  // The satellite map hides the basemap's own land, water, parks and buildings.
  const onRadar = useAppStore((s) => s.radar.satelliteMap);
  const onPanel = useProSatellite();
  const covered = onRadar || onPanel;
  const setRadar = useAppStore((s) => s.setRadar);
  const moveButtons = useAppStore((s) => s.radar.moveButtons);
  // Beside a map, the way to the terrain's server is opened when its switches come in sight: the first tile needn't wait for that.
  const beside = !!zoom;
  useEffect(() => {
    if (!beside) return;
    const link = Object.assign(document.createElement("link"), { rel: "preconnect", href: new URL(TERRAIN_SOURCE.tiles[0]).origin, crossOrigin: "anonymous" });
    document.head.append(link);
    return () => link.remove();
  }, [beside]);
  const line = (key: "countries" | "states") => (patch: Partial<LineStyle>) => set({ [key]: { ...style[key], ...patch } } as Partial<MapStyle>);

  return (
    <div className="space-y-4">
      {!searched && <MapPresets />}
      <Found is="Basemap">
        <BasemapChoice />
      </Found>

      {/* Never on air. Its place is kept until it's here. */}
      <Found is="Living map">
      {onAir || (
        <div className="min-h-16">
          <LivingSwitch covered={covered} />
        </div>
      )}
      </Found>

      <Heading>{t("Terrain")}</Heading>
      <Found is="Terrain shading">
      <Slider
        id="map-hillshade"
        label={t("Terrain shading")}
        aside={style.hillshade > 0 ? pct(style.hillshade) : t("Off")}
        min={style.terrain3d ? LEAST_SHADE_IN_3D : 0}
        max={1}
        step={0.1}
        value={style.hillshade}
        onChange={(hillshade) => set({ hillshade })}
      />
      {style.terrain3d && style.hillshade <= LEAST_SHADE_IN_3D && <p className="label -mt-3">{t("3D terrain needs some shading to be seen.")}</p>}
      </Found>
      <Found is="3D terrain">
      <div>
        <Toggle label={t("3D terrain")} checked={style.terrain3d} onChange={(terrain3d) => set({ terrain3d })} />
        <p className="label">
          {onAir
            ? t("Tilt and turn the map with the right mouse button, two fingers, or Shift and the arrow keys. A button with the other tools lays it flat again.")
            : t("On the radar map, with terrain shading. Tilt and turn it with the right mouse button, two fingers, or Shift and the arrow keys. The north arrow by the zoom buttons lays it flat again.")}
        </p>
        {style.terrain3d && (
          <div className="mt-2">
            <Slider
              id="map-exaggeration"
              label={t("Height")}
              aside={times(style.exaggeration)}
              min={LIMITS.exaggeration[0]}
              max={LIMITS.exaggeration[1]}
              step={0.25}
              value={style.exaggeration}
              onChange={(exaggeration) => set({ exaggeration })}
            />
          </div>
        )}
      </div>
      </Found>

      <Found is="3D buildings">
      <div className="-mt-2">
        <Toggle label={t("3D buildings")} checked={style.buildings3d} onChange={(buildings3d) => set({ buildings3d })} />
        <p className="label">{t("On the radar map when you zoom in to the streets, with or without 3D terrain. Heights are partly estimated. At night some windows are lit on the dark map: which ones is made up.")}</p>
      </div>
      </Found>
      <Found is="Shadows">
        <div className="-mt-2 min-h-16">
          <ShadowsSwitch light={!covered && !dark} covered={covered} />
        </div>
      </Found>

      <Found is="Buttons to move the map">
      {!onAir && (
        <div className="-mt-2">
          <Toggle label={t("Buttons to move the map")} checked={moveButtons} onChange={(on) => setRadar({ moveButtons: on })} />
          <p className="label">{t("Four arrows on the radar map, so nobody has to drag it. With a keyboard: Tab to the map, then the arrow keys, + and −.")}</p>
        </div>
      )}
      </Found>

      <Heading>{t("Borders")}</Heading>
      <div className="-mt-2">
        <Found is="Countries">
        <Toggle label={t("Countries")} checked={style.countries.show} onChange={(show) => line("countries")({ show })} />
        {style.countries.show && <LineDetails id="map-countries" name={t("Countries")} line={style.countries} onChange={line("countries")} />}
        </Found>
        <Found is="States and provinces">
        <Toggle label={t("States and provinces")} checked={style.states.show} onChange={(show) => line("states")({ show })} />
        {style.states.show && <LineDetails id="map-states" name={t("States and provinces")} line={style.states} onChange={line("states")} />}
        </Found>
        <Found is="Counties">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 pointer-coarse:min-h-11">
          <span className="text-[13px] text-ink-2">{t("Counties")}</span>
          <Segmented<CountyMode>
            ariaLabel={t("Counties")}
            size="sm"
            value={style.counties.show}
            onChange={(show) => set({ counties: { ...style.counties, show } })}
            options={[
              { value: "off", label: t("Off") },
              { value: "near", label: t("Zoomed in") },
              { value: "always", label: t("Always") },
            ]}
          />
        </div>
        {style.counties.show === "near" && <p className="label pb-2">{t("Drawn from about city scale. Always shows US counties at every zoom.")}</p>}
        {style.counties.show !== "off" && (
          <LineDetails id="map-counties" name={t("Counties")} line={style.counties} onChange={(patch) => set({ counties: changeCounties(style.counties, patch, zoom?.() ?? null) })} />
        )}
        </Found>
      </div>

      <Heading>{t("Roads")}</Heading>
      <Found is="Roads">
      <Segmented<RoadMode>
        ariaLabel={t("Roads")}
        size="sm"
        stretch
        value={style.roads}
        onChange={(roads) => set({ roads })}
        options={[
          { value: "off", label: t("Off") },
          { value: "major", label: t("Highways") },
          { value: "all", label: t("All roads") },
        ]}
      />
      {style.roads !== "off" && <ColorChoice label={t("Road color")} value={style.roadColor} presets={ROAD_COLORS} onChange={(roadColor) => set({ roadColor })} />}
      </Found>

      <Found is="Streets and houses through the radar">
      <div className="-mt-1">
        <Toggle label={t("Streets and houses through the radar")} checked={style.streetLines} onChange={(streetLines) => set({ streetLines })} />
        <p className="label">{t("See which streets are under the storm: thin lines over the radar when you zoom in.")}</p>
      </div>
      </Found>

      {covered && !searched && (
        <>
          <Heading>{t("Satellite map")}</Heading>
          <PhotoChoice />
        </>
      )}

      <Heading>{t("Labels")}</Heading>
      {onAir && (
        <p id={quiet} className="label -mt-2">
          {t("The picture has town names of its own. Smaller names and buildings stay off it, so it's clear in a small video.")}
        </p>
      )}
      <div className="-mt-2">
        <Found is="Cities and places">
        <Toggle label={t("Cities and places")} checked={style.placeLabels} onChange={(placeLabels) => set({ placeLabels })} />
        </Found>
        <Found is="Road names">
        <Toggle label={t("Road names")} checked={style.roadLabels} onChange={(roadLabels) => set({ roadLabels })} {...left} />
        </Found>
        <Found is="Rivers, lakes and seas">
        <Toggle label={t("Rivers, lakes and seas")} checked={style.waterLabels} onChange={(waterLabels) => set({ waterLabels })} {...left} />
        </Found>
        <Found is="Airports, parks and peaks">
        <Toggle label={t("Airports, parks and peaks")} checked={style.poiLabels} onChange={(poiLabels) => set({ poiLabels })} {...left} />
        </Found>
      </div>
      <Found is="Label size">
      {!onAir && (
        <Slider
          id="map-label-size"
          label={t("Label size")}
          aside={pct(style.labelSize)}
          min={LIMITS.labelSize[0]}
          max={LIMITS.labelSize[1]}
          step={0.1}
          value={style.labelSize}
          onChange={(labelSize) => set({ labelSize })}
        />
      )}
      </Found>

      <Heading>{t("Land and water")}</Heading>
      {covered && !searched && (
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="label min-w-0 flex-1">{t("The satellite map covers these.")}</p>
          <Button size="sm" onClick={() => setRadar({ satelliteMap: false })}>
            {t("Turn off the satellite map")}
          </Button>
        </div>
      )}
      <Found is="Water color">
      <div className="space-y-1.5">
        <p className="label">{t("Water")}</p>
        <ColorChoice label={t("Water color")} value={style.water} presets={WATER_COLORS} onChange={(water) => set({ water })} />
      </div>
      </Found>
      <Found is="Land color">
      <div className="space-y-1.5">
        <p className="label">{t("Land")}</p>
        {dark && (
          <Segmented<string>
            ariaLabel={t("Land of the dark map")}
            size="sm"
            value={style.land ?? NIGHT}
            onChange={(land) => set({ land: land === NIGHT ? null : land })}
            options={[
              { value: NIGHT, label: t("Night blue"), title: t("From afar, with the lights of towns. Rain and warnings lie on black.") },
              { value: DARK_LAND, label: t("Black") },
            ]}
          />
        )}
        <ColorChoice label={t("Land color")} value={style.land} presets={LAND_COLORS} onChange={(land) => set({ land })} />
      </div>
      </Found>
      <div className="-mt-1">
        <Found is="Parks, woods and land use">
        <Toggle label={t("Parks, woods and land use")} checked={style.landcover} onChange={(landcover) => set({ landcover })} />
        </Found>
        <Found is="Buildings">
        <Toggle label={t("Buildings")} checked={style.buildings} onChange={(buildings) => set({ buildings })} {...left} />
        </Found>
      </div>

      {!searched && !isDefaultStyle(style) && (
        <Button size="sm" onClick={reset}>
          <RotateCcw className="size-3.5" aria-hidden />
          {t("Reset the map style")}
        </Button>
      )}
    </div>
  );
}
