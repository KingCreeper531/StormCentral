"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

/** To Spanish with one tap, on a page in English: for somebody on a phone that is set to English, who won't look for it in Settings (it's the first row there). In Spanish, as only those who read it need it. */
export function InSpanish({ className }: { className?: string }) {
  const t = useT();
  const setLanguage = useAppStore((s) => s.setLanguage);
  return t.lang !== "en" ? null : (
    <button type="button" lang="es" onClick={() => setLanguage("es")} className={cn("font-semibold text-accent underline underline-offset-2", className)}>
      Ver en español
    </button>
  );
}
