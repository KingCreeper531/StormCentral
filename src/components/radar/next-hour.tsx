"use client";

import { useMemo } from "react";
import { useForecast } from "@/hooks/queries";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useT } from "@/lib/i18n/use-t";
import { keyFor, tooWideForStorms } from "@/lib/next-hour/edges";
import { HOUR_MS, toldAt, type NextHourKind } from "@/lib/next-hour/next-hour";
import { HOW_OFTEN, joined, maySnow, NEXT_HOUR_LIMITS, toldWords } from "@/lib/next-hour/words";
import { untilIn } from "@/lib/weather/view";
import { oneStop } from "@/lib/weather/say-time";
import { cn } from "@/lib/utils";
import { Segmented } from "../ui/segmented";
import { SHORT_QUERY } from "./column-size";
import type { RadarData } from "./use-radar-data";

const INSTEAD = { loading: "Loading", missing: "It isn't running on this server yet.", old: "The chance for the next hour is out of date. Waiting for a new one.", failed: "The chance for the next hour can't be loaded.", warned: "Not shown while a warning is in effect for this place. Follow the warning." } as const;

/** `all`: it's likely nearly everywhere, and the map marks where it's less likely. `far`: too much on the map for storms' lines. `none`: no estimate anywhere on it. */
type LineState = "all" | "some" | "far" | "none";

/** What it says about the place, or why it says nothing. `scan` and `until`: the times it's about. `lines`: what the map's lines go around. `blind`: a part of the map has no estimate. `past`: they don't show now. `brief`: the place's sentence alone. */
function useSaid({ nextHour, radar, bbox, loc, placeName, now, timeZone }: RadarData, brief = false): { text: string; scan: string | null; until: string | null; cold: boolean; lines: LineState; blind: boolean; past: boolean } | null {
  const t = useT();
  // As "Radar in words" does it: the picture itself doesn't tell rain from snow.
  const cold = maySnow(useForecast().data?.current.temp, now);
  const map = nextHour.map;
  const kind = radar.nextHourKind;
  const key = useMemo(() => (map && bbox ? keyFor(map.cells, kind, bbox) : { less: false, blind: false, all: false }), [map, kind, bbox]);
  if (nextHour.status === "off") return null;
  if (!nextHour.map) return { text: t(INSTEAD[nextHour.status]), scan: null, until: null, cold, lines: "some", blind: false, past: false };
  const { cells, time } = nextHour.map;
  const [scan, until] = [time, time + HOUR_MS].map((at) => untilIn(timeZone, at, now, t)) as [string, string];
  const here = toldAt(cells, radar.nextHourKind, loc.lat, loc.lon);
  const told = toldWords(here, { kind: radar.nextHourKind, cold, place: brief ? placeName.split(",")[0]! : placeName, until, scan, t });
  const lines = kind === "storms" && bbox && tooWideForStorms(bbox) ? "far" : key.all ? "none" : key.less ? "all" : "some";
  const everywhere = here.state === "there" || (here.state === "chance" && here.tenths >= 5) ? t("Likely on most of this map.") : t("Likely on most of the rest of this map.");
  return { text: lines === "all" && !brief ? `${told} ${everywhere}` : told, scan, until, cold, lines, blind: key.blind, past: !!nextHour.past };
}

/** A line as on the map, on the panel's own ground. */
function Edge({ kind }: { kind: "likely" | "very" }) {
  return (
    <svg aria-hidden viewBox="0 0 24 8" className="h-2 w-6 shrink-0 text-ink">
      <line x1="2" y1="4" x2="24" y2="4" stroke="currentColor" strokeLinecap={kind === "likely" ? "round" : "butt"} strokeWidth={kind === "likely" ? 3 : 4.5} strokeDasharray={kind === "likely" ? "0.1 6" : "8 3"} />
    </svg>
  );
}

/** What the lines mean. `brief`: in a phone's one box. */
function Lines({ state, blind, past, storms, brief = false, className }: { state: LineState; blind: boolean; past: boolean; storms: boolean; brief?: boolean; className?: string }) {
  const t = useT();
  const entry = (kind: "likely" | "very", words: string) => (
    <span className="flex items-center gap-1.5">
      <Edge kind={kind} />
      {words}
    </span>
  );
  // In the same room, or the box would jump at every turn of the loop.
  if (past)
    return (
      <span className={cn("grid", className)}>
        <span className="col-start-1 row-start-1">{t("Its lines show on the newest radar picture and for the hour after it.")}</span>
        <span aria-hidden className="invisible col-start-1 row-start-1">
          <Lines state={state} blind={blind} past={false} storms={storms} brief={brief} />
        </span>
      </span>
    );
  const hatched = blind && (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="h-3 w-5 shrink-0 rounded-[3px] border border-ink-2 text-ink-2" style={{ backgroundImage: "repeating-linear-gradient(135deg, currentColor 0 1.5px, transparent 1.5px 5px)" }} />
      {brief ? t("Hatched: no estimate") : t("Hatched: no estimate, too little radar data")}
    </span>
  );
  if (state === "none") return <span className={cn("block", className)}>{hatched}</span>;
  if (state === "far")
    return (
      <span className={cn("block", className)}>
        {t("Zoom in for the lines around likely storms.")} {hatched}
      </span>
    );
  return (
    <span className={cn("block tabular", className)}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        {state === "all" ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-5 shrink-0 rounded-[3px] border-2 border-ink-2 bg-ink-2/45" />
            {brief ? t("Gray: less likely") : t("Gray: less likely, under 5 in 10")}
          </span>
        ) : (
          <>
            {entry("likely", brief ? t("Inside: likely") : t("Inside the dots: likely, 5 to 7 in 10"))}
            {entry("very", brief ? t("Very likely") : t("Inside the dashes: very likely, 8 to 10 in 10"))}
            {storms && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-3 shrink-0 rounded-full border-2 border-ink" />
                {brief ? t("A small one, maybe") : t("Circle: maybe a small one, 3 to 4 in 10 inside")}
              </span>
            )}
          </>
        )}
        {hatched}
      </span>
      <span className={cn("block", !brief && "mt-1")}>
        {state === "all" ? t("It can still come there.") : t("Outside the lines it can still come.")}
      </span>
    </span>
  );
}

