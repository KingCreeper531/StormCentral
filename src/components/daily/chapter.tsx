"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { PlainHeading } from "../opening/parts";
import { Section, type SectionProps } from "../ui/section";

/** What a panel that can fold is told by the page. */
export interface PanelProps {
  className?: string;
  /** On a phone: one line that gives the answer, and opens in place for the rest. */
  fold?: boolean;
}

/**
 * One part of the Daily page below the opening. `name` is what it's called
 * under Customize; the heading can be a sentence about the day instead.
 * Folded, it's one row with a sign, that heading and the short answer.
 */
export function Chapter({
  name,
  title = name,
  subtitle,
  action,
  fold,
  icon: Icon,
  line,
  children,
  className,
  ...rest
}: Omit<SectionProps, "title" | "as"> & { name: string; title?: React.ReactNode; fold?: boolean; icon?: LucideIcon; /** The short answer, under the folded row's heading. */ line?: React.ReactNode }) {
  if (!fold)
    return (
      <Section aria-label={name} title={title} subtitle={subtitle} action={action} className={cn("xl:pt-[1.625rem]! xl:pb-[1.875rem]!", action && KEEP_UP, className)} {...rest}>
        {children}
      </Section>
    );
  return (
    <section aria-label={name} className={cn("border-t border-line", className)} {...rest}>
      <details className="group/chapter">
        <summary className="grid min-h-[3.875rem] cursor-pointer list-none grid-cols-[1.625rem_minmax(0,1fr)_auto] items-center gap-3 py-[0.5625rem] [&::-webkit-details-marker]:hidden">
          {Icon ? <Icon className="size-[1.375rem] text-ink-2" aria-hidden /> : <span />}
          <span className="min-w-0">
            <PlainHeading className="text-[0.96875rem] leading-5 font-semibold text-ink">{title}</PlainHeading>
            {line && <span className="line-clamp-2 text-sm leading-[1.125rem] break-words hyphens-auto text-ink-2 group-open/chapter:hidden">{line}</span>}
          </span>
          <ChevronDown className="size-[1.125rem] text-ink-2 transition-transform group-open/chapter:rotate-180" aria-hidden />
        </summary>
        <div className="pb-5">
          {(subtitle || action) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="note min-w-0">{subtitle}</p>
              {action}
            </div>
          )}
          {children}
        </div>
      </details>
    </section>
  );
}

/** What's small in the heading goes to a second line before the link on the right does, which stays level with the title. */
const KEEP_UP = "[&>header]:items-baseline [&>header>:first-child]:grow [&>header>:first-child]:basis-40";

/** The word beside a heading that leads somewhere: "Show on map", "All reports". 44 px tall under a finger. */
export const HEAD_LINK = "inline-flex items-center gap-1 text-sm leading-6 font-semibold whitespace-nowrap max-[17rem]:whitespace-normal text-accent hover:underline pointer-coarse:-my-2.5 pointer-coarse:min-h-11";

/** Buttons in a row that each open what they name underneath. More than one can be open. */
export function Folds({ items, className }: { items: { id: string; label: React.ReactNode; body: React.ReactNode; open?: boolean }[]; className?: string }) {
  const base = useId();
  const [open, setOpen] = useState<readonly string[]>(() => items.filter((x) => x.open).map((x) => x.id));
  if (!items.length) return null;
  return (
    <div className={cn("border-t border-line", className)}>
      <div className="flex flex-wrap justify-between gap-x-4">
        {items.map((x) => {
          const on = open.includes(x.id);
          return (
            <button
              key={x.id}
              type="button"
              aria-expanded={on}
              aria-controls={`${base}-${x.id}`}
              onClick={() => setOpen(on ? open.filter((o) => o !== x.id) : [...open, x.id])}
              className="flex min-h-11 min-w-0 items-center gap-[0.3125rem] text-left text-[0.9375rem] font-medium text-ink hover:text-accent"
            >
              <span className="min-w-0">{x.label}</span>
              <ChevronDown className={cn("size-[1.125rem] shrink-0 text-ink-2 transition-transform", on && "rotate-180")} aria-hidden />
            </button>
          );
        })}
      </div>
      {items.map((x) => (
        <div key={x.id} id={`${base}-${x.id}`} hidden={!open.includes(x.id)} className="border-t border-line pt-3 pb-3 print:block!">
          {open.includes(x.id) && x.body}
        </div>
      ))}
    </div>
  );
}

/** Facts in two equal columns; `cols` says from which width there are more. One whose figure doesn't fit its column (very large text) takes a row of its own. */
export const FACTS = "flex flex-wrap gap-x-4 gap-y-3.5 *:min-w-min *:grow *:basis-[calc(50%-0.55rem)]";

/** A name over a figure, and a note under it: the page's way to show a number. */
export function Fact({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 text-[0.84375rem] leading-[1.1875rem] text-ink-2", className)}>
      <p>{label}</p>
      <p className="text-[1.3125rem] leading-[1.6875rem] font-[650] tracking-[-0.01em] text-ink tabular">{value}</p>
      {sub && <p className="tabular">{sub}</p>}
    </div>
  );
}

/** "0.00 in" with the unit small, as beside the pressure in the pictures. */
export function Unit({ children }: { children: string }) {
  const cut = children.search(/\s/);
  return cut < 0 ? (
    <>{children}</>
  ) : (
    <span className="whitespace-nowrap max-[17rem]:whitespace-normal">
      {children.slice(0, cut)}
      <span className="text-sm"> {children.slice(cut + 1)}</span>
    </span>
  );
}
