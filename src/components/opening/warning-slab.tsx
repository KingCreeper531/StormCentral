"use client";

import { Siren } from "lucide-react";
import { useEffect, useState } from "react";
import { WARNING_LINE } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { placeInSentence, type Place, type WarningWords } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { COVER, fitHeadline, LETTER, PAD, PlainHeading, PrintedText, slabButton } from "./parts";
import { openWarningText, openWhatToDo } from "./sheet-store";

/** The shorter label where two buttons wouldn't fit side by side (under 20 rem). */
const Fitting = ({ long, short }: { long: string; short: string }) => (
  <>
    <span className="@max-xs:hidden">{long}</span>
    <span className="hidden @max-xs:inline">{short}</span>
  </>
);

/** Impact tags people must see on any screen: a tornado on the ground, a "particularly dangerous situation". */
const says = (w: WarningWords) => w.alert.tags.length > 0;

/** The warnings a slab shows right now, by id. */
const onScreen = new Map<string, number>();

/** Whether a slab with this warning was on screen when this one came in its place (the radar's code is in, the column opens): then it's simply there. */
function useTakesOver(id: string): boolean {
  const [takesOver] = useState(() => onScreen.has(id));
  useEffect(() => {
    onScreen.set(id, (onScreen.get(id) ?? 0) + 1);
    return () => {
      const left = onScreen.get(id)! - 1;
      if (left) onScreen.set(id, left);
      else onScreen.delete(id);
    };
  }, [id]);
  return takesOver;
}

/**
 * The official warning that leads: red or orange, with what to do as the
 * largest words on the page.
 *
 * - `full`: a column, or the full width of a phone.
 * - `bar`: one low slab, for the other pages and for phones on their side.
 *   In a column, `--bar-pl` lines it up with the rest (and `--bar-beside` counts it in).
 *   With `onPress` all of it is a button (it opens Radar there); "What to do"
 *   stays a button of its own.
 *
 * Only for warnings with a level; anything else is an <AlertRow>.
 */
