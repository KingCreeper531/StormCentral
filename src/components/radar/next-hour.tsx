"use client";

import { useT } from "@/lib/i18n/use-t";
import { HOUR_MS, STEPS, stepColor, toldAt, type NextHourKind } from "@/lib/next-hour/next-hour";
import { HOW_OFTEN, NEXT_HOUR_LIMITS, toldWords } from "@/lib/next-hour/words";
import { untilIn } from "@/lib/weather/view";
import { cn } from "@/lib/utils";
import { Segmented } from "../ui/segmented";
import type { RadarData } from "./use-radar-data";

const INSTEAD = { loading: "Loading", missing: "This server doesn't have it.", old: "The chance for the next hour is out of date. Waiting for a new one.", failed: "The chance for the next hour can't be loaded.", red: "Not shown while a red warning is in effect for this place. Follow the warning." } as const;

/** What it says about the place, or why it says nothing. */
function useSaid({ nextHour, radar, loc, placeName, now, timeZone }: RadarData): { text: string; until: string | null } | null {
  const t = useT();
  if (nextHour.status === "off") return null;
  if (!nextHour.map) return { text: t(INSTEAD[nextHour.status]), until: null };
  const { cells, time } = nextHour.map;
  const until = untilIn(timeZone, time + HOUR_MS, now, t);
  return { text: toldWords(toldAt(cells, radar.nextHourKind, loc.lat, loc.lon), radar.nextHourKind, placeName, until, t), until };
}

function Steps({ kind, className }: { kind: NextHourKind; className?: string }) {
  const t = useT();
  return (
    <div className={cn("text-[0.6875rem] text-ink-2 tabular", className)}>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {STEPS.map((s) => (
          <li key={s.from} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-4 shrink-0 rounded-[2px] border border-line-strong" style={{ background: stepColor(s) }} />
            {t(s.word)}, {t("{from} to {to} in 10", { from: s.from, to: s.to })}
          </li>
        ))}
      </ul>
      <p className="mt-1">{kind === "rain" ? t("No color: less than 3 in 10, raining there already, or no radar looks there.") : t("No color: less than 3 in 10, there already, or no radar looks there.")}</p>
    </div>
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
          { value: "rain", label: t("Any rain") },
          { value: "storms", label: t("Heavy showers and storms") },
        ]}
      />
      {said && <p className="text-sm leading-6 text-ink">{said.text}</p>}
      <Steps kind={kind} />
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
  if (!said || d.nextHour.status === "red") return null;
  return (
    <div className="overlay w-64 px-2.5 py-2">
      <p className="text-xs font-medium text-ink">
        {said.until ? (d.radar.nextHourKind === "rain" ? t("Chance of rain on the radar by {time}", { time: said.until }) : t("Chance of a heavy shower or storm by {time}", { time: said.until })) : t("Chance of rain in the next hour (Experiment)")}
      </p>
      <p className="mt-1 text-xs text-ink">{said.text}</p>
      {said.until && <Steps kind={d.radar.nextHourKind} className="mt-1.5" />}
      <p className="mt-1.5 text-[0.6875rem] text-ink-2">
        {t("Experiment")}. {t(NEXT_HOUR_LIMITS)}
      </p>
    </div>
  );
}

/** The same in a phone's one box. */
function NextHourLine({ data: d }: { data: RadarData }) {
  const t = useT();
  const said = useSaid(d);
  return (
    said && d.nextHour.status !== "red" && (
      <span className="block">
        <b className="font-semibold text-ink">{said.text}</b> {t("Experiment")}. {t(NEXT_HOUR_LIMITS)}
      </span>
    )
  );
}

/** Where the map says it: all in one part, whose code comes with the switch. */
export function NextHourSaid({ as, data }: { as: "part" | "legend" | "line"; data: RadarData }) {
  return as === "part" ? <NextHourPart data={data} /> : as === "legend" ? <NextHourLegend data={data} /> : <NextHourLine data={data} />;
}
