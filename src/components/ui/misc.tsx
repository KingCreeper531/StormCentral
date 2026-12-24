import { useId } from "react";
import { whyFailed } from "@/lib/api/http";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";

export function Stat({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="label">{label}</p>
      <p className="mt-0.5 truncate text-lg font-medium text-ink tabular">{value}</p>
      {sub && <p className="truncate text-xs text-ink-3 tabular">{sub}</p>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function EmptyState({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center">
      {icon}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {children && <div className="note max-w-sm">{children}</div>}
    </div>
  );
}

/** `what` is English ("the forecast") and translated here, like the reason. */
export function ErrorNote({ error, what }: { error: unknown; what: string }) {
  const t = useT();
  return (
    <p className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 text-xs text-ink-2">
      {t("Couldn't load {what}.", { what: t(what) })} {t(whyFailed(error))}
    </p>
  );
}

/**
 * Switch with its label. The whole row is the touch target (44 px tall on
 * touch screens); the track grows to 24×44 there so the state reads at a glance.
 * `hideLabel`: the label is for screen readers only (a row already shows it).
 *
 * A switch never says "on" and does nothing. `waiting`: it's on, and shows once
 * something else is there; the track is drawn hollow, with what it waits for
 * under it. `blocked`: it can't work here at all; greyed out, with why under it.
 * `noteId`: the row writes that itself, in the element with this id.
 */
export function Toggle({
  checked,
  onChange,
  label,
  hideLabel = false,
  waiting,
  blocked,
  noteId,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hideLabel?: boolean;
  waiting?: React.ReactNode;
  blocked?: React.ReactNode;
  noteId?: string;
}) {
  const own = useId();
  const id = noteId ?? own;
  const note = blocked || (checked ? waiting : null);
  const hollow = checked && !!note;
  const row = (
    <label
      className={cn(
        "flex min-h-10 items-center justify-between gap-3 text-[0.8125rem] text-ink-2 pointer-coarse:min-h-11 [.page-section_&]:text-sm [.page-section_&]:text-ink",
        blocked ? "cursor-default" : "cursor-pointer",
      )}
    >
      {/* A long word breaks before it pushes the switch off a small phone with very large text. */}
      <span className={hideLabel ? "sr-only" : "min-w-0 break-words max-[17rem]:hyphens-auto"}>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={note ? id : undefined}
        disabled={!!blocked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 pointer-coarse:h-6 pointer-coarse:w-11 forced-colors:border",
          hollow ? "bg-transparent shadow-[inset_0_0_0_2px_var(--color-line-strong)]" : checked ? "bg-accent" : "bg-surface-3",
        )}
      >
        {/* Anchored at the left edge: a button centres its content, so an unanchored knob starts mid-track. */}
        <span
          aria-hidden
          className={cn(
            "absolute top-0.5 left-0.5 size-4 rounded-full transition-transform pointer-coarse:size-5 forced-colors:bg-[ButtonText]",
            checked ? "translate-x-4 pointer-coarse:translate-x-5" : "translate-x-0",
            hollow ? "bg-ink-3" : checked ? "bg-surface-1" : "bg-white",
          )}
        />
      </button>
    </label>
  );
  if (!note || noteId) return row;
  return (
    <div>
      {row}
      <div id={id} className="label -mt-1 pb-2">
        {note}
      </div>
    </div>
  );
}

/** Profile picture, or an initial-letter avatar on a flat, user-specific hue. */
export function Avatar({ name, hue, size = 32, src }: { name: string; hue: number; size?: number; src?: string | null }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- tiny same-origin image; next/image adds nothing here
    return <img src={src} alt="" aria-hidden width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white/90"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 35% 32%)` }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Key–value row for dense lists (label left, value right, hairline between rows). */
export function Row({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-2", className)}>
      <span className="min-w-0 text-sm text-ink-2">{label}</span>
      <span className="text-right">
        <span className="text-sm font-semibold text-ink tabular">{value}</span>
        {sub && <span className="block text-[0.8125rem] text-ink-2 tabular">{sub}</span>}
      </span>
    </div>
  );
}
