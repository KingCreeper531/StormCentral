"use client";

import { ChevronDown } from "lucide-react";
import { useContext, useId, useMemo, useState } from "react";
import { useSession } from "@/hooks/queries";
import { useIn48 } from "@/hooks/use-in48";
import { lower48InView } from "@/lib/radar/areas";
import { seesLightning } from "@/lib/radar/beyond";
import { OWN_MAP_HIDDEN } from "@/lib/radar/joined-basics";
import { deviceFrameBudget, frameChoices } from "@/lib/radar/frames";
import { familiesAvailable, FAMILIES, resolveTilts, type TiltPrefix } from "@/lib/radar/products";
import { noRadarSees } from "@/lib/radar/unseen";
import { nearestSites, type RadarSite } from "@/lib/radar/site-utils";
import { useFormat } from "@/hooks/use-format";
import { useCanRecolor } from "@/hooks/use-safe-colors";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { FIELDS, MODEL_FIELDS, type ModelFieldSetting } from "@/lib/model-fields/scales";
import { surgeChoice } from "@/lib/surge/when";
import { cn } from "@/lib/utils";
import type { RadarSettings } from "@/store/app-store";
import { useGisStore } from "@/store/gis-store";
import { useMapStyleStore } from "@/store/map-style-store";
import Link from "../ui/link";
import { Found, FoundContext } from "../ui/found";
import { Toggle } from "../ui/toggle";
import { SignInNote } from "../ui/sign-in-note";
import { AlertKindsPicker } from "./alert-kinds";
import { Segmented } from "../ui/segmented";
import { GisManager } from "../map/gis-manager";
import { PhotoChoice } from "../map/photo-choice";
import { sentenceCase } from "./radar-legend";
import { useHasNextHour } from "@/hooks/use-next-hour";
import { NEXT_HOUR_LIMITS } from "@/lib/next-hour/words";
import { OwnMapToggle } from "./own-map-parts";
import { RingOptions } from "./ring-options";
import { SignPicker } from "./sign-picker";
import { SnowField } from "./snow-field";
import { SurgeField } from "./surge-field";

const INPUT =
  "h-9 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11";

function Field({ label, htmlFor, aside, children }: { label: string; htmlFor?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  const Tag = htmlFor ? "label" : "p";
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <Tag htmlFor={htmlFor} className="label">
          {label}
        </Tag>
        {aside && <span className="label tabular">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** The groups somebody opened in this visit: they are open again when the tab is. */
const opened = new Set<string>();

/** One subject of the list. `fold`: only its name until it's pressed, and how much in it is on (`on`): what's hidden mustn't surprise on the map. `plain`: its name where it stands open. */
export function Group({ title, plain = title, fold = false, on = 0, is, children }: { title: string; plain?: string; fold?: boolean; on?: number; /** What is chosen in it, where that isn't a number of things. */ is?: string | false; children: React.ReactNode }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(() => opened.has(title));
  const hits = useContext(FoundContext);
  const toggle = () => {
    if (open) opened.delete(title);
    else opened.add(title);
    setOpen(!open);
  };
  if (hits && !hits.groups.has(plain)) return null;
  if (!fold || hits)
    return (
      <section className="space-y-4 border-t border-line pt-4 first:border-t-0 first:pt-0">
        <h3 className="text-[0.8125rem] font-semibold text-ink">{plain}</h3>
        {children}
      </section>
    );
  return (
    <section>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle} className="flex min-h-12 w-full items-center gap-3 text-left text-sm font-semibold text-ink [--focus-offset:-3px]">
          <span className="min-w-0 flex-1 break-words">{title}</span>
          {(is || on > 0) && <span className="shrink-0 text-[0.8125rem] font-normal text-ink-2 tabular">{is || t.plural(on, "1 on", "{n} on")}</span>}
          <ChevronDown className={cn("size-5 shrink-0 text-ink-2", open && "rotate-180")} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={id} className="space-y-4 pt-1 pb-5">
          {children}
        </div>
      )}
    </section>
  );
}

const ROWS = "-mt-1 divide-y divide-line";
const count = (...on: boolean[]) => on.filter(Boolean).length;

