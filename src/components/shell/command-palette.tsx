"use client";

import { useDialogPart } from "@/hooks/use-dialog-part";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { DialogFailed } from "../ui/dialog-failed";

const loadPlaceSearch = () => import("./place-search").then((m) => m.PlaceSearch);

/** The place search and the keys that open it: ⌘K / Ctrl-K, or "/". */
export function CommandPalette() {
  const t = useT();
  const open = useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  const { Part, failed, retry } = useDialogPart(loadPlaceSearch, open);
  const show = (e: KeyboardEvent) => {
    e.preventDefault();
    setOpen(true);
  };
  // Open, it closes itself: what was typed goes too.
  useHotkeys({ "mod+k": show, "/": show }, !open);
  if (Part) return <Part />;
  return failed ? <DialogFailed name={t("Search places")} onRetry={retry} onClose={() => setOpen(false)} /> : null;
}
