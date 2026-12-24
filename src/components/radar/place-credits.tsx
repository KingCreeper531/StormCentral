"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { DialogWaits } from "../ui/dialog-waits";

const loadCredits = () => import("./place-credits-dialog").then((m) => m.PlaceCredits);

/** Opens whose lists the people and places come from. */
export function PlaceCreditsButton({ className }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { Part, failed, gone, retry } = useDialogPart(loadCredits, open);
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={cn("inline-flex items-center text-left font-medium text-ink-2 underline underline-offset-2 hover:no-underline pointer-coarse:min-h-11", className)}>
        {t("Where people and places come from")}
      </button>
      {/* On the page itself: a phone's sheet, where the button may stand, moves what is fixed inside it. */}
      {open && (Part ? <Part onClose={close} /> : createPortal(<DialogWaits name={t("Where people and places come from")} failed={failed} gone={gone} onRetry={retry} onClose={close} />, document.body))}
    </>
  );
}
