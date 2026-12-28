"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowUpDown, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useNow } from "@/hooks/use-now";
import { withClock, zoneFor } from "@/lib/clock";
import type { Kind } from "@/lib/drive/kinds";
import type { Reported, ReportedKind } from "@/lib/drive/reported";
import type { Stretch, StretchAlert, Trip, TripWarning } from "@/lib/drive/trip";
import { trueNow } from "@/lib/feeds/true-time";
import { alertName, nameInFull } from "@/lib/i18n/alert-name";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { crossingWords } from "@/lib/water-marks/crossings";
import { convertDistanceKm, formatters, MPH_TO_MS } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { Section, Sections } from "../ui/section";
import { Told } from "../ui/told";
import { type DrivePlace, FIELD, PlaceField } from "./place-field";

const HOUR = 3_600_000;
/** The forecast of snow and ice by the hour goes no further. */
const AHEAD = 48 * HOUR;
/** The page doesn't look for new warnings by itself, so after this it says how old they are, and nothing on it says "none" or "better" any more. */
const OLD_MS = 10 * 60_000;
/** Further than this from a road we have (km), the page says that the way there isn't in the forecast. */
const OFF_KM = 5;

/** What each kind is called; `where` in a sentence about a stretch. Only as the rules behind them were measured (drive-server/weather.ts). */
const NAMES: Record<Kind, string> = {
  iceLikely: "Ice likely",
  icePossible: "Ice possible",
  snow: "Snow, maybe thick",
  someSnow: "Some snow",
  fog: "Thick fog",
  gusts: "Gusts of {speed} or more",
  heavyRain: "Heavy rain possible",
  rain: "Rain",
  thunder: "Thunderstorms possible",
};
/** The line beside the times: by what it is, never green for a stretch without anything. */
const COLOR: Record<Kind, string> = {
  iceLikely: "var(--color-series-5)",
  icePossible: "var(--color-series-5)",
  snow: "var(--color-series-7)",
  someSnow: "var(--color-series-7)",
  fog: "var(--color-ink-3)",
  gusts: "var(--color-series-4)",
  heavyRain: "var(--color-series-1)",
  rain: "var(--color-series-1)",
  thunder: "var(--color-series-2)",
};

/** What an airport reports now, with its place and without. */
const REPORTED: Record<ReportedKind, [at: string, alone: string]> = {
  ice: ["Freezing rain at {place}", "Freezing rain"],
  thunder: ["Thunderstorm at {place}", "Thunderstorm"],
  snow: ["Snow, not light, at {place}", "Snow, not light"],
};
const reportedText = (t: Translator, r: Reported) => (r.town ? t(REPORTED[r.kind][0], { place: r.town }) : t(REPORTED[r.kind][1]));

/** An ice storm has dozens of airports beside a long way: so many are named, those nearest to the road. */
const MOST_REPORTED = 4;
const nearestReported = (all: readonly Reported[]) => {
  const near = new Set([...all].sort((a, b) => a.away - b.away).slice(0, MOST_REPORTED));
  // Of each kind one at least.
  for (const r of all) if (![...near].some((x) => x.kind === r.kind)) near.add(r);
  return all.filter((r) => near.has(r));
};
/** On a stretch each kind once, by the airport nearest to the road. */
const reportedOn = (all: readonly Reported[]) => all.filter((r) => !all.some((x) => x.kind === r.kind && (x.away < r.away || (x.away === r.away && all.indexOf(x) < all.indexOf(r)))));

/** Over the forecast's own: a stretch under an alert is never drawn like one without. */
const alertColor = (all: readonly StretchAlert[]) => all[0] && (all[0].act ? "var(--color-warn)" : "var(--color-caution)");

class DriveError extends Error {}
interface Question {
  from: DrivePlace;
  to: DrivePlace;
  leave: number;
}

