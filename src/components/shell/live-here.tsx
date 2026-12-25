"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { usePlaceName } from "./place-header";

/** For those who do live at the example's place: a press makes it theirs, warnings and all. */
export function LiveHere({ className }: { className?: string }) {
  const t = useT();
  const place = usePlaceName();
  return (
    <button
      type="button"
      onClick={() => {
        const { location, setLocation } = useAppStore.getState();
        setLocation({ ...location, source: "search" });
      }}
      className={cn("min-h-11 rounded-[var(--radius-control)] py-1 text-[0.9375rem] leading-5 font-semibold text-ink underline underline-offset-2", className)}
    >
      {t("I live in {place}", { place: place.split(",")[0]! })}
    </button>
  );
}
