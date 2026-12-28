"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { OpeningModel } from "@/hooks/use-opening";
import { WARNING_LINE } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { alertRow, moreWords, warningName } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { slabLevel } from "@/lib/warning-advice";
import { SHORT_QUERY } from "../radar/column-size";
import { AlertRow, ownRow, surfaceOf } from "./alert-rows";
import { OpeningLead } from "./opening";
import { COVER, fitWords, PlainHeading, PrintedText } from "./parts";
import type { Mapped } from "./rotation-key";

/** Text so large that a phone has no room for the slab, upright or on its side. */
export const VERY_LARGE = "(max-width: 15rem), (max-height: 15rem)";

/**
 * What leads over Radar's map on a phone. With very large text the whole slab left nothing of the map: then a warning
 * is what to do, its name and until when, a storm that leads is its title and whose estimate that is, never cut, and a
 * press opens the rest in its place. A second tornado warning and anything called an emergency keep their row.
 * Without either, a watch or an advisory is one line: on a phone held sideways its rows alone hid the map.
 * Held sideways a watch or an advisory has no row under a tornado warning, only its name in the slab, which opens it: the
 * row took what was left of the map, and the place with it. Another warning keeps its row.
 */
export function PhoneLead({ model: m, mapped }: { model: OpeningModel; mapped: Mapped }) {
  const t = useT();
  const large = useMediaQuery(VERY_LARGE);
  const short = useMediaQuery(SHORT_QUERY);
  const list = useId();
  // Open for this one only: another warning starts with its first words again.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const { warning: w, alerts, stale, kind, notice, example } = m.opening;
  const storm = kind === "storm" ? m.opening.storm : null;
  // Not where it isn't known whether there's a warning, nor beside a warned storm on its way: that stays in full.
  const calm = !w && !storm && !notice && !example && !m.opening.storm && alerts.length > 0 && !alerts.some((alert) => ownRow({ alert }));
  const id = w ? w.alert.id : storm ? storm.from : calm && alerts.map((a) => a.id).join();
  const open = openFor === id;
  if (!large || !id) {
    const rows = alerts.slice(1);
    const [first] = rows;
    if (!short || !first || w?.alert.event !== "Tornado Warning" || rows.some((alert) => slabLevel(alert) || ownRow({ alert }))) return <OpeningLead model={m} size="bar" mapped={mapped} />;
    const words = moreWords(rows, t) ?? [warningName(first, t), rows.length > 1 && t.plural(rows.length - 1, "and {n} more", "and {n} more")].filter(Boolean).join(" ");
    return (
      <OpeningLead
        model={m}
        size="bar"
        mapped={mapped}
        more={
          // Among the words, so it takes no line of its own; a finger gets 44 px.
          <button type="button" aria-expanded={open} aria-controls={list} onClick={() => setOpenFor(open ? null : w.alert.id)} className="relative z-[1] inline-flex items-center gap-0.5 font-[650] whitespace-nowrap underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-[13px] before:content-[''] print:hidden">
            {words}
            <ChevronDown className={cn("size-4 shrink-0", open && "rotate-180")} aria-hidden />
          </button>
        }
        others={
          <div id={list} className={cn("[--focus-offset:-3px]", !open && "hidden print:block")}>
            {rows.map((a) => (
              <AlertRow key={a.id} row={alertRow(a, m.say, example)} inline />
            ))}
          </div>
        }
      />
    );
  }
  const surface = !w ? "on-frame" : w.level === "red" ? "on-warn" : "on-urgent";
  const press = { type: "button" as const, "aria-expanded": open, onClick: () => setOpenFor(open ? null : id) };
  const sign = <ChevronDown className={cn("size-[24px] shrink-0 print:hidden", open && "rotate-180")} aria-hidden />;
  if (open) {
    return (
      <>
        <OpeningLead model={m} size="bar" mapped={mapped} />
        <button {...press} className={cn(surface, "flex min-h-[44px] w-full items-center justify-center gap-[8px] border-t border-current/25 text-[0.84375rem] leading-[1.125] font-[650] print:hidden [--focus-offset:-3px]")}>
          {t("Show less")} {sign}
        </button>
      </>
    );
  }
  const others = (w ? alerts.slice(1) : alerts).map((a) => alertRow(a, m.say, m.opening.example));
  if (calm) {
    const [first, ...rest] = others;
    return (
      <section {...WARNING_LINE} className={cn("relative flex min-h-[44px] items-center gap-[8px] px-[16px] py-[6px]", surfaceOf(first!.level))}>
        <button {...press} className={cn("min-w-0 flex-1 text-left text-[0.84375rem] leading-[1.125] break-words [--focus-offset:-3px]", COVER)}>
          <span className="font-[650]">{first!.name}</span> {first!.until} {rest.length > 0 && <span className="font-[650]">{moreWords(rest.map((r) => r.alert), t) ?? t.plural(rest.length, "and {n} more", "and {n} more")}</span>}
        </button>
        {sign}
      </section>
    );
  }
  const own = others.filter(ownRow);
  const rest = others.filter((r) => !ownRow(r));
  // Under a storm the first alert goes by its name: "and 1 more" would be another storm.
  const named = !w && rest.shift()?.name;
  const title = w ? w.action : storm!.title;
  // It leads for its rain, and turns too.
  const turns = storm && m.tracks.find((l) => l.asRain && l.storm.id === storm.storm?.id)?.plain.risk;
  return (
    <>
      <section {...WARNING_LINE} aria-label={w ? t("Official warning: {name}", { name: w.name }) : t("Storm on its way")} className={cn("relative px-[16px] py-[8px]", surface)}>
        <div className="flex items-center gap-[8px]">
          <div className="@container min-w-0 flex-1">
            <PlainHeading
              className={cn("break-words", w ? "font-bold tracking-[-0.03em]" : "font-[650]")}
              style={{ fontSize: w ? `min(${fitWords(title, 1.125)}, max(0.9375rem, calc(100cqi / ${(title.length * 0.55).toFixed(2)})))` : "0.9375rem", lineHeight: 1.13 }}
            >
              {title}
            </PlainHeading>
            <button {...press} className={cn("block w-full text-left text-[0.84375rem] leading-[1.125] break-words", COVER)}>
              {w ? (
                <>
                  <span className="font-[650]">{w.name}</span> {w.until}
                </>
              ) : (
                <>
                  {turns} {t("Our estimate. Follow official warnings.")}
                </>
              )}
              {(named || rest.length > 0) && (
                <span className="font-[650]">
                  {" "}
                  {named} {rest.length > 0 && t.plural(rest.length, "and {n} more", "and {n} more")}
                </span>
              )}
            </button>
            {/* Two dangers at once: where to go stands there on every screen, whatever it costs the map. "Take cover now" alone sends people to a basement that can flood. */}
            {w?.both && <p className="text-[0.84375rem] leading-[1.125] font-semibold">{w.both.short}</p>}
            {/* A tornado seen, an emergency: on any screen, as in the slab. */}
            {w && w.alert.tags.length > 0 && w.threat && <p className="text-[0.84375rem] leading-[1.125]">{w.threat}</p>}
            {stale && <p className="text-[0.75rem] leading-[1.125]">{stale}</p>}
          </div>
          {sign}
        </div>
        {w && <PrintedText alert={w.alert} />}
      </section>
      {own.map((r) => (
        <AlertRow key={r.alert.id} row={r} inline />
      ))}
    </>
  );
}
