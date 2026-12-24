"use client";

import { useEffect, useId, useRef } from "react";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useDeskUi } from "./desk-ui";

export interface Answer {
  label: string;
  /** What it does; the question goes away first. */
  onClick?: () => void;
  look?: "main" | "plain" | "end";
}

/** A question over the controls. The first answer has the focus and is what Escape does: it changes nothing viewers see. */
export function Ask({ title, children, answers }: { title: string; children: React.ReactNode; answers: Answer[] }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const ask = useDeskUi((s) => s.ask);
  useDialogFocus(box);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[data-answer]")?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      ask(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ask]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/60 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]" onMouseDown={(e) => e.target === e.currentTarget && ask(null)}>
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="w-[min(440px,100%)] rounded-[var(--radius-panel)] border border-line-strong bg-surface-1 p-5 text-ink shadow-[0_12px_40px_rgb(0_0_0/0.35)]">
        <h2 id={`${id}-t`} className="text-lg leading-6 font-[650]">
          {title}
        </h2>
        <div id={`${id}-d`} className="mt-2 text-[15px] leading-[22px] text-ink-2">
          {children}
        </div>
        <div className="mt-5 grid gap-2">
          {answers.map((a, i) => (
            <button
              key={a.label}
              type="button"
              data-answer={i ? undefined : ""}
              onClick={() => {
                ask(null);
                a.onClick?.();
              }}
              className={cn(
                "min-h-12 rounded-[var(--radius-control)] border px-4 text-[15px] font-semibold transition-colors",
                a.look === "main" ? "border-accent bg-accent text-surface-1 hover:opacity-90" : a.look === "end" ? "border-nogo text-nogo hover:bg-nogo/10" : "border-line-strong bg-surface-1 text-ink hover:bg-surface-2",
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Before the picture stops for viewers. */
export function AskEnd({ onEnd, ownWindow }: { onEnd: () => void; /** The picture has a window of its own. */ ownWindow: boolean }) {
  const t = useT();
  return (
    <Ask
      title={t("End the broadcast?")}
      answers={[
        { label: t("Stay on air"), look: "main" },
        { label: t("End broadcast"), look: "end", onClick: onEnd },
      ]}
    >
      <p>{ownWindow ? t("The picture's window closes, and your streaming program has nothing to show any more.") : t("The picture stops, and your streaming program shows whatever opens next.")}</p>
      <p className="mt-1.5">{t("Your scenes and settings stay saved.")}</p>
    </Ask>
  );
}