/** Under its switch: rain or storms, the place, the steps, and how often it's right. */
function NextHourPart({ data: d }: { data: RadarData }) {
  const t = useT();
  const said = useSaid(d);
  const kind = d.radar.nextHourKind;
  return (
    <div className="mt-2 space-y-2">
      <Segmented
        ariaLabel={t("Chance of")}
        size="sm"
        stretch
        value={kind}
        onChange={(nextHourKind: NextHourKind) => d.setRadar({ nextHourKind })}
        options={[
          { value: "rain", label: t("Rain on the radar") },
          { value: "storms", label: t("Heavy showers and storms") },
        ]}
      />
      {said && <p className="text-sm leading-6 text-ink">{said.text}</p>}
      {said?.until && <Lines state={said.lines} blind={said.blind} past={said.past} storms={kind === "storms"} className="text-[0.6875rem] text-ink-2" />}
      {said?.scan && <p className="text-[0.6875rem] text-ink-2">{oneStop(t("Radar from {time}.", { time: said.scan }))}</p>}
      <details className="text-[0.8125rem] leading-5 text-ink-2">
        <summary className="cursor-pointer text-accent pointer-coarse:py-2.5">{t("How often is it right?")}</summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          {HOW_OFTEN[kind].map((line) => (
            <li key={line}>{t(line)}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Its key on the map, always with what it can't do. */
function NextHourLegend({ data: d }: { data: RadarData }) {
  const t = useT();
  const said = useSaid(d);
  if (!said || d.nextHour.status === "warned") return null;
  return (
    <div className="overlay w-64 px-2.5 py-2">
      <p className="text-xs font-medium text-ink">
        {joined(said.until ? (d.radar.nextHourKind === "rain" ? t(said.cold ? "Chance of rain or snow on the radar by {time}" : "Chance of rain on the radar by {time}", { time: said.until }) : t("Chance of a heavy shower or storm by {time}", { time: said.until })) : t("Chance of rain in the next hour (Experiment)"))}
      </p>
      <p className="mt-1 text-xs text-ink">{said.text}</p>
      {said.until && <Lines state={said.lines} blind={said.blind} past={said.past} storms={d.radar.nextHourKind === "storms"} className="mt-1.5 text-[0.6875rem] text-ink-2" />}
      <p className="mt-1.5 text-[0.6875rem] text-ink-2">
        {t("Experiment")}. {said.scan && `${oneStop(t("Radar from {time}.", { time: said.scan }))} `}{t(NEXT_HOUR_LIMITS)}
      </p>
    </div>
  );
}

/** A phone held sideways, or large text: the map has little room, and what the lines mean is in the Layers panel. */
const LITTLE_ROOM = `${SHORT_QUERY}, (max-height: 32rem), (max-width: 18rem)`;

/** The same in a phone's one box. */
function NextHourLine({ data: d }: { data: RadarData }) {
  const t = useT();
  const brief = useMediaQuery(LITTLE_ROOM);
  const said = useSaid(d, brief);
  if (brief)
    return (
      said && d.nextHour.status !== "warned" && (
        // On a low map it stays left of the place, which lies in the middle.
        <span className="block text-[min(0.6875rem,16px)] [@media(max-height:520px)]:max-w-[calc(50vw-1rem-26px)] [@media(max-height:520px)]:text-[min(0.6875rem,14px)] [@media(max-height:520px)]:leading-[1.3]">
          <b className="font-semibold text-ink">{said.text}</b> {t("Experiment, not a warning.")}
        </span>
      )
    );
  return (
    said && d.nextHour.status !== "warned" && (
      <span className="block">
        <b className="font-semibold text-ink">{said.text}</b> {t("Experiment")}. {said.scan && `${oneStop(t("Radar from {time}.", { time: said.scan }))} `}{t(NEXT_HOUR_LIMITS)}
        {said.until && <Lines state={said.lines} blind={said.blind} past={said.past} storms={d.radar.nextHourKind === "storms"} brief />}
      </span>
    )
  );
}

/** Where the map says it: all in one part, whose code comes with the switch. */
export function NextHourSaid({ as, data }: { as: "part" | "legend" | "line"; data: RadarData }) {
  return as === "part" ? <NextHourPart data={data} /> : as === "legend" ? <NextHourLegend data={data} /> : <NextHourLine data={data} />;
}
