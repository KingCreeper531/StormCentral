"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGaugePost } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useGaugeIceJam } from "@/hooks/use-gauge-ice-jam";
import { useNow } from "@/hooks/use-now";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { GUESSED_M } from "@/lib/gauge-post/houses";
import { postAt, type GaugeFacts, type GaugePost } from "@/lib/gauge-post/post";
import { ago, height, LEVEL_WORDS, say, type How } from "@/lib/gauge-post/say";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { OutsideLink } from "../news/outside-link";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/misc";
import { PageHead } from "../ui/section";
import type { GaugeMap } from "./gauge-map";

const TEXT = "max-w-[62ch] text-[0.9375rem] leading-[1.4375rem] text-ink";
const SMALL = "max-w-[62ch] text-[0.8125rem] leading-[1.1875rem] text-ink-2";
const OVER = "rounded-[var(--radius-control)] border border-line bg-surface-1 font-semibold text-ink";
/** The plates as the picture has them, and how wide: gauge-map's own, which only comes with the map. */
const MARK = { action: ["#ffe04d", 3.2], minor: ["#ff9900", 4], moderate: ["#e0301e", 4.8], major: ["#c23bd6", 5.6] } as const;
const GUESSED_FT = GUESSED_M / 0.3048;

/** One river gauge: its numbers in words, and on a map that tilts the same as a post among the houses. */
export function GaugePage() {
  const t = useT();
  const query = useSearchParams().toString();
  const q = useGaugePost(query);
  return (
    <>
      <PageHead title={q.data ? `${t("River gauge")}: ${q.data.name}` : t("River gauge")} back={{ href: "/?mode=severe", label: t("Radar") }} />
      {q.data ? <Gauge facts={q.data} asked={q.dataUpdatedAt} failed={q.isRefetchError} /> : q.isError || !query ? <p role="alert" className={TEXT}>{t("This gauge couldn't be loaded.")}</p> : <Skeleton className="h-80 w-full" />}
    </>
  );
}

/** The page asks every ten minutes: an answer older than this means that the newest couldn't be had. */
const LATE_MS = 25 * 60_000;

function Gauge({ facts, asked, failed }: { facts: GaugeFacts; asked: number; failed: boolean }) {
  const t = useT();
  const unit = useFormat().units.height;
  const now = useNow(60_000);
  const p = useMemo(() => postAt(facts, now), [facts, now]);
  const late = failed || now - asked > LATE_MS;
  const how = useMemo<How>(() => ({ t, unit, now }), [t, unit, now]);
  const said = useMemo(() => say(p, how), [p, how]);
  const jam = useGaugeIceJam(facts, now);
  const [on, setOn] = useState(false);
  const [heights, setHeights] = useState(false);
  const [gone, setGone] = useState(false);
  const marks = [
    ...p.stages.map((x) => ({ name: t(LEVEL_WORDS[x.level]), feet: x.feet, color: MARK[x.level][0] as string, wide: MARK[x.level][1] as number })),
    ...(p.crest ? [{ name: t("Highest in the forecast"), feet: p.crest.feet, color: "#ffffff", wide: 6.6 }] : []),
    ...(p.now ? [{ name: p.now.old ? t("Last level, {ago}", { ago: ago(p.now.time, how) }) : t("Now"), feet: p.now.feet, color: "#4ea3ff", wide: 2.1 }] : []),
  ].sort((a, b) => b.feet - a.feet);
  const flooding = p.now && !p.now.old && p.now.level;
  return (
    <div className={cn("grid gap-6", !gone && "lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]")}>
      {!gone && <GaugePicture post={p} how={how} short={said.short} on={on} onTurn={setOn} onHeights={() => setHeights(true)} onGone={() => (setGone(true), setOn(false))} />}
      <div className="min-w-0 space-y-3 break-words">
        {gone && <p className={SMALL}>{t("The 3D picture can't be shown here. Everything it shows is in the text.")}</p>}
        {late && <p role="status" className={cn(TEXT, "font-semibold")}>{t("The newest numbers couldn't be loaded. These are from {ago}.", { ago: ago(asked, how) })}</p>}
        <p id="gauge-level" className={cn(TEXT, flooding && flooding !== "action" && "font-semibold")}>{said.level.join(" ")}</p>
        {jam && <p className={cn(TEXT, "font-semibold")}>{t("The warning speaks of an ice jam: the level can change fast.")}</p>}
        <p className={TEXT}>{said.forecast.join(" ")}</p>
        {said.care.map((c) => (
          <p key={c} className={cn(TEXT, "font-semibold")}>{c}</p>
        ))}
        {said.words && (
          <>
            <h2 className="pt-2 font-semibold text-ink">{said.words.intro}</h2>
            <blockquote lang="en" className={cn(TEXT, "border-l-[3px] border-line pl-3")}>{said.words.text}</blockquote>
            <p className={SMALL}>{[said.words.note, said.words.why].filter(Boolean).join(" ")}</p>
          </>
        )}
        {said.noWords && <p className={SMALL}>{said.noWords}</p>}
        {marks.length > 0 && (
          <>
            <h2 className="pt-2 font-semibold text-ink">{t("Flood stages")}</h2>
            <ul className="divide-y divide-line border-y border-line">
              {marks.map((m) => (
                <li key={m.name} className="flex flex-wrap items-center gap-x-2.5 py-1.5 text-[0.9375rem] leading-5 text-ink">
                  <span aria-hidden className="h-3 border border-ink" style={{ width: `${m.wide * 0.4}rem`, background: m.color }} />
                  <span>{m.name}</span>
                  <b className="ml-auto whitespace-nowrap tabular">{height(m.feet, how)}</b>
                </li>
              ))}
            </ul>
          </>
        )}
        {on && (
          <p className={SMALL}>
            {t("The striped post stands at the gauge, as high as the marks on it. Each band is one foot.")} {p.now && (p.now.old ? t("Blue is the last level, not the one now.") : t("Blue is the level now."))}{" "}
            {heights && t("Building heights come from Overture Maps, not from a measurement of ours. A building with no known height is drawn {level} high.", { level: height(GUESSED_FT, how) })}
          </p>
        )}
        <p className={SMALL}>
          <OutsideLink href={`https://water.noaa.gov/gauges/${p.lid.toLowerCase()}`} className="underline underline-offset-2">
            {t("Source: NOAA, National Water Prediction Service")}
          </OutsideLink>
        </p>
      </div>
    </div>
  );
}

