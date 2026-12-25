"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import type { AlertsResponse } from "@/lib/api/types";
import { getJson } from "@/lib/api/http";
import { sunPosition } from "@/lib/astro/sun";
import { withClock } from "@/lib/clock";
import { getFreshPosition } from "@/lib/device-position";
import { placeAlertsPath } from "@/lib/early";
import { cellSeverity } from "@/lib/feeds/cell-track";
import type { StormCell, StormCellsResponse } from "@/lib/feeds/storm-cells";
import { trueNow } from "@/lib/feeds/true-time";
import { compassPoint, destination, haversineKm, type LatLon } from "@/lib/geo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { dateFormat } from "@/lib/intl";
import { placeNow } from "@/lib/rotation-rule";
import { magneticDeclination } from "@/lib/sky/magnetic";
import { currentStorms, stayInside, type StayInside } from "@/lib/sky/stay-inside";
import {
  angleBetween, CHECKED_COMPASS_DEG, degreesUp, focalOf, looking, project, stretchOf, turn, TurnCheck, UNSURE_COMPASS_DEG, USUAL_COMPASS_DEG,
  type Attitude, type Picture,
} from "@/lib/sky/view";
import { courseWords, stormCourse } from "@/lib/storm-course";
import { Button } from "../ui/button";
import { drawPicture } from "./drawing";

/** Storms farther away than this (45 miles) are rarely seen over trees and haze. */
const FAR_KM = 72;
const REFRESH_MS = 60_000;

/** The made-up picture: a real storm of May 17, 2019 near Culbertson, Nebraska, as the scan of 22:38 had it, looked at from 20 miles ahead of it six minutes later. */
const DRAWN = (() => {
  const cell: StormCell = {
    id: "GLD-N1", radar: "GLD", stormId: "N1", lat: 40.168, lon: -100.8905, time: "2019-05-17T22:38:00Z", hailProb: 100, severeHailProb: 90, maxHailIn: 3.25,
    meso: 4, tvs: null, vil: 72, maxDbz: 67, topKft: 45.4, motion: { fromDeg: 219, speedKt: 27 },
  };
  // Where the next scan saw it, at 22:44: the picture shows it there, the mark only knows the scan before.
  const real = { lat: 40.2205, lon: -100.8374 };
  return { cell, real, place: destination(real, 48, 32), now: Date.parse("2019-05-17T22:44:00Z") };
})();

type Problem = "camera" | "compass" | "place" | "browser";
type State = { kind: "ready" | "starting" | "drawing" } | { kind: "live"; place: LatLon } | { kind: "inside"; why: StayInside } | { kind: "problem"; what: Problem };

type AppleEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type AppleMotion = typeof DeviceOrientationEvent & { requestPermission?: (absolute?: boolean) => Promise<"granted" | "denied"> };

interface Sensed {
  at: Attitude;
  /** Degrees the compass is off on average, as far as anybody can tell; null when it can't be used. */
  compass: number | null;
  /** Checked against the sun. */
  checked: boolean;
}