async function ask(q: Question): Promise<Trip> {
  const at = ({ lat, lon }: DrivePlace) => ({ lat, lon });
  const res = await fetch("/api/drive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: at(q.from), to: at(q.to), leave: q.leave }), signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res) throw new DriveError("offline");
  const body = (await res.json().catch(() => null)) as Trip | { error: string } | null;
  if (!res.ok || !body || "error" in body) throw new DriveError(body && "error" in body ? body.error : "away");
  return body;
}

const WRONG: Record<string, string> = {
  offline: "That didn't work, so the warnings weren't checked either. Check your connection and try again.",
  busy: "Too many people are asking right now, so nothing was checked, not even the warnings. Try again in a minute.",
  outside: "This only works between places in the 48 connected states.",
  "no way": "No way was found between these two places. In winter a road there may be closed.",
  "too long": "That's more than a day's drive. Ask for one day at a time.",
  "leave is too early or too late": "Pick a time within the next two days.",
};

/** "6:40 AM" in the place's own zone; with the day when it isn't today. */
function clock(t: Translator, ms: number, zone: string, now: number, day = true): string {
  const timeZone = zoneFor(zone || null);
  const date = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
  const other = day && date(ms) !== date(now);
  // Six days on, a weekday alone would be taken for this week's.
  const far = Math.abs(ms - now) > 6 * 24 * HOUR;
  return new Intl.DateTimeFormat(t.locale, withClock({ hour: "numeric", minute: "2-digit", ...(other && { weekday: "short" }), ...(other && far && { month: "short", day: "numeric" }), timeZone })).format(ms);
}

/** To five minutes: the time at a place is an estimate. */
const about = (ms: number) => Math.round(ms / 300_000) * 300_000;

const duration = (t: Translator, seconds: number) => {
  const min = Math.round(seconds / 300) * 5;
  return min < 60 ? t("{n} min", { n: min }) : t("{h} h {m} min", { h: Math.floor(min / 60), m: min % 60 });
};

const townOf = (name: string | null) => name?.replace(/, [A-Z]{2}$/, "") ?? null;
function whereOf(t: Translator, s: Stretch): string {
  const [a, b] = [townOf(s.start), townOf(s.end)];
  if (!a && !b) return t("Far from any town");
  if (!a || !b || a === b) return t("Around {place}", { place: (a ?? b)! });
  return t("{from} to {to}", { from: a, to: b });
}
/** `speed`: 40 mph in the units somebody uses. */
function kindsText(t: Translator, s: Stretch, speed: string): string {
  const names = (s.kinds ?? []).map((k) => (k === "icePossible" && s.iceNearby ? t("Ice possible in colder places nearby") : t(NAMES[k], { speed })));
  return new Intl.ListFormat(t.locale, { type: "unit", style: "long" }).format(names.map((n, i) => (i ? n.replace(/^./, (c) => c.toLocaleLowerCase(t.locale)) : n)));
}

/** "2026-12-24T06:00" for a `datetime-local` field, by this device's clock. */
const fieldTime = (ms: number) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function DrivePage() {
  const t = useT();
  const id = useId();
  const now = useNow();
  const here = useAppStore((s) => s.location);
  const [from, setFrom] = useState<DrivePlace | null>(null);
  const [to, setTo] = useState<DrivePlace | null>(null);
  const [leave, setLeave] = useState("");
  const [missing, setMissing] = useState(false);
  const result = useRef<HTMLDivElement>(null);
  // The last answer stays while the same way is looked at again, and when that fails: a warning known to be out is never taken away for "Looking…".
  const [shown, setShown] = useState<{ trip: Trip; q: Question } | null>(null);
  // How old the list is goes by a timer too: a device's clock that's slow would never make it old.
  const [aged, setAged] = useState<Trip | null>(null);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setAged(shown.trip), Math.max(0, OLD_MS - shown.trip.age));
    return () => clearTimeout(timer);
  }, [shown]);
  const trip = useMutation({ mutationFn: ask, retry: false, gcTime: 0, onSuccess: (got, q) => setShown({ trip: got, q }) });
  // To what was asked for, for the keyboard and for screen readers.
  useEffect(() => {
    if (shown) result.current?.focus();
  }, [shown]);

  const look = () => {
    if (!from || !to) return setMissing(true);
    setMissing(false);
    setShown(null);
    trip.mutate({ from, to, leave: leave ? new Date(leave).getTime() : trueNow() });
  };
  const again = (q: Question, at: number) => {
    setMissing(false);
    // The field changes with the answer: until then, and when none comes, the trip below is the one from before.
    trip.mutate({ ...q, leave: Math.max(at, trueNow()) }, { onSuccess: () => at !== q.leave && setLeave(fieldTime(at)) });
  };
  const error = missing ? t("Pick both places from the list.") : trip.isError ? t(WRONG[trip.error.message] ?? "The weather and the warnings along the way aren't available right now. Try again later.") : null;

  return (
    <>
      <form
        className="page-section grid grid-cols-[minmax(0,1fr)] gap-4 pt-0 md:grid-cols-[repeat(2,minmax(0,1fr))] md:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          look();
        }}
      >
        <PlaceField label={t("From")} value={from} near={here} onChange={setFrom} />
        <PlaceField label={t("To")} value={to} near={here} onChange={setTo} />
        <div>
          <label htmlFor={`${id}-leave`} className="mb-1 block text-sm font-medium text-ink">
            {t("Leave at")} <span className="font-normal text-ink-2">{t("(empty: now)")}</span>
          </label>
          <input id={`${id}-leave`} type="datetime-local" className={FIELD} value={leave} min={fieldTime(now)} max={fieldTime(now + AHEAD)} onChange={(e) => setLeave(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2 md:mt-6">
          <Button type="submit" variant="primary" className="min-h-11 grow px-5 whitespace-normal" disabled={trip.isPending}>
            {trip.isPending ? t("Looking…") : t("Show the weather")}
          </Button>
          <Button
            className="min-h-11 whitespace-normal"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
          >
            <ArrowUpDown className="size-4 shrink-0" aria-hidden />
            {t("Swap places")}
          </Button>
        </div>
      </form>
      <Told>{trip.isPending ? t("Looking…") : null}</Told>
      {error && (
        <p role="alert" className="pb-4 text-sm text-ink">
          {error}
        </p>
      )}
      {shown && (
        <div ref={result} tabIndex={-1} className="scroll-mt-20 outline-none">
          <TripView trip={shown.trip} from={shown.q.from.name} to={shown.q.to.name} now={now} aged={aged === shown.trip} onLeave={(at) => again(shown.q, at)} onAgain={() => again(shown.q, shown.q.leave)} />
        </div>
      )}
    </>
  );
}

