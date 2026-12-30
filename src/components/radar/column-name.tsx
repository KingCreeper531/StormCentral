import { useHeight, useSize } from "@/hooks/use-height";
import { fitName } from "../shell/fit";
import { useTopPlace } from "../shell/place-header";

/** The name's size, px, and the smallest it's drawn on its one line before it's cut. */
const SIZE = 21;
const LEAST = 16;
/** The boxes of two lines may be this much higher than the row, px: their letters aren't. */
const OVER = 6;

/** What is measured of a name, px as drawn: `lines`: its height as other pages have it, on one line or two; `width`: the room it has; `row`: the row's height; `town`: its first part, in letters of 100 px. */
interface Measured {
  lines: number;
  width: number;
  row: number;
  town: { width: number; height: number };
}

/** The size for its one line, px, where the browser's larger letters make its two lines higher than the row; null where they fit. */
export function oneLine({ lines, width, row, town }: Measured): number | null {
  if (!row || !town.width || lines <= row + OVER) return null;
  // (The browser enlarges what is asked for.)
  const scale = town.height / 100;
  return Math.min(SIZE, Math.max(LEAST / scale, Math.floor((width / town.width) * 990) / 10));
}

/**
 * The place's name at the top of Radar's column and its small card (shell/place-header). As on the other pages, only that
 * the row doesn't grow here: with the browser's larger letters the head of the first of two lines was cut off. Then it
 * goes on one, as large as the town fits; the state or country falls away first, and the clock before that.
 */
export function ColumnName() {
  const { name } = useTopPlace();
  const [asEver, { width, height: lines }] = useSize<HTMLSpanElement>();
  const [probe, town] = useSize<HTMLSpanElement>();
  const [rowRef, row] = useHeight<HTMLSpanElement>();
  const size = oneLine({ lines, width, row, town });
  const usual = { fontSize: fitName(name, `${SIZE}px`, "6.4cqi", "80px") };
  const end = name.includes(",") ? name.indexOf(",") : name.length;
  return (
    <span aria-hidden data-place-name="header" data-larger={town.height > 105 || undefined} className={`pointer-events-none relative ${size ? "line-clamp-1" : "line-clamp-2"} min-w-0 grow leading-[1.2] font-[650] tracking-[-0.02em]`} style={size ? { fontSize: size, lineHeight: 1.14, overflowWrap: "anywhere" } : usual}>
      {size ? (
        <>
          {/* Cut at a letter, not at the space: "Colorado Spri…". */}
          {name.slice(0, end).replaceAll(" ", "\u00a0")}
          <span className="inline-block whitespace-nowrap">{name.slice(end)}</span>
        </>
      ) : (
        name
      )}
      {/* Only measured, a word longer than the row as two lines. Without a height of its own, or the small card would scroll. */}
      <span className="invisible absolute inset-x-0 top-0 block h-0 overflow-hidden">
        <span ref={asEver} className="line-clamp-2 tracking-[-0.02em]" style={{ ...usual, overflowWrap: "anywhere" }}>
          {name}
        </span>
        <span ref={probe} className="inline-block leading-none tracking-[-0.02em] whitespace-nowrap" style={{ fontSize: 100 }}>
          {name.slice(0, end)}
          {end < name.length && "…"}
        </span>
        <span ref={rowRef} className="block" style={{ height: "var(--place-h)" }} />
      </span>
    </span>
  );
}
