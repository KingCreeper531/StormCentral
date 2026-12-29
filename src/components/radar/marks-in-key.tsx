"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import type { CellLevel } from "@/lib/feeds/cell-track";
import type { StormReport, StormReportKind } from "@/lib/feeds/storm-reports";
import { CELL_COLORS } from "../map/layers/storm-cells-layer";
import { REPORT_COLORS } from "../map/layers/storm-reports-layer";
import { mapAlive } from "../map/map-context";
import { Sign } from "./key-sign";

/** The dots of storms, by their colour (`cellSeverity`): what the radar's own computer saw in them. */
export const DOT_WORDS: Record<CellLevel, string> = {
  4: "Pink dot: rotation the radar detected. Not a warning",
  3: "Orange dot, “Rotating”: a storm with rotation in it. Not a warning",
  2: "Yellow dot: a storm with large hail likely",
  1: "Light gray dot: a storm with some hail possible or weak rotation",
  0: "Dark gray dot: another storm the radar follows",
};
const LEVELS = [4, 3, 2, 1, 0] as const;

/** The small squares of official reports, by their colour. */
const SQUARES: readonly { kinds: readonly StormReportKind[]; word: string }[] = [
  { kinds: ["tornado", "funnel"], word: "Tornado or funnel cloud" },
  { kinds: ["hail"], word: "Hail" },
  { kinds: ["wind", "wind-damage"], word: "Wind" },
  { kinds: ["flood", "rain"], word: "Flood or heavy rain" },
  { kinds: ["snow"], word: "Snow" },
  { kinds: ["other"], word: "Other" },
];

export interface MarksThere {
  levels: readonly CellLevel[];
  track: boolean;
  /** Reports drawn as small squares: nearer, a tile has its sign instead of a colour. */
  reports: readonly StormReportKind[];
}
const NONE: MarksThere = { levels: [], track: false, reports: [] };

/** What of these marks is on the screen now, from the map itself: a layer that's put away or a storm out of sight has no line. */
export function marksThere(map: MlMap, kindOf: ReadonlyMap<string, StormReportKind>): MarksThere {
  const drawn = (layer: string) => (map.getLayer(layer) ? map.queryRenderedFeatures({ layers: [layer] }).map((f) => f.properties) : []);
  const levels = new Set(drawn("cell-dot").flatMap((p) => (p.shown === 0 ? [] : [p.level as CellLevel])));
  const reports = new Set(drawn("lsr-dot").flatMap((p) => kindOf.get(p.id as string) ?? []));
  return { levels: LEVELS.filter((l) => levels.has(l)), track: drawn("cell-track").length > 0, reports: [...reports].sort() };
}

/** The layers draw what has just come a moment after this does. */
const DRAWN_MS = 400;

function useMarksThere(map: MlMap | null, reports: readonly StormReport[], cells: unknown): MarksThere {
  const [there, setThere] = useState(NONE);
  useEffect(() => {
    if (!map) return;
    const kindOf = new Map(reports.map((r) => [r.id, r.kind]));
    const look = () => {
      if (!mapAlive(map)) return;
      const now = marksThere(map, kindOf);
      setThere((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
    };
    let timer = setTimeout(look, DRAWN_MS);
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(look, DRAWN_MS);
    };
    const first = requestAnimationFrame(look);
    map.on("moveend", later);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(first);
      map.off("moveend", later);
    };
  }, [map, reports, cells]);
  return there;
}

/** In the key: the dots of storms with their tails, and the colours of the small squares. Only those on the map right now. */
export function MarksInKey({ map, reports, cells }: { map: MlMap | null; reports: readonly StormReport[]; /** When these change the map is looked at again. */ cells: unknown }) {
  return <MarkLines {...useMarksThere(map, reports, cells)} />;
}

export function MarkLines({ levels, track, reports }: MarksThere) {
  const t = useT();
  const squares = SQUARES.filter((s) => s.kinds.some((k) => reports.includes(k)));
  return (
    <>
      {squares.length > 0 && (
        <li className="flex flex-wrap gap-x-3 gap-y-1 pl-[2.375rem]">
          {squares.map((s) => (
            <span key={s.word} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 shrink-0 rounded-[1.5px] ring-1 ring-black" style={{ background: REPORT_COLORS[s.kinds[0]!] }} />
              {t(s.word)}
            </span>
          ))}
        </li>
      )}
      {levels.map((l) => (
        <Sign key={l} mark={<span className="size-3 rounded-full border border-black" style={{ background: CELL_COLORS[l] }} />}>
          {t(DOT_WORDS[l])}
        </Sign>
      ))}
      {track && (
        <Sign mark={<TailIcon />}>{t("Dotted tail of a dot: where the storm is heading in the next hour")}</Sign>
      )}
    </>
  );
}

const TailIcon = () => (
  <svg width="1.625rem" height="0.625rem" viewBox="0 0 26 10" fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray="3 3" aria-hidden>
    <circle cx={5} cy={5} r={3.5} fill="currentColor" stroke="none" />
    <path d="M10 5h16" />
  </svg>
);
