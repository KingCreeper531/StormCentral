"use client";

import { useContext } from "react";
import { Leaf, Snowflake, Sun, Umbrella, Wind, WifiOff } from "lucide-react";
import { useForecast } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useOnline } from "@/hooks/use-online";
import type { AirQuality, Forecast } from "@/lib/api/open-meteo";
import { compassPoint, compassWord } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { daylight, sunAllDayText } from "@/lib/weather/daylight";
import { isLittle } from "@/lib/weather/rain-to-come";
import { atSide, oneStop } from "@/lib/weather/say-time";
import { airLine, nextRain, quietHeading, rainAndTonight, rainHeading, sunLine, thunderIn, tonightLow, windLine, type FactLine, type Say } from "@/lib/weather/sentences";
import { clockIn, dayFmtIn, fmtIn } from "@/lib/weather/view";
import { middayOf, todayIndex } from "@/lib/weather/day-view";
import { describeCode, iconName } from "@/lib/weather/wmo";
import { useAppStore } from "@/store/app-store";
import { PAD, wordFits } from "../opening/parts";
import { LiveHere } from "../shell/live-here";
import { NeedsPlacePart } from "../shell/needs-place-part";
import { useExampleTitle } from "../shell/place-header";
import { Doubt } from "./doubt";
import { ForecastSource } from "./forecast-source";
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
  return { t: useT(), units: useFormat().units, now, noDry: useContext(Doubt) != null };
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

/** The next sunset or sunrise, today or tomorrow. */
function nextSun(f: Forecast, now: number): { up: boolean; ms: number } | null {
  const next = (l: readonly (number | null)[]) => l.map((s) => (s ?? 0) * 1000).find((s) => s > now);
  const rise = next(f.daily.sunrise);
  const set = next(f.daily.sunset);
  if (rise == null && set == null) return null;
  return rise != null && (set == null || rise < set) ? { up: true, ms: rise } : { up: false, ms: set! };
}

const B = ({ children }: { children: React.ReactNode }) => <b className="font-semibold text-ink tabular">{children}</b>;

/** Now, beside the hours under a storm map: the temperature, what it's like, and the figures of the day. */
export function NowBlock({ f, now, className }: Props) {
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
  return (
    <section aria-label={t("Current conditions")} className={cn("min-w-0 text-[0.90625rem] leading-[1.4375rem] text-ink-2", className)}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <p className="display-num -ml-[0.3125rem] text-[5rem] leading-[4.125rem] font-semibold tracking-[-0.055em] whitespace-nowrap text-ink tabular">{fmt.temp(c.temp)}</p>
        <div className="min-w-0 pb-px">
          <p className="text-lg leading-[1.4375rem] font-[650] tracking-[-0.01em] text-ink">{t(describeCode(c.code).label)}</p>
          {c.feelsLike != null && <p className="leading-5">{rich(t("Feels like {temp}"), { temp: <B>{fmt.temp(c.feelsLike)}</B> })}</p>}
        </div>
      </div>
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
  const sky = t(describeCode(c.code).label);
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
      <OutsideLine f={f} now={now} className="mt-2" />
      <SnowLine f={f} now={now} className="mt-2" />
      <SavedNote f={f} now={now} className="mt-2" />
    </section>
  );
}

/** The font size at which this many digits fit beside the icon: "54°" as large as pictured, "-12°" a little smaller. The icon takes `icon` rem, with large text at most `cqi` percent of the width. */
const fit = (text: string, rem: number, icon: number, cqi: number) => `min(${rem}rem, calc((100cqi - min(${icon}rem, ${cqi}cqi)) / ${(text.replace("°", "").length * 0.585 + 0.4).toFixed(2)} / var(--wide, 1)))`;

/** The size at which the heading's longest word fills the line, with large text on a small phone; a time with its zone is one word. In an `@container`. */
const longest = (text: string) => ({ "--word": wordFits(text.replace(/[\u00a0\u202f]/g, "_")) }) as React.CSSProperties;

