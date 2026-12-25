"use client";

import { useMemo } from "react";
import type { StormWindState, WindRadarShown } from "@/hooks/use-storm-wind";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { compassPoint } from "@/lib/geo";
import type { Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/use-t";
import { MS_TO_KT, type Rgb } from "@/lib/pro/surface-look";
import { formatHeight } from "@/lib/pro/volume3d";
import type { StormMotion } from "@/lib/pro/wind/motion";
import { COARSE_KM, FULL_KM, type NoWind } from "@/lib/pro/wind/radars";
import type { Strongest } from "@/lib/pro/wind/storm-wind";
import { ARROW_DARK, ARROW_KM, ARROW_LIGHT, ARROW_MS, arrowHeight, arrowMesh, RISING, roughly, SINKING, STORM_KM, TURNING, WEAKEST_AIR } from "@/lib/pro/wind/wind-look";
import type { Volume3dSettings } from "@/store/pro-store";
import { Toggle } from "../ui/toggle";
import { Segmented } from "../ui/segmented";
import type { SceneSurface } from "./volume-canvas";

/** What the 3D view draws of the wind: arrows at one height, and striped shells of rising, sinking and turning air. */
export function useWindSurfaces(wind: StormWindState, settings: Volume3dSettings, dark: boolean): SceneSurface[] {
  const { windKm, radiusKm, exaggeration } = settings;
  // Over the ground a motion that's off hardly changes them; without the storm's motion they'd be off by as much.
  const windRelative = settings.windRelative && wind.state === "ready" && wind.clear;
  const [found, shells, motion] = wind.state === "ready" ? [wind.wind, wind.shells, wind.motion] : [null, null, null];
  const [east, north] = [motion?.east, motion?.north];
  const arrows = useMemo(
    () => found && arrowMesh(found, windKm, windRelative && east !== undefined && north !== undefined ? { east, north } : null, radiusKm, exaggeration),
    [found, windKm, windRelative, east, north, radiusKm, exaggeration],
  );
  return useMemo(() => {
    if (!arrows) return [];
    const out: SceneSurface[] = [{ mesh: arrows, color: dark ? ARROW_DARK : ARROW_LIGHT, opacity: 1, order: 200 }];
    if (shells?.rising) out.push({ mesh: shells.rising, ...RISING, opacity: 1, order: 200 });
    if (shells?.sinking) out.push({ mesh: shells.sinking, ...SINKING, opacity: 1, order: 200 });
    if (shells) out.push({ mesh: shells.rotation, ...TURNING, opacity: 1, order: 200 });
    return out;
  }, [arrows, shells, dark]);
}

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1e6));
const zulu = (ms: number) => new Date(ms).toISOString().slice(11, 16).replace(":", "") + "Z";
const inKnots = (ms: number) => Math.round(ms * MS_TO_KT);

/** Why there's no wind from two radars here, in one line. `now` is null when looking back. */
export function whyNot(no: NoWind, t: Translator, distance: (km: number) => string, now: number | null): string {
  const [a, b] = no.radars;
  const both = { a: a.icao, km: distance(a.km), b: b.icao, km2: distance(b.km) };
  switch (no.why) {
    case "far":
      return a.km <= COARSE_KM
        ? t("Not possible here: only {a} is near enough ({km}). The next one, {b}, is {km2} away, and both have to be within {max}.", { ...both, max: distance(COARSE_KM) })
        : t("Not possible here: the nearest radars, {a} ({km}) and {b} ({km2}), are too far away. Both have to be within {max}.", { ...both, max: distance(COARSE_KM) });
    case "opposite":
      return t("Not possible here: {a} ({km}) and {b} ({km2}) look at the storm from opposite sides, so both measure the same part of the wind.", both);
    case "same-side":
      return t("Not possible here: {a} ({km}) and {b} ({km2}) look at the storm from the same side, so both measure the same part of the wind.", both);
    case "silent":
      return now == null || no.last == null
        ? t("Not possible: {site} has no volume from this time.", { site: no.icao })
        : t("Not possible right now: {site} has sent nothing for {n} minutes.", { site: no.icao, n: Math.round((now - no.last) / 60_000) });
    case "slow":
      return now == null
        ? t("Not possible: {site} was scanning slowly then, for snow and clear air. The wind needs its faster storm scans.", { site: no.icao })
        : t("Not possible right now: {site} is scanning slowly, for snow and clear air. The wind needs its faster storm scans.", { site: no.icao });
    case "little-echo":
      return t("Not possible here: {a} and {b} both see too little echo in this storm.", both);
    case "no-motion":
      return t("Not possible: the storm's motion isn't known. Mark it with the Storm vector tool.");
  }
}

