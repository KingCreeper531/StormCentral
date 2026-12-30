"use client";

import { useContext, useState } from "react";
import { Snowflake, Umbrella, WifiOff } from "lucide-react";
import { useForecast } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useOnline } from "@/hooks/use-online";
import type { Forecast } from "@/lib/api/open-meteo";
import { compassPoint, compassWord } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { sunAllDayText } from "@/lib/weather/daylight-panel";
import { nextSun } from "@/lib/weather/next-sun";
import { atSide } from "@/lib/weather/say-time";
import { nextRain, iceAhead, quietHeading, rainAndTonight, rainHeading, thunderIn, tonightLow, type Say } from "@/lib/weather/sentences";
import { clockIn, dayFmtIn, fmtIn } from "@/lib/weather/view";
import { middayOf, todayIndex } from "@/lib/weather/day-view";
import { describeCode, iconName } from "@/lib/weather/wmo";
import { useAppStore } from "@/store/app-store";
import { PAD, wordFits } from "../opening/parts";
import { LiveHere } from "../shell/live-here";
import { NeedsPlacePart } from "../shell/needs-place-part";
import { useExampleTitle } from "../shell/place-header";
import { Doubt, LATER } from "./doubt";
import { ForecastSource } from "./source-part";
import { rich } from "./rich";
import { SkyIcon } from "./sky-icon";
import { OutsideLine, RiskLine } from "./outside-when-needed";
import { useSnow, useSnowText } from "./snow-text";

interface Props {
  f: Forecast;
  now: number;
  className?: string;
}

/** The time, language and units a sentence is made with. */
export function useSay(now: number): Say {
  const doubt = useContext(Doubt);
  return { t: useT(), units: useFormat().units, now, noDry: doubt != null && doubt !== LATER, noAhead: doubt != null };
}

