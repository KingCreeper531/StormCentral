"use client";

import { ChevronDown, ChevronRight, Siren } from "lucide-react";
import { useId, useState } from "react";
import { alertMeaning } from "@/lib/alert-meaning";
import type { WeatherAlert } from "@/lib/api/types";
import { WARNING_LINE } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { alertRow, moreWords, type AlertRow as Row, type Opening, type Speaking, type StormWords } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { isFlooding, outsideLine, slabLevel } from "@/lib/warning-advice";
import { AlertIcon, COVER, PAD, PrintedText, slabButton } from "./parts";
import { openWarningText, openWhatToDo } from "./sheet-store";

/** A row's ground by how much it asks for. */
export const surfaceOf = (level: Row["level"]) => (level === "red" ? "bg-warn-2 text-warn-ink [--color-accent:var(--color-warn-ink)]" : level === "orange" ? "bg-urgent-2 text-warn-ink [--color-accent:var(--color-warn-ink)]" : "on-frame");

/**
 * One alert on one line: a second warning (dark red or orange) or a watch or
 * advisory (the frame's colour). A press opens its own text.
 *
 * With `onPress` the row does that instead (it opens Radar on the other
 * pages) and gets a "Read it" button for the text. `more` is a button at its
 * end for the alerts that have no row yet.
 */
export function AlertRow({ row, urgent, meaning, inline = false, onPress, pressLabel, more, className }: { row: Row; /** What can't wait for a press, above `meaning`. */ urgent?: string | null; /** "Flooding is possible", under the name and time (lib/alert-meaning). */ meaning?: string | null; /** Name and time on one line, for the bar. */ inline?: boolean; onPress?: () => void; pressLabel?: string; more?: React.ReactNode; className?: string }) {
  const t = useT();
  const read = () => openWarningText(row.alert);
  return (
    <div
      {...WARNING_LINE}
      className={cn(
        "relative flex min-h-[52px] items-center gap-[9px] py-2 print:flex-wrap transition-[filter] hover:brightness-110",
        PAD, inline && "min-h-11 py-1.5 max-[15rem]:px-[16px]",
        // With very large text the name takes the width, and what's beside it goes under it.
        (more || onPress) && "flex-wrap",
        surfaceOf(row.level),
        "border-t border-line first:border-t-0 print:border print:border-black forced-colors:border forced-colors:border-[CanvasText]",
        row.level && "border-warn-ink/25",
        className,
      )}
    >
      <AlertIcon event={row.alert.event} className="size-5 shrink-0 max-[15rem]:hidden" />
      <button type="button" onClick={onPress ?? read} className={cn("flex-1 text-left", onPress ? "min-w-[min(10rem,calc(100%-2.5rem))]" : more ? "min-w-min" : "min-w-0", COVER)}>
        <span className={cn("block text-sm leading-[1.125rem] break-words", inline && "flex flex-wrap gap-x-2")}>
          <span className={cn("font-[650]", !inline && "block")}>{row.name}</span> {row.until && <span>{row.until}</span>}
          {urgent && <span className="block font-medium text-pretty">{urgent}</span>}
          {meaning && <span className={cn("block", onPress ? "font-[650] underline underline-offset-2" : !row.level && "text-ink-2")}>{meaning}</span>}
        </span>
        <span className="sr-only">. {onPress ? pressLabel : t("Read the full text")}</span>
      </button>
      {onPress ? (
        <button type="button" onClick={read} className={slabButton("line", row.level, "relative z-[1] text-sm")}>
          {t("Read it")}
        </button>
      ) : (
        (more || <ChevronRight className="size-[1.125rem] shrink-0 opacity-85 max-[15rem]:hidden print:hidden" aria-hidden />)
      )}
      {row.level && <PrintedText alert={row.alert} className="mt-0 basis-full" />}
    </div>
  );
}

/**
 * A warned storm heading here that doesn't lead: another warning does, or the
 * place's own can't be checked. On every page that opens with either. A press
 * opens that warning's text. Nothing for a storm only the radar sees: that one
 * is in the storm tracking.
 */
export function ApproachingRow({ storm: { title, detail, note, alert } }: { storm: StormWords }) {
  const t = useT();
  if (!alert) return null;
  return (
    <div {...WARNING_LINE} className={cn("on-frame relative flex min-h-11 items-center gap-[9px] border-t border-line py-2.5 transition-[filter] [--focus-offset:-3px] hover:brightness-110", PAD)}>
      <Siren className="size-5 shrink-0 max-[15rem]:hidden text-est" aria-hidden />
      <button type="button" onClick={() => openWarningText(alert)} className={cn("min-w-0 flex-1 text-left text-[0.84375rem] leading-[1.125rem] text-pretty text-ink-2", COVER)}>
        <b className="font-semibold text-ink">{title}.</b> {detail} {note}
        <span className="sr-only"> {t("Read the full text")}</span>
      </button>
      <ChevronRight className="size-[1.125rem] shrink-0 opacity-85 max-[15rem]:hidden print:hidden" aria-hidden />
    </div>
  );
}

