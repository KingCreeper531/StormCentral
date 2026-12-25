"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { OpeningModel } from "@/hooks/use-opening";
import { WARNING_LINE } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { alertRow } from "@/lib/opening";
import { cn } from "@/lib/utils";
import { AlertRow, ownRow } from "./alert-rows";
import { OpeningLead } from "./opening";
import { COVER, fitWords, PlainHeading, PrintedText } from "./parts";
import type { Mapped } from "./rotation-key";

/**
 * What leads over Radar's map on a phone. With very large text the whole slab left nothing of the map: then a warning
 * is what to do, its name and until when, never cut, and a press opens the rest in its place. A second tornado warning
 * and anything called an emergency keep their row.
 */
export function PhoneLead({ model: m, mapped }: { model: OpeningModel; mapped: Mapped }) {
  const t = useT();
  const large = useMediaQuery("(max-width: 15rem)");
  // Open for this warning only: another one starts with its first words again.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const { warning: w, alerts, stale } = m.opening;
  if (!large || !w) return <OpeningLead model={m} size="bar" mapped={mapped} />;
  const open = openFor === w.alert.id;
  const surface = w.level === "red" ? "on-warn" : "on-urgent";
  const press = { type: "button" as const, "aria-expanded": open, onClick: () => setOpenFor(open ? null : w.alert.id) };
  const sign = <ChevronDown className={cn("size-[24px] shrink-0 print:hidden", open && "rotate-180")} aria-hidden />;
  if (open) {
    return (
      <>
        <OpeningLead model={m} size="bar" mapped={mapped} />
        <button {...press} className={cn(surface, "flex min-h-[44px] w-full items-center justify-center gap-[8px] border-t border-warn-ink/25 text-[0.84375rem] leading-[1.125] font-[650] print:hidden [--focus-offset:-3px]")}>
          {t("Show less")} {sign}
        </button>
      </>
    );
  }
  const others = alerts.slice(1).map((a) => alertRow(a, m.say, m.opening.example));
  const own = others.filter(ownRow);
  const more = others.length - own.length;
  return (
    <>
      <section {...WARNING_LINE} aria-label={t("Official warning: {name}", { name: w.name })} className={cn("relative px-[16px] py-[8px]", surface)}>
        <div className="flex items-center gap-[8px]">
          <div className="@container min-w-0 flex-1">
            <PlainHeading className="font-bold tracking-[-0.03em] break-words" style={{ fontSize: `min(${fitWords(w.action, 1.125)}, max(0.9375rem, calc(100cqi / ${(w.action.length * 0.55).toFixed(2)})))`, lineHeight: 1.13 }}>
              {w.action}
            </PlainHeading>
            <button {...press} className={cn("block w-full text-left text-[0.84375rem] leading-[1.125] break-words", COVER)}>
              <span className="font-[650]">{w.name}</span> {w.until}
              {more > 0 && <span className="font-[650]"> {t.plural(more, "and {n} more", "and {n} more")}</span>}
            </button>
            {/* Two dangers at once: where to go stands there too, where a taller phone has the lines for it. */}
            {w.both && <p className="text-[0.84375rem] leading-[1.125] font-semibold [@media(max-height:799px)]:hidden">{w.both.short}</p>}
            {/* A tornado seen, an emergency: on any screen, as in the slab. */}
            {w.alert.tags.length > 0 && w.threat && <p className="text-[0.84375rem] leading-[1.125]">{w.threat}</p>}
            {stale && <p className="text-[0.75rem] leading-[1.125]">{stale}</p>}
          </div>
          {sign}
        </div>
        <PrintedText alert={w.alert} />
      </section>
      {own.map((r) => (
        <AlertRow key={r.alert.id} row={r} inline />
      ))}
    </>
  );
}
