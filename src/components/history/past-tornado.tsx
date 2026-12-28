"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useRealWarnings } from "@/hooks/use-real-warnings";
import { useMapDark } from "@/hooks/use-map-dark";
import { useT } from "@/lib/i18n/use-t";
import { EF_DARK, EF_LIGHT, EF_MPH, UNRATED } from "@/lib/past-tornadoes/colors";
import { pointsAtHome, type PastTornado } from "@/lib/past-tornadoes/format";
import { oneTornado } from "@/lib/past-tornadoes/load";
import { manyBlocks, minuteOfMost, stretchAt } from "@/lib/past-tornadoes/houses";
import { firstWarned, momentAt, ribbon, strongest } from "@/lib/past-tornadoes/view";
import { GO_ON_MS, type RealWarning } from "@/lib/real-warnings";
import { slabLevel } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { RealBar } from "../alerts/real-notice";
import { OutsideLink } from "../news/outside-link";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { PageHead, Section, Sections } from "../ui/section";
import { measured, ratingName, tornadoName, tornadoWords } from "./past-tornado-words";

const loadMap = () => import("./past-tornado-map").then((m) => m.default);
const TEXT = "max-w-[68ch] text-[0.9375rem] leading-relaxed text-ink";
const LINK = "text-accent underline underline-offset-2";

/**
 * One past tornado (/history/tornado?f=&i=). It closes when a real warning comes for a place of the person's: nobody may
 * take one for the other. A watch doesn't: it can stand all day.
 */