/** Each sentence starts on a line of its own when it fits on one. */
const Sentences = ({ children }: { children: string }) => children.split(/(?<=\.) /).map((x, i) => (
  <span key={i} className="inline-block pr-[0.25em]">
    {x}
  </span>
));

/** A quiet day's opening: the temperature, the day in a sentence, and where between low and high it is now. Stands on the sky (or on the frame while warnings are being checked). */
export function QuietHero({ f, now, className }: Props) {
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
        {!(say.noDry && (c.code ?? 0) < 50) && <SkyIcon name={iconName(c.code, c.isDay === 1, { gustMs: c.windGust ?? undefined })} size={131} label={sky} className="absolute -top-0.5 -right-[min(2rem,11cqi)] w-[min(8.1875rem,45cqi)] in-data-[icons=dot]:top-2 in-data-[icons=dot]:-right-1 in-data-[icons=dot]:w-[min(6rem,33cqi)] md:[@media(max-height:499px)]:-right-6 md:[@media(max-height:499px)]:w-[6.5rem]" />}
      </div>
      <p className="mt-3.5 text-base leading-[1.3125rem] text-ink-2 md:mt-[1.625rem] md:text-[1.0625rem] md:[@media(max-height:499px)]:mt-3 md:leading-[1.4375rem]">
        {c.feelsLike == null ? (heading || say.noDry) && sky : heading || say.noDry ? t("{sky}, feels like {temp}", { sky, temp: fmt.temp(c.feelsLike) }) : t("Feels like {temp}", { temp: fmt.temp(c.feelsLike) })}
      </p>
      {(example || heading || !say.noDry) && <div className="@container">
        <h1 className="mt-0.5 mb-3 text-[min(1.6875rem,var(--word))] leading-[1.185] font-[650] tracking-[-0.025em] text-balance text-ink md:mt-3.5 md:mb-5 md:[@media(max-height:499px)]:mt-1 md:[@media(max-height:499px)]:mb-2 md:text-[min(1.75rem,var(--word))] md:leading-[1.286] xl:text-[min(1.875rem,var(--word))] xl:leading-[1.2]" style={longest(example ?? heading ?? sky)}>
          {example ?? (heading ? <Sentences>{heading}</Sentences> : sky)}
        </h1>
      </div>}
      {example && heading && !say.noDry && <p className="-mt-1.5 mb-3 text-base leading-[1.3125rem] text-ink">{heading}</p>}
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
  const day = s.ahead === 1 ? t("tomorrow") : t("on {day}", { day: dayFmtIn(f.timezone, { weekday: "long" }, t.locale).format(middayOf(f.daily.time[s.day]!)) });
  return (
    <p className={cn("flex items-center gap-2 text-base leading-[1.3125rem] font-semibold text-ink", className)}>
      <Snowflake className="size-[1.125rem] shrink-0" aria-hidden />
      {text(s, day)}
    </p>
  );
}

/** The opening's words without the figures, when "Current conditions" is hidden or stands further down. */
export function QuietWords({ f, now, className }: Props) {
  const say = useSay(now);
  const heading = quietHeading(f, say);
  const example = useExampleTitle();
  if (!heading && !example) return null;
  return (
    <div className={cn("grow pt-3 pb-4 md:py-6", PAD, className)}>
      <div className="@container">
        <h1 className="text-[min(1.6875rem,var(--word))] leading-[1.185] font-[650] tracking-[-0.025em] text-balance text-ink md:text-[min(1.75rem,var(--word))] md:leading-[1.286] xl:text-[min(1.875rem,var(--word))] xl:leading-[1.2]" style={longest(example ?? heading!)}>
          {example ?? <Sentences>{heading!}</Sentences>}
        </h1>
      </div>
      {example && heading && !say.noDry && <p className="mt-1.5 text-base leading-[1.3125rem] text-ink">{heading}</p>}
      {example && <NeedsPlacePart className="mt-1.5" />}
      <RiskLine f={f} at={thunderIn(heading, f, say)} today className="mt-2" />
    </div>
  );
}

