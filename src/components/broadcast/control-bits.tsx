"use client";

import { forwardRef } from "react";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";

/** The key that does the same as a button. Not on touch screens, which have none. */
export function KeyCap({ children, className }: { children: string; className?: string }) {
  const t = useT();
  return (
    <kbd aria-hidden className={cn("min-w-[22px] shrink-0 rounded-[4px] border border-b-2 border-line-strong px-1.5 text-center font-sans text-[11.5px] leading-[17px] font-semibold text-ink-2 pointer-coarse:hidden", className)}>
      {children === "Space" ? t("Space") : children}
    </kbd>
  );
}

export interface ControlProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  /** The key that does the same, as it's written on the button. */
  cap?: string;
  /** Pressed: what it does is on. */
  on?: boolean;
}

/** One of the controls: an icon, words, and the key that does the same. */
export const Control = forwardRef<HTMLButtonElement, ControlProps>(function Control({ icon, cap, on, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={on}
      aria-keyshortcuts={cap === "PgDn" ? "PageDown" : cap === "PgUp" ? "PageUp" : cap}
      className={cn(
        "flex min-h-[42px] min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-3 text-left text-[14.5px] leading-[18px] font-semibold text-ink transition-colors hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-45 pointer-coarse:min-h-12",
        on && "border-accent text-accent shadow-[inset_0_0_0_1px_var(--color-accent)]",
        className,
      )}
      {...rest}
    >
      {icon}
      <span className="line-clamp-2 min-w-0 flex-1">{children}</span>
      {cap && <KeyCap>{cap}</KeyCap>}
    </button>
  );
});

/** A part's heading beside the picture. */
export function Head({ title, note, children, id }: { title: string; note?: React.ReactNode; children?: React.ReactNode; id?: string }) {
  return (
    <div className="flex min-h-[34px] flex-wrap items-center gap-x-2.5 gap-y-1">
      <h2 id={id} className="text-base leading-6 font-[650] text-ink">
        {title}
      </h2>
      {note && <p className="min-w-0 text-[13px] leading-[18px] text-ink-2">{note}</p>}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

/** The input fields of the setup. 16 px under a finger, so a phone doesn't zoom in on them. */
export const FIELD =
  "h-10 w-full min-w-0 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-3 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:shadow-[inset_0_0_0_1px_var(--color-accent)] pointer-coarse:h-11 pointer-coarse:text-base";
export const LABEL = "mb-1 block text-[13px] leading-[18px] font-medium text-ink-2";

export function Field({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

/** The same for a group of buttons, which a <label> can't name. */
export function Choice({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span aria-hidden className={LABEL}>
        {label}
      </span>
      {children}
    </div>
  );
}