export function PastTornadoPage() {
  const t = useT();
  const sp = useSearchParams();
  const [file, id] = [sp.get("f") ?? "", Number(sp.get("i"))];
  const found = useQuery({ queryKey: ["past-tornado", file, id], queryFn: () => oneTornado(file, id), staleTime: Infinity, networkMode: "always", retry: 1 });
  const { check } = useRealWarnings(GO_ON_MS);
  const real = check.kind === "real" && !/ Watch$/.test(check.alert.event) ? check : null;
  const [closed, setClosed] = useState(false);
  if (real && !closed) setClosed(true);
  const back = { href: "/history", label: t("Storm history") };

  if (closed) return <Closed real={real} back={back} onOpen={() => setClosed(false)} />;
  if (found.isPending)
    return (
      <div aria-busy="true">
        <PageHead title={t("Past tornado")} back={back} />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  if (found.isError || !found.data)
    return (
      <>
        <PageHead title={t("Past tornado")} back={back} />
        {found.isError ? <ErrorNote error={found.error} what="the past tornado" /> : <p className={TEXT}>{t("This tornado isn't in our files.")}</p>}
        {found.isError && <Button className="mt-3" size="sm" onClick={() => void found.refetch()}>{t("Try again")}</Button>}
      </>
    );
  return <Tornado key={found.data.i} x={found.data} back={back} />;
}

function Closed({ real, back, onOpen }: { real: RealWarning | null; back: { href: string; label: string }; onOpen: () => void }) {
  const t = useT();
  return (
    <div role="status">
      <PageHead title={real ? t("There is a real warning now") : t("The past tornado was closed")} back={back}>
        {t("The past tornado was closed, so that nobody takes one for the other.")}
      </PageHead>
      {/* The page's own red bar has the selected place's most serious ones. */}
      {real && !(real.place.selected && slabLevel(real.alert) === "red") && <RealBar real={real} onShown={() => {}} />}
      {!real && <Button className="mt-3" onClick={onOpen}>{t("Open the past tornado again")}</Button>}
    </div>
  );
}

function Tornado({ x, back }: { x: PastTornado; back: { href: string; label: string } }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const dark = useMapDark();
  const w = tornadoWords(x, t, units);
  const [minute, setMinute] = useState(() => Math.round((x.d[0] + x.d[1]) / 2));
  const [blocks, setBlocks] = useState(false);
  /** Somebody moved the slider: the view stays with that. */
  const [chosen, setChosen] = useState(false);
  const [three, setThree] = useState(false);
  const stand = (on: boolean) => {
    setThree(on);
    if (!on) return;
    setBlocks(manyBlocks(x));
    if (!chosen) setMinute((m) => minuteOfMost(x) ?? m);
  };
  const { Part: Map, failed, retry } = usePart(loadMap, !!x.path);
  const moment = momentAt(x, minute);
  const time = moment ? (moment.known ? w.clock(moment.minute) : t("about {time}", { time: w.clock(moment.minute) })) : "";
  const top = strongest(x);
  const lone = !!top && !!x.s && Math.round((top.to - top.from) * x.s.length) === 1;
  const known = measured(x);
  const km = formatters(units).distanceKm;
  const pieces = x.path ? ribbon(x) : [];
  const parts = x.outlines.length ? null : pieces.some((p) => p.rating >= 0);
  const hidden = x.outlines.length > 0 && x.r > Math.max(...x.outlines.map((o) => o.rating));

  const here = moment && stretchAt(x, moment.share);
  // In 3D it stands on the map itself, or one would take every house there for destroyed.
  const rated = !here ? null : here.rating < 0 ? t("No rating shown for this stretch") : t("Strongest damage on this stretch: EF{n}.", { n: here.rating });
  const onMap = !three ? null : blocks ? t("Each block has the color of its strongest damage. Not every house had it.") : x.outlines.length ? t("Not every house in an outline had its damage.") : !here ? null : here.rating < 0 ? rated : [rated, t("Not every house had it."), here.less && t("Single blocks were less.")].filter(Boolean).join(" ");
  const ways = moment && x.d[1] > x.d[0] && (
    <div className="mt-3 print:hidden">
      <output className="block text-lg font-[650] text-ink tabular">{time}</output>
      <input type="range" min={x.d[0]} max={x.d[1]} step={1} value={minute} onChange={(e) => { setChosen(true); setMinute(Number(e.target.value)); }} aria-label={t("Where it was at a time")} aria-valuetext={time} className="h-8 w-full accent-[var(--color-accent)] pointer-coarse:h-11" />
      {!three && rated && <p className="text-sm text-ink-2">{rated}</p>}
    </div>
  );

  return (
    <>
      <PageHead title={`${w.date}: ${tornadoName(x, t)}`} back={back}>
        {t("What the official record and the damage survey say.")}
      </PageHead>
      <Sections>
        <Section>
          {/* With very large text the map lies screens below. In rem, so it goes by the size of the text. */}
          {x.path && (
            <a href="#tornado-map" className={cn(LINK, "mb-2 hidden min-h-11 items-center max-[17rem]:inline-flex print:hidden")}>
              {t("To the map")}
            </a>
          )}
          {/* The people first, and not between two measurements. How many is in the official entry. */}
          {x.h && <p className={cn(TEXT, "mb-2")}>{x.c ? w.people(...x.c) : x.h === 3 ? t("People lost their lives in this tornado.") : x.h === 2 ? t("A person lost their life in this tornado.") : t("People were hurt in this tornado.")}</p>}
          <p className={TEXT}>
            {x.d[1] > x.d[0] ? t("This tornado touched down at {from} and ended at {to} ({zone}).", { from: w.clock(x.d[0]), to: w.clock(x.d[1]), zone: w.zone }) : t("This tornado touched down at {from} ({zone}) and ended within the minute.", { from: w.clock(x.d[0]), zone: w.zone })}{" "}
            {known.length && known.width
              ? t("Its path was {length} long and up to {width} wide.", { length: w.length, width: w.width(x.w) })
              : known.length
                ? t("Its path was {length} long. The record has no width for it.", { length: w.length })
                : t("The record has no length for its path.")}{" "}
            {x.r < 0 ? t("It met nothing it could be rated by.") : t("The strongest damage was rated {rating}.", { rating: ratingName(x, t) })}{" "}
            {top && x.path && top.rating > 0 && top.rating === x.r && !(lone && (x.h || x.s!.length < 3)) && (lone ? t("{rating} damage was found on one stretch, about {from} from its start.", { rating: `EF${top.rating}`, from: km(((top.from + top.to) / 2) * x.l * 1.609344) }) : top.from * x.l < 0.1 ? t("{rating} damage was found at its start, and last {to} from it.", { rating: `EF${top.rating}`, to: km(top.to * x.l * 1.609344) }) : t("The first {rating} damage was found {from} from its start, the last {to}.", { rating: `EF${top.rating}`, from: km(top.from * x.l * 1.609344), to: km(top.to * x.l * 1.609344) }))}
          </p>
          <Warned x={x} w={w} />
          {!x.path ? (
            <p className={cn(TEXT, "mt-3")}>{pointsAtHome(x) ? t("Its path is too short to show on a map without pointing at a home.") : t("We have no map of this tornado, because the survey's path isn't in the archive we use.")}</p>
          ) : (
            <div id="tornado-map" tabIndex={-1} className="mt-4 scroll-mt-24 outline-none">
              {Map ? (
                <Map x={x} moment={moment} time={time} blocks={blocks} onBlocks={setBlocks} three={three} onThree={x.q || x.outlines.length || !x.h ? stand : null} note={onMap}>
                  {ways}
                </Map>
              ) : failed ? (
                <div className="space-y-2">
                  <p className={TEXT}>{t("The map couldn't be loaded. All it shows is in the text as well.")}</p>
                  <Button size="sm" onClick={retry}>{t("Try again")}</Button>
                  {ways}
                </div>
              ) : (
                <Skeleton className="h-72 w-full" />
              )}
            </div>
          )}
        </Section>

        {moment && x.d[1] > x.d[0] && (
          <Section title={t("Its path and times")}>
            <p className="mb-1 font-[650] text-ink tabular">{time}</p>
            <p className="note max-w-[68ch]">
              {moment.known
                ? t("This time and place are in the official record.")
                : t("Worked out evenly between two times in the official record: {from} and {to}. The tornado may have been faster or slower here.", {
                    from: `${w.clock(moment.between[0])} (${moment.between[0] === x.d[0] ? t("its start") : t("a county line it crossed")})`,
                    to: `${w.clock(moment.between[1])} (${moment.between[1] === x.d[1] ? t("its end") : t("a county line it crossed")})`,
                  })}
            </p>
            {moment.warned != null && (
              <p className={cn(TEXT, "mt-2")}>
                {moment.warned < 0
                  ? t("This place was under no tornado warning when the tornado came.")
                  : moment.warned === 0
                    ? t("The tornado warning for this place was issued in the same minute.")
                    : t(moment.known ? "The tornado warning for this place was issued {minutes} before the tornado came." : "The tornado warning for this place was issued about {minutes} before the tornado came.", { minutes: w.minutes(moment.warned) })}
              </p>
            )}
          </Section>
        )}

        {x.path && (
          <Section title={t("What the survey found")}>
            {three && (
              <p className={cn(TEXT, "mb-3")}>
                {t("The houses are the ones that stand there today, not those of that day.")}{" "}
                {(blocks || parts || x.outlines.length > 0) && t("Each has the color of the ground it's on, and stays gray where only a few stand. That isn't what happened to that house: the survey rated places, and we show them only together.")}
              </p>
            )}
            <p className="max-w-[68ch] text-sm text-ink-2">
              {blocks
                ? t("Each block is about {size} wide and shows its strongest rating. Not every building in it had that damage. Blocks with fewer than three ratings, and those that stand alone, aren't shown. The map doesn't say what happened to any one home.", { size: w.width(220) })
                : x.outlines.length
                  ? t("Outlines drawn by the survey team. Inside each one, damage of that rating or stronger was found, not at every building.")
                  : parts
                    ? (x.q ? t("Each stretch shows the strongest rating found along it, and is as wide as the survey's ratings lie there. Closer in, the stretches get shorter.") : t("Each stretch shows the strongest rating found along it, drawn as wide as the tornado was at its widest. Closer in, the stretches get shorter."))
                    : t("Too few places side by side along this path have a rating to show where the damage was stronger or weaker.")}
            </p>
            {(blocks || parts || x.outlines.length > 0) && (
              <ul className="mt-3 space-y-1">
                {(dark ? EF_DARK : EF_LIGHT)
                  .map((c, i) => ({ c, i }))
                  .filter(({ i }) => i <= x.r)
                  .reverse()
                  .map(({ c, i }) => {
                    const [low, high] = EF_MPH[i]!;
                    return (
                      <li key={i} className="flex items-center gap-2.5 text-sm text-ink">
                        <span aria-hidden className="h-4 w-6 shrink-0 rounded-[3px] border border-line" style={{ background: c, forcedColorAdjust: "none" }} />
                        <span>
                          <b className="font-[650]">EF{i}</b> <span className="text-ink-2">{high == null ? t("over {wind}", { wind: w.wind(low - 1) }) : t("{low} to {high}", { low: w.wind(low), high: w.wind(high) })}</span>
                        </span>
                      </li>
                    );
                  })}
                {parts && !blocks && pieces.some((p) => p.rating < 0) && (
                  <li className="flex items-center gap-2.5 text-sm text-ink-2">
                    <span aria-hidden className="h-4 w-6 shrink-0 rounded-[3px] border border-line" style={{ borderColor: UNRATED, forcedColorAdjust: "none" }} />
                    {t("No rating shown for this stretch")}
                  </li>
                )}
              </ul>
            )}
            <p className="mt-3 note max-w-[68ch]">
              {t("Winds are estimated from the damage, not measured.")} {hidden && t("The survey also has a few very small outlines. They aren't drawn, so that no home is singled out.")}{" "}
              {x.v != null && t("The survey's own width is {survey}; the official record says {official}, and that is the one given here.", { survey: w.width(x.v), official: w.width(x.w) })}
            </p>
          </Section>
        )}

        <Section title={t("If a warning comes where you live")}>
          <p className={TEXT}>{t("A warning often leaves only minutes, and some tornadoes come without one. Know beforehand where you would go: the lowest floor, a small room in the middle, away from windows.")}</p>
        </Section>
        <Section title={t("Sources")}>
          <p className="note max-w-[68ch]">
            {t("Path and ratings along it: the National Weather Service's Damage Assessment Toolkit, which is preliminary. Times, length, width and strongest rating: NOAA's Storm Events Database. Warnings: Iowa Environmental Mesonet.")}{" "}
            {x.c && t("The numbers of people are the official entries', with deaths they call indirect.")}{" "}
            <OutsideLink href={`https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=${x.i}`} className={LINK}>
              {t("The official entry")}
            </OutsideLink>
          </p>
        </Section>
      </Sections>
    </>
  );
}

/** The warning where it touched down: a fact of the record, and nowhere near the advice, or it would sound as if people had had the time. */
function Warned({ x, w }: { x: PastTornado; w: ReturnType<typeof tornadoWords> }) {
  const t = useT();
  const first = firstWarned(x);
  const at = x.k[0];
  if (at == null) return null;
  return (
    <p className={cn(TEXT, "mt-3")}>
      {at > 0
        ? t("Where it touched down, a tornado warning had been in effect for {minutes}.", { minutes: w.minutes(at) })
        : at === 0
          ? t("Where it touched down, the tornado warning was issued in the same minute.")
          : first != null
            ? t("Where it touched down, there was no tornado warning yet. It first came to a place with one at {time}.", { time: w.clock(first) })
            : x.path
              ? t("No place on its way was under a tornado warning when it came.")
              : t("Where it touched down, there was no tornado warning at that moment.")}
    </p>
  );
}
