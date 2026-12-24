"use client";

import { useT } from "@/lib/i18n/use-t";
import { Button } from "./button";
import { PartFailed } from "./part-failed";

/** In the place of a dialog whose code couldn't be fetched (hooks/use-dialog-part). */
export function DialogFailed({ name, onRetry, onClose }: { /** Translated. */ name: string; onRetry: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-sm rounded-[var(--radius-panel)] border border-line bg-surface-1 pb-4 text-center">
        <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: name })} onRetry={onRetry} />
        <Button variant="ghost" onClick={onClose} className="pointer-coarse:min-h-11">
          {t("Close")}
        </Button>
      </div>
    </div>
  );
}
