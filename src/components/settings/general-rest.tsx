"use client";

import { ChevronDown, LocateFixed, Radio, Search } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import Link from "@/components/ui/link";
import { useForecast } from "@/hooks/queries";
import { usePart } from "@/hooks/use-part";
import { TYPE_ON_LINUX, useGeolocate } from "@/hooks/use-geolocate";
import { deviceZone, type ClockPref, type ZonePref } from "@/lib/clock";
import { MIN_MOVE_KM } from "@/lib/device-position";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { isNativeApp } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { convertDistanceKm, presetOf, type DistanceUnit, type HeightUnit, type PrecipUnit, type PressureUnit, type TempUnit, type UnitPrefs, type WindUnit } from "@/lib/weather/units";
import { MAX_GAUGE_RADIUS_KM, RADIUS_KM, RADIUS_MI, useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { MapStyleControls } from "../map/map-style-controls";
import { Button, buttonClass, TEXT_LINK } from "../ui/button";
import { Section } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { Toggle } from "../ui/toggle";
import { Row } from "./row";

type Preset = "imperial" | "metric" | "custom";

const UNIT_ROWS: { key: keyof UnitPrefs; label: string; options: { value: string; label: string }[] }[] = [
  { key: "temp", label: "Temperature", options: [{ value: "F", label: "°F" } satisfies { value: TempUnit; label: string }, { value: "C", label: "°C" }] },
  {
    key: "wind",
    label: "Wind speed",
    options: [
      { value: "mph" satisfies WindUnit, label: "mph" },
      { value: "kmh", label: "km/h" },
      { value: "ms", label: "m/s" },
      { value: "kn", label: "knots" },
    ],
  },
  { key: "pressure", label: "Pressure", options: [{ value: "inHg" satisfies PressureUnit, label: "inHg" }, { value: "hPa", label: "hPa" }] },
  { key: "distance", label: "Distance", options: [{ value: "mi" satisfies DistanceUnit, label: "Miles" }, { value: "km", label: "Kilometers" }] },
  { key: "precip", label: "Rain and hail", options: [{ value: "in" satisfies PrecipUnit, label: "Inches" }, { value: "mm", label: "Millimeters" }] },
  { key: "height", label: "Height and altitude", options: [{ value: "ft" satisfies HeightUnit, label: "Feet" }, { value: "m", label: "Meters" }] },
];

function UnitsPanel() {
  const units = useAppStore((s) => s.units);
  const setUnits = useAppStore((s) => s.setUnits);
  const preset = presetOf(units);
  // The rows stay once they're showing, also when the mix comes to a whole set; Custom opens them with today's units.
  const [open, setOpen] = useState(preset === "custom");
  const [mixing, setMixing] = useState(false);
  if (preset === "custom" && !open) setOpen(true);
  const t = useT();
  return (
    <Section title={t("Units")} subtitle={preset === "custom" ? t("Custom mix") : undefined}>
      <Row label={t("System")}>
        <Segmented<Preset>
          ariaLabel={t("Unit system")}
          stretch
          value={mixing ? "custom" : preset}
          onChange={(p) => {
            setMixing(p === "custom");
            if (p === "custom") setOpen(true);
            else setUnits(p);
          }}
          options={[
            { value: "imperial", label: t("US") },
            { value: "metric", label: t("Metric") },
            { value: "custom", label: t("Custom") },
          ]}
        />
      </Row>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} className={TEXT_LINK}>
          {t("Set each unit separately")} <ChevronDown className="size-3.5" aria-hidden />
        </button>
      )}
      <div className={cn("divide-y divide-line border-t border-line", !open && "hidden")}>
        {UNIT_ROWS.map((r) => (
          <Row key={r.key} label={t(r.label)}>
            <Segmented
              ariaLabel={t(r.label)}
              size="sm"
              stretch
              value={units[r.key] as string}
              onChange={(v) => setUnits({ [r.key]: v } as Partial<UnitPrefs>)}
              options={r.options.map((o) => ({ ...o, label: t(o.label) }))}
            />
          </Row>
        ))}
      </div>
    </Section>
  );
}

const noSubscribe = () => () => {};

/** Readable zone name: "Central Daylight Time (America/Chicago)". */
function zoneLabel(tz: string, locale?: string) {
  try {
    const long = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value;
    return long ? `${long} (${tz.replaceAll("_", " ")})` : tz;
  } catch {
    return tz;
  }
}