/** Follows the phone's sensors and tells the attitude against true north. */
function watchSensors(place: LatLon, tell: (s: Sensed) => void, none: () => void): { stop: () => void; sun: () => number | null } {
  const declination = magneticDeclination(place.lat, place.lon, new Date(trueNow()));
  const check = new TurnCheck();
  let gyro: Attitude | null = null;
  let last: Attitude | null = null;
  let north: number | null = null;
  let fix = 0;
  let checked = false;
  let accuracy = USUAL_COMPASS_DEG;
  const send = (e: DeviceOrientationEvent, alpha: number, compass: number | null) => {
    last = { alpha: alpha - declination, beta: e.beta ?? 0, gamma: e.gamma ?? 0 };
    clearTimeout(timer);
    tell({ at: { ...last, alpha: last.alpha - fix }, compass: compass != null && checked ? CHECKED_COMPASS_DEG : compass, checked });
  };
  const timer = setTimeout(none, 4_000);
  const absolute = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null) return;
    if (gyro) check.add(looking({ alpha: e.alpha, beta: e.beta, gamma: e.gamma ?? 0 }).bearing, looking(gyro).bearing, e.timeStamp);
    send(e, e.alpha, check.apart / 2 > UNSURE_COMPASS_DEG ? null : Math.max(USUAL_COMPASS_DEG, check.apart / 2));
  };
  const relative = (e: AppleEvent) => {
    if (e.alpha == null || e.beta == null) return;
    if (e.webkitCompassHeading == null) return void (gyro = { alpha: e.alpha, beta: e.beta, gamma: e.gamma ?? 0 });
    // iPhones: alpha starts anywhere. The compass tells where the phone's top points, which means something while it lies flat; the gyroscope carries it on from there.
    if (Math.abs(e.beta) < 45 && Math.abs(e.gamma ?? 0) < 45 && e.webkitCompassHeading >= 0) north = turn(-e.webkitCompassHeading - e.alpha);
    accuracy = e.webkitCompassAccuracy ?? -1;
    const known = north != null && accuracy >= 0 && accuracy <= UNSURE_COMPASS_DEG;
    send(e, e.alpha + (north ?? 0), known ? Math.max(CHECKED_COMPASS_DEG, accuracy) : null);
  };
  window.addEventListener("deviceorientationabsolute", absolute as EventListener);
  window.addEventListener("deviceorientation", relative);
  return {
    stop: () => {
      clearTimeout(timer);
      window.removeEventListener("deviceorientationabsolute", absolute as EventListener);
      window.removeEventListener("deviceorientation", relative);
    },
    /** The cross is on the sun: whatever the compass said besides is its error. */
    sun: () => {
      if (!last) return null;
      const sun = sunPosition(new Date(trueNow()), place.lat, place.lon);
      const seen = looking(last);
      // Not the sun: the height, which every phone measures well, would be another.
      if (Math.abs(seen.up - sun.altitude) > 8) return null;
      fix = angleBetween(sun.azimuth, seen.bearing);
      checked = true;
      return fix;
    },
  };
}

const HEAVY = "text-lg font-semibold";

const insideWords = (why: StayInside, t: Translator): [string, string] =>
  why === "cover"
    ? [t("Take cover now"), t("There's a warning for your place. Go to the lowest floor, away from windows. The camera stays off.")]
    : why === "warning"
      ? [t("Go inside"), t("There's a warning for your place. The camera stays off. Read the warning and follow it.")]
      : why === "near"
        ? [t("Go inside"), t("A storm is within 10 miles of you, or will be soon. Lightning can strike that far from it. The camera stays off.")]
        : [t("The camera stays off"), t("The warnings and storms for your place can't be checked right now. This says nothing about whether it's safe outside.")];

const problemWords = (what: Problem, t: Translator): string =>
  ({
    camera: t("The camera can't be used. Allow it for this page in your browser's settings, or it isn't there."),
    compass: t("This device has no compass that a page may read. Without one, nobody knows which way the camera looks."),
    place: t("Your location isn't known, so nobody can say where the storm would be from there."),
    browser: t("This browser can't do this."),
  })[what];