/** Never behind a "+1": another tornado warning, or anything called an emergency. */
export const ownRow = ({ alert: a }: Pick<Row, "alert">) => a.event === "Tornado Warning" || [a.event, ...a.tags].some((x) => /emergency/i.test(x));

/**
 * The place's alerts under the one that leads: `show` rows, then "2 more",
 * which opens the rest right there. In the low bar under a warning that's a
 * "+2" at the end of the last row, so the map gets the line. Nothing without any.
 */
export function OtherAlerts({
  opening: o,
  say,
  show = 2,
  inline = false,
  there,
  onPress,
  pressLabel,
}: {
  opening: Opening;
  say: Speaking;
  show?: number;
  inline?: boolean;
  /** The alert that isn't hidden behind "2 more", since what it's about is there now (`iceThere` in components/daily/ice-there): one line more. */
  there?: WeatherAlert | null;
  /** For the first row, when no warning leads (see AlertRow). */
  onPress?: () => void;
  pressLabel?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const rows = (o.warning ? o.alerts.slice(1) : o.alerts).map((a) => alertRow(a, say, o.example));
  if (!rows.length) return null;
  const inRow = inline && !!o.warning;
  const shown = inRow ? Math.max(show, rows.findLastIndex(ownRow) + 1) : show;
  const own = (r: Row) => !inline && r.alert === there;
  const rest = rows.slice(shown).filter((r) => !own(r));
  // Under a red warning every line counts, in the low bar there's only one, and one to act on says enough by its color.
  const meaning = (r: Row) => (inline || slabLevel(r.alert) || o.warning?.level === "red" ? null : alertMeaning(r.alert, say.now, t));
  // An example for most, but somebody may live there: a warning to act on leads to the steps in one press, in their language.
  // Of a tornado what matters most stands there without the press.
  const cover = (r: Row) => {
    const outside = outsideLine(r.alert, "", isFlooding(o.alerts), t);
    return outside && `${t("If you're there: take cover now.")} ${outside}`;
  };
  const act = (r: Row) => o.example && slabLevel(r.alert) && { urgent: cover(r), meaning: t("Are you there? See what to do"), onPress: () => openWhatToDo(r.alert), pressLabel: t("What to do now") };
  const names = rest.map((r) => r.name).join(", ");
  const toggle = { type: "button" as const, "aria-expanded": open, "aria-controls": id, onClick: () => setOpen(!open) };
  const plus = inRow && rest.length > 0 && (
    <button
      {...toggle}
      aria-label={rest.every((r) => /Warning$/.test(r.alert.event)) ? t.plural(rest.length, "{n} more warning here: {names}", "{n} more warnings here: {names}", { names }) : t.plural(rest.length, "{n} more alert here: {names}", "{n} more alerts here: {names}", { names })}
      // 44 px for a finger, in a row that gets no taller for it.
      className="relative z-[1] -my-1.5 -mr-1.5 ml-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center print:hidden"
    >
      <span className="flex items-center gap-0.5 rounded-[var(--radius-control)] border border-current/45 py-1 pr-1 pl-2 text-sm leading-[1.125rem] font-[650] tabular">
        +{rest.length}
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </span>
    </button>
  );
  const line = (r: Row, i = -1) => (
    <AlertRow key={r.alert.id} row={r} meaning={meaning(r)} inline={inline} more={i === shown - 1 && plus} {...(onPress && !i && !o.warning && { onPress, pressLabel })} {...act(r)} />
  );
  return (
    <div className="[--focus-offset:-3px]">
      {rows.slice(0, shown).map(line)}
      {rows.slice(shown).filter(own).map((r) => <AlertRow key={r.alert.id} row={r} inline />)}
      {rest.length > 0 && (
        <>
          {!plus && (
            <button
              {...toggle}
              className={cn("on-frame flex min-h-11 w-full items-center gap-[9px] border-t border-line text-left text-sm font-medium transition-[filter] hover:brightness-110 print:hidden", PAD)}
            >
              <ChevronDown className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
              {open ? t("Show fewer") : (moreWords(rest.map((r) => r.alert), t) ?? t("{n} more", { n: rest.length }))}
            </button>
          )}
          {/* On paper all of them. */}
          <div id={id} className={cn(!open && "hidden print:block")}>
            {rest.map((r) => line(r))}
          </div>
        </>
      )}
    </div>
  );
}
