"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { HttpError } from "@/lib/api/http";
import { useT } from "@/lib/i18n/use-t";
import { emptyOf, scoreOf, sureOf, type ScoreFile, type ScoreRow, type Tally } from "@/lib/radar/own-map-scores";
import { useNow } from "@/hooks/use-now";
import { ErrorNote, Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import { Figure, Section, Sections } from "../ui/section";
import { Segmented } from "../ui/segmented";

const DAY_MS = 86_400_000;
const WINDOWS = [2, 14, 60] as const;
/** As SCORED_MAPS. */
const MAPS = ["Our map", "NOAA, the map in the app", "NOAA, the lowest beams"] as const;

async function load(signal: AbortSignal): Promise<ScoreFile | null> {
  const res = await fetch("/api/radar/joined/scores", { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, "/api/radar/joined/scores");
  return (await res.json()) as ScoreFile;
}

const one = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(1));
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** One table: a line for each map, a column for each number. The best of a column stands out. */
function Numbers({ caption, heads, values, lowIsBest }: { caption: string; heads: string[]; values: (number | null)[][]; lowIsBest?: boolean }) {
  const t = useT();
  const best = heads.map((_, c) => {
    const column = values.map((row) => row[c]).filter((v): v is number => v != null);
    return column.length ? Number((lowIsBest ? Math.min(...column) : Math.max(...column)).toFixed(1)) : null;
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left text-xs text-ink-2">
            <th className="py-1 pr-3 font-medium">{t("Map")}</th>
            {heads.map((h) => (
              <th key={h} className="py-1 pl-3 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MAPS.map((m, i) => (
            <tr key={m} className="border-t border-line">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal text-ink">
                {t(m)}
              </th>
              {heads.map((h, c) => {
                const v = values[i]![c];
                return (
                  <td key={h} className={v != null && Number(v.toFixed(1)) === best[c] ? "py-1.5 pl-3 text-right font-semibold text-ink" : "py-1.5 pl-3 text-right text-ink-2"}>
                    {one(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Strength({ rows, from, title, note }: { rows: ScoreRow[]; from: number; title: string; note: string }) {
  const t = useT();
  const all = rows.map((r) => r.all);
  const scores = MAPS.map((_, m) => scoreOf(all, m, from));
  const sure = [1, 2].map((m) => sureOf(rows, m, from));
  const least = sure.every((s) => s != null) ? Math.min(...(sure as number[])) : null;
  const most = sure.every((s) => s != null) ? Math.max(...(sure as number[])) : null;
  const verdict =
    least == null || most == null
      ? t("Too few days to say who is ahead.")
      : least >= 97
        ? t("Ours is ahead of both NOAA maps, for sure.")
        : most <= 3
          ? t("Ours is behind both NOAA maps, for sure.")
          : least > 50
            ? t("Ours is ahead of both NOAA maps, but it could be luck.")
            : t("Ours isn't ahead of both NOAA maps.");
  return (
    <Section title={title} subtitle={note}>
      <p className="mb-2 text-ink">{verdict}</p>
      <Numbers
        caption={title}
        heads={[t("Score"), t("Rain seen, %"), t("Dry places empty, %")]}
        values={scores.map((s) => (s ? [s.score, s.seen, s.empty] : [null, null, null]))}
      />
    </Section>
  );
}

function Report({ rows }: { rows: ScoreRow[] }) {
  const t = useT();
  const pick = (k: "snow" | "near" | "west"): Tally[] => rows.map((r) => r[k]);
  const snow = pick("snow").reduce((n, s) => n + s.wet, 0);
  const strange = rows.filter((r) => r.strange.km2 >= 1);
  const worst = strange
    .flatMap((r) => r.strange.worst.slice(0, 1).map((w) => ({ time: r.time, w })))
    .sort((a, b) => b.w[2] - a.w[2])
    .slice(0, 8);
  const storms = rows.reduce((n, r) => n + r.storms.km2, 0);
  const missing = rows.reduce((n, r) => n + r.storms.missing, 0);
  return (
    <Sections rule={false}>
      <Section title={t("How to read this")}>
        <p className="text-ink-2">
          {t("The score is 50 for a map drawn by chance and about 90 for the best one possible. It is the middle of two numbers: how much of the rain a map shows, and how many dry places it leaves empty.")}
        </p>
        <p className="note mt-2">{t("{n} moments, {wet} stations with rain or snow, {dry} dry ones", { n: rows.length, wet: rows.reduce((n, r) => n + r.all.wet, 0), dry: rows.reduce((n, r) => n + r.all.dry, 0) })}</p>
      </Section>
      <Strength rows={rows} from={0} title={t("Any rain or snow")} note={t("from 5 dBZ")} />
      <Strength rows={rows} from={1} title={t("Clearly visible rain")} note={t("from 15 dBZ")} />
      <Section title={t("Where it's hard")} subtitle={t("from 5 dBZ")}>
        <Numbers
          caption={t("Where it's hard")}
          heads={[t("Snow seen, %"), t("Dry places near rain empty, %"), t("Score in the West")]}
          values={MAPS.map((_, m) => [snow >= 40 ? (100 * pick("snow").reduce((n, s) => n + s.seen[m]![0]!, 0)) / snow : null, emptyOf(pick("near"), m, 0), scoreOf(pick("west"), m, 0)?.score ?? null])}
        />
      </Section>
      <Section title={t("False storms")} subtitle={t("the worst thing the map can show")}>
        <p className="text-ink">
          {strange.length
            ? t("In {n} of {all} moments ours showed 45 dBZ or more where neither NOAA map had anything like it nearby.", { n: strange.length, all: rows.length })
            : t("None: ours never showed 45 dBZ or more where neither NOAA map had anything like it nearby.")}
        </p>
        {worst.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm text-ink-2 tabular">
            {worst.map(({ time, w: [lat, lon, dbz] }) => (
              <li key={time}>
                {Math.round(dbz)}&nbsp;dBZ, {lat.toFixed(2)}, {lon.toFixed(2)}, {new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              </li>
            ))}
          </ul>
        )}
        <p className="note mt-2">
          {storms > 0
            ? t("Real storms that ours missed: {p}% of the area where both NOAA maps had one.", { p: ((100 * missing) / storms).toFixed(1) })
            : t("There were no strong storms yet.")}
        </p>
      </Section>
      <Section title={t("The server")} subtitle={t("the usual hour, and the worst one")}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure label={t("Age of our scans, min")} value={`${one(middle(rows.map((r) => r.age)))} / ${one(Math.max(...rows.map((r) => r.age)))}`} />
          <Figure label={t("Scans a minute")} value={`${middle(rows.map((r) => r.server.scans))} / ${Math.max(...rows.map((r) => r.server.scans))}`} />
          <Figure label={t("One core in use, %")} value={`${Math.round(middle(rows.map((r) => r.server.cpu)))} / ${Math.round(Math.max(...rows.map((r) => r.server.cpu)))}`} />
          <Figure label={t("Memory, MB (600 at most)")} value={`${middle(rows.map((r) => r.server.memory))} / ${Math.max(...rows.map((r) => r.server.memory))}`} />
        </div>
      </Section>
    </Sections>
  );
}

/** The page of numbers about our own radar map (/radar-scores). */
export function OwnMapScores() {
  const t = useT();
  const now = useNow(60_000);
  const [days, setDays] = useState<(typeof WINDOWS)[number]>(14);
  const { data, isPending, isError, error } = useQuery({ queryKey: ["own-map-scores"], queryFn: ({ signal }) => load(signal), staleTime: 5 * 60_000 });
  if (isPending) return <Skeleton className="h-64" />;
  if (isError) return <ErrorNote error={error} what="the numbers" />;
  const rows = (data?.rows ?? []).filter((r) => now - r.time < days * DAY_MS);
  return (
    <>
      <Segmented<(typeof WINDOWS)[number]> ariaLabel={t("Time window")} value={days} onChange={setDays} options={WINDOWS.map((n) => ({ value: n, label: t.plural(n, "{n} day", "{n} days") }))} className="mb-4" />
      {rows.length ? <Report rows={rows} /> : <EmptyState title={t("No numbers yet")}>{t("The first ones come about two hours after the map starts on the server.")}</EmptyState>}
    </>
  );
}