/** 12/24-hour clock and which time zone times are shown in. */
function TimePanel() {
  const clock = useAppStore((s) => s.clock);
  const setClock = useAppStore((s) => s.setClock);
  const zoneMode = useAppStore((s) => s.timeZoneMode);
  const setZoneMode = useAppStore((s) => s.setTimeZoneMode);
  const location = useAppStore((s) => s.location);
  const forecast = useForecast();
  const placeZone = forecast.data?.timezone ?? null;
  const device = useSyncExternalStore(noSubscribe, deviceZone, () => null);
  const t = useT();
  const zone = (tz: string) => zoneLabel(tz, t.locale);
  // A fixed afternoon time, to show the clock style.
  const sample = new Intl.DateTimeFormat(t.locale, {
    hour: "numeric",
    minute: "2-digit",
    ...(clock !== "auto" && { hourCycle: clock === "12" ? "h12" : "h23" }),
  }).format(new Date(2026, 0, 1, 15, 30));

  let note: string;
  if (zoneMode === "device") note = device ? t("Always {zone}, this device's zone.", { zone: zone(device) }) : t("Always this device's zone.");
  else if (!placeZone)
    note =
      location.source === "gps" && device
        ? t("Using {zone} until your location's forecast loads.", { zone: zone(device) })
        : t("Times follow the zone of the place you're viewing.");
  else if (location.source === "gps") note = t("Detected from your location: {zone}. It changes on its own when you cross into another zone.", { zone: zone(placeZone) });
  else note = t("Following {place}: {zone}. Turn on My location to use the zone you're in.", { place: location.name, zone: zone(placeZone) });

  return (
    <Section title={t("Time")} subtitle={t("Times look like {time}", { time: sample })}>
      <Row label={t("Clock")}>
        <Segmented<ClockPref>
          ariaLabel={t("Clock")}
          stretch
          value={clock}
          onChange={setClock}
          options={[
            { value: "auto", label: t("Automatic") },
            { value: "12", label: t("12-hour") },
            { value: "24", label: t("24-hour") },
          ]}
        />
      </Row>
      <Row label={t("Time zone")}>
        <Segmented<ZonePref>
          ariaLabel={t("Time zone")}
          stretch
          value={zoneMode}
          onChange={setZoneMode}
          options={[
            { value: "auto", label: t("Automatic") },
            { value: "device", label: t("This device") },
          ]}
        />
      </Row>
      <p className="note">{note}</p>
    </Section>
  );
}

/** Keep My location up to date while moving. */
function LocationPanel() {
  const follow = useAppStore((s) => s.followLocation);
  const setFollow = useAppStore((s) => s.setFollowLocation);
  const gps = useAppStore((s) => s.location.source === "gps");
  const place = useAppStore((s) => s.location.name);
  const unit = useAppStore((s) => s.units.distance);
  const { locate, state, error } = useGeolocate();
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const t = useT();
  const locating = state === "locating";
  return (
    <Section title={t("Location")}>
      <Toggle
        label={t("Follow me as I move")}
        checked={follow}
        waiting={!gps && (locating ? t("Finding where you are") : t("Waiting for My location: {place} is selected now.", { place }))}
        onChange={(on) => {
          setFollow(on);
          // Following a place that's typed in means nothing: My location comes with it.
          if (on && !gps) void locate();
        }}
      />
      <p className="note mt-1">{t("With My location on, the forecast, warnings and town name update as you travel, about every {distance}.", { distance: `${Math.round(convertDistanceKm(MIN_MOVE_KM, unit))} ${unit}` })}</p>
      {!gps && follow && (
        <Button size="sm" className="mt-3" onClick={() => void locate()} disabled={locating}>
          <LocateFixed className="size-4" aria-hidden />
          {t("Use my current location")}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[0.84375rem] text-nogo">
          {t(error)}
        </p>
      )}
      {error === TYPE_ON_LINUX && (
        <Button size="sm" className="mt-2" onClick={() => setPaletteOpen(true)}>
          <Search className="size-4" aria-hidden />
          {t("Type your town")}
        </Button>
      )}
    </Section>
  );
}

