"use client";

import { Check, Eye, EyeOff } from "lucide-react";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useAirParts } from "./use-air";
import { Control, Head, KeyCap } from "./control-bits";
import { PARTS, toggleBare, togglePart, waitsFor } from "./desk-ui";
import { useStudioMaybe } from "./studio";

/** What's on the picture: a switch for each part, and one that takes all of them off for a moment. */
export function PartTiles({ className }: { className?: string }) {
  const t = useT();
  const parts = useAirParts();
  const bare = useAirStore((s) => s.bare);
  const tracks = useAppStore((s) => s.radar.showTracks);
  const map = !!useStudioMaybe();
  return (
    <div role="group" aria-label={t("On the picture")} className={cn("grid grid-cols-2 gap-x-2 gap-y-[7px]", className)}>
      {PARTS.filter((p) => map || !p.map).map(({ part, name, key }) => {
        const on = parts[part] && !waitsFor(part, parts, tracks);
        return (
          <button
            key={part}
            type="button"
            role="checkbox"
            aria-checked={on}
            aria-keyshortcuts={key}
            onClick={() => togglePart(part)}
            className={cn(
              "flex min-h-[42px] min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong px-3 text-left text-[14.5px] leading-[18px] font-semibold transition-colors pointer-coarse:min-h-12",
              on ? "bg-surface-1 text-ink hover:bg-surface-2" : "bg-surface-2 text-ink-2 hover:bg-surface-3",
            )}
          >
            <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-[4px] border-[1.5px]", on ? "border-accent bg-accent text-surface-1" : "border-ink-3")}>
              {on && <Check className="size-3.5" strokeWidth={3.2} />}
            </span>
            <span className="line-clamp-2 min-w-0 flex-1">{t(name)}</span>
            <KeyCap>{key.toUpperCase()}</KeyCap>
          </button>
        );
      })}
      <Control icon={bare ? <Eye className="size-[18px] shrink-0" aria-hidden /> : <EyeOff className="size-[18px] shrink-0" aria-hidden />} cap="X" on={bare} onClick={toggleBare}>
        {bare ? t("Show again") : t("Hide all")}
      </Control>
    </div>
  );
}

export function PictureControls() {
  const t = useT();
  // The Pro panels have no Layers button; the set-up page has the switch for both.
  const map = !!useStudioMaybe();
  const rotation = useBroadcastStore((s) => s.signs.showTvs) && map;
  return (
    <section aria-label={t("On the picture")}>
      <Head title={t("On the picture")} note={t("Radar time and REPLAY always show.")} />
      <PartTiles className="mt-1.5" />
      {rotation && <p className="note mt-2">{t("Pink triangle: rotation the radar detected (TVS). Its switch is in Layers.")}</p>}
    </section>
  );
}
