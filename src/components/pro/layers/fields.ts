/** The look of what people type or pick in the layers panel. */
export const INPUT =
  "h-8 min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-[12px] text-ink outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-invalid:border-nogo pointer-coarse:h-11";
export const NOTE = "text-[11.5px] leading-snug text-ink-2";
export const LINKISH = "inline-flex min-h-7 items-center gap-1 rounded-[3px] text-[12px] font-medium text-accent hover:underline disabled:opacity-40 disabled:hover:no-underline pointer-coarse:min-h-11";
/** Something to know or answer, in the middle of the panel. */
export const BOX = "rounded-[var(--radius-control)] border border-line bg-surface-2 p-2.5 text-[12px] leading-snug text-ink";
/** For a button with `aria-disabled` in place of `disabled`: one that was just used keeps the keyboard's place. */
export const OFF = "aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent";