export function RadarControls({
  settings,
  onChange,
  site,
  available,
  location,
  archived,
  onAir = false,
  autoAreas,
  nextHour,
  first,
}: {
  settings: RadarSettings;
  /** A phone: what is used most in a storm comes first, with these two in it, and the rest is in groups that open. */
  first?: { kind: React.ReactNode; look: React.ReactNode };
  onChange: (r: Partial<RadarSettings>) => void;
  site: RadarSite | null;
  available: ReadonlySet<string> | null;
  /** The automatic outlook's areas, under its switch: on the map an official product over one gets the tap. */
  autoAreas?: React.ReactNode;
  /** What the chance for the next hour says of the place, under its switch. */
  nextHour?: React.ReactNode;
  location: { lat: number; lon: number };
  /** Looking back at a past moment, which only has the mosaic, the warnings and the storm reports. */
  archived: boolean;
  /** Broadcast mode's map. */
  onAir?: boolean;
}) {
  const fmt = useFormat();
  const canRecolor = useCanRecolor();
  const t = useT();
  const hasNextHour = useHasNextHour();
  const isSite = settings.source === "site";
  // Only products the radar actually has: the rest would load an empty loop.
  const families = familiesAvailable(available);
  const activeFamily = isSite && families.includes(settings.family) ? settings.family : "reflectivity";
  const tilts = isSite ? resolveTilts(activeFamily, available) : [];
  const nearby = nearestSites(location, 6);
  const frames = useMemo(() => frameChoices(settings.frames, deviceFrameBudget()), [settings.frames]);
  const signedOut = useSession().data === null;
  // Under a switch that's on but has nothing to show for a past moment. It counts again back at live.
  const past = archived && t("Not in the archive.");
  const ownLayers = useGisStore((s) => s.layers.filter((l) => l.enabled).length);
  const in3d = useMapStyleStore((s) => s.style.terrain3d);
  const quiet = onAir && t("Not in the picture on air: too small for a video.");
  const { lat, lon } = location;
  const states = useIn48(location) === false && t("Covers the lower 48 states only.");
  // The model goes a little past the border: as far as the time bar shows it.
  const noModel = !lower48InView([lon, lat, lon, lat]) && t("This forecast doesn't reach your place.");
  const noLightning = !seesLightning(location) && t("The lightning satellites don't see your place. No bolts there doesn't mean no lightning.");
  const pastLine = (on: boolean) => past && on && <p className="label mt-1.5">{past}</p>;

  const tracks = (
    <Found is="Projected storm tracks">
      <Toggle label={t("Projected storm tracks")} waiting={!onAir && !settings.showWarnings && t("Waiting for NWS warnings: the paths are drawn with them.")} checked={settings.showTracks} onChange={(showTracks) => onChange({ showTracks })} />
    </Found>
  );
  const lightning = (
    <Found is="Lightning (last 15 min)">
      <Toggle label={t("Lightning (last 15 min)")} waiting={past || noLightning} checked={settings.showLightning} onChange={(showLightning) => onChange({ showLightning })} />
    </Found>
  );
  const reports = (
    <Found is="NWS storm reports">
      <Toggle label={t("NWS storm reports")} checked={settings.showStormReports} onChange={(showStormReports) => onChange({ showStormReports })} />
    </Found>
  );
  const safeColors = (
    <Found is="Color-blind safe colors">
      <div>
        <Toggle label={t("Color-blind safe colors")} blocked={!canRecolor && t("This browser doesn't let the app change the colors.")} waiting={onAir ? t("Viewers see the usual colors.") : activeFamily !== "reflectivity" && t("Shown with reflectivity only.")} checked={settings.safeColors} onChange={(safeColors) => onChange({ safeColors })} />
        <p className="label">{t("Reflectivity from dark blue to light yellow, so rain and warnings can be told apart without red and green. Radar from Germany, Finland, the Netherlands and Japan keeps its own colors.")} {t("On the map, flash flood warnings get ticks along the inside of their edge.")}</p>
      </div>
    </Found>
  );
  const loop = (
    <>
      <Found is={["Frames", "Opacity"]}>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <Field label={t("Frames")} htmlFor="radar-frames">
            <select id="radar-frames" value={frames.value} onChange={(e) => onChange({ frames: Number(e.target.value) })} className={INPUT}>
              {frames.choices.map((n) => (
                <option key={n} value={n}>
                  {t("{n} frames", { n })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Opacity")} htmlFor="radar-opacity" aside={`${Math.round(settings.opacity * 100)}%`}>
            <input
              id="radar-opacity"
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={settings.opacity}
              onChange={(e) => onChange({ opacity: Number(e.target.value) })}
              className="block h-9 w-full accent-[var(--color-accent)] pointer-coarse:h-11"
            />
          </Field>
        </div>
      </Found>
      <Found is="Loop history">
        <Field label={t("Loop history")}>
          <Segmented
            ariaLabel={t("Loop history")}
            size="sm"
            stretch
            value={settings.history}
            onChange={(history) => onChange({ history })}
            options={[
              { value: "latest", label: t("Latest scans") },
              { value: "2h", label: t("2 hours") },
              { value: "4h", label: t("4 hours") },
            ]}
          />
          <p className="label mt-1.5">{t("Longer histories spread the same number of frames over more time, to see how storms evolved.")}</p>
        </Field>
      </Found>
      <Found is="Smoothed radar">
        <div>
          <Toggle label={t("Smoothed radar")} checked={settings.smooth} onChange={(smooth) => onChange({ smooth })} />
          <p className="label">{t("Blends pixels when zoomed in for a cleaner picture. Velocity and dual-pol stay sharp.")}</p>
        </div>
      </Found>
      {!first && safeColors}
      <Found is="Smooth cross-fade">
        <Toggle label={t("Smooth cross-fade")} waiting={in3d && t("Off while 3D terrain is on.")} checked={settings.crossfade} onChange={(crossfade) => onChange({ crossfade })} />
      </Found>
      <Found is="Other countries' radar">
        <div>
          <Toggle label={t("Other countries' radar")} waiting={past} checked={settings.intlRadar} onChange={(intlRadar) => onChange({ intlRadar })} />
          <p className="label">{t("National weather services' composites (Canada, Germany, Finland, Netherlands, Japan), matched to the loop's times.")}</p>
        </div>
      </Found>
    </>
  );
  const future = (
    <>
      <Found is="Future radar (next hour)">
        <div>
          <Toggle label={t("Future radar (next hour)")} waiting={past || (activeFamily !== "reflectivity" && t("Shown with reflectivity only."))} checked={settings.nowcast} onChange={(nowcast) => onChange({ nowcast })} />
          {settings.nowcast && <p className="label">{t("An extrapolation: storms keep moving the way they are, but don't grow, weaken or form.")}</p>}
        </div>
      </Found>
      {/* Nothing of it where the server doesn't make it; whoever had it on can still turn it off, and reads why it's gone. */}
      {!onAir && (hasNextHour || settings.showNextHour) && (
        <Found is="Chance of rain in the next hour (Experiment)">
          <div>
            <Toggle label={t("Chance of rain in the next hour (Experiment)")} waiting={past || (isSite && t("Shown with the national mosaic only.")) || states} checked={settings.showNextHour} onChange={(showNextHour) => onChange({ showNextHour })} />
            <p className="label">{t("A computer that learned from four years of radar says how likely rain or storms are within the hour, place by place. {limits} While it's on, weak storm cells and reports of rain and snow step back from the map.", { limits: t(NEXT_HOUR_LIMITS) })}</p>
            {settings.showNextHour && nextHour}
          </div>
        </Found>
      )}
      <Found is="Future radar (next 6 hours)">
        <div>
          <Toggle label={t("Future radar (next 6 hours)")} waiting={past || (isSite && t("Shown with the national mosaic only.")) || noModel} checked={settings.future} onChange={(future) => onChange({ future })} />
          <p className="label">{t("HRRR model forecast after the live scans, in its own part of the time bar.")}</p>
        </div>
      </Found>
    </>
  );
  const sky = (
    <>
      <Found is="GOES satellite">
        <Field label={t("GOES satellite")}>
          <Segmented
            ariaLabel={t("Satellite imagery")}
            size="sm"
            stretch
            value={settings.satellite}
            onChange={(satellite) => onChange({ satellite })}
            options={[
              { value: "off", label: t("Off") },
              { value: "infrared", label: t("Infrared") },
              { value: "visible", label: t("Visible") },
            ]}
          />
          {pastLine(settings.satellite !== "off")}
          {settings.satellite === "visible" && <p className="label mt-1.5">{t("Visible imagery is dark at night; infrared works around the clock.")}</p>}
        </Field>
      </Found>
      <Found is="Satellite map (no clouds)">
        <div>
          <Toggle label={t("Satellite map (no clouds)")} checked={settings.satelliteMap} onChange={(satelliteMap) => onChange({ satelliteMap })} />
          <p className="label">{t("Cloud-free pictures of the ground in place of the plain map, under the radar. Borders, roads and place names stay on top.")}</p>
          {settings.satelliteMap && (
            <div className="mt-2">
              <PhotoChoice />
            </div>
          )}
        </div>
      </Found>
      <Found is="Snow">
        <div>
          <SnowField settings={settings} onChange={onChange} outside={!!states} />
          {pastLine(settings.snow !== "off")}
        </div>
      </Found>
    </>
  );
  const storms = (
    <>
      <Found is="NWS warnings">
        <Toggle label={t("NWS warnings")} checked={settings.showWarnings} onChange={(showWarnings) => onChange({ showWarnings })} />
        {settings.showWarnings && (
          <div className="space-y-2 py-2.5">
            <p className="label">{archived ? t("The archive has storm-based warnings. The rest shows again back at live.") : t("Storm-based warnings always show. Also draw:")}</p>
            <AlertKindsPicker settings={settings} onChange={onChange} />
          </div>
        )}
      </Found>
      <Found is="Warnings of other countries">
        <Toggle label={t("Warnings of other countries")} waiting={past} checked={settings.worldAlerts} onChange={(worldAlerts) => onChange({ worldAlerts })} />
        {settings.worldAlerts && (
          <Link href="/world-warnings" className="note block w-fit py-2 underline underline-offset-2 pointer-coarse:py-3">
            {t("Which countries are in")}
          </Link>
        )}
      </Found>
      {COMMUNITY_ENABLED && (
        <Found is="Spotter network warnings (unofficial)">
        <Toggle
          label={t("Spotter network warnings (unofficial)")}
          waiting={past || (signedOut && <SignInNote next="/?mode=severe">{t("Seen by signed-in members.")}</SignInNote>) || (onAir && !settings.showWarnings && t("Waiting for NWS warnings: on air, spotter warnings are drawn with them."))}
          checked={settings.showSpotterWarnings}
          onChange={(showSpotterWarnings) => onChange({ showSpotterWarnings })}
        />
        </Found>
      )}
      {!first && tracks}
      {!first && lightning}
      <Found is="Radar-detected rotation (TVS)">
        <div className="pb-2.5">
          <Toggle label={t("Radar-detected rotation (TVS)")} waiting={past} checked={settings.showTvs} onChange={(showTvs) => onChange({ showTvs })} />
          <p className="label">{t("A pink triangle where the radar finds a tight, fast rotation in a storm. Most of these happen without a tornado.")}</p>
        </div>
      </Found>
      <Found is="Radar storm cells">
        <Toggle label={t("Radar storm cells")} waiting={past} checked={settings.showCells} onChange={(showCells) => onChange({ showCells })} />
      </Found>
      {!first && reports}
      <Found is="Hurricanes and tropical storms">
        <Toggle label={t("Hurricanes and tropical storms")} waiting={past} checked={settings.showTropical} onChange={(showTropical) => onChange({ showTropical })} />
      </Found>
      <Found is="SPC Day 1 outlook">
        <Toggle label={t("SPC Day 1 outlook")} waiting={past || states} checked={settings.showOutlook} onChange={(showOutlook) => onChange({ showOutlook })} />
        {settings.showOutlook && (
          <div className="py-2.5">
            <Segmented
              ariaLabel={t("Outlook hazard")}
              size="sm"
              stretch
              value={settings.outlookKind}
              onChange={(outlookKind) => onChange({ outlookKind })}
              options={[
                { value: "categorical", label: t("Risk") },
                { value: "tornado", label: t("Tornado") },
                { value: "hail", label: t("Hail") },
                { value: "wind", label: t("Wind") },
              ]}
            />
          </div>
        )}
      </Found>
      {!onAir && (
        <Found is="Automatic storm outlook (Experiment)">
          <div className="pb-2.5">
            <Toggle label={t("Automatic storm outlook (Experiment)")} waiting={past || states} checked={settings.showAutoOutlook} onChange={(showAutoOutlook) => onChange({ showAutoOutlook })} />
            <p className="label">{t("Unofficial. Every hour a computer draws where severe storms are possible in the next hours and writes why. Without an area on the map it has nothing to say, and storms can still happen.")}</p>
            <Link href="/outlook-record" className="inline-flex items-center text-[0.8125rem] leading-5 text-accent hover:underline pointer-coarse:min-h-11">
              {t("How good has it been?")}
            </Link>
            {settings.showAutoOutlook && autoAreas}
          </div>
        </Found>
      )}
    </>
  );
  const more = (
    <>
      {COMMUNITY_ENABLED && (
        <Found is="Spotter reports (6 h)">
        <Toggle label={t("Spotter reports (6 h)")} waiting={past} checked={settings.showReports} onChange={(showReports) => onChange({ showReports })} />
        </Found>
      )}
      <Found is="Storm chasers (live)">
      {COMMUNITY_ENABLED && (
        <Toggle
          label={t("Storm chasers (live)")}
          waiting={past || (signedOut && <SignInNote next="/?mode=severe">{t("Sign in to see storm chasers.")}</SignInNote>)}
          checked={settings.showChasers}
          onChange={(showChasers) => onChange({ showChasers })}
        />
      )}
      {COMMUNITY_ENABLED && settings.showChasers && (
        <p className="label py-2.5">{t("Spotters sharing their live position, seen by signed-in members. Share yours in Settings → Account.")}</p>
      )}
      </Found>
      <Found is="Live cameras">
        <Toggle label={t("Live cameras")} waiting={past} checked={settings.showCams} onChange={(showCams) => onChange({ showCams })} />
        {settings.showCams && (
          <p className="label py-2.5">
            {t("Traffic cameras in California and Iowa, wildfire cameras across the West, river cameras nationwide and volcano cameras, from Caltrans, Iowa DOT, ALERTCalifornia and USGS. Tap one for its latest picture.")}
          </p>
        )}
      </Found>
      <Found is="Buoys">
        <Toggle label={t("Buoys")} waiting={past} checked={settings.showBuoys} onChange={(showBuoys) => onChange({ showBuoys })} />
        {settings.showBuoys && (
          <p className="label py-2.5">
            {t("NOAA buoys and coastal stations, colored by their latest wave height (gray: no wave sensor). Tap one for its waves, wind and water temperature.")}
          </p>
        )}
      </Found>
      <Found is="Wave forecast (48 h)">
        <Toggle label={t("Wave forecast (48 h)")} waiting={past} checked={settings.showWaves} onChange={(showWaves) => onChange({ showWaves })} />
        {settings.showWaves && (
          <p className="label py-2.5">{t("Wave height and direction over the sea from Open-Meteo's marine forecast. Pick the hour with the slider by the legend.")}</p>
        )}
      </Found>
      <Found is="Aviation weather">
        <Toggle label={t("Aviation weather")} waiting={past} checked={settings.showAviation} onChange={(showAviation) => onChange({ showAviation })} />
        {settings.showAviation && (
          <p className="label py-2.5">
            {t("Airports colored by flight category from their latest METAR (VFR green, MVFR blue, IFR red, LIFR magenta), with SIGMETs and AIRMETs, from the NOAA Aviation Weather Center. Airports show once the map spans a few states or less. Tap one for its METAR and TAF.")}
          </p>
        )}
      </Found>
      <Found is="Signs on the map when zoomed in">
        <SignPicker value={settings.placeSigns} blocked={quiet} onChange={(placeSigns) => onChange({ placeSigns })} />
      </Found>
      <Found is="Flood zones (FEMA)">
        <div className="pb-2.5">
          <Toggle label={t("Flood zones (FEMA)")} blocked={quiet} checked={settings.showFlood} onChange={(showFlood) => onChange({ showFlood })} />
          <p className="label">{t("Where FEMA's map has a high flood risk, as stripes over the radar when you zoom in close. Not today's flood.")}</p>
        </div>
      </Found>
      <Found is="Storm surge">
        <SurgeField value={surgeChoice(settings.surge)} blocked={past || quiet} className={INPUT} onChange={(surge) => onChange({ surge })} />
      </Found>
      <Found is="Radar sites">
        <Toggle label={t("Radar sites")} waiting={past} checked={settings.showSites} onChange={(showSites) => onChange({ showSites })} />
      </Found>
      <Found is="Range rings">
        <Toggle label={t("Range rings")} checked={settings.showRings} onChange={(showRings) => onChange({ showRings })} />
        {settings.showRings && (
          <RingOptions settings={settings} onChange={onChange}>
            {isSite ? t("Around the radar site.") : t("Around the selected location, or the radar site with single-site data.")}
          </RingOptions>
        )}
      </Found>
    </>
  );

  return (
    <div className={cn("text-sm", first ? "divide-y divide-line" : "space-y-5")}>
      {first && (
        <section className="pb-2">
          <h3 className="sr-only">{t("In a storm")}</h3>
          {first.kind}
          <div className={cn(ROWS, "mt-1.5")}>
            {tracks}
            {lightning}
            {reports}
          </div>
          {first.look}
          {safeColors}
        </section>
      )}
      <Group fold={!!first} title={t("Radar source")} plain={t("Radar")} is={isSite && (site?.icao ?? t("Single site"))}>
        <Found is="Source">
        <Field label={t("Source")}>
          <Segmented
            ariaLabel={t("Radar source")}
            stretch
            value={settings.source}
            onChange={(source) => onChange({ source, ...(source === "mosaic" ? { family: "reflectivity" as const } : {}) })}
            options={[
              { value: "mosaic", label: t("National mosaic") },
              { value: "site", label: t("Single site") },
            ]}
          />
        </Field>

        {!OWN_MAP_HIDDEN && !isSite && !onAir && <OwnMapToggle checked={settings.ownMap} move={settings.ownMapMove} onChange={onChange} waiting={past} />}

        {isSite && (
          <Field label={t("Radar site")} htmlFor="radar-site">
            <select
              id="radar-site"
              aria-describedby="radar-site-hint"
              value={site?.icao ?? ""}
              onChange={(e) => onChange({ site: e.target.value || null })}
              className={INPUT}
            >
              <option value="">{t("Nearest to location")}</option>
              {nearby.map((s) => (
                <option key={s.icao} value={s.icao}>
                  {s.icao} — {s.place}, {s.state} ({fmt.distanceKm(s.distanceKm)})
                </option>
              ))}
              {site && !nearby.some((n) => n.icao === site.icao) && (
                <option value={site.icao}>
                  {site.icao} — {site.place}, {site.state}
                </option>
              )}
            </select>
            <p id="radar-site-hint" className="label mt-1.5">
              {!site && !archived && `${noRadarSees(location, settings.intlRadar) ? t("No radar reaches here.") : `${t("No U.S. radar here")}.`} `}
              {t("You can also select a site on the map.")}
            </p>
          </Field>
        )}
        </Found>

        <Found is="Product">
          <Field label={t("Product")} aside={sentenceCase(t(FAMILIES[activeFamily].label))}>
            <div className="grid grid-cols-3 gap-0.5 rounded-[var(--radius-control)] border border-line bg-surface-2 p-0.5">
              {families.map((fam) => {
                const active = activeFamily === fam;
                return (
                  <button
                    key={fam}
                    type="button"
                    title={sentenceCase(t(FAMILIES[fam].label))}
                    aria-pressed={active}
                    onClick={() => onChange(isSite || fam === "reflectivity" ? { family: fam } : { source: "site", family: fam })}
                    className={cn(
                      "h-8 rounded-[4px] border font-mono text-xs font-medium transition-colors pointer-coarse:h-11",
                      active ? "border-line-strong bg-surface-3 text-ink" : "border-transparent text-ink-3 hover:text-ink",
                    )}
                  >
                    {FAMILIES[fam].short}
                  </button>
                );
              })}
            </div>
            {!isSite && families.length > 1 && <p className="label mt-1.5">{t("The other products switch to single-site data.")}</p>}
            {tilts.length < 2 && !families.includes("cc") && <p className="label mt-1.5">{t("Professional mode has the radars' other products and their higher tilts. Turn it on in Settings, General.")}</p>}
          </Field>
        </Found>

        <Found is="Product">
        {isSite && tilts.length > 1 && (
          <Field label={t("Elevation tilt")}>
            <Segmented
              ariaLabel={t("Elevation tilt")}
              size="sm"
              stretch
              value={tilts.some((x) => x.prefix === settings.tilt) ? settings.tilt : tilts[0]!.prefix}
              onChange={(tilt: TiltPrefix) => onChange({ tilt })}
              options={tilts.map((x) => ({ value: x.prefix, label: <span className="tabular">{x.angle}°</span>, title: x.code }))}
            />
          </Field>
        )}
        </Found>
      </Group>

      {first ? (
        <>
          <Group fold title={t("Loop and colors")}>{loop}</Group>
          <Group fold title={t("Future radar")} on={count(settings.nowcast, settings.showNextHour, settings.future)}>{future}</Group>
          <Group fold title={t("Satellite and snow")} on={count(settings.satellite !== "off", settings.satelliteMap, settings.snow !== "off")}>{sky}</Group>
        </>
      ) : (
        <Group title={t("Display")}>{loop}{future}{sky}</Group>
      )}

      <Group fold={!!first} title={t("Your layers")} on={ownLayers}>
        <Found is="Your layers">
          <GisManager />
        </Found>
      </Group>

      {first ? (
        <>
          <Group fold title={t("Warnings and storms")} on={count(settings.showWarnings, COMMUNITY_ENABLED && settings.showSpotterWarnings, settings.showTvs, settings.showCells, settings.showTropical, settings.showOutlook, settings.showAutoOutlook)}>
            <div className={ROWS}>{storms}</div>
          </Group>
          <Group fold title={t("More on the map")} on={count(settings.placeSigns.length > 0, COMMUNITY_ENABLED && settings.showReports, COMMUNITY_ENABLED && settings.showChasers, settings.showCams, settings.showBuoys, settings.showWaves, settings.showAviation, settings.showFlood, settings.showSites, settings.showRings)}>
            <div className={ROWS}>{more}</div>
          </Group>
        </>
      ) : (
        <Group title={t("Overlays")}>
          <div className={ROWS}>
            {storms}
            {more}
          </div>
        </Group>
      )}

      <Group fold={!!first} title={t("Model maps")} on={count(settings.modelField !== "off")}>
        <Found is="Forecast map">
        <Field label={t("Forecast map")} htmlFor="model-field">
          <select
            id="model-field"
            value={settings.modelField}
            onChange={(e) => onChange({ modelField: e.target.value as ModelFieldSetting })}
            className={INPUT}
          >
            <option value="off">{t("Off")}</option>
            {MODEL_FIELDS.map((f) => (
              <option key={f} value={f}>
                {t(FIELDS[f].label)}
              </option>
            ))}
          </select>
        </Field>
        {pastLine(settings.modelField !== "off")}
        {settings.modelField !== "off" && (
          <Toggle label={t("Wind particles")} checked={settings.modelParticles} onChange={(modelParticles) => onChange({ modelParticles })} />
        )}
        <p className="label">{t("Model forecasts from Open-Meteo for the next 48 hours, under the radar, with their own time slider. Off saves data and battery.")}</p>
        </Found>
      </Group>
    </div>
  );
}
