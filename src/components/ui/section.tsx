import { ChevronLeft } from "lucide-react";
import Link from "@/components/ui/link";
import { cn } from "@/lib/utils";

const COLS = {
  md: "md:[&>*+*]:border-t-0",
  lg: "lg:[&>*+*]:border-t-0",
  xl: "xl:[&>*+*]:border-t-0",
} as const;

/** The first sections of a page have the page's own margin above them. */
const FIRST = {
  md: "md:[&>*]:pt-0",
  lg: "lg:[&>*]:pt-0",
  xl: "xl:[&>*]:pt-0",
} as const;

/**
 * Open sections of a page, set apart by thin rules instead of boxes: one under
 * the other, or side by side from a breakpoint on with a grid template of the
 * same breakpoint, e.g. `<Sections cols="lg" className="lg:grid-cols-3">`.
 * `rule={false}` leaves out the line above the first one on a page. With the
 * Sky theme every section is a card on the live sky (globals.css, page-row).
 */
export function Sections({ cols, rule = true, className, ...rest }: React.HTMLAttributes<HTMLDivElement> & { cols?: keyof typeof COLS; rule?: boolean }) {
  return <div className={cn("page-row", cols && COLS[cols], !rule && ["border-t-0 [&>:first-child]:pt-0", cols && FIRST[cols]], className)} {...rest} />;
}

export interface SectionProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  ref?: React.RefObject<HTMLElement | null>;
  /** Sentence-case heading (18 px). */
  title?: React.ReactNode;
  /** Source, timeframe or units, in small type after the heading. */
  subtitle?: React.ReactNode;
  /** Right-aligned header slot (a link, a control). */
  action?: React.ReactNode;
  as?: "section" | "div" | "article";
}

/** One open section: what `<Panel>` is on a card. Goes inside `<Sections>`, which draws the rules. */
export function Section({ title, subtitle, action, as: Tag = "section", ref, className, children, ...rest }: SectionProps) {
  return (
    <Tag ref={ref as React.RefObject<HTMLDivElement | null>} className={cn("page-section", className)} {...rest}>
      {(title || subtitle || action) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {title && <h2 className={SECTION_TITLE}>{title}</h2>}
            {subtitle && <p className="note min-w-0">{subtitle}</p>}
          </div>
          {action && <div className="max-w-full shrink-0">{action}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}

/** A section's heading, for the few that aren't in a <Section>. */
export const SECTION_TITLE = "min-w-0 text-lg leading-6 font-[650] tracking-[-0.012em] text-ink";

/** The way back to the page this one belongs to, above its title. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-mt-2 mb-1 -ml-1.5 inline-flex min-h-9 items-center gap-0.5 rounded-[var(--radius-control)] pr-1.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

/** A page's title block: a way back, the heading, a line of explanation, and a slot on the right. */
export function PageHead({
  title,
  back,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  back?: { href: string; label: React.ReactNode };
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("page-head", className)}>
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      {/* On a phone the slot goes under the explanation, not between it and the heading. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <h1 className={cn(PAGE_TITLE, "flex-1")}>{title}</h1>
        {children && (
          <div className="w-full sm:order-3">
            <div className="max-w-[68ch] text-[0.90625rem] leading-[1.3125rem] text-ink-2">{children}</div>
          </div>
        )}
        {action && <div className="sm:order-2">{action}</div>}
      </div>
    </header>
  );
}
export const PAGE_TITLE = "min-w-0 text-[1.625rem] leading-8 max-[12rem]:text-[min(1.4375rem,12vw)] font-[650] tracking-[-0.02em] text-ink";

/** The one large figure a section opens with (the temperature on Daily, a score). */
export const LEAD_FIGURE = "display-num text-[3.5rem] leading-[3.25rem] font-semibold tracking-[-0.045em] text-ink tabular";
/** A smaller one, where a section holds more than the figure. */
export const FIGURE_2 = "display-num text-[2.125rem] leading-9 font-semibold tracking-[-0.03em] text-ink tabular";

/** A row of `<Figure>`s of equal width. With very large text the last ones go on the next row. */
export const FIGURES = "flex flex-wrap gap-3 *:min-w-min *:flex-1";

/** One figure with its name above and a note below, in the sizes of the Daily page. */
export function Figure({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="note">{label}</p>
      <p className="text-[1.3125rem] leading-[1.6875rem] font-[650] tracking-[-0.01em] text-ink tabular">{value}</p>
      {sub && <p className="note tabular">{sub}</p>}
    </div>
  );
}