function GaugePicture({ post, how, short, on, onTurn, onHeights, onGone }: { post: GaugePost; how: How; short: string; on: boolean; onTurn: (on: boolean) => void; onHeights: () => void; onGone: () => void }) {
  const { t } = how;
  const theme = useResolvedTheme();
  const box = useRef<HTMLDivElement>(null);
  const tops = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const stage = useRef<HTMLParagraphElement>(null);
  const crest = useRef<HTMLParagraphElement>(null);
  const map = useRef<GaugeMap | null>(null);
  const latest = useRef({ post, how, on, onHeights, onGone });
  useEffect(() => {
    latest.current = { post, how, on, onHeights, onGone };
  });
  const { lid } = post;
  const { lang } = t;
  useEffect(() => {
    let left = false;
    void import("./gauge-map").then(
      ({ gaugeMap }) => {
        if (left) return;
        const { post, how, on, onGone } = latest.current;
        try {
          map.current = gaugeMap({ map: box.current!, tops: tops.current!, short: line.current!, stage: stage.current!, crest: crest.current! }, post, how, { look: theme, title: how.t("Map: river gauge, {name}", { name: post.name }), lost: () => latest.current.onGone(), heights: () => latest.current.onHeights() });
          map.current.turn(on);
        } catch {
          onGone();
        }
      },
      () => !left && latest.current.onGone(),
    );
    return () => {
      left = true;
      map.current?.remove();
      map.current = null;
    };
  }, [lid, theme, lang]);
  useEffect(() => map.current?.update(post, how), [post, how]);
  useEffect(() => map.current?.turn(on), [on]);
  const tag = cn(OVER, "pointer-events-none absolute top-0 left-0 z-[1] border-0 px-1.5 text-[min(0.8125rem,16px)] leading-tight");
  return (
    <section aria-describedby="gauge-level" className="relative h-[clamp(16rem,55vh,40rem)] min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-line lg:sticky lg:top-20 lg:h-[calc(100vh-13rem)]">
      {/* Its height, not its place: MapLibre's own stylesheet makes it `relative`. */}
      <div ref={box} className="h-full w-full" />
      <div ref={tops} className="pointer-events-none absolute inset-x-2 top-2 z-[2] flex flex-wrap gap-2 *:pointer-events-auto">
        {!post.farZero && (
          <Button aria-pressed={on} onClick={() => onTurn(!on)}>
            {t("3D view")}
          </Button>
        )}
        {on && (
          <Button aria-label={t("North up, from above")} onClick={() => map.current?.north()}>
            {t("North")}
          </Button>
        )}
      </div>
      <p ref={stage} aria-hidden hidden className={tag} />
      <p ref={crest} aria-hidden hidden className={tag} />
      <p ref={line} className={cn(OVER, "absolute bottom-[34px] left-2 z-[2] m-0 w-fit max-w-[calc(100%-1rem)] px-2.5 py-1.5 text-[min(0.875rem,18px)] leading-snug")}>{short}</p>
    </section>
  );
}
