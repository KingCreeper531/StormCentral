"use client";

import { X } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { IconButton } from "../ui/button";

const KEY = "stormcentral:color-hint";
const wasClosed = () => {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
};

/** The way to the color-blind safe colors, beside the scale: light, moderate and heavy rain look alike to many. Gone for good once used or closed. */
export function ColorLine({ className }: { className?: string }) {
  const t = useT();
  const setRadar = useAppStore((s) => s.setRadar);
  const [state, setState] = useState<"ask" | "on" | "closed">(() => (wasClosed() ? "closed" : "ask"));
  const box = useRef<HTMLDivElement>(null);
  const done = (next: "on" | "closed") => {
    setState(next);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* it's asked again next time, then */
    }
  };
  if (state === "closed") return null;
  return (
    <div ref={box} className={cn("flex w-fit max-w-full items-center text-[0.8125rem] leading-[1.125rem] text-ink-2", className)}>
      <div role="status" className="min-w-0">
        {state === "on" && <p className="px-2 py-1">{t("Color-blind safe colors are on. You can change that under Layers.")}</p>}
      </div>
      {state === "ask" && (
        <button
          type="button"
          onClick={() => {
            setRadar({ safeColors: true });
            // This button goes: the focus stays in the line.
            box.current?.querySelector<HTMLElement>("button:last-of-type")?.focus();
            done("on");
          }}
          title={t("Color-blind safe colors")}
          className="min-h-7 rounded-[var(--radius-control)] px-2 py-1 text-left text-ink underline decoration-line-strong underline-offset-2 hover:bg-surface-3 pointer-coarse:min-h-11"
        >
          {t("Colors hard to tell apart?")}
        </button>
      )}
      <IconButton size="sm" label={t("Close")} onClick={() => done("closed")} className="shrink-0">
        <X className="size-3.5" aria-hidden />
      </IconButton>
    </div>
  );
}
