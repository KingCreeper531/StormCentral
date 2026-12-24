"use client";

import { useEffect, useRef } from "react";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { PartFailed } from "./part-failed";

/** In the place of an open dialog whose code is on its way or couldn't be fetched (hooks/use-dialog-part). The first moment shows nothing: usually the dialog is there by then. */
export function DialogWaits({ name, text, failed, gone, onRetry, onClose }: { /** Translated. */ name: string; /** Translated: what couldn't be loaded, where the name doesn't say it. */ text?: string; failed: boolean; gone: boolean; onRetry: () => void; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useDialogFocus(box);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  return (
    <div className={cn("fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4", !failed && "animate-[air-in_0.15s_0.3s_both]")} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="w-full max-w-sm rounded-[var(--radius-panel)] border border-line bg-surface-1 pb-4 text-center outline-none"
      >
        {failed ? (
          <PartFailed text={text ?? t("{page} couldn't be loaded. Check your connection.", { page: name })} gone={gone} onRetry={onRetry} />
        ) : (
          <p role="status" className="p-4 pt-5 text-sm text-ink-2">
            {t("Loading…")}
          </p>
        )}
        <Button variant="ghost" onClick={onClose} className="pointer-coarse:min-h-11">
          {t("Close")}
        </Button>
      </div>
    </div>
  );
}