/** The camera view on trial (research/camera-view). Not linked from anywhere. Nothing of the picture is kept or sent: it only goes into the video on the page. */
export function CameraTrial() {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "ready" });
  const [cells, setCells] = useState<StormCell[]>([]);
  const [sensed, setSensed] = useState<Sensed | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const sensors = useRef<ReturnType<typeof watchSensors> | null>(null);
  const run = useRef(0);

  const off = () => {
    run.current++;
    sensors.current?.stop();
    sensors.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };
  const end = (next: State) => {
    off();
    setSensed(null);
    setState(next);
  };
  useEffect(() => off, []);

  /** Asks for the warnings and the storms; what the camera waits for, and what stops it. */
  const look = async (place: LatLon): Promise<{ why: StayInside | null; cells: StormCell[] }> => {
    const [alerts, storms] = await Promise.all([
      getJson<AlertsResponse>(placeAlertsPath(place), { timeoutMs: 15_000 }).then((a) => (a.covered === false ? null : { list: a.alerts, at: Date.parse(a.updated) }), () => null),
      getJson<StormCellsResponse>("/api/storm-cells", { timeoutMs: 25_000 }).then((s) => ({ cells: s.cells, at: Date.parse(s.updated) }), () => null),
    ]);
    return { why: stayInside({ alerts, storms, place, now: trueNow() }), cells: storms?.cells ?? [] };
  };

  const start = async () => {
    off();
    const mine = run.current;
    const over = () => mine !== run.current;
    setState({ kind: "starting" });
    // iPhones only ask (and newer Chromes too, if the sensors were blocked) while the tap still counts, so before everything else.
    const motion = (typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent) as AppleMotion | null;
    if (!motion || !navigator.mediaDevices?.getUserMedia || !navigator.geolocation) return end({ kind: "problem", what: "browser" });
    if (motion.requestPermission && (await motion.requestPermission(true).catch(() => "denied")) !== "granted") return end({ kind: "problem", what: "compass" });
    const fix = await getFreshPosition(navigator.geolocation, { goodAccuracyM: 1_000 }).catch(() => null);
    if (over()) return;
    if (!fix) return end({ kind: "problem", what: "place" });
    const place = { lat: fix.coords.latitude, lon: fix.coords.longitude };
    const found = await look(place);
    if (over()) return;
    if (found.why) return end({ kind: "inside", why: found.why });
    const picture = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).catch(() => null);
    if (over()) return picture?.getTracks().forEach((track) => track.stop());
    if (!picture) return end({ kind: "problem", what: "camera" });
    stream.current = picture;
    sensors.current = watchSensors(place, setSensed, () => end({ kind: "problem", what: "compass" }));
    setCells(found.cells);
    setState({ kind: "live", place });
  };

  const place = state.kind === "live" ? state.place : null;
  useLayoutEffect(() => {
    if (place && video.current) video.current.srcObject = stream.current;
  }, [place]);
  const again = useEffectEvent(async (at: LatLon) => {
    const mine = run.current;
    const found = await look(at);
    if (mine !== run.current) return;
    if (found.why) end({ kind: "inside", why: found.why });
    else setCells(found.cells);
  });
  const hidden = useEffectEvent(() => document.hidden && end({ kind: "ready" }));
  // While it runs, a new warning or a storm that has come near turns it off; so does looking away from the page.
  useEffect(() => {
    if (!place) return;
    const timer = setInterval(() => void again(place), REFRESH_MS);
    const gone = () => void hidden();
    document.addEventListener("visibilitychange", gone);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", gone);
    };
  }, [place]);

  if (state.kind === "drawing") return <Drawing onEnd={() => end({ kind: "ready" })} />;
  if (state.kind === "live")
    return (
      <View place={state.place} cells={cells} sensed={sensed} onEnd={() => end({ kind: "ready" })} onSun={() => sensors.current?.sun() ?? null} videoSize={() => ({ width: video.current?.videoWidth ?? 0, height: video.current?.videoHeight ?? 0 })}>
        <video ref={video} autoPlay playsInline muted className="absolute inset-0 size-full object-cover" />
      </View>
    );
  const busy = state.kind === "starting";
  const words = state.kind === "inside" ? insideWords(state.why, t) : null;
  // Nothing here may call people to a window or a door now.
  if (words)
    return (
      <div className="space-y-4">
        <div role="alert" className="rounded-[var(--radius-control)] border-2 border-nogo bg-surface p-4">
          <p className={HEAVY}>{words[0]}</p>
          <p className="mt-1 text-sm">{words[1]}</p>
        </div>
        <Button disabled={busy} onClick={() => void start()}>{busy ? t("Checking warnings and storms…") : t("Check again")}</Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <p>{t("Point the phone at the sky, and the part of it where the storm stands is marked. Phone compasses are often wrong by 15° and more, so the mark is wide.")}</p>
      {state.kind === "problem" && <p role="alert" className="text-sm">{problemWords(state.what, t)}</p>}
      <p className="text-sm text-ink-2">{t("Look from inside, through a window. The picture isn't kept or sent anywhere. Your location is used to ask for the warnings there.")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void start()}>
          {busy ? t("Checking warnings and storms…") : t("Start the camera")}
        </Button>
        <Button onClick={() => end({ kind: "drawing" })}>{t("Try it with a drawing")}</Button>
      </div>
    </div>
  );
}