/** Broadcast mode's page, and opening the app straight into it (this device only). */
function BroadcastPanel() {
  const boot = useBroadcastStore((s) => s.boot);
  const set = useBroadcastStore((s) => s.set);
  const t = useT();
  return (
    <Section title={t("Broadcast mode")}>
      <Toggle label={t("Boot into Broadcast mode")} checked={boot} onChange={(on) => set({ boot: on })} />
      <p className="note mt-1">
        {t("Opens the picture itself whenever the app starts on this device, for a screen that's always on air. Leaving it still opens the radar.")} {t("A link or bookmark to one of the app's pages opens that page.")}
      </p>
      <Link href="/broadcast/desk" className={buttonClass("secondary", "sm", "mt-3")}>
        <Radio className="size-4" aria-hidden />
        {t("Open Broadcast mode")}
      </Link>
    </Section>
  );
}

const loadGuideButton = () => import("./guide-button").then((m) => m.GuideButton);

/** Professional mode: adds the Pro workspace to the modes. */
function ProfessionalPanel() {
  const on = useAppStore((s) => s.professional);
  const { Part: GuideButton } = usePart(loadGuideButton, on);
  const setOn = useAppStore((s) => s.setProfessional);
  const t = useT();
  return (
    <Section title={t("Professional mode")}>
      <Toggle label={t("Professional mode")} checked={on} onChange={setOn} />
      <p className="note mt-1">
        {t(
          "Adds Pro to the modes: an AWIPS-style workspace with up to nine synced radar and satellite panels, cursor sampling, model soundings, cross-sections and storm tracking tools.",
        )}
      </p>
      {on && (
        <>
          {GuideButton && <GuideButton />}
          <Link href="/?mode=professional" className={buttonClass("secondary", "sm", "mt-3")}>
            {t("Open Pro")}
          </Link>
        </>
      )}
    </Section>
  );
}

/** How far to look for warnings, spotter reports and river gauges. */
function RadiusPanel() {
  const radiusKm = useAppStore((s) => s.radiusKm);
  const setRadiusKm = useAppStore((s) => s.setRadiusKm);
  const miles = useAppStore((s) => s.units.distance === "mi");
  const t = useT();
  const options = miles
    ? RADIUS_MI.map((mi) => ({ value: Math.round(mi * 1.609344), label: `${mi}\u00a0mi` }))
    : RADIUS_KM.map((km) => ({ value: km, label: `${km}\u00a0km` }));
  // The stored value may come from the other unit system: highlight the nearest choice.
  const current = options.reduce((best, o) => (Math.abs(o.value - radiusKm) < Math.abs(best.value - radiusKm) ? o : best)).value;
  const gaugeCap = miles ? `${Math.round(MAX_GAUGE_RADIUS_KM / 1.609344)}\u00a0mi` : `${MAX_GAUGE_RADIUS_KM}\u00a0km`;
  return (
    <Section title={t("Search radius")} subtitle={t("How far to look for warnings, spotter reports and river gauges")}>
      <Segmented<number> ariaLabel={t("Search radius")} stretch size="sm" value={current} onChange={setRadiusKm} options={options} />
      <p className="note mt-2">{t("River gauges stop at {distance}.", { distance: gaugeCap })}</p>
    </Section>
  );
}

const inComputersBrowser = () => !desktopBridge() && !isNativeApp() && !window.matchMedia("(pointer: coarse)").matches;
/** Browsers stop a page whose window can't be seen at all, and nothing here can change that. The desktop app stops only out of sight in earnest: minimized, or in the tray. */
function StreamNote() {
  const t = useT();
  return useSyncExternalStore(noSubscribe, inComputersBrowser, () => false) && <p className="note mt-3">{t("To stream or record Radar, keep part of its window in sight, or use the desktop app: in a browser, a window that's covered completely stands still.")}</p>;
}

/** The general settings under the first screen: its code comes after the page. */
export function GeneralRest() {
  const t = useT();
  return (
    <>
      <Section title={t("Map style")} subtitle={t("Basemap, terrain, borders, roads and labels on every map")}>
        <MapStyleControls />
        <StreamNote />
      </Section>
      <UnitsPanel />
      <TimePanel />
      <LocationPanel />
      <RadiusPanel />
      <ProfessionalPanel />
      {/* Broadcast mode has a page of its own, off the radar. */}
      <BroadcastPanel />
    </>
  );
}