/** No signal (a lake, a basement), or a forecast that can't be reached: what's shown is the one saved on this device, and when. */
export function SavedNote({ f, now, className }: Props) {
  const t = useT();
  const online = useOnline();
  const failed = useForecast().isError;
  const minutes = Math.max(0, Math.round((now - f.fetchedAt) / 60_000));
  if (online && !(failed && minutes > 15)) return null;
  const time = fmtIn(undefined, minutes > 18 * 60 ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" }, t.locale).format(f.fetchedAt);
  return (
    <p className={cn("flex items-start gap-1.5 text-[0.84375rem] leading-[1.1875rem] font-medium text-ink", className)}>
      <WifiOff className="mt-[0.1875rem] size-3.5 shrink-0 text-caution" aria-hidden />
      <span>{online ? t("Can't reach the forecast. Showing the one saved at {time}.", { time }) : t("Offline. Showing the forecast saved at {time}.", { time })}</span>
    </p>
  );
}

/** The word for now where nothing beside it says that an airport nearby has nothing of it: then it's the forecast's, above all under a warning. And never a dry one beside rain that an airport or the radar tells of (`alone`). */
const wordAlone = ({ code, reported }: Forecast["current"], say: Say) => reported?.alone?.(say) ?? say.t(describeCode(reported?.instead ?? code).label);
/** Under a storm that leads nothing else says these: thunder or freezing rain at an airport nearby, with its place, and (`led`) the ice to come. */
const graveNear = (f: Forecast, say: Say, led = true) => {
  const { reported } = f.current;
  return [reported?.grave && say.now <= reported.named ? reported.say(say) : null, led ? iceAhead(f, say) : null].filter(Boolean).join(" ");
};

const B = ({ children }: { children: React.ReactNode }) => <b className="font-semibold text-ink tabular">{children}</b>;

/** Now, beside the hours under a storm map (`led`): the temperature, what it's like, and the figures of the day. */
export function NowBlock({ f, now, led = false, className }: Props & { led?: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const say = useSay(now);
  const c = f.current;
  const d = todayIndex(f, now);
  const tonight = tonightLow(f, say)?.match(/[-−]?\d+°/)?.[0];
  const dir = c.windDir != null ? t(compassPoint(c.windDir)) : "";
  const sun = nextSun(f, now);
  const allDay = sunAllDayText(f.daily.daylight?.[d], t);
  const high = <B>{fmt.temp(f.daily.tMax[d])}</B>;
  const grave = graveNear(f, say, led);
  return (
    <section aria-label={t("Current conditions")} className={cn("min-w-0 text-[0.90625rem] leading-[1.4375rem] text-ink-2", className)}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <p className="display-num -ml-[0.3125rem] text-[5rem] leading-[4.125rem] font-semibold tracking-[-0.055em] whitespace-nowrap text-ink tabular">{fmt.temp(c.temp)}</p>
        <div className="min-w-0 pb-px">
          <p className="text-lg leading-[1.4375rem] font-[650] tracking-[-0.01em] text-ink">{wordAlone(c, say)}</p>
          {c.feelsLike != null && <p className="leading-5">{rich(t("Feels like {temp}"), { temp: <B>{fmt.temp(c.feelsLike)}</B> })}</p>}
        </div>
      </div>
      {grave && <p className="mt-2 font-semibold text-ink">{grave}</p>}
      <p className="mt-[1.0625rem]">
        {tonight
          ? rich(t("High today {high}, tonight {low}"), { high, low: <B>{tonight}</B> })
          : rich(t("High today {high}, low {low}"), { high, low: <B>{fmt.temp(f.daily.tMin[d])}</B> })}
      </p>
      <p>
        {c.windGust != null
          ? rich(t("Wind {speed} {dir}, gusts {gust}"), { speed: <B>{fmt.wind(c.windSpeed)}</B>, dir, gust: <B>{fmt.wind(c.windGust)}</B> })
          : rich(t("Wind {speed} {dir}"), { speed: <B>{fmt.wind(c.windSpeed)}</B>, dir })}
      </p>
      {allDay ? <p>{allDay}</p> : sun && <p>{rich(t(sun.up ? "Sunrise {time}" : "Sunset {time}"), { time: <B>{clockIn(f.timezone, sun.ms, t.locale)}</B> })}</p>}
      <OutsideLine f={f} now={now} className="mt-1.5" />
      <SnowLine f={f} now={now} className="mt-1.5" />
      <SavedNote f={f} now={now} className="mt-1.5" />
      <ForecastSource f={f} now={now} className="mt-1" />
    </section>
  );
}

/** Now, in two lines beside the temperature: a phone under a warning. `all` adds what the page doesn't say further down. */
export function NowLine({ f, now, all, className }: Props & { all?: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const say = useSay(now);
  const c = f.current;
  const d = todayIndex(f, now);
  const sky = wordAlone(c, say);
  const grave = graveNear(f, say);
  const feels = c.feelsLike == null ? null : t("Feels like {temp}", { temp: fmt.temp(c.feelsLike) });
  const low = fmt.temp(f.daily.tMin[d]);
  const line = rainAndTonight(f, say) ?? tonightLow(f, say);
  return (
    <section aria-label={t("Current conditions")} className={className}>
      <div className="flex flex-wrap items-start gap-x-[0.8125rem] gap-y-1">
        <p className="display-num -ml-[3px] shrink-0 text-[3.5rem] leading-[2.75rem] font-semibold tracking-[-0.055em] text-ink tabular">{fmt.temp(c.temp)}</p>
        <div className="min-w-min flex-1 basis-36">
          <p className="text-base leading-[1.3125rem] font-semibold text-ink">{t("{sky}, high {temp}", { sky, temp: fmt.temp(f.daily.tMax[d]) })}</p>
          <p className="text-[0.90625rem] leading-5 text-ink-2">
            {line ? (all && feels ? `${feels}. ${line}` : line) : feels ? t("{first}, low {temp}", { first: feels, temp: low }) : t("Low {temp}", { temp: low })}
          </p>
        </div>
      </div>
      {grave && <p className="mt-2 text-[0.90625rem] leading-5 font-semibold text-ink">{grave}</p>}
      <OutsideLine f={f} now={now} className="mt-2" />
      <SnowLine f={f} now={now} className="mt-2" />
      <SavedNote f={f} now={now} className="mt-2" />
    </section>
  );
}

/** The font size at which this many digits fit beside the icon: "54°" as large as pictured, "-12°" a little smaller. The icon takes `icon` rem, with large text at most `cqi` percent of the width. */
const fit = (text: string, rem: number, icon: number, cqi: number) => `min(${rem}rem, calc((100cqi - min(${icon}rem, ${cqi}cqi)) / ${(text.replace("°", "").length * 0.585 + 0.4).toFixed(2)} / var(--wide, 1)))`;

/** The size at which the heading's longest word fills the line, with large text on a small phone; a time with its zone is one word. In an `@container`. Android's own large letters come on top of that: then a word breaks rather than being cut off. */
const longest = (text: string) => ({ overflowWrap: "anywhere", "--word": wordFits(text.replace(/[\u00a0\u202f]/g, "_")) }) as React.CSSProperties;

/** Each sentence starts on a line of its own when it fits on one. "Desde la 1 a.m. CST del jueves" is one: neither a small letter nor a zone begins the next. Nor does one end behind "St. John's" or a single letter. */
export const sentencesOf = (text: string) => text.split(/(?<=\.)(?<!\b(?:Ste?|Ft|Mt|Lt|\p{Lu})\.) (?=[\p{Lu}\d¿¡−-])(?![A-Z]{2})/u);
const Sentences = ({ children }: { children: string }) => sentencesOf(children).map((x, i) => (
  <span key={i} className="inline-block pr-[0.25em]">
    {x}
  </span>
));

const HOUR_MS = 3_600_000;
/** The longest of these sentences since the hour or the place (`of`) began. */
export function useLongest(of: string, text: string): string {
  const [room, setRoom] = useState({ of, text });
  const held = room.of === of && room.text.length >= text.length ? room.text : text;
  if (held !== room.text || of !== room.of) setRoom({ of, text: held });
  return held;
}
/**
 * The day's sentences. `asking`: a tornado warning may come in their place in a moment, so they promise nothing until it's
 * known: the temperature stays, "Dry and sunny all day" waits, with its room kept. And they keep the room of the longest
 * there was in this hour: when an airport's report comes a moment later, "Rain now, over by 10 PM." can become "Rain now.",
 * and nothing below may move for it.
 */
function Calm({ f, say, asking, full }: { f: Forecast; say: Say; asking: boolean | undefined; full: string }) {
  const held = useLongest(`${f.lat},${f.lon},${Math.floor(say.now / HOUR_MS)}`, full);
  if (!asking && held === full) return <Sentences>{full}</Sentences>;
  return (
    <span className="grid *:[grid-area:1/1]">
      <span className="invisible" aria-hidden>
        <Sentences>{held}</Sentences>
      </span>
      <span>
        <Sentences>{asking ? (quietHeading(f, { ...say, noDry: true }) ?? "") : full}</Sentences>
      </span>
    </span>
  );
}

/** Of the opening: whether the warnings are still being asked for (`OpeningModel.asking`). */
interface Opens extends Props {
  asking?: boolean;
}

/** A quiet day's opening: the temperature, the day in a sentence, and where between low and high it is now. Stands on the sky (or on the frame while warnings are being checked). */
export function QuietHero({ f, now, asking, className }: Opens) {
  const t = useT();
  const fmt = useFormat();
  const say = useSay(now);
  const c = f.current;
  const d = todayIndex(f, now);
  const sky = t(describeCode(c.code).label);
  const heading = quietHeading(f, say);
  const example = useExampleTitle();
  // The question has it too, until it's closed.
  const asked = useAppStore((s) => s.placeAsked);
  const lo = f.daily.tMin[d];
  const hi = f.daily.tMax[d];
  const temp = fmt.temp(c.temp);
  const at = lo != null && hi != null && c.temp != null ? ((c.temp - lo) / Math.max(hi - lo, 1)) * 100 : null;
  return (
    <section aria-label={t("Current conditions")} className={cn("flex grow flex-col overflow-hidden pt-2 pb-3.5 md:pt-[1.375rem] md:pb-[1.625rem] md:[@media(max-height:499px)]:pt-1 md:[@media(max-height:499px)]:pb-2", PAD, className)}>
      <div className="@container relative">
        <p
          className="display-num -ml-1.5 pt-2.5 leading-[0.81] font-semibold tracking-[-0.045em] whitespace-nowrap text-ink tabular [--size:var(--phone)] in-data-[font=dot]:[--wide:1.12] md:-ml-2 md:pt-0 md:[--size:var(--wide-size)] md:[@media(max-height:499px)]:[--size:6.5rem]"
          style={{ fontSize: "var(--size)", "--phone": fit(temp, 6.5, 6, 34), "--wide-size": fit(temp, 9.5, 5.2, 29) } as React.CSSProperties}
        >
          {temp}
        </p>
        {/* No big sun beside a storm that the forecast has missed. */}
        {!((say.noDry || asking) && (c.code ?? 0) < 50) && <SkyIcon name={iconName(c.code, c.isDay === 1, { gustMs: c.windGust ?? undefined })} size={131} label={sky} className="absolute -top-0.5 -right-[min(2rem,11cqi)] w-[min(8.1875rem,45cqi)] in-data-[icons=dot]:top-2 in-data-[icons=dot]:-right-1 in-data-[icons=dot]:w-[min(6rem,33cqi)] md:[@media(max-height:499px)]:-right-6 md:[@media(max-height:499px)]:w-[6.5rem]" />}
      </div>
      <p className="mt-3.5 text-base leading-[1.3125rem] text-ink-2 md:mt-[1.625rem] md:text-[1.0625rem] md:[@media(max-height:499px)]:mt-3 md:leading-[1.4375rem]">
        {c.feelsLike == null ? (heading || say.noDry) && sky : heading || say.noDry ? t("{sky}, feels like {temp}", { sky, temp: fmt.temp(c.feelsLike) }) : t("Feels like {temp}", { temp: fmt.temp(c.feelsLike) })}
      </p>
      {(example || heading || !say.noDry) && <div className="@container">
        <h1 className="mt-0.5 mb-3 text-[min(1.6875rem,var(--word))] leading-[1.185] font-[650] tracking-[-0.025em] text-balance text-ink md:mt-3.5 md:mb-5 md:[@media(max-height:499px)]:mt-1 md:[@media(max-height:499px)]:mb-2 md:text-[min(1.75rem,var(--word))] md:leading-[1.286] xl:text-[min(1.875rem,var(--word))] xl:leading-[1.2]" style={longest(example ?? heading ?? sky)}>
          {example ?? (heading || asking ? <Calm f={f} say={say} asking={asking} full={heading || sky} /> : sky)}
        </h1>
      </div>}
      {example && heading && !say.noDry && <p className="-mt-1.5 mb-3 text-base leading-[1.3125rem] text-ink"><Calm f={f} say={say} asking={asking} full={heading} /></p>}
      {example && <NeedsPlacePart className="-mt-1.5 mb-3" />}
      {example && asked && <LiveHere className="-mt-3 self-start text-left" />}
      {c.thunder && <p className="mb-3 text-base leading-[1.3125rem] text-ink">{t("Thunder at {town}, {distance} {side}.", { town: c.thunder.town, distance: fmt.distanceKm(c.thunder.km), side: atSide(t(compassWord(c.thunder.deg)), t) })}</p>}
      <RiskLine f={f} at={thunderIn(heading, f, say)} today className="mb-3" />
      <OutsideLine f={f} now={now} className="mb-3" />
      <SnowLine f={f} now={now} className="mb-3" />
      <SavedNote f={f} now={now} className="mb-3" />
      <div className="mt-auto flex flex-wrap items-center gap-x-[0.6875rem] text-base leading-6 whitespace-nowrap text-ink">
        <span>{t("Low {temp}", { temp: fmt.temp(lo) })}</span>
        <span aria-hidden className="relative h-1.5 min-w-8 flex-1 rounded-[3px] bg-ink forced-colors:bg-[CanvasText]">
          {at != null && <span className="absolute top-1/2 size-[13px] -translate-1/2 rounded-full border-[3px] border-ink bg-surface-1" style={{ left: `${Math.max(0, Math.min(100, at))}%` }} />}
        </span>
        <b className="font-[650]">{t("High {temp}", { temp: fmt.temp(hi) })}</b>
      </div>
    </section>
  );
}

/** "2 to 10 in of snow tomorrow", with the temperature: the first screen says it, the ten days have it by day. */
function SnowLine({ f, now, className }: Props) {
  const t = useT();
  const text = useSnowText();
  const s = useSnow(f, now)[0];
  if (!s) return null;
  // At night "tomorrow" is taken for the day about to break, and its snow for the storm outside.
  const night = now - f.daily.time[s.day - 1]! * 1000 < 6 * 3_600_000;
  const day = s.ahead === 1 && !night ? t("tomorrow") : t("on {day}", { day: dayFmtIn(f.timezone, { weekday: "long" }, t.locale).format(middayOf(f.daily.time[s.day]!)) });
  return (
    <p className={cn("flex items-center gap-2 text-base leading-[1.3125rem] font-semibold text-ink", className)}>
      <Snowflake className="size-[1.125rem] shrink-0" aria-hidden />
      {text(s, day)}
    </p>
  );
}

/** The opening's words without the figures, when "Current conditions" is hidden or stands further down. */
export function QuietWords({ f, now, asking, className }: Opens) {
  const say = useSay(now);
  const heading = quietHeading(f, say);
  const example = useExampleTitle();
  if (!heading && !example) return null;
  return (
    <div className={cn("grow pt-3 pb-4 md:py-6", PAD, className)}>
      <div className="@container">
        <h1 className="text-[min(1.6875rem,var(--word))] leading-[1.185] font-[650] tracking-[-0.025em] text-balance text-ink md:text-[min(1.75rem,var(--word))] md:leading-[1.286] xl:text-[min(1.875rem,var(--word))] xl:leading-[1.2]" style={longest(example ?? heading!)}>
          {example ?? <Calm f={f} say={say} asking={asking} full={heading!} />}
        </h1>
      </div>
      {example && heading && !say.noDry && <p className="mt-1.5 text-base leading-[1.3125rem] text-ink"><Calm f={f} say={say} asking={asking} full={heading} /></p>}
      {example && <NeedsPlacePart className="mt-1.5" />}
      <RiskLine f={f} at={thunderIn(heading, f, say)} today className="mt-2" />
    </div>
  );
}

/** A dry phone's rain in one line: "No rain today. Next chance Sunday, 45%". */
export function RainLine({ f, now, className }: Props) {
  const t = useT();
  const say = useSay(now);
  const next = nextRain(f, say);
  const text = next?.line ?? rainHeading(f, say)?.title ?? t("No data on rain for the next 3 hours");
  const cut = text.indexOf(". ") + 1;
  return (
    <section aria-label={t("Rain in the next 3 hours")} className={cn("flex min-h-11 items-center gap-2.5 text-[0.90625rem] leading-5", className)}>
      <Umbrella className="size-[1.1875rem] shrink-0 text-ink-2" aria-hidden />
      <p className={cut ? "text-ink-2" : "font-semibold text-ink"}>
        {cut > 0 && <b className="font-semibold text-ink">{text.slice(0, cut)}</b>}
        {text.slice(cut)}
        <RiskLine f={f} at={next?.thunder} today={false} />
      </p>
    </section>
  );
}
