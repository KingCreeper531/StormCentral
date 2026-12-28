"use client";

import { useState } from "react";
import { hasWords } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { loadWords } from "@/lib/i18n/words";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

/**
 * To Spanish with one tap, on a page in English: for somebody on a phone that is set to English, who won't look for it in
 * Settings (it's the first row there). In Spanish, as only those who read it need it. The page stays English until the
 * words are here, and says so when they don't come. The button goes with the English: the focus to what it stood in.
 */
export function InSpanish({ className }: { className?: string }) {
  const t = useT();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const [state, setState] = useState<"loading" | "failed" | null>(null);
  if (t.lang !== "en") return null;
  const change = async (button: HTMLElement) => {
    const around = button.closest<HTMLElement>('[role="dialog"], main');
    setState("loading");
    await loadWords("es");
    setState(hasWords("es") ? null : "failed");
    if (!hasWords("es")) return;
    if (around && document.activeElement === button) {
      if (!around.hasAttribute("tabindex")) around.tabIndex = -1;
      around.focus({ preventScroll: true });
    }
    setLanguage("es");
  };
  return (
    <div lang="es" className={cn("text-[0.84375rem] leading-[1.1875rem]", className)}>
      <button type="button" aria-busy={state === "loading"} onClick={(e) => void change(e.currentTarget)} className="min-h-11 text-left font-semibold underline underline-offset-2">
        Ver en español
      </button>
      <p role="status" className="empty:hidden">
        {state === "loading" ? "Cargando el español…" : state === "failed" ? "No se pudo cargar el español. Revisa tu conexión y toca otra vez; mientras tanto sigue en inglés." : null}
      </p>
    </div>
  );
}
