"use client";

import { cn } from "@/lib/utils";
import { onRovingKey } from "./roving";

export interface TabItem<T extends string> {
  value: T;
  label: React.ReactNode;
  /** Small count shown after the label. */
  count?: number;
}

/** Underline tabs: text-only, accent rule under the active tab. Tab stops at the active one; the arrow keys move between them. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  onNear,
  ariaLabel,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  /** The finger or pointer is on a tab: its code can come before the tap counts. */
  onNear?: (v: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const stop = items.some((t) => t.value === value) ? value : items[0]?.value;
  return (
    <div role="tablist" aria-label={ariaLabel} onKeyDown={(e) => onRovingKey(e, "tab")} className={cn("flex flex-wrap gap-x-4", className)}>
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={t.value === stop ? 0 : -1}
            onClick={() => onChange(t.value)}
            onPointerEnter={onNear && (() => onNear(t.value))}
            onPointerDown={onNear && (() => onNear(t.value))}
            onFocus={onNear && (() => onNear(t.value))}
            className={cn(
              "relative -mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-sm font-medium whitespace-nowrap transition-colors pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center",
              active ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink forced-colors:border-[Canvas]",
            )}
          >
            {t.label}
            {t.count != null && t.count > 0 && <span className="text-xs text-ink-3 tabular">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
