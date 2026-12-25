"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/use-t";
import { spoken } from "@/lib/practice/timeline";
import { cn } from "@/lib/utils";

/** The word, as large as a phone allows: also from across the room, and with very large text. */
const WORD = { fontSize: "min(2.25rem, 9.5vw)", lineHeight: 1.05 };

/** For the practice's own buttons: at least a fingertip high, and they wrap with very large text. */
export const button = (kind: "solid" | "line", className?: string) =>
  cn(
    "inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border-2 border-practice px-4 py-2 text-center text-base leading-snug font-[650] disabled:opacity-50",
    kind === "solid" ? "on-practice" : "bg-surface-1 text-ink hover:bg-surface-2",
    className,
  );

/**
 * What every screen of the practice is drawn in. The word PRACTICE stands above and below everything, large, between
 * stripes; it's the tab's title, and the first word of all that is read out. Nothing of the practice is drawn outside
 * of this frame (safety.test.ts), so there's no screen without it.
 *
 * A modal <dialog>: the page behind can't be reached or read out, and Escape stops. `say` is told to screen readers.
 */
export function PracticeFrame({ say, onStop, stopLabel, children }: { say: string | null; onStop: () => void; stopLabel: string; children: React.ReactNode }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = `${t("PRACTICE")}: ${t("not a real warning")}`;

  useEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal();
    return () => box?.close();
  }, []);

  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      data-practice=""
      onCancel={(e) => {
        e.preventDefault();
        onStop();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-page p-0 text-ink open:flex open:flex-col"
    >
      <header className="shrink-0 pt-[env(safe-area-inset-top,0px)]">
        <div aria-hidden className="practice-stripes h-3" />
        {/* In pixels: with very large text the room is the word's, and the button must never cover it. */}
        <div className="on-practice flex items-center gap-[12px] px-[16px] py-[6px]">
          <div className="min-w-0 flex-1">
            <h1 className="font-sans font-[800] tracking-[0.02em]" style={WORD}>
              {t("PRACTICE")}
            </h1>
            <p className="font-semibold" style={{ fontSize: "min(1rem, 4.4vw)", lineHeight: 1.2 }}>
              {t("Not a real warning")}
            </p>
          </div>
          <button
            type="button"
            onClick={onStop}
            className="min-h-[44px] shrink-0 rounded-[var(--radius-control)] bg-practice-ink px-[12px] font-[650] text-practice [--focus-offset:2px] forced-colors:border-2"
            style={{ fontSize: "min(1rem, 4.6vw)" }}
          >
            {stopLabel}
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 border-x-[6px] border-practice">
        <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
      <footer className="shrink-0">
        <p className="on-practice px-4 py-1 text-center font-[800]" style={{ fontSize: "min(1.125rem, 5vw)", lineHeight: 1.2 }}>
          {title}
        </p>
        <div aria-hidden className="practice-stripes h-3" />
        <div className="on-practice h-[env(safe-area-inset-bottom,0px)]" />
      </footer>
      <div role="status" aria-live="assertive" className="sr-only">
        {say && spoken(t, say)}
      </div>
    </dialog>
  );
}