export function TripView({ trip, from, to, now, aged, onLeave, onAgain }: { trip: Trip; from: string; to: string; now: number; aged: boolean; onLeave: (at: number) => void; onAgain: () => void }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const f = formatters(units);
  const strong = f.wind(40 * MPH_TO_MS);
  const distance = (km: number) => `${Math.round(convertDistanceKm(km, units.distance))} ${units.distance}`;
  const at = (seconds: number, zone: string) => clock(t, about(trip.leave + seconds * 1000), zone, now);
  const worst = trip.worst === null ? null : trip.stretches![trip.worst]!;
  const parts = (w: TripWarning) => w.parts.map((p) => (p.from < 2 && p.to > trip.km - 2 ? t("the whole way") : p.from < 2 ? t("the first {far}", { far: distance(p.to) }) : p.to > trip.km - 2 ? t("from {far} on", { far: distance(p.from) }) : t("{a} to {b}", { a: Math.round(convertDistanceKm(p.from, units.distance)), b: distance(p.to) }))).join(", ");
  const list = (all: TripWarning[]) => (
    <ul className="on-frame divide-y divide-line overflow-hidden rounded-[var(--radius-panel)]">
      {all.map((w) => (
        <li key={`${w.event}${w.ends}${w.tags}`} className="px-4 py-3">
          <p className="text-[0.9375rem] leading-6 font-[650] text-ink">{nameInFull(w, t)}</p>
          <p className="mt-0.5 text-sm text-ink-2">
            {t(w.ends === null ? "{where}, until further notice" : "{where}, until {time}", { where: parts(w).replace(/^./, (c) => c.toLocaleUpperCase(t.locale)), ...(w.ends !== null && { time: clock(t, w.ends, w.zone, now) }) })}
          </p>
        </li>
      ))}
    </ul>
  );
  const top = Math.max(1, ...trip.times.map((x) => x.score ?? 0));
  const checked = trip.checked === null ? null : clock(t, trip.checked, trip.zones[0], now);
  const old = trip.checked !== null && (aged || now - trip.checked > OLD_MS);
  const alerted = trip.now.length > 0 || trip.over.length > 0 || trip.warnings.length > 0;
  /** Why no list here says that there's nothing (more), and no time is called better. */
  const unsure = [trip.checked === null ? t("The warnings couldn't be checked.") : trip.incomplete && t("Some warnings couldn't be checked, so there may be more."), ...trip.abroad.map((c) => t("Part of the way is in {country}, where neither warnings nor the forecast are checked.", { country: t(c) })), old && t("The warnings are from {time}. New ones may be out since.", { time: checked! })].filter((x) => typeof x === "string");
  const better = trip.better === null || unsure.length > 0 || trip.reported.some((r) => r.kind === "ice") ? null : trip.times[trip.better]!;
  const icy = trip.reported.some((r) => r.kind === "ice");
  const later = () => {
    if (trip.now.length) return t("A warning to act on is out on this way right now, so no time is called better. Look again when it's over.");
    if (unsure.length) return t("Not all warnings are known, so no time is called better.");
    if (icy) return t("Freezing rain is reported on the way right now, so no time is called better.");
    const mine = trip.times[0]!;
    if (trip.times.some((x, i) => i > 0 && x.score !== null && x.score <= mine.score! * 0.5) && mine.score! >= 8) return t("Later the forecast has less of it, but warnings, watches or advisories are still in effect on the way.");
    if (mine.warned) return t("Warnings, watches or advisories are in effect when you'd be there. The bars show the forecast alone.");
    if (trip.over.length) return t("Not everything out on this way now is sure to be over by then. The bars show the forecast alone.");
    return trip.times.some((x) => x.score === null) ? t("None of the times the forecast reaches is clearly better.") : t("No other time in the next 12 hours is clearly better.");
  };

  const official = (
    <Section title={t("Warnings where you'd be")}>
      {trip.warnings.length > 0 && list(trip.warnings)}
      {unsure.map((x, i) => (
        <p key={x} className={cn("text-sm font-medium text-ink", (i || trip.warnings.length > 0) && "mt-2")}>
          {x}
        </p>
      ))}
      {trip.over.length > 0 && (
        <p className={cn("text-sm font-medium text-ink", (trip.warnings.length > 0 || unsure.length > 0) && "mt-2")}>
          {t("Out on this way now, but set to end before you'd be there: {list}. That can be extended.", {
            list: new Intl.ListFormat(t.locale, { type: "unit", style: "long" }).format(trip.over.map((w) => (w.ends === null ? nameInFull(w, t) : t("{event} until {time}", { event: nameInFull(w, t), time: clock(t, w.ends, w.zone, now) })))),
          })}
        </p>
      )}
      {!unsure.length && !alerted && <p className="text-sm text-ink">{t("The National Weather Service has no warnings, watches or advisories out now for the places and times of this trip.")}</p>}
      {!unsure.length && !trip.warnings.length && !trip.over.length && alerted && <p className="text-sm text-ink">{t("None of those out now should still be in effect when you'd be there, but one can be extended.")}</p>}
      <p className="mt-2 text-sm text-ink-2">{t("Not listed here: other statements, and alerts for boats, surf, frost or air quality.")}</p>
      {checked && <p className="mt-1 text-sm text-ink-2">{t("Checked at {time}. New ones can come at any time, also after you leave.", { time: checked })}</p>}
    </Section>
  );

  return (
    <Sections>
      {old && (
        <Section role="status">
          <p className="text-[0.9375rem] leading-6 font-medium text-ink">{t("This is from {time}. Warnings may have changed since.", { time: checked! })}</p>
          <Button className="mt-2" onClick={onAgain}>
            {t("Check again")}
          </Button>
        </Section>
      )}
      {trip.now.length > 0 && (
        <Section title={t("Out right now on this way")} role="alert">
          {list(trip.now)}
          <p className="mt-2 text-sm text-ink">{t("Don't drive into it. Wait until it's over.")}</p>
        </Section>
      )}

      {trip.flooding && (
        <Section title={t("Flash flooding on this way")}>
          {trip.flooding.roads.length > 0 && (
            <ul className="mb-2 space-y-2">
              {trip.flooding.roads.map((r) => (
                <li key={`${r.km}${r.creek}`} className="flex items-start gap-1.5 text-[0.9375rem] leading-6 text-ink">
                  <TriangleAlert className="mt-1 size-4 shrink-0 text-caution max-[17rem]:hidden" aria-hidden />
                  <span className="min-w-0">
                    <span className="font-[650]">{crossingWords({ ...r, lat: 0, lon: 0 }, t)}</span> <span className="text-ink-2">{t("{far} into the drive.", { far: distance(r.km) })}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm font-medium text-ink">
            {trip.flooding.roads.length > 0 ? t("Only some of the roads that flood are known. Any other can go under water too.") : t("Any road under a flash flood warning can go under water.")} {t("Turn around when there is water on the road.")}
          </p>
        </Section>
      )}

      {/* Before the forecast whenever there's more to say than "none". */}
      {(alerted || unsure.length > 0) && official}

      {trip.reported.length > 0 && (
        <Section title={t("Reported right now beside this way")}>
          <ul className="space-y-2">
            {nearestReported(trip.reported).map((r) => (
              <li key={`${r.kind}${r.km}${r.town}`} className="flex items-start gap-1.5 text-[0.9375rem] leading-6 text-ink">
                <TriangleAlert className="mt-1 size-4 shrink-0 text-caution max-[17rem]:hidden" aria-hidden />
                <span className="min-w-0">
                  <span className="font-[650]">{reportedText(t, r)}</span> <span className="text-ink-2">{t("{time}, {far} into the drive, {away} off the road.", { time: clock(t, r.at, r.zone, now), far: distance(r.km), away: distance(r.away) })}</span>
                </span>
              </li>
            ))}
          </ul>
          {trip.reported.length > nearestReported(trip.reported).length && <p className="mt-2 text-sm text-ink">{t.plural(trip.reported.length - nearestReported(trip.reported).length, "And one more airport beside the way.", "And {n} more airports beside the way.")}</p>}
          <p className="mt-2 text-sm text-ink-2">{t("From airports, for the first part of the drive. Where one reports ice or snow, the road has it too less than half of the time. Most roads have no airport beside them.")}</p>
        </Section>
      )}

      <Section title={t("{from} to {to}", { from, to })} subtitle={[distance(trip.km), t("about {time} without stops or traffic", { time: duration(t, trip.seconds) })].join(", ")}>
        {trip.stretches && <p className="mb-3 text-sm font-medium text-ink">{trip.cold ? t("This forecast misses more than a third of icy stretches and can't see ice already on the road.") : t("This forecast misses more than half of the thunderstorms, and most thick fog and strong gusts.")}</p>}
        {!trip.stretches ? (
          <p className="text-[0.9375rem] leading-6 text-ink">{t("Our forecast isn't available right now, so only the warnings are shown.")}</p>
        ) : worst ? (
          <>
            <p className="text-xl leading-7 font-[650] text-pretty text-ink">
              {kindsText(t, worst, strong)}: {whereOf(t, worst).replace(/^./, (c) => (townOf(worst.start) && townOf(worst.start) !== townOf(worst.end) ? c : c.toLocaleLowerCase(t.locale)))}
            </p>
            <p className="mt-1 text-[0.9375rem] leading-6 text-ink-2">{t("The worst part in the forecast. You'd be there from about {a} to {b}.", { a: at(worst.from, worst.zone), b: at(worst.to, worst.zone) })}</p>
          </>
        ) : trip.stretches.some((s) => !s.kinds) ? (
          <p className="text-[0.9375rem] leading-6 text-ink">{t("For part of the way there's no forecast this far ahead.")}</p>
        ) : trip.reported.length > 0 ? (
          <p className="text-[0.9375rem] leading-6 text-ink">
            <span className="font-medium">{t("Airports beside the way report bad weather right now.")}</span> {t("The forecast alone has no ice, snow, thick fog, rain or strong wind on it, and it can be wrong.")}
          </p>
        ) : alerted || unsure.length > 0 ? (
          <p className="text-[0.9375rem] leading-6 text-ink">
            <span className="font-medium">{alerted ? t("There are warnings, watches or advisories for this way.") : t("Not all warnings for this way are known.")}</span> {t("The forecast alone has no ice, snow, thick fog, rain or strong wind on it, and it can be wrong.")}
          </p>
        ) : (
          <p className="text-[0.9375rem] leading-6 text-ink">{t("The forecast has no ice, snow, thick fog, rain or strong wind on the way. It can be wrong.")}</p>
        )}
        <p className="mt-2 text-sm text-ink-2">
          {trip.roads.length > 0 && `${t("By {roads}.", { roads: trip.roads.join(", ") })} `}
          {trip.around.length > 0 && `${t("Goes around roads usually closed in winter: {roads}.", { roads: trip.around.join(", ") })} `}
          {!trip.abroad.length && trip.off.some((km) => km > OFF_KM) && `${t("Up to {far} at either end aren't on a road we have: only warnings are checked there.", { far: distance(Math.max(...trip.off)) })} `}
          {trip.unchecked.length > 0 && t("Not checked for its winter closure: {roads}.", { roads: trip.unchecked.join(", ") })}
        </p>
      </Section>

      {!alerted && !unsure.length && official}

      {trip.stretches && (
        <Section title={t("Along the way")}>
          {unsure.length > 0 && <p className="mb-3 text-sm font-medium text-ink">{t("Not all warnings are known: one may also be out where none is shown.")}</p>}
          <ol>
            {trip.stretches.map((s, i) => (
              <li key={s.from} className="grid min-h-14 grid-cols-[4.75rem_14px_minmax(0,1fr)] max-[17rem]:grid-cols-[3.25rem_14px_minmax(0,1fr)] gap-x-3 max-[17rem]:gap-x-2">
                <span className="pt-px text-right text-sm text-ink-2 tabular-nums">{at(s.from, s.zone)}</span>
                <span aria-hidden className="relative">
                  <span className="absolute top-2 -bottom-2 left-1 w-1.5" style={{ background: alertColor(s.warned) ?? (s.kinds?.[0] ? COLOR[s.kinds[0]] : "var(--color-line-strong)") }} />
                  <span className="absolute top-1 left-0 size-3.5 rounded-full border-[3px] border-ink bg-page" />
                </span>
                <span className="min-w-0 pb-3 break-words">
                  <span className="block text-[0.9375rem] leading-6 font-medium text-ink">{whereOf(t, s)}</span>
                  {s.warned.map((w) => (
                    <span key={w.event} className="flex items-start gap-1.5 text-sm font-medium text-ink">
                      <TriangleAlert className={cn("mt-0.5 size-4 shrink-0 max-[17rem]:hidden", w.act ? "text-warn" : "text-caution")} aria-hidden />
                      <span className="min-w-0">{[alertName(t.lang, { event: w.event, tags: [] }), !w.whole && t("on part of it"), !w.then && t("right now")].filter(Boolean).join(", ")}</span>
                    </span>
                  ))}
                  {reportedOn(trip.reported.filter((r) => r.km >= s.fromKm && (r.km < s.toKm || i === trip.stretches!.length - 1))).map((r) => (
                    <span key={`${r.kind}${r.km}${r.town}`} className="flex items-start gap-1.5 text-sm font-medium text-ink">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution max-[17rem]:hidden" aria-hidden />
                      <span className="min-w-0">{[reportedText(t, r), t("right now")].join(", ")}</span>
                    </span>
                  ))}
                  <span className="block text-sm text-ink-2">
                    {[s.kinds === null ? t("No forecast this far ahead") : s.kinds.length ? kindsText(t, s, strong) : !s.warned.length && !unsure.length && !trip.reported.length && t("No rain, snow or ice in the forecast"), s.low !== null && s.high !== null && (Math.round(s.high - s.low) < 2 ? f.temp(s.high) : t("{a} to {b}", { a: f.temp(s.low), b: f.temp(s.high) }))].filter(Boolean).join(", ")}
                  </span>
                  {i === trip.worst && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-ink">
                      <TriangleAlert className="size-4 shrink-0 text-caution max-[17rem]:hidden" aria-hidden />
                      <span className="min-w-0">{t("Worst part in the forecast")}</span>
                    </span>
                  )}
                </span>
              </li>
            ))}
            <li className="grid grid-cols-[4.75rem_14px_minmax(0,1fr)] max-[17rem]:grid-cols-[3.25rem_14px_minmax(0,1fr)] gap-x-3 max-[17rem]:gap-x-2">
              <span className="pt-px text-right text-sm text-ink-2 tabular-nums">{at(trip.seconds, trip.zones[1])}</span>
              <span aria-hidden className="relative">
                <span className="absolute top-1 left-0 size-3.5 rounded-full border-[3px] border-ink bg-page" />
              </span>
              <span className="text-[0.9375rem] leading-6 min-w-0 font-medium break-words text-ink">{to}</span>
            </li>
          </ol>
          {trip.thunderUnknown && <p className="mt-3 text-sm text-ink-2">{t("Part of this is too far ahead to say anything about thunderstorms.")}</p>}
          {trip.zones[0] !== trip.zones[1] && <p className="mt-3 text-sm text-ink-2">{t("Each time is that place's own.")}</p>}
        </Section>
      )}

      {trip.stretches && trip.times[0]!.score !== null && (
        <Section title={t("If you leave later")}>
          {better ? (
            <p className="mb-3 text-[0.9375rem] leading-6 text-ink">
              {t("Leaving at {time} instead, the forecast is clearly less bad, and no warning, watch or advisory is out for then so far. Look again before you leave.", { time: clock(t, better.leave, trip.zones[0], now) })}{" "}
              <Button size="sm" className="mt-2" onClick={() => onLeave(better.leave)}>
                {t("Show {time}", { time: clock(t, better.leave, trip.zones[0], now) })}
              </Button>
            </p>
          ) : (
            <p className="mb-3 text-[0.9375rem] leading-6 text-ink">
              {later()}
            </p>
          )}
          <table className="w-full" style={{ tableLayout: "fixed" }}>
            <caption className="sr-only">{t("How much bad weather the forecast has on the way, by the time you leave")}</caption>
            <tbody>
              <tr className="h-20 align-bottom">
                {trip.times.map((x, i) => (
                  <td key={x.leave} className="px-0.5">
                    {(x.warned || (!i && trip.now.length > 0)) && <TriangleAlert className="mx-auto mb-0.5 size-3.5 max-w-full text-caution" aria-hidden />}
                    <span aria-hidden className={cn("block rounded-t-[2px]", x.score === null ? "h-px bg-line-strong" : i ? "bg-series-1" : "bg-ink")} style={x.score === null ? undefined : { height: `${Math.max(2, (x.score / top) * 60)}px` }} />
                    <span className="sr-only">
                      {clock(t, x.leave, trip.zones[0], now)}: {x.score === null ? t("not known") : t("{n} of {top}", { n: Math.round((x.score / top) * 10), top: 10 })}
                      {(x.warned || (!i && trip.now.length > 0)) && `, ${t("warnings, watches or advisories in effect")}`}
                    </span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <div aria-hidden className="mt-1 flex justify-between text-xs text-ink-2">
            {[0, 6, 12].map((i) => (
              <span key={i}>{clock(t, trip.times[i]!.leave, trip.zones[0], now)}</span>
            ))}
          </div>
          {(trip.times.some((x) => x.warned) || trip.now.length > 0) && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden />
              {t("A warning, watch or advisory is in effect on the way, whatever the bar shows.")}
            </p>
          )}
          {trip.times.some((x) => x.score === null) && <p className="mt-2 text-sm text-ink-2">{t("Times without a bar are too far ahead to tell.")}</p>}
        </Section>
      )}

      <Section>
        <p className="text-[0.9375rem] leading-6 font-medium text-ink">{t("Check the state's 511 before you go.")}</p>
        <p className="mt-1 text-sm text-ink-2">{t("This is a forecast, not a road report. It doesn't know about closed roads, crashes, traffic or ice on the road.")}</p>
        <p className="mt-1 text-sm text-ink-2">{t("It's for planning before the trip. Don't use it while driving.")}</p>
        <p className="mt-3 text-xs text-ink-2">
          {trip.run !== null && `${t("Forecast from {time}, made from NOAA's National Blend of Models and HRRR.", { time: clock(t, trip.run, trip.zones[0], now) })} `}
          {t("Roads © OpenStreetMap contributors, Overture Maps Foundation.")} {t("Where you drive isn't saved.")}
        </p>
      </Section>
    </Sections>
  );
}