/** The storm to show: the most dangerous one, then the nearest. */
function pick(cells: readonly StormCell[], place: LatLon, now: number): StormCell | null {
  const seen = currentStorms(cells, now)
    .map((c) => ({ c, km: haversineKm(placeNow(c, now), place) }))
    .filter((x) => x.km <= FAR_KM);
  return seen.sort((a, b) => cellSeverity(b.c) - cellSeverity(a.c) || a.km - b.km)[0]?.c ?? null;
}

const ERRORS = [0, 5, 15, 30] as const;

/** The same view over a made-up picture, with a compass as wrong as one likes. */
function Drawing({ onEnd }: { onEnd: () => void }) {
  const t = useT();
  const { cell, real, place, now } = DRAWN;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [wrong, setWrong] = useState<number>(0);
  const [checked, setChecked] = useState(false);
  const truth = stretchOf(real, 0, place, 0);
  const [aim, setAim] = useState({ bearing: truth.bearing + 4, up: 9 });
  const drag = useRef<{ x: number; y: number; bearing: number; up: number } | null>(null);
  const at: Attitude = { alpha: -aim.bearing, beta: 90 + aim.up, gamma: 0 };
  const off = checked ? 0 : wrong;
  useLayoutEffect(() => {
    const draw = () => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      const box = { width: c.clientWidth, height: c.clientHeight };
      const ratio = window.devicePixelRatio || 1;
      c.width = box.width * ratio;
      c.height = box.height * ratio;
      ctx.scale(ratio, ratio);
      drawPicture(ctx, { alpha: -aim.bearing, beta: 90 + aim.up, gamma: 0 }, { ...box, focal: focalOf(box, box), screenAngle: 0 }, {
        bearing: truth.bearing, topUp: degreesUp((cell.topKft! * 0.3048), truth.distanceKm), half: (Math.atan2(5, truth.distanceKm) * 180) / Math.PI,
      });
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [aim, cell, truth.bearing, truth.distanceKm]);
  return (
    <View
      place={place}
      cells={[cell]}
      fixedNow={now}
      sensed={{ at: { ...at, alpha: at.alpha - off }, compass: checked ? CHECKED_COMPASS_DEG : wrong > UNSURE_COMPASS_DEG ? null : USUAL_COMPASS_DEG, checked }}
      onEnd={onEnd}
      onSun={() => (setChecked(true), wrong)}
      footer={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{t("A drawing. Drag to look around. Compass wrong by:")}</span>
          {ERRORS.map((e) => (
            <button key={e} type="button" aria-pressed={wrong === e} onClick={() => (setWrong(e), setChecked(false))} className="min-h-9 rounded border border-white/40 px-2.5 aria-pressed:bg-white aria-pressed:text-black">
              {e}°
            </button>
          ))}
        </div>
      }
    >
      <canvas
        ref={canvas}
        className="absolute inset-0 size-full touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ...aim };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setAim({ bearing: d.bearing - (e.clientX - d.x) / 8, up: Math.max(-30, Math.min(60, d.up + (e.clientY - d.y) / 8)) });
        }}
        onPointerUp={() => (drag.current = null)}
      />
    </View>
  );
}

