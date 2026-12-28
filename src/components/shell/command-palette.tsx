"use client";

import { Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { Fade } from "../ui/fade";
import { PartFailed } from "../ui/part-failed";

const loadResults = () => import("./place-results").then((m) => m.PlaceResults);

/**
 * ⌘K / Ctrl-K (or "/"): search any place on Earth. Phones get a full-screen
 * sheet; md+ a centred panel. The box to type in is part of every page, so
 * the first letters count and a phone opens its keyboard with the tap; what it
 * lists (./place-results) loads on its own.
 */
export function CommandPalette() {
  const t = useT();
  const open = !!useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  const [term, setTerm] = useState("");
  const [entered, setEntered] = useState(false);
  const [active, setActive] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const keys = useRef<(e: React.KeyboardEvent) => void>(null);
  const { Part, failed, gone, retry } = useDialogPart(loadResults, open);

  /** Counts up with each closing: what was asked for before it isn't wanted any more, also when the search is open again. */
  const visits = useRef(0);
  const visit = useCallback(() => visits.current, []);
  const close = () => {
    visits.current++;
    setOpen(false);
    setTerm("");
    setEntered(false);
    setActive(undefined);
  };
  const show = (e: KeyboardEvent) => {
    e.preventDefault();
    setOpen(true);
  };
  useHotkeys({
    "mod+k": (e) => {
      if (!useAppStore.getState().paletteOpen) return show(e);
      e.preventDefault();
      close();
    },
    "/": show,
  });

  // It notes what opened the search, so the focus moves only after that.
  useDialogFocus(dialogRef, open);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  const isTyped = useCallback((typed: string) => inputRef.current?.value.trim() === typed, []);

  return (
    <Fade show={open} className="fixed inset-0 z-[60] flex flex-col md:items-center md:bg-black/60 md:px-4 md:pt-[12vh] low:pt-0" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("Search places")}
        onKeyDown={(e) => e.key === "Escape" && close()}
        // In a low window all of it scrolls under the field: with a keyboard up there's room for one result.
        className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-surface-1 pt-[env(safe-area-inset-top)] md:max-w-[560px] md:flex-none low:flex-1 low:overflow-y-auto low:overscroll-contain md:rounded-[var(--radius-panel)] md:border md:border-line md:pt-0"
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line pr-2 pl-4 md:h-12 md:pr-3 low:sticky low:top-0 low:z-[1] low:bg-surface-1">
          <Search className="size-4 shrink-0 text-ink-2" aria-hidden />
          <input
            ref={inputRef}
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setEntered(false);
            }}
            onKeyDown={(e) => {
              if (keys.current) keys.current(e);
              else if (e.key === "Enter") setEntered(true);
            }}
            placeholder={t("Search a city, ZIP or landmark")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            // 16 px on phones, held sideways too, so iOS doesn't zoom the page on focus.
            className="h-full min-w-0 flex-1 bg-transparent text-base text-ink md:text-[0.9375rem] low:text-base"
            // The whole header row reads as the field; a focus outline around the bare input would be noise.
            style={{ outline: "none" }}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-autocomplete="list"
            aria-activedescendant={active}
          />
          <kbd className="hidden rounded-[4px] border border-line px-1.5 font-mono text-[0.6875rem] leading-4 text-ink-2 md:inline">Esc</kbd>
          <button type="button" onClick={close} className="h-11 shrink-0 rounded-[var(--radius-control)] px-2 text-sm font-medium text-accent md:hidden">
            {t("Cancel")}
          </button>
        </div>
        {Part ? (
          <Part term={term} entered={entered} isTyped={isTyped} visit={visit} keys={keys} onActive={setActive} onClose={close} />
        ) : failed ? (
          <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t("Search places") })} gone={gone} onRetry={retry} className="py-6" />
        ) : (
          <p role="status" className="animate-[air-in_0.15s_0.3s_both] p-4 text-sm text-ink-2">
            {t("Loading…")}
          </p>
        )}
      </div>
    </Fade>
  );
}
