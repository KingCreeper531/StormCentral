"use client";

import { useT } from "@/lib/i18n/use-t";

/** DESIGN.md input recipe; 16 px text on touch devices so iOS doesn't zoom on focus. */
export const INPUT =
  "h-9 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11 pointer-coarse:text-base";

export function Field({ id, label, hint, optional, children }: { id: string; label: string; hint?: string; optional?: boolean; children: React.ReactNode }) {
  const t = useT();
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink-2">
          {label}
        </label>
        {optional && <span className="note">{t("Optional")}</span>}
      </div>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="note mt-1.5">
          {hint}
        </p>
      )}
    </div>
  );
}
