"use client";

import { Check, Eraser, Redo2, Undo2 } from "lucide-react";
import { DRAW_COLORS, DRAW_WIDTHS } from "@/lib/draw/shapes";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useDrawStore } from "@/store/draw-store";
import { DRAW_TOOLS, useDrawKeys } from "../draw/draw-tools";
import { Control } from "./control-bits";
import { useStudio } from "./studio";

/** The drawing bar, with a word on every button. Its keys (M P L A C T, Ctrl+Z) work while it's there, and the other letter keys rest. */
export function DrawBar({ touch = false, className }: { /** For a finger: the words under the icons. */ touch?: boolean; className?: string }) {
  const t = useT();
  const s = useDrawStore();
  const { presenter, airStatus } = useStudio();
  useDrawKeys();
  const icon = "size-[18px] shrink-0";
  const small = touch ? "min-h-[52px] flex-col justify-center gap-0.5 px-1 text-center text-[12.5px] leading-4 [&>span]:flex-none" : "";
  return (
    <div role="toolbar" aria-label={t("Drawing tools")} className={cn("flex flex-wrap items-center gap-2", className)}>
      {!touch && <h2 className="mr-1 text-base font-[650] text-ink">{t("Draw")}</h2>}
      <div className={cn("flex gap-2", touch ? "grid w-full grid-cols-6 gap-1.5" : "flex-wrap")}>
        {DRAW_TOOLS.map(({ id, label, Icon, key }) => (
          <Control key={label} icon={<Icon className={icon} aria-hidden />} cap={key.toUpperCase()} on={s.tool === id} onClick={() => s.setTool(id)} className={small} aria-label={t(label)}>
            {id ? t(label) : t("Move")}
          </Control>
        ))}
      </div>
      <div className={cn("flex items-center", touch ? "gap-1" : "gap-1.5")} role="group" aria-label={t("Color")}>
        {DRAW_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={t("Color {c}", { c })}
            aria-pressed={s.color === c}
            onClick={() => s.setColor(c)}
            className={cn("size-8 rounded-[5px] border border-black/30 pointer-coarse:size-11", s.color === c && "shadow-[0_0_0_2px_var(--color-surface-1),0_0_0_4px_var(--color-accent)]")}
            style={{ background: c }}
          />
        ))}
      </div>
      <Control onClick={() => s.setWidth(s.width === DRAW_WIDTHS[0] ? DRAW_WIDTHS[1] : DRAW_WIDTHS[0])} icon={<span aria-hidden className="w-6 rounded-[3px] bg-ink" style={{ height: s.width === DRAW_WIDTHS[1] ? 7 : 3 }} />} className={touch ? "flex-1 gap-1.5 px-2" : undefined}>
        {s.width === DRAW_WIDTHS[1] ? t("Thick lines") : t("Thin lines")}
      </Control>
      <div className={touch ? "grid w-full grid-cols-4 gap-1.5" : "ml-auto flex flex-wrap items-center gap-2"}>
        <Control icon={<Undo2 className={icon} aria-hidden />} disabled={!s.past.length} onClick={s.undo} className={small}>
          {t("Undo")}
        </Control>
        <Control icon={<Redo2 className={icon} aria-hidden />} disabled={!s.future.length} onClick={s.redo} className={small}>
          {t("Redo")}
        </Control>
        <Control icon={<Eraser className={icon} aria-hidden />} disabled={!s.shapes.length} onClick={s.clear} className={small}>
          {t("Erase all")}
        </Control>
        {presenter && (
          <Control on={s.onAir} onClick={() => s.setOnAir(!s.onAir)} className={touch ? "order-last col-span-4" : undefined}>
            {!s.onAir ? t("Show the drawing on the live stream") : airStatus === "error" ? t("The live stream didn't get it") : t("Take the drawing off the live stream")}
          </Control>
        )}
        <Control icon={<Check className={icon} aria-hidden />} onClick={() => s.setOpen(false)} className={cn("border-accent bg-accent text-surface-1 hover:bg-accent hover:opacity-90", small)}>
          {t("Done")}
        </Control>
      </div>
    </div>
  );
}
