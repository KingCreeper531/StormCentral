import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Switch with its label. The whole row is the touch target (44 px tall on
 * touch screens); the track grows to 24×44 there so the state reads at a glance.
 * `hideLabel`: the label is for screen readers only (a row already shows it).
 *
 * A switch never says "on" and does nothing. `waiting`: it's on, and shows once
 * something else is there; the track is drawn hollow, with what it waits for
 * under it. `blocked`: it can't work here at all; greyed out, with why under it. `why`: it went back to off, or is off
 * though somebody wants it, for this.
 * `noteId`: the row writes that itself, in the element with this id.
 *
 * The note comes and goes in a place of its own, so the switch stays the same element: made anew, the keyboard's focus
 * would fall to the top of the page. Once the switch was pressed the note is read out: a refused permission turns up
 * seconds later. The notes of the others that change with it aren't.
 */
export function Toggle({
  checked,
  onChange,
  label,
  hideLabel = false,
  waiting,
  blocked,
  why,
  noteId,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hideLabel?: boolean;
  waiting?: React.ReactNode;
  blocked?: React.ReactNode;
  why?: React.ReactNode;
  noteId?: string;
}) {
  const own = useId();
  const [pressed, setPressed] = useState(false);
  const id = noteId ?? own;
  const note = blocked || (checked ? waiting : why);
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
        onClick={() => {
          setPressed(true);
          onChange(!checked);
        }}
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
  if (noteId) return row;
  return (
    <div>
      {row}
      <div id={id} aria-live={pressed ? "polite" : "off"} className={note ? "label -mt-1 pb-2" : undefined}>
        {note}
      </div>
    </div>
  );
}