const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);

function View({ place, cells, sensed, fixedNow, onEnd, onSun, videoSize, footer, children }: {
  place: LatLon;
  cells: readonly StormCell[];
  sensed: Sensed | null;
  fixedNow?: number;
  onEnd: () => void;
  onSun: () => number | null;
  videoSize?: () => { width: number; height: number };
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const f = useFormat();
  const clock = useNow(5_000);
  const now = fixedNow ?? clock;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [sunSays, setSunSays] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const cell = pick(cells, place, now);
  const film = videoSize?.();
  const pic: Picture = { ...size, focal: size.width ? focalOf(size, film?.width ? film : size) : 1, screenAngle: fixedNow || typeof screen === "undefined" ? 0 : (screen.orientation?.angle ?? 0) };
  const at = sensed?.at;
  const view = at && looking(at);
  const old = cell ? Math.max(0, now - Date.parse(cell.time)) / 60_000 : 0;
  const stretch = cell && sensed?.compass != null ? stretchOf(placeNow(cell, now), old, place, sensed.compass) : null;
  const topUp = cell && stretch ? degreesUp((cell.topKft ?? 30) * 0.3048, stretch.distanceKm) : 0;
  const line = (points: ({ x: number; y: number } | null)[]) => points.filter((p) => p != null).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const around = view ? steps(-60, 60, 4).map((d) => view.bearing + d) : [];

  let area = "";
  let aside = 0;
  if (stretch && at && view) {
    const across = steps(0, 12, 1).map((i) => stretch.bearing - stretch.half + (i / 12) * 2 * stretch.half);
    area = line([...across.map((b) => project(b, topUp, at, pic)), ...across.toReversed().map((b) => project(b, 0, at, pic))]);
    aside = angleBetween(stretch.bearing, view.bearing);
  }
  const seenHalf = (Math.atan2(size.width / 2, pic.focal) * 180) / Math.PI;
  /** The mark is wider than the picture on both sides: then its lines are nowhere to be seen. */
  const everywhere = stretch && Math.abs(aside) + seenHalf < stretch.half;
  const outOfSight = stretch && Math.abs(aside) > stretch.half + seenHalf;
  const course = cell && stormCourse(cell, place, now);
  const seen = cell ? dateFormat(t.locale, withClock({ hour: "numeric", minute: "2-digit", ...(fixedNow && { timeZone: "America/Chicago" }) })).format(Date.parse(cell.time)) : "";
  const sun = sunPosition(new Date(now), place.lat, place.lon);

  return (
    <div ref={box} data-camera-view className="fixed inset-0 z-50 overflow-hidden bg-black text-white select-none">
      {children}
      <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden>
        {at && view && (
          <>
            <polyline points={line(around.map((b) => project(b, 0, at, pic)))} fill="none" stroke="#000" strokeOpacity={0.45} strokeWidth={4} />
            <polyline data-horizon points={line(around.map((b) => project(b, 0, at, pic)))} fill="none" stroke="#fff" strokeWidth={1.5} />
            {area && <polygon data-stretch points={area} fill="#ffd23f" fillOpacity={0.16} stroke="#ffd23f" strokeWidth={2.5} strokeDasharray="9 7" />}
          </>
        )}
        <path d={`M${size.width / 2 - 9} ${size.height / 2}h18M${size.width / 2} ${size.height / 2 - 9}v18`} stroke="#fff" strokeWidth={1.5} />
      </svg>

      <div className="absolute inset-x-0 top-0 bg-black/60 pt-[env(safe-area-inset-top)]">
        <div className="relative h-11 overflow-hidden text-sm" role="img" aria-label={view ? t("The compass says {direction}, {n}°", { direction: compassPoint(view.bearing), n: Math.round(view.bearing) }) : t("Waiting for the compass")}>
          {view &&
            steps(Math.ceil((view.bearing - 50) / 15) * 15, view.bearing + 50, 15).map((b) => (
              <span key={b} className="absolute top-1.5 -translate-x-1/2 text-center leading-tight" style={{ left: `${50 + ((b - view.bearing) / 45) * 50}%` }}>
                {turn(b) % 45 === 0 ? <b>{t(compassPoint(b))}</b> : `${turn(b)}°`}
                <i className="mx-auto mt-0.5 block h-2 w-px bg-white" />
              </span>
            ))}
        </div>
        <i className="absolute bottom-0 left-1/2 h-2.5 w-0.5 -translate-x-1/2 bg-[#ffd23f]" />
      </div>

      {sensed && sensed.compass == null && (
        <div role="status" className="absolute inset-x-4 top-[28%] mx-auto max-w-sm rounded-lg bg-black/80 p-4 text-center">
          <svg viewBox="0 0 60 30" className="mx-auto h-9" aria-hidden>
            <path d="M30 15C36 4 54 4 54 15S36 26 30 15 6 4 6 15s18 11 24 0Z" fill="none" stroke="#ffd23f" strokeWidth={3} />
          </svg>
          <p className="mt-1 font-semibold">{t("The compass isn't sure")}</p>
          <p className="mt-1 text-sm">{t("Turn the phone in a figure eight, away from cars and metal, and take off a magnetic case. Until then no storm is marked.")}</p>
        </div>
      )}
      {outOfSight && (
        <p className={`absolute top-1/2 max-w-[45%] rounded bg-black/70 px-3 py-2 text-sm font-semibold ${aside > 0 ? "right-3" : "left-3"}`}>
          {aside > 0 ? t("Turn right, about {n}°", { n: Math.round(aside / 10) * 10 }) : t("Turn left, about {n}°", { n: Math.round(-aside / 10) * 10 })}
        </p>
      )}

      <div className="absolute inset-x-0 bottom-0 space-y-2 bg-black/70 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-sm">
        {cell && stretch && (
          <div>
            <p className={HEAVY}>
              {t("Storm about {distance} away", { distance: f.distanceKm(stretch.distanceKm) })}
              {course && `. ${courseWords(course, t, (km) => f.distanceKm(km), seen).line}`}
            </p>
            <p>
              {t(everywhere ? "It can be anywhere in this picture, and beyond both its edges: {direction}, give or take {n}°." : "Its middle is most likely inside the dashed lines: {direction}, give or take {n}°.", { direction: t(compassPoint(stretch.bearing)), n: Math.round(stretch.half) })}{" "}
              {t("Radar from {time}.", { time: seen })}
            </p>
          </div>
        )}
        {!cell && <p>{t("The radar's storm list has no storm between 10 and 45 miles from you. The list can miss storms, and it's minutes old.")}</p>}
        <p className="text-white/80">{t("This is not a warning, and other storms aren't shown. Stay inside.")}</p>
        {sunSays && <p role="status">{sunSays}</p>}
        <div className="flex flex-wrap gap-2">
          {sun.altitude > 2 && sun.altitude < 60 && !sensed?.checked && (
            <button
              type="button"
              className="min-h-11 rounded-md border border-white/50 px-3 font-medium"
              onClick={() => {
                const off = onSun();
                setSunSays(off == null ? t("That isn't where the sun is. Look only at the screen, and put the cross on it.") : t("The compass was wrong by {n}°. It's corrected until you stop.", { n: Math.round(Math.abs(off)) }));
              }}
            >
              {t("The cross is on the sun")}
            </button>
          )}
          <button type="button" className="min-h-11 rounded-md bg-white px-4 font-medium text-black" onClick={onEnd}>
            {t("Stop")}
          </button>
        </div>
        {footer}
      </div>
    </div>
  );
}