export function WarningSlab({
  warning: w,
  place,
  size = "full",
  stale,
  onRetry,
  retrying = false,
  onPress,
  pressLabel,
  more,
  className,
}: {
  warning: WarningWords;
  place: Place;
  size?: "full" | "bar";
  /** "Last checked 7:21 PM, 14 min ago. There may be a newer warning we can't see.", when the place's list couldn't be refreshed; `onRetry` puts "Try again" after it. */
  stale?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
  onPress?: () => void;
  /** Where a press leads, for screen readers: "Open radar". */
  pressLabel?: string;
  /** `bar`: a button at the end of its words, for the alerts that have no row of their own there. */
  more?: React.ReactNode;
  className?: string;
}) {
  const t = useT();
  const takesOver = useTakesOver(w.alert.id);
  const bar = size === "bar";
  const name = placeInSentence(place.name);
  const surface = cn(
    w.level === "red" ? "on-warn" : "on-urgent",
    // Paper and forced colours have no red: an edge says where it ends.
    "print:border-2 print:border-black forced-colors:border-2 forced-colors:border-[CanvasText]",
    !takesOver && "transition-opacity duration-150 starting:opacity-0",
  );
  const label = t("Official warning: {name}", { name: w.name });
  // The time stands at the end of the line, or under the name when they don't fit side by side.
  const title = (
    <>
      <Siren className="size-[1.1875rem] shrink-0" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-2 leading-5">
        <span className={cn("min-w-0 grow text-[0.96875rem] font-[650] break-words", bar && "@xl:grow-0")}>{w.name}</span>
        {w.until && <span className={cn("text-[0.90625rem] font-medium", bar && "@xl:ml-1")}>{w.until}</span>}
      </span>
    </>
  );
  const rowClass = "flex items-start gap-2 text-left";
  const what = (short: boolean) => (
    <button type="button" data-todo className={slabButton("solid", w.level, bar ? "relative z-[1] px-[15px]" : "min-w-max flex-1")} onClick={() => openWhatToDo(w.alert)}>
      {short ? t("What to do") : <Fitting long={t("What to do now")} short={t("What to do")} />}
    </button>
  );
  const read = (own: string) => (
    <button type="button" className={slabButton("line", w.level, own)} onClick={() => openWarningText(w.alert)}>
      <Fitting long={t("Read the warning")} short={t("Read it")} />
    </button>
  );

  // Among the words, so it takes no room of its own; a finger gets more to press than the eye sees.
  const old = stale && (
    <>
      {stale}{" "}
      {onRetry && (
        <button
          type="button"
          aria-disabled={retrying}
          onClick={() => !retrying && onRetry()}
          className="relative z-[1] font-[650] whitespace-nowrap underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] aria-disabled:opacity-60 print:hidden"
        >
          {t("Try again")}
        </button>
      )}
    </>
  );

  if (bar) {
    const where = w.coverage === "inside" ? (name ? t("{place} is inside it.", { place: name }) : t("Your area is inside it.")) : w.inside;
    return (
      <section {...WARNING_LINE} aria-label={label} className={cn("@container relative", surface, className)}>
        <div className="flex flex-wrap items-center gap-x-6 pt-[9px] pr-3 pb-[11px] pl-[var(--bar-pl,1rem)] md:pl-[var(--bar-pl,1.5rem)] @xl:pr-6">
          <div className="min-w-0 flex-1">
            {onPress ? (
              // The button is the row; its ::before is the whole slab.
              <button type="button" onClick={onPress} className={cn(rowClass, "w-full", COVER)}>
                {title}
                <span className="sr-only">{pressLabel && `. ${pressLabel}`}</span>
              </button>
            ) : (
              <div className={rowClass}>{title}</div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <PlainHeading
                className="slab-line -ml-px min-w-min grow basis-32 font-bold tracking-[-0.035em] break-words"
                // Held sideways: on a line of its own (globals.css, slab-line).
                style={{ "--ems": w.action.length * LETTER, fontSize: fitHeadline(w.action, { max: 2.0625, twoLines: 1.75, min: 1.375, beside: "var(--bar-beside, 9.75rem)" }), lineHeight: 1.13 } as React.CSSProperties}
              >
                {w.action}
              </PlainHeading>
              {/* Held sideways the buttons stand under it, or it would have half the column's width; the text is one press away there too. */}
              <span className="slab-do flex gap-2.5 @xl:hidden">
                {what(true)}
                {read("relative z-[1] px-[15px]")}
              </span>
            </div>
            {/* With two dangers at once only where to go: the rest is in "What to do". */}
            {w.both ? (
              <p className="mt-1 text-[0.90625rem] leading-[1.1875rem] font-semibold text-pretty">
                {w.both.short}
                {old && <> {old}</>} {more}
              </p>
            ) : (
              <p className="mt-[3px] text-[0.90625rem] leading-[1.1875rem]">
                {[says(w) ? w.threat : null, where, w.outside ?? `${w.agency}.`].filter(Boolean).join(" ")}
                {old && <> {old}</>} {more}
              </p>
            )}
          </div>
          <div className="hidden shrink-0 gap-2.5 @xl:flex">
            {what(false)}
            {read("relative z-[1] px-[15px]")}
          </div>
        </div>
        <PrintedText alert={w.alert} className={cn(PAD, "pb-3")} />
      </section>
    );
  }

  return (
    <section {...WARNING_LINE} aria-label={label} className={cn(surface, PAD, "pt-2.5 pb-3 md:py-3.5", className)}>
      <div className="@container">
        <div className={rowClass}>{title}</div>
        <PlainHeading
          level={1}
          className="mt-1 mb-1 -ml-0.5 font-bold tracking-[-0.035em] text-balance break-words md:mt-[7px] md:mb-1.5"
          style={{ fontSize: fitHeadline(w.action, { max: 2.6875, twoLines: 2.125, min: 1.75 }), lineHeight: 1.07 }}
        >
          {w.action}
        </PlainHeading>
        {w.inside && <p className="text-[0.96875rem] leading-[1.3125rem] font-semibold">{w.inside}</p>}
        <p className="mt-0.5 text-[0.90625rem] leading-[1.1875rem] text-pretty md:mt-[3px] md:leading-5">{w.both ? <b className="font-semibold">{w.both.text}</b> : w.instructionLine}</p>
        {w.outside && <p className={cn("mt-0.5 text-[0.90625rem] leading-[1.1875rem] text-pretty md:mt-[3px] md:leading-5", !w.both && "font-semibold")}>{w.outside}</p>}
        <div className="mt-2.5 flex max-w-[30rem] flex-wrap gap-2.5 md:mt-[13px]">
          {what(false)}
          {read("min-w-max flex-1")}
        </div>
        {/* Phones leave the small print to the sheet, except what makes this one worse than most, and how old it is. */}
        {(w.threat || w.timing) && (
          <p className={cn("mt-2 text-[0.78125rem] leading-4 text-pretty md:mt-[11px]", !says(w) && "max-md:hidden", w.level === "red" && "text-[color-mix(in_srgb,var(--color-warn-ink)_88%,var(--color-warn))]")}>
            {w.threat} {w.timing && <span className="inline-block">{w.timing}</span>}
          </p>
        )}
        {old && <p className="mt-1 text-[0.78125rem] leading-4 font-semibold text-pretty">{old}</p>}
        <PrintedText alert={w.alert} />
      </div>
    </section>
  );
}
