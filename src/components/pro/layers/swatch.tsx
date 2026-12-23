import { LAYER_COLORS, NO_DATA_RGBA, type LayerColor } from "@/lib/pro/layers/model";
import { cn } from "@/lib/utils";

/** A layer's color as the map has it. "none" keeps places clear: a crossed-out square. */
export function Swatch({ color, className }: { color: LayerColor | "none"; className?: string }) {
  if (color === "none")
    return (
      <span aria-hidden className={cn("block size-3 shrink-0 rounded-[3px] border border-line-strong", className)} style={{ background: "linear-gradient(135deg, transparent 44%, currentColor 44%, currentColor 56%, transparent 56%)" }} />
    );
  return <span aria-hidden className={cn("block size-3 shrink-0 rounded-[3px]", className)} style={{ background: LAYER_COLORS[color] }} />;
}

const [r, g, b, alpha] = NO_DATA_RGBA;
const STRIPE = `rgb(${r} ${g} ${b} / ${Math.min(1, (alpha / 255) * 2)})`;

/** The stripes that the map draws where it can't be told, alone or over a color (lib/pro/layers/paint.ts). */
export function NoDataSwatch({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block size-3 shrink-0 rounded-[3px] border border-line", className)} style={{ background: `repeating-linear-gradient(135deg, ${STRIPE} 0 2px, transparent 2px 4px)` }} />;
}