/** Wind, sun, rain and air for the rest of the day, each with its short answer first. */
export function QuietFacts({ f, air, airFailed, now, className }: Props & { air: AirQuality | undefined; airFailed: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const say = useSay(now);
  const c = f.current;
  const d = todayIndex(f, now);
  const sun = nextSun(f, now);
  const uv = f.daily.uvMax[d];
  const rain = nextRain(f, say);
  const soon = rainHeading(f, say);
  const [sum, chance] = [f.daily.precipSum[d], f.daily.precipProbMax[d]];
  const allDay = sunAllDayText(f.daily.daylight?.[d], t);
  // Environment Canada says how likely, not how much: there a small chance alone would promise dry weather.
  const nothing = say.noDry && !rain && !soon && (sum == null ? chance != null : isLittle(sum)) && (chance ?? 0) < 50;
  const facts: [typeof Wind, FactLine][] = [
    [
      Wind,
      windLine(f, say) ?? {
        title: t("Wind {speed} {dir}", { speed: fmt.wind(c.windSpeed), dir: c.windDir != null ? t(compassPoint(c.windDir)) : "" }).trim(),
        detail: c.windGust != null ? t("Gusts {wind}", { wind: fmt.wind(c.windGust) }) : "",
      },
    ],
    [
      Sun,
      sunLine(f, say) ??
        (allDay
          ? { title: allDay, detail: "" }
          : sun
          ? { title: t(sun.up ? "Sunrise {time}" : "Sunset {time}", { time: clockIn(f.timezone, sun.ms, t.locale) }), detail: daylight(f.daily.sunrise[d], f.daily.sunset[d], t) ?? "" }
          : { title: t("UV index"), detail: uv != null ? t("Max {n} today", { n: Math.round(uv) }) : t("No data") }),
    ],
    [
      Umbrella,
      rain
        ? { title: rain.title, detail: rain.detail ?? "" }
        : soon
          ? { title: soon.title, detail: oneStop([soon.starts, soon.over].filter(Boolean).join(". ")) }
          : { title: t("Precipitation today"), detail: [sum != null && fmt.precip(sum), chance != null && t("{pct} chance", { pct: fmt.percent(chance) })].filter(Boolean).join(", ") || t("No data") },
    ],
    [Leaf, airLine(air, say) ?? { title: t("Air quality"), detail: air || airFailed ? t("No data") : t("Loading…") }],
  ];
  return (
    <section aria-label={t("The rest of today")} className={cn("@container min-w-0", className)}>
      <ul className="@[44rem]:grid @[44rem]:grid-cols-2 @[44rem]:gap-x-10 @[70rem]:grid-cols-4">
        {facts.filter(([Icon]) => !(nothing && Icon === Umbrella)).map(([Icon, { title, detail }], i) => (
          <li key={i} className="grid min-h-[2.9375rem] grid-cols-[1.375rem_minmax(0,1fr)] items-center gap-3 border-t border-line py-1 first:border-t-0 @[44rem]:nth-2:border-t-0 @[70rem]:border-t-0">
            <Icon className="size-[1.3125rem] text-ink-2" aria-hidden />
            <p>
              <b className="block text-[0.9375rem] leading-5 font-semibold text-ink">{title}</b>
              {detail && <span className="block text-[0.84375rem] leading-[1.0625rem] text-ink-2">{detail}</span>}
              {Icon === Umbrella && <RiskLine f={f} at={rain?.thunder} today={false} className="block text-[0.84375rem] leading-[1.0625rem] text-ink-2" />}
            </p>
          </li>
        ))}
      </ul>
      <ForecastSource f={f} now={now} className="mt-1" />
    </section>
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
