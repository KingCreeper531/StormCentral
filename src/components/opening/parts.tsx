"use client";

import { CloudFog, CloudRain, Flame, Siren, Snowflake, Thermometer, TriangleAlert, Waves, Wind, type LucideIcon } from "lucide-react";
import { withoutCodes } from "@/lib/alert-text";
import type { WeatherAlert } from "@/lib/api/types";
import type { SlabLevel } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { EstimateArrowIcon } from "../map/layers/mark-icons";

/** The side padding everything in the opening shares, so its text lines up with the place's name above it. */
export const PAD = "px-4 md:px-6";

/** For a button that is a whole row or slab without holding all of its text: it reaches over its `relative` parent, focus ring included. Buttons beside it need `relative z-[1]`. */
export const COVER =
  "before:absolute before:inset-0 before:content-[''] focus-visible:outline-none! focus-visible:before:outline-2 focus-visible:before:-outline-offset-4 focus-visible:before:outline-(--color-accent) focus-visible:before:outline-solid";

/** The pictures' button: 44 px, solid (the one thing to press) or outlined. */
/** A line about the arrows on the map, with their sign. Radar puts them away over an hour that's still to come (`data-later`): then `without` stands there, in the same room, so nothing moves while the loop plays. */
export function ArrowWords({ children, without }: { children: string; without?: string }) {
  return (
    <span className="grid *:[grid-area:1/1]">
      <span className="flex items-center gap-[9px] group-data-later/radar:invisible">
        <EstimateArrowIcon className="shrink-0 text-ink" />
        <span>{children}</span>
      </span>
      {without && <span className="invisible self-center group-data-later/radar:visible">{without}</span>}
    </span>
  );
}

export function slabButton(kind: "solid" | "line", level?: SlabLevel | null, className?: string) {
  return cn(
    "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] px-3 py-1.5 text-center text-[0.9375rem] leading-5 font-[650] transition-colors print:hidden",
    kind === "solid"
      ? level
        ? // Its focus ring is as white as the button: beside it, never inside.
          cn("bg-warn-ink [--focus-offset:2px] hover:bg-warn-ink/90", level === "red" ? "text-warn-2" : "text-urgent-2")
        : "bg-ink text-surface-1 [--focus-offset:2px] hover:bg-ink/90"
      : level
        ? "border-[1.5px] border-warn-ink/75 text-warn-ink hover:bg-warn-ink/10"
        : "border-[1.5px] border-line-strong text-ink hover:bg-surface-2",
    // Backgrounds go with forced colours: the edge is what's left of a solid button.
    "forced-colors:border-[1.5px] forced-colors:border-[ButtonText]",
    className,
  );
}

/**
 * A heading in the text font. The dot themes set every <h1> and <h2> in dots:
 * they look the part, but they're faint and slow to read. What a warning asks
 * people to do has to be the clearest text on the page in every theme, and
 * dots this small (the bars' and rows' titles) can't be read at all.
 */
export function PlainHeading({ level = 2, ...props }: { level?: 1 | 2 | 3 } & React.ComponentProps<"div">) {
  return <div role="heading" aria-level={level} {...props} />;
}

/** How wide a letter of the headline is on average, as a part of its size. */
export const LETTER = 0.53;
/** The size at which the longest word fills the line; wide letters (and the dot themes' ones) included. */
export const wordFits = (text: string) => `calc(100cqi / ${(Math.max(...text.split(/\s+/).map((w) => w.length)) * 0.62).toFixed(2)})`;

/** A title that only gets smaller when a word wouldn't fit on a line otherwise: large text on a small phone. In an `@container`. `whole`: a part that never breaks, like a time with its zone, so it counts as one word. */
export const fitWords = (text: string, max: number, whole = "") => `min(${max}rem, ${wordFits(text.replace(whole, whole.replace(/\s/g, "_")))})`;

/**
 * A headline as large as its box allows: on one line for "Take cover now",
 * on two for the long ones, never smaller than `min` unless a word wouldn't
 * fit, and it still wraps wherever it must. Its box is the nearest `@container`; `beside` is what
 * shares the line with it. Sizes in rem, so they follow the browser's text size.
 */
export function fitHeadline(text: string, { max, twoLines, min, beside = "0rem" }: { max: number; twoLines: number; min: number; beside?: string }): string {
  const long = text.length > 18;
  // On two lines words don't fill the first one: allow for a gap.
  const em = (long ? (text.length / 2) * 1.2 : text.length) * LETTER;
  return `max(${fitWords(text, min)}, min(${long ? twoLines : max}rem, calc((100cqi - ${beside}) / ${em.toFixed(2)})))`;
}

const ICONS: [RegExp, LucideIcon][] = [
  [/tornado|thunderstorm|emergency|evacuation|shelter/i, Siren],
  [/surf|surge|coastal|tsunami|marine|gale|craft|seas|rip current|lakeshore|beach/i, Waves],
  [/flood|rain|hydrologic/i, CloudRain],
  [/snow|winter|blizzard|ice|freez|frost|cold|chill|avalanche|squall/i, Snowflake],
  [/heat|hot/i, Thermometer],
  [/fire|red flag|smoke/i, Flame],
  [/fog|air quality|stagnation|ash/i, CloudFog],
  [/wind|dust|hurricane|typhoon|tropical/i, Wind],
];

/** The sign on an alert's row, from its English name. */
export function AlertIcon({ event, className }: { event: string; className?: string }) {
  const Icon = ICONS.find(([re]) => re.test(event))?.[1] ?? TriangleAlert;
  return <Icon className={className} aria-hidden />;
}

/** The whole official text for paper, where nobody can press "Read the warning". */
export function PrintedText({ alert: a, className }: { alert: WeatherAlert; className?: string }) {
  const { headline, areaDesc, description, instruction } = a;
  return (
    <div className={cn("mt-3 hidden space-y-2 text-xs whitespace-pre-line print:block", className)}>
      {[headline, areaDesc, description && withoutCodes(description), instruction].filter(Boolean).map((x, i) => (
        <p key={i}>{x}</p>
      ))}
    </div>
  );
}
