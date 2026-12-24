"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS } from "@/lib/place-words";
import { PLACE_CREDITS } from "@/lib/places/credits";
import { LIST_YEARS } from "@/lib/places/places";
import { cn } from "@/lib/utils";
import { IconButton } from "../ui/button";

const link = "underline underline-offset-2 hover:no-underline";

/** Opens whose lists the people and places come from. */
export function PlaceCreditsButton({ className }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={cn("inline-flex items-center text-left font-medium text-ink-2 pointer-coarse:min-h-11", link, className)}>
        {t("Where people and places come from")}
      </button>
      {open && createPortal(<PlaceCredits onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/** The browser's own dialog: it may open over the sheet with a warning's text, which holds the Tab key itself. */
function PlaceCredits({ onClose }: { onClose: () => void }) {
  const t = useT();
  const id = useId();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={box}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      // Nothing in here is for the map, the sheet or the page's shortcuts under it.
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="m-auto max-h-[calc(100dvh-40px)] w-full max-w-[min(34rem,calc(100vw-16px))] overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface-1 p-0 text-ink backdrop:bg-black/60 print:hidden"
    >
      <div className="flex max-h-[calc(100dvh-42px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line [--spacing:4px] py-1.5 pr-2 pl-5">
          <h2 id={id} className="text-base leading-[1.3] font-semibold">
            {t("Where people and places come from")}
          </h2>
          <IconButton label={t("Close")} onClick={onClose}>
            <X className="size-5" aria-hidden />
          </IconButton>
        </div>
        <div tabIndex={0} role="group" aria-labelledby={id} className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-5 [--focus-offset:-2px]">
          <CreditList />
        </div>
      </div>
    </dialog>
  );
}

export function CreditList() {
  const t = useT();
  return (
    <ul className="divide-y divide-line text-[0.8125rem] leading-5 text-ink-2">
      {PLACE_CREDITS.map((c) => (
        <li key={c.short} className="space-y-1 py-3.5">
          <h3 className="text-sm font-semibold text-ink">{c.of.map((k) => (k === "people" ? t("People") : `${t(PLACE_KINDS[k].many)} (${LIST_YEARS[k]})`)).join(", ")}</h3>
          {/* As the source writes it. */}
          <p lang="en" className="break-words">
            {c.credit}
          </p>
          <p className="flex flex-wrap gap-x-3">
            {c.licenses.map((l) =>
              l.url ? (
                <a key={l.name} lang="en" href={l.url} target="_blank" rel="noopener noreferrer" className={link}>
                  {l.name}
                </a>
              ) : (
                <span key={l.name} lang="en">
                  {l.name}
                </span>
              ),
            )}
            <a href={c.page} target="_blank" rel="noopener noreferrer" aria-label={`${t("Source")}: ${c.short}`} className={link}>
              {t("Source")}
            </a>
          </p>
          {c.changes && <p>{t(c.changes)}</p>}
          {c.gaps && <p>{t(c.gaps)}</p>}
        </li>
      ))}
    </ul>
  );
}