function Swatch({ color }: { color: Rgb }) {
  const css = `rgb(${color.map((v) => Math.round(v * 255)).join(",")})`;
  return <span aria-hidden className="mr-1 inline-block size-3 rounded-[2px] border border-line align-[-2px]" style={{ background: `repeating-linear-gradient(135deg, ${css} 0 2px, transparent 2px 4px)` }} />;
}

/** The wind's part of the 3D panel: its switch, what's going on, what was found, and how it's drawn. */
export function VolumeWind({ wind, settings, ground, at, onChange }: { wind: StormWindState; settings: Volume3dSettings; ground: number; at: number | null; onChange: (patch: Partial<Volume3dSettings>) => void }) {
  const t = useT();
  const fmt = useFormat();
  const now = useNow();
  const imperial = fmt.units.height === "ft";
  const speed = (ms: number) => t("{ms}\u00a0m/s ({kt}\u00a0kt)", { ms, kt: inKnots(ms) });
  const button = "text-[12px] text-accent hover:underline";
  const line = "text-[12px] text-ink-2";

  const radar = (r: WindRadarShown) => {
    const from = { site: r.icao, km: fmt.distanceKm(r.km), time: zulu(r.time) };
    return at != null ? t("{site}, {km} away, {time}", from) : t("{site}, {km} away, {time} ({n} min ago)", { ...from, n: Math.max(0, Math.round((now - r.time) / 60_000)) });
  };
  const strong = (s: Strongest | null) => {
    const range = s && roughly(s.ms);
    return range ? t("roughly {from} to {to}\u00a0m/s ({kt} to {kt2}\u00a0kt) at {h}", { from: range[0], to: range[1], kt: inKnots(range[0]), kt2: inKnots(range[1]), h: formatHeight(s.km, imperial) }) : t("under 5 m/s");
  };

  const moving = (m: StormMotion) => t("Moving {dir} at about {speed}.", { dir: t(compassPoint((Math.atan2(m.east, m.north) * 180) / Math.PI)), speed: fmt.wind(Math.hypot(m.east, m.north)) });

  // Whether there's any rising and sinking air to talk about, and a number for one of them.
  const upright = wind.state === "ready" && !!wind.wind.up;
  const given = upright && [wind.wind.rising, wind.wind.sinking].some((s) => s && roughly(s.ms));

  const range = "mt-1 block w-full accent-[var(--color-accent)]";
  return (
    <div className="space-y-2">
      <div>
        <Toggle label={t("Wind from two radars")} checked={settings.wind} onChange={(v) => onChange({ wind: v })} />
        {!settings.wind && <p className="label">{t("Works out the wind inside the storm. Loads about 10 to 50 MB.")}</p>}
      </div>
      <div role="status" className={wind.state === "off" || wind.state === "ready" ? "sr-only" : line}>
        {wind.state === "no" && whyNot(wind.no, t, fmt.distanceKm, at != null ? null : now)}
        {wind.state === "ask" && (
          <>
            {t("This connection may cost money or be slow.")}{" "}
            <button type="button" className={button} onClick={wind.load}>
              {t("Load {n} MB", { n: megabytes(wind.bytes) })}
            </button>
          </>
        )}
        {wind.state === "loading" && (wind.bytes ? t("Loading {n} MB from {a} and {b}…", { n: megabytes(wind.bytes), a: wind.radars[0]!.icao, b: wind.radars[1]!.icao }) : t("Looking for two radars…"))}
        {wind.state === "solving" && t("Working out the wind…")}
        {wind.state === "failed" && (
          <>
            {t("The wind couldn't be worked out.")}{" "}
            <button type="button" className={button} onClick={wind.again}>
              {t("Try again")}
            </button>
          </>
        )}
        {wind.state === "ready" && t("The wind is ready.")}
      </div>
      {wind.state === "ready" && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
            <dt className="text-ink-2">{t("Radars")}</dt>
            <dd className="text-ink tabular">
              {wind.radars.map((r) => (
                <span key={r.icao} className="block">
                  {radar(r)}
                </span>
              ))}
            </dd>
            <dt className="text-ink-2">{t("Both see it")}</dt>
            <dd className="text-ink tabular">{t("from about {h} up", { h: formatHeight(wind.wind.fromKm, imperial) })}</dd>
            <dt className="text-ink-2">{t("Motion")}</dt>
            <dd className="text-ink tabular">{wind.clear ? moving(wind.motion) : t("Not clear from the echo here.")}</dd>
            <dt className="text-ink-2">{upright ? t("Rising air") : t("Rising and sinking air")}</dt>
            <dd className="text-ink">
              {wind.coarse
                ? t("Can't be told: {site} is over {km} away. The wind across is coarse too.", { site: wind.radars[1]!.icao, km: fmt.distanceKm(FULL_KM) })
                : wind.wind.strong
                  ? strong(wind.wind.rising)
                  : t("Can't be told here: this is rain or snow without a strong storm.")}
            </dd>
            {upright && (
              <>
                <dt className="text-ink-2">{t("Sinking air")}</dt>
                <dd className="text-ink">{strong(wind.wind.sinking)}</dd>
              </>
            )}
          </dl>
          {given && <p className="label">{t("The strongest within {km} of the spot. In a steady storm the real peak is usually stronger, but the number can also be too high.", { km: fmt.distanceKm(STORM_KM) })}</p>}
          <p className="label">{t("Speeds, arrows and stripes are worked out, not measured. Nothing smaller than about {km} shows, so a tornado doesn't.", { km: fmt.distanceKm(4) })}</p>
          <label className="block">
            <span className="flex items-baseline justify-between">
              <span className="label">{t("Arrows at")}</span>
              <span className="label tabular">{formatHeight(arrowHeight(wind.wind, settings.windKm), imperial)}</span>
            </span>
            <input type="range" min={Math.max(0.5, Math.ceil(ground * 2) / 2)} max={15} step={0.5} value={settings.windKm} aria-valuetext={formatHeight(arrowHeight(wind.wind, settings.windKm), imperial)} onChange={(e) => onChange({ windKm: Number(e.target.value) })} className={range} />
          </label>
          {wind.clear ? (
            <Segmented
              ariaLabel={t("Arrows show the wind")}
              size="sm"
              stretch
              value={settings.windRelative ? "storm" : "ground"}
              onChange={(v) => onChange({ windRelative: v === "storm" })}
              options={[
                { value: "storm", label: t("Without the storm's motion") },
                { value: "ground", label: t("Over the ground") },
              ]}
            />
          ) : (
            <p className="label">{t("The arrows show the wind over the ground. To take the storm's motion out of them, mark it with the Storm vector tool.")}</p>
          )}
          <p className="label">{t("An arrow of {km} is {speed}.", { km: fmt.distanceKm(ARROW_KM), speed: speed(ARROW_MS) })}</p>
          {upright && (
            <label className="block">
              <span className="flex items-baseline justify-between">
                <span className="label">{t("Rising and sinking air from")}</span>
                <span className="label tabular">{speed(settings.windMs)}</span>
              </span>
              <input type="range" min={WEAKEST_AIR} max={30} step={1} value={settings.windMs} aria-valuetext={speed(settings.windMs)} onChange={(e) => onChange({ windMs: Number(e.target.value) })} className={range} />
            </label>
          )}
          <p className="label">
            {upright && (
              <>
                <Swatch color={RISING.color} />
                {t("rising")} <Swatch color={SINKING.color} />
                {t("sinking")}{" "}
              </>
            )}
            <Swatch color={TURNING.color} />
            {t("turning, like a mesocyclone")}
          </p>
        </>
      )}
    </div>
  );
}
