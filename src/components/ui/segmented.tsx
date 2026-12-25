"use client";

import { cn } from "@/lib/utils";
import { onRovingKey } from "./roving";

export interface SegmentOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

/** Rectangular segmented control (radio group). No animated pill. Tab stops at the picked option; the arrow keys move between them. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  size = "md",
  className,
  ariaLabel,
  stretch = false,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
  ariaLabel: string;
  /** Fill the container width with equal segments. */
  stretch?: boolean;
}) {
  const stop = (options.find((o) => o.value === value && !o.disabled) ?? options.find((o) => !o.disabled))?.value;
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={(e) => onRovingKey(e, "radio")}
      className={cn("inline-flex max-w-full shrink-0 flex-wrap rounded-[var(--radius-control)] border border-line bg-surface-2 p-0.5", stretch && "flex w-full", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={o.value === stop ? 0 : -1}
            title={o.title}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              // With very large text a long label wraps, or it would make the page wider than a phone.
              "max-w-full rounded-[4px] font-medium whitespace-nowrap max-[17rem]:h-auto max-[17rem]:py-1 max-[17rem]:whitespace-normal transition-colors disabled:opacity-35 pointer-coarse:min-h-11 forced-colors:border-2",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[0.8125rem]",
              stretch ? "min-w-min flex-1" : "shrink-0",
              active ? "bg-surface-3 text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] forced-colors:border-[CanvasText]" : "text-ink-2 hover:text-ink forced-colors:border-[Canvas]",
            )}
          >
            {/* 44 px wide with the padding, without letting a long label be squeezed: it goes on a second row instead. */}
            <span className="inline-block text-center pointer-coarse:min-w-6">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
